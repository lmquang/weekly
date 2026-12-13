interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB?: D1Database;
}

interface PagesContext {
  request: Request;
  env: Env;
  params: Record<string, string | string[] | undefined>;
}

const SLUG_PATTERN = /^issue-\d+$/;
const BOT_PATTERN = /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|headless|lighthouse|pingdom|uptime|curl|wget|python-requests|go-http-client/i;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });

const getSlug = (params: PagesContext['params']): string | null => {
  const raw = params.slug;
  const slug = Array.isArray(raw) ? raw[0] : raw;
  return slug && SLUG_PATTERN.test(slug) ? slug : null;
};

const readViews = async (db: D1Database, slug: string): Promise<number> => {
  const row = await db
    .prepare('SELECT views FROM post_views WHERE slug = ?')
    .bind(slug)
    .first<{ views: number }>();
  return row?.views ?? 0;
};

export const onRequestGet = async (context: PagesContext): Promise<Response> => {
  const slug = getSlug(context.params);
  if (!slug) return json({ error: 'Invalid slug' }, 400);
  if (!context.env.DB) return json({ error: 'Database unavailable' }, 503);

  try {
    const views = await readViews(context.env.DB, slug);
    return json({ slug, views });
  } catch {
    return json({ error: 'Failed to read views' }, 500);
  }
};

export const onRequestPost = async (context: PagesContext): Promise<Response> => {
  const slug = getSlug(context.params);
  if (!slug) return json({ error: 'Invalid slug' }, 400);
  if (!context.env.DB) return json({ error: 'Database unavailable' }, 503);

  try {
    const userAgent = context.request.headers.get('user-agent') ?? '';
    if (BOT_PATTERN.test(userAgent)) {
      const views = await readViews(context.env.DB, slug);
      return json({ slug, views });
    }

    const row = await context.env.DB
      .prepare(
        `INSERT INTO post_views (slug, views, updated_at)
         VALUES (?, 1, datetime('now'))
         ON CONFLICT(slug) DO UPDATE SET
           views = views + 1,
           updated_at = datetime('now')
         RETURNING views`
      )
      .bind(slug)
      .first<{ views: number }>();

    return json({ slug, views: row?.views ?? 1 });
  } catch {
    return json({ error: 'Failed to update views' }, 500);
  }
};
