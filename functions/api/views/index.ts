interface D1Result<T> {
  results: T[];
}

interface D1PreparedStatement {
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB?: D1Database;
}

interface PagesContext {
  env: Env;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });

export const onRequestGet = async (context: PagesContext): Promise<Response> => {
  if (!context.env.DB) return json({ error: 'Database unavailable' }, 503);

  try {
    const { results } = await context.env.DB
      .prepare('SELECT slug, views FROM post_views')
      .all<{ slug: string; views: number }>();

    const views: Record<string, number> = {};
    for (const row of results) {
      views[row.slug] = row.views;
    }

    return json({ views });
  } catch {
    return json({ error: 'Failed to read views' }, 500);
  }
};
