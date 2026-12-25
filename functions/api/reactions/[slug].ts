interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB?: D1Database;
  TURNSTILE_SECRET_KEY?: string;
  CF_PAGES_BRANCH?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
  params: Record<string, string | string[] | undefined>;
}

type ReactionValue = 'like' | 'dislike';

const SLUG_PATTERN = /^issue-\d+$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HEX64_PATTERN = /^[0-9a-f]{64}$/;
const BOT_PATTERN = /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|headless|lighthouse|pingdom|uptime|curl|wget|python-requests|go-http-client/i;

const COOKIE_NAME = 'weekly_vid';
const COOKIE_MAX_AGE = 31_536_000; // 1 year
const MAX_REQUEST_CHARS = 512;
const MAX_VOTERS_PER_IP_PER_SLUG = 10;
const MAX_VOTES_PER_IP_WINDOW = 25; // across all issues per 10 minutes

const json = (data: unknown, status = 200, setCookie?: string) => {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store',
  });
  if (setCookie) headers.set('Set-Cookie', setCookie);
  return new Response(JSON.stringify(data), { status, headers });
};

const getSlug = (params: PagesContext['params']): string | null => {
  const raw = params.slug;
  const slug = Array.isArray(raw) ? raw[0] : raw;
  return slug && SLUG_PATTERN.test(slug) ? slug : null;
};

const getHashSecret = (env: Env): string | null => {
  if (env.TURNSTILE_SECRET_KEY) return `reactions:${env.TURNSTILE_SECRET_KEY}`;
  if (!env.CF_PAGES_BRANCH) return 'reactions:weekly-local-dev';
  return null;
};

const importHmacKey = (secret: string, usage: KeyUsage[]) =>
  crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, usage);

const hmacHex = async (value: string, secret: string): Promise<string> => {
  const key = await importHmacKey(secret, ['sign']);
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
};

const hexToBytes = (hex: string): Uint8Array => {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
};

const readVerifiedVoterId = async (request: Request, secret: string): Promise<string | null> => {
  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) return null;

  let rawValue = '';
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === COOKIE_NAME) {
      rawValue = part.slice(eq + 1).trim();
      break;
    }
  }
  if (!rawValue) return null;

  const dot = rawValue.indexOf('.');
  if (dot === -1) return null;
  const id = rawValue.slice(0, dot);
  const sigHex = rawValue.slice(dot + 1);
  if (!UUID_PATTERN.test(id) || !HEX64_PATTERN.test(sigHex)) return null;

  const key = await importHmacKey(`cookie:${secret}`, ['verify']);
  const valid = await crypto.subtle.verify('HMAC', key, hexToBytes(sigHex), new TextEncoder().encode(id));
  return valid ? id.toLowerCase() : null;
};

const mintVoterCookie = async (request: Request, secret: string): Promise<{ voterId: string; setCookie: string }> => {
  const voterId = crypto.randomUUID().toLowerCase();
  const sig = await hmacHex(voterId, `cookie:${secret}`);
  const isSecure = new URL(request.url).protocol === 'https:';
  const attrs = [
    `${COOKIE_NAME}=${voterId}.${sig}`,
    'Path=/api/reactions',
    `Max-Age=${COOKIE_MAX_AGE}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (isSecure) attrs.push('Secure');
  return { voterId, setCookie: attrs.join('; ') };
};

const readReactionsState = async (
  db: D1Database,
  slug: string,
  voterHash: string | null
): Promise<{ likes: number; dislikes: number; userReaction: ReactionValue | null }> => {
  const [countsRes, userRow] = await Promise.all([
    db
      .prepare('SELECT reaction, COUNT(*) AS count FROM post_reactions WHERE slug = ? GROUP BY reaction')
      .bind(slug)
      .all<{ reaction: string; count: number }>(),
    voterHash
      ? db
          .prepare('SELECT reaction FROM post_reactions WHERE slug = ? AND voter_hash = ?')
          .bind(slug, voterHash)
          .first<{ reaction: string }>()
      : Promise.resolve(null),
  ]);

  let likes = 0;
  let dislikes = 0;
  for (const row of countsRes.results) {
    if (row.reaction === 'like') likes = Number(row.count) || 0;
    else if (row.reaction === 'dislike') dislikes = Number(row.count) || 0;
  }

  const userReaction: ReactionValue | null =
    userRow?.reaction === 'like' || userRow?.reaction === 'dislike' ? userRow.reaction : null;

  return { likes, dislikes, userReaction };
};

export const onRequestGet = async (context: PagesContext): Promise<Response> => {
  const slug = getSlug(context.params);
  if (!slug) return json({ error: 'invalid_slug' }, 400);
  const db = context.env.DB;
  if (!db) return json({ error: 'unavailable' }, 503);

  try {
    const secret = getHashSecret(context.env);
    const voterId = secret ? await readVerifiedVoterId(context.request, secret) : null;
    const voterHash = secret && voterId ? await hmacHex(`voter:${voterId}`, secret) : null;
    const state = await readReactionsState(db, slug, voterHash);
    return json({ slug, ...state });
  } catch {
    return json({ error: 'read_failed' }, 500);
  }
};

export const onRequestPost = async (context: PagesContext): Promise<Response> => {
  const slug = getSlug(context.params);
  if (!slug) return json({ error: 'invalid_slug' }, 400);
  const db = context.env.DB;
  const secret = getHashSecret(context.env);
  if (!db || !secret) return json({ error: 'unavailable' }, 503);

  const fetchSite = context.request.headers.get('sec-fetch-site');
  if (fetchSite && fetchSite !== 'same-origin') {
    return json({ error: 'forbidden' }, 403);
  }

  try {
    const raw = await context.request.text();
    if (raw.length > MAX_REQUEST_CHARS) return json({ error: 'invalid_input' }, 413);

    let input: Record<string, unknown>;
    try {
      input = JSON.parse(raw) ?? {};
    } catch {
      return json({ error: 'invalid_input' }, 400);
    }

    const reaction = input.reaction;
    if (reaction !== 'like' && reaction !== 'dislike' && reaction !== 'none') {
      return json({ error: 'invalid_reaction' }, 400);
    }

    const userAgent = context.request.headers.get('user-agent') ?? '';
    if (BOT_PATTERN.test(userAgent)) {
      const state = await readReactionsState(db, slug, null);
      return json({ slug, ...state });
    }

    let voterId = await readVerifiedVoterId(context.request, secret);
    let setCookie: string | undefined;

    if (reaction === 'none') {
      if (voterId) {
        const voterHash = await hmacHex(`voter:${voterId}`, secret);
        await db.prepare('DELETE FROM post_reactions WHERE slug = ? AND voter_hash = ?').bind(slug, voterHash).run();
      }
      const state = await readReactionsState(db, slug, null);
      return json({ slug, ...state });
    }

    if (!voterId) {
      const minted = await mintVoterCookie(context.request, secret);
      voterId = minted.voterId;
      setCookie = minted.setCookie;
    }

    const ip = context.request.headers.get('cf-connecting-ip') ?? 'local';
    const [voterHash, ipHash] = await Promise.all([
      hmacHex(`voter:${voterId}`, secret),
      hmacHex(`ip:${ip}`, secret),
    ]);

    // Allow existing voter to flip their own vote regardless of IP; cap distinct new voters per IP.
    const stored = await db
      .prepare(
        `INSERT INTO post_reactions (slug, voter_hash, ip_hash, reaction, updated_at)
         SELECT ?1, ?2, ?3, ?4, datetime('now')
         WHERE EXISTS (
           SELECT 1 FROM post_reactions WHERE slug = ?1 AND voter_hash = ?2
         ) OR (
           (SELECT COUNT(*) FROM post_reactions WHERE slug = ?1 AND ip_hash = ?3) < ?5
           AND (SELECT COUNT(*) FROM post_reactions WHERE ip_hash = ?3 AND updated_at > datetime('now', '-10 minutes')) < ?6
         )
         ON CONFLICT(slug, voter_hash) DO UPDATE SET
           reaction = excluded.reaction,
           updated_at = datetime('now')
         RETURNING reaction`
      )
      .bind(slug, voterHash, ipHash, reaction, MAX_VOTERS_PER_IP_PER_SLUG, MAX_VOTES_PER_IP_WINDOW)
      .first<{ reaction: string }>();

    if (!stored) {
      return json({ error: 'rate_limited' }, 429);
    }

    const state = await readReactionsState(db, slug, voterHash);
    return json({ slug, ...state }, 200, setCookie);
  } catch {
    return json({ error: 'write_failed' }, 500);
  }
};
