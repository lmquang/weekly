interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
}

interface Env {
  DB?: { prepare(query: string): D1PreparedStatement };
  TURNSTILE_SECRET_KEY?: string;
  CF_PAGES_BRANCH?: string;
  CF_PAGES_COMMIT_SHA?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
  params: Record<string, string | string[] | undefined>;
}

type Log = (level: 'DEBUG' | 'INFO' | 'WARN' | 'ERROR', event: string, data?: Record<string, unknown>) => void;

const SLUG_PATTERN = /^issue-\d+$/;
const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const MAX_NAME = 50;
const MAX_BODY = 2000;
const MAX_REQUEST_CHARS = 10_000;
const RATE_LIMIT = 3; // comments per IP per 10 minutes

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });

// Never pass names, comment text, tokens or IPs into log data.
const createLogger = ({ request, env }: PagesContext): Log => {
  const base = {
    correlationId: request.headers.get('cf-ray') ?? crypto.randomUUID(),
    environment: env.CF_PAGES_BRANCH ?? 'local',
    version: env.CF_PAGES_COMMIT_SHA ?? 'dev',
  };
  return (level, event, data = {}) => console.log(JSON.stringify({ level, event, ...base, ...data }));
};

const timed = async <T>(log: Log, event: string, call: () => Promise<T>): Promise<T> => {
  const start = Date.now();
  try {
    const result = await call();
    log('DEBUG', event, { ms: Date.now() - start });
    return result;
  } catch (error) {
    log('ERROR', event, { ms: Date.now() - start, error: String(error) });
    throw error;
  }
};

const getSlug = (params: PagesContext['params']): string | null => {
  const raw = params.slug;
  const slug = Array.isArray(raw) ? raw[0] : raw;
  return slug && SLUG_PATTERN.test(slug) ? slug : null;
};

// Keyed hash, so stored values cannot be reversed by trying every IP address.
const hashIp = async (ip: string, secret: string): Promise<string> => {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(ip));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
};

export const onRequestGet = async (context: PagesContext): Promise<Response> => {
  const log = createLogger(context);
  const slug = getSlug(context.params);
  log('DEBUG', 'comments.list.start', { slug });
  const reply = (data: unknown, status = 200) => {
    log(status >= 500 ? 'ERROR' : status >= 400 ? 'WARN' : 'DEBUG', 'comments.list.end', { slug, status });
    return json(data, status);
  };

  if (!slug) return reply({ error: 'invalid_slug' }, 400);
  const db = context.env.DB;
  if (!db) return reply({ error: 'unavailable' }, 503);

  try {
    const { results } = await timed(log, 'db.comments.select', () =>
      db
        .prepare(
          `SELECT name, body, created_at AS createdAt FROM comments
           WHERE slug = ? AND status = 'approved' ORDER BY id DESC LIMIT 200`
        )
        .bind(slug)
        .all()
    );
    return reply({ comments: results });
  } catch {
    return reply({ error: 'read_failed' }, 500);
  }
};

export const onRequestPost = async (context: PagesContext): Promise<Response> => {
  const log = createLogger(context);
  const slug = getSlug(context.params);
  log('DEBUG', 'comments.create.start', { slug });
  const reply = (data: unknown, status: number, reason: string) => {
    log(status >= 500 ? 'ERROR' : status >= 400 ? 'WARN' : 'INFO', 'comments.create.end', { slug, status, reason });
    return json(data, status);
  };

  if (!slug) return reply({ error: 'invalid_slug' }, 400, 'invalid_slug');
  const { DB: db, TURNSTILE_SECRET_KEY: secret } = context.env;
  if (!db || !secret) return reply({ error: 'unavailable' }, 503, 'missing_binding');

  try {
    const raw = await context.request.text();
    if (raw.length > MAX_REQUEST_CHARS) return reply({ error: 'invalid_input' }, 413, 'request_too_large');

    let input: Record<string, unknown>;
    try {
      input = JSON.parse(raw) ?? {};
    } catch {
      return reply({ error: 'invalid_input' }, 400, 'bad_json');
    }

    // Hidden field that only bots fill in. Pretend success and store nothing.
    if (input.website) return reply({ status: 'pending' }, 202, 'honeypot');

    const name = typeof input.name === 'string' ? input.name.trim() : '';
    const body = typeof input.body === 'string' ? input.body.trim() : '';
    const token = typeof input.token === 'string' ? input.token : '';
    if (!body || body.length > MAX_BODY || name.length > MAX_NAME) {
      return reply({ error: 'invalid_input' }, 400, 'invalid_fields');
    }
    if (!token || token.length > 2048) return reply({ error: 'captcha_failed' }, 403, 'missing_token');

    const ip = context.request.headers.get('cf-connecting-ip') ?? 'unknown';
    const verification = await timed(log, 'turnstile.siteverify', async () => {
      const response = await fetch(SITEVERIFY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret, response: token, remoteip: ip }),
        signal: AbortSignal.timeout(5000),
      });
      return (await response.json()) as { success: boolean; 'error-codes'?: string[] };
    });
    if (!verification.success) {
      log('WARN', 'turnstile.rejected', { errorCodes: verification['error-codes'] });
      return reply({ error: 'captcha_failed' }, 403, 'captcha_rejected');
    }

    // Count and insert in one statement, so parallel requests cannot pass the limit.
    const ipHash = await hashIp(ip, secret);
    const row = await timed(log, 'db.comments.insert', () =>
      db
        .prepare(
          `INSERT INTO comments (slug, name, body, ip_hash)
           SELECT ?1, ?2, ?3, ?4
           WHERE (SELECT COUNT(*) FROM comments
                  WHERE ip_hash = ?4 AND created_at > datetime('now', '-10 minutes')) < ?5
           RETURNING id`
        )
        .bind(slug, name, body, ipHash, RATE_LIMIT)
        .first<{ id: number }>()
    );
    if (!row) return reply({ error: 'rate_limited' }, 429, 'rate_limited');

    return reply({ status: 'pending' }, 202, 'stored');
  } catch (error) {
    log('ERROR', 'comments.create.failed', { slug, error: String(error) });
    return reply({ error: 'write_failed' }, 500, 'exception');
  }
};
