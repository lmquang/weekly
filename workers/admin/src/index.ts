const SLUG_PATTERN = /^issue-\d+$/;
const TEAM_DOMAIN_PATTERN = /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/i;
const MAX_BODY_BYTES = 64 * 1024;
const MAX_JWKS_BYTES = 128 * 1024;
const MAX_BULK_IDS = 200;
const MAX_VIEWS_VALUE = 1_000_000_000;
const JWKS_CACHE_TTL_MS = 10 * 60 * 1000;
const JWKS_MIN_REFRESH_MS = 30 * 1000;

interface AccessIdentity {
	email: string;
	mode: 'access' | 'local-bypass';
}

interface JwtHeader {
	alg?: unknown;
	kid?: unknown;
}

interface JwtPayload {
	iss?: unknown;
	aud?: unknown;
	exp?: unknown;
	nbf?: unknown;
	email?: unknown;
	sub?: unknown;
	common_name?: unknown;
}

interface IssueMeta {
	slug: string;
	number: number;
	title: string;
}

interface CachedJwks {
	fetchedAt: number;
	keys: Map<string, CryptoKey>;
}

// Public signing keys only (no user or request-scoped state).
const jwksCache = new Map<string, CachedJwks>();

const logEvent = (
	level: 'INFO' | 'WARN' | 'ERROR',
	event: string,
	request: Request,
	data: Record<string, unknown> = {}
): void => {
	console.log(
		JSON.stringify({
			level,
			event,
			correlationId: request.headers.get('cf-ray') ?? crypto.randomUUID(),
			...data,
		})
	);
};

const securityHeaders = (extra: Record<string, string> = {}): Record<string, string> => ({
	'Cache-Control': 'private, no-store',
	'X-Content-Type-Options': 'nosniff',
	'X-Frame-Options': 'DENY',
	'Referrer-Policy': 'no-referrer',
	...extra,
});

const jsonResponse = (payload: unknown, status = 200): Response =>
	new Response(JSON.stringify(payload), {
		status,
		headers: securityHeaders({ 'Content-Type': 'application/json; charset=utf-8' }),
	});

const normalizeTeamDomain = (raw: string | undefined): string | null => {
	const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
	if (!trimmed) return null;
	let candidate = trimmed;
	if (!candidate.startsWith('https://') && !candidate.startsWith('http://')) {
		candidate = candidate.includes('.') ? `https://${candidate}` : `https://${candidate}.cloudflareaccess.com`;
	}
	return TEAM_DOMAIN_PATTERN.test(candidate) ? candidate.toLowerCase() : null;
};

const base64UrlToBytes = (input: string): Uint8Array => {
	const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
	const binary = atob(padded);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i += 1) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
};

const decodeJwtJson = <T>(segment: string): T | null => {
	try {
		const text = new TextDecoder().decode(base64UrlToBytes(segment));
		return JSON.parse(text) as T;
	} catch {
		return null;
	}
};

const readBoundedBytes = async (stream: ReadableStream<Uint8Array> | null, maxBytes: number): Promise<Uint8Array> => {
	if (!stream) return new Uint8Array(0);
	const reader = stream.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			if (value) {
				total += value.byteLength;
				if (total > maxBytes) {
					await reader.cancel('Body exceeds limit');
					throw Object.assign(new Error('Payload too large'), { statusCode: 413 });
				}
				chunks.push(value);
			}
		}
	} finally {
		reader.releaseLock();
	}
	const merged = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return merged;
};

const readBoundedJson = async <T = Record<string, unknown>>(request: Request, maxBytes = MAX_BODY_BYTES): Promise<T> => {
	const bytes = await readBoundedBytes(request.body, maxBytes);
	if (bytes.byteLength === 0) return {} as T;
	try {
		return JSON.parse(new TextDecoder().decode(bytes)) as T;
	} catch {
		throw Object.assign(new Error('Invalid JSON payload'), { statusCode: 400 });
	}
};

const getSigningKey = async (teamDomain: string, kid: string): Promise<CryptoKey | null> => {
	const now = Date.now();
	const cached = jwksCache.get(teamDomain);
	if (cached && now - cached.fetchedAt < JWKS_CACHE_TTL_MS) {
		const hit = cached.keys.get(kid);
		if (hit) return hit;
		if (now - cached.fetchedAt < JWKS_MIN_REFRESH_MS) return null;
	}

	const response = await fetch(`${teamDomain}/cdn-cgi/access/certs`, {
		headers: { Accept: 'application/json' },
	});
	if (!response.ok) {
		throw new Error(`Failed to fetch Access certs (${response.status})`);
	}

	const bytes = await readBoundedBytes(response.body, MAX_JWKS_BYTES);
	const data = JSON.parse(new TextDecoder().decode(bytes)) as { keys?: (JsonWebKey & { kid?: string })[] };
	const keys = new Map<string, CryptoKey>();

	for (const jwk of data.keys ?? []) {
		if (jwk.kty !== 'RSA' || !jwk.kid) continue;
		const imported = await crypto.subtle.importKey(
			'jwk',
			jwk,
			{ name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
			false,
			['verify']
		);
		keys.set(jwk.kid, imported);
	}

	jwksCache.set(teamDomain, { fetchedAt: now, keys });
	return keys.get(kid) ?? null;
};

const verifyAccessRequest = async (
	request: Request,
	env: Env,
	url: URL
): Promise<{ ok: true; identity: AccessIdentity } | { ok: false; status: number; reason: string }> => {
	if (env.DEV_BYPASS_ACCESS === '1' && (url.hostname === '127.0.0.1' || url.hostname === 'localhost')) {
		return {
			ok: true,
			identity: { email: 'local-dev@localhost', mode: 'local-bypass' },
		};
	}

	const teamDomain = normalizeTeamDomain(env.CF_ACCESS_TEAM_DOMAIN);
	const expectedAud = (env.CF_ACCESS_AUD ?? '').trim();
	if (!teamDomain || !expectedAud) {
		return {
			ok: false,
			status: 503,
			reason: 'Access verification secrets (CF_ACCESS_TEAM_DOMAIN, CF_ACCESS_AUD) are not configured',
		};
	}

	const token = request.headers.get('Cf-Access-Jwt-Assertion');
	if (!token) {
		return { ok: false, status: 403, reason: 'Missing Cf-Access-Jwt-Assertion header' };
	}

	const parts = token.split('.');
	if (parts.length !== 3) {
		return { ok: false, status: 403, reason: 'Malformed Access JWT' };
	}

	const [headerSeg, payloadSeg, sigSeg] = parts;
	const header = decodeJwtJson<JwtHeader>(headerSeg);
	const payload = decodeJwtJson<JwtPayload>(payloadSeg);
	if (!header || !payload || header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
		return { ok: false, status: 403, reason: 'Unsupported JWT header' };
	}

	const issuer = typeof payload.iss === 'string' ? payload.iss.replace(/\/+$/, '').toLowerCase() : '';
	if (issuer !== teamDomain) {
		return { ok: false, status: 403, reason: 'JWT issuer mismatch' };
	}

	const audMatches = Array.isArray(payload.aud)
		? payload.aud.includes(expectedAud)
		: payload.aud === expectedAud;
	if (!audMatches) {
		return { ok: false, status: 403, reason: 'JWT audience mismatch' };
	}

	const nowSec = Math.floor(Date.now() / 1000);
	if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) {
		return { ok: false, status: 403, reason: 'JWT expired' };
	}
	if (typeof payload.nbf === 'number' && payload.nbf > nowSec + 60) {
		return { ok: false, status: 403, reason: 'JWT not active yet' };
	}

	const key = await getSigningKey(teamDomain, header.kid);
	if (!key) {
		return { ok: false, status: 403, reason: 'Unknown Access signing key' };
	}

	let signatureBytes: Uint8Array;
	try {
		signatureBytes = base64UrlToBytes(sigSeg);
	} catch {
		return { ok: false, status: 403, reason: 'Malformed JWT signature' };
	}

	const signedContent = new TextEncoder().encode(`${headerSeg}.${payloadSeg}`);
	const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signatureBytes, signedContent);
	if (!valid) {
		return { ok: false, status: 403, reason: 'Invalid JWT signature' };
	}

	const label =
		(typeof payload.email === 'string' && payload.email) ||
		(typeof payload.common_name === 'string' && payload.common_name) ||
		(typeof payload.sub === 'string' && payload.sub) ||
		'authenticated';

	return { ok: true, identity: { email: label, mode: 'access' } };
};

const verifySameOriginMutation = (request: Request, url: URL): string | null => {
	const contentType = request.headers.get('content-type') ?? '';
	if (!contentType.toLowerCase().startsWith('application/json')) {
		return 'Expected application/json Content-Type';
	}
	if (request.headers.get('x-requested-with') !== 'weekly-admin') {
		return 'Missing X-Requested-With header';
	}
	const origin = request.headers.get('origin');
	if (!origin || origin !== url.origin) {
		return 'Cross-origin mutation blocked';
	}
	const fetchSite = request.headers.get('sec-fetch-site');
	if (fetchSite && fetchSite !== 'same-origin') {
		return 'Invalid Sec-Fetch-Site';
	}
	return null;
};

const fetchIssuesMeta = async (siteOrigin: string): Promise<Map<string, IssueMeta>> => {
	const map = new Map<string, IssueMeta>();
	try {
		const init: CfRequestInit = {
			headers: { Accept: 'application/json' },
			cf: { cacheTtl: 300, cacheEverything: true },
		};
		const res = await fetch(`${siteOrigin.replace(/\/+$/, '')}/search-index.json`, init);
		if (!res.ok) return map;
		const bytes = await readBoundedBytes(res.body, 2 * 1024 * 1024);
		const items = JSON.parse(new TextDecoder().decode(bytes)) as {
			number?: string | number;
			title?: string;
			url?: string;
		}[];
		for (const item of items) {
			const num = Number.parseInt(String(item.number ?? ''), 10);
			if (!Number.isFinite(num) || num <= 0) continue;
			const slug = `issue-${num}`;
			map.set(slug, {
				slug,
				number: num,
				title: typeof item.title === 'string' && item.title.trim() ? item.title.trim() : slug,
			});
		}
	} catch {
		// Graceful fallback to bare slugs if public site index is unreachable during offline dev.
	}
	return map;
};

const handleDashboardGet = async (env: Env): Promise<Response> => {
	const [issuesMap, batchResults, reactionRows] = await Promise.all([
		fetchIssuesMeta(env.SITE_ORIGIN || 'https://techmemo.cc'),
		env.DB.batch([
			env.DB.prepare('SELECT slug, views, updated_at FROM post_views ORDER BY views DESC'),
			env.DB.prepare('SELECT id, slug, status, name, body, created_at FROM comments ORDER BY id DESC LIMIT 500'),
			env.DB.prepare('SELECT slug, status, COUNT(*) AS count FROM comments GROUP BY slug, status'),
		]),
		env.DB.prepare('SELECT slug, reaction, COUNT(*) AS count FROM post_reactions GROUP BY slug, reaction')
			.all<{ slug: string; reaction: string; count: number }>()
			.then((r) => r.results)
			.catch(() => [] as { slug: string; reaction: string; count: number }[]),
	]);

	const viewRows = (batchResults[0]?.results ?? []) as { slug: string; views: number; updated_at: string }[];
	const commentRows = (batchResults[1]?.results ?? []) as {
		id: number;
		slug: string;
		status: string;
		name: string;
		body: string;
		created_at: string;
	}[];
	const countRows = (batchResults[2]?.results ?? []) as { slug: string; status: string; count: number }[];

	let pendingComments = 0;
	let approvedComments = 0;
	const commentCountsBySlug = new Map<string, { pending: number; approved: number }>();

	for (const row of countRows) {
		const slug = String(row.slug || '');
		const count = Number(row.count) || 0;
		const entry = commentCountsBySlug.get(slug) ?? { pending: 0, approved: 0 };
		if (row.status === 'pending') {
			pendingComments += count;
			entry.pending += count;
		} else if (row.status === 'approved') {
			approvedComments += count;
			entry.approved += count;
		}
		commentCountsBySlug.set(slug, entry);
	}

	const allSlugs = new Set<string>([...issuesMap.keys()]);
	const viewsBySlug = new Map<string, { views: number; updatedAt: string }>();
	const reactionsBySlug = new Map<string, { likes: number; dislikes: number }>();
	let totalViews = 0;
	let totalLikes = 0;
	let totalDislikes = 0;

	for (const row of viewRows) {
		const slug = String(row.slug || '');
		const views = Number(row.views) || 0;
		totalViews += views;
		viewsBySlug.set(slug, { views, updatedAt: String(row.updated_at || '') });
		allSlugs.add(slug);
	}
	for (const row of reactionRows) {
		const slug = String(row.slug || '');
		const count = Number(row.count) || 0;
		const entry = reactionsBySlug.get(slug) ?? { likes: 0, dislikes: 0 };
		if (row.reaction === 'like') {
			entry.likes += count;
			totalLikes += count;
		} else if (row.reaction === 'dislike') {
			entry.dislikes += count;
			totalDislikes += count;
		}
		reactionsBySlug.set(slug, entry);
		allSlugs.add(slug);
	}
	for (const slug of commentCountsBySlug.keys()) {
		allSlugs.add(slug);
	}

	const views = Array.from(allSlugs).map((slug) => {
		const meta = issuesMap.get(slug);
		const numMatch = /^issue-(\d+)$/.exec(slug);
		const v = viewsBySlug.get(slug);
		const r = reactionsBySlug.get(slug) ?? { likes: 0, dislikes: 0 };
		const c = commentCountsBySlug.get(slug) ?? { pending: 0, approved: 0 };
		return {
			slug,
			number: meta?.number ?? (numMatch ? Number.parseInt(numMatch[1], 10) : 0),
			title: meta?.title ?? slug,
			views: v?.views ?? 0,
			likes: r.likes,
			dislikes: r.dislikes,
			tracked: Boolean(v),
			updatedAt: v?.updatedAt ?? '',
			pendingComments: c.pending,
			approvedComments: c.approved,
		};
	});

	views.sort((a, b) => b.views - a.views || b.number - a.number);

	const comments = commentRows.map((row) => {
		const slug = String(row.slug || '');
		return {
			id: Number(row.id),
			slug,
			issueTitle: issuesMap.get(slug)?.title ?? slug,
			status: row.status === 'approved' ? 'approved' : 'pending',
			name: String(row.name || ''),
			body: String(row.body || ''),
			createdAt: String(row.created_at || ''),
		};
	});

	return jsonResponse({
		fetchedAt: new Date().toISOString(),
		summary: {
			totalViews,
			totalLikes,
			totalDislikes,
			trackedIssues: viewRows.length,
			totalIssues: issuesMap.size || views.length,
			pendingComments,
			approvedComments,
		},
		comments,
		views,
	});
};

const handleCommentsAction = async (request: Request, env: Env): Promise<Response> => {
	const body = await readBoundedJson<{ action?: unknown; ids?: unknown }>(request);
	const action = body.action;
	if (action !== 'approve' && action !== 'hide' && action !== 'delete') {
		return jsonResponse({ error: 'Invalid comment action' }, 400);
	}

	if (!Array.isArray(body.ids) || body.ids.length === 0 || body.ids.length > MAX_BULK_IDS) {
		return jsonResponse({ error: `Provide between 1 and ${MAX_BULK_IDS} comment IDs` }, 400);
	}

	const uniqueIds: number[] = [];
	const seen = new Set<number>();
	for (const rawId of body.ids) {
		const id = Number(rawId);
		if (!Number.isSafeInteger(id) || id <= 0) {
			return jsonResponse({ error: `Invalid comment ID: ${String(rawId)}` }, 400);
		}
		if (!seen.has(id)) {
			seen.add(id);
			uniqueIds.push(id);
		}
	}

	const placeholders = uniqueIds.map(() => '?').join(', ');
	let sql = '';
	if (action === 'approve') {
		sql = `UPDATE comments SET status = 'approved' WHERE id IN (${placeholders}) RETURNING id`;
	} else if (action === 'hide') {
		sql = `UPDATE comments SET status = 'pending' WHERE id IN (${placeholders}) RETURNING id`;
	} else {
		sql = `DELETE FROM comments WHERE id IN (${placeholders}) RETURNING id`;
	}

	const result = await env.DB.prepare(sql).bind(...uniqueIds).all<{ id: number }>();
	const changed = result.results.length;
	logEvent('INFO', 'admin.comments.mutate', request, { action, requested: uniqueIds.length, changed });
	return jsonResponse({ ok: true, changed });
};

const handleViewsAction = async (request: Request, env: Env): Promise<Response> => {
	const body = await readBoundedJson<{ action?: unknown; slug?: unknown; views?: unknown }>(request);
	const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
	if (!SLUG_PATTERN.test(slug)) {
		return jsonResponse({ error: 'Invalid slug (expected issue-N)' }, 400);
	}

	if (body.action === 'set') {
		const views = Number(body.views);
		if (!Number.isSafeInteger(views) || views < 0 || views > MAX_VIEWS_VALUE) {
			return jsonResponse({ error: `Views must be an integer between 0 and ${MAX_VIEWS_VALUE}` }, 400);
		}
		await env.DB.prepare(
			`INSERT INTO post_views (slug, views, updated_at)
			 VALUES (?, ?, datetime('now'))
			 ON CONFLICT(slug) DO UPDATE SET
			   views = excluded.views,
			   updated_at = datetime('now')`
		)
			.bind(slug, views)
			.run();
		logEvent('INFO', 'admin.views.set', request, { slug, views });
		return jsonResponse({ ok: true, slug, views });
	}

	if (body.action === 'delete') {
		const result = await env.DB.prepare('DELETE FROM post_views WHERE slug = ? RETURNING slug')
			.bind(slug)
			.all<{ slug: string }>();
		logEvent('INFO', 'admin.views.reset', request, { slug });
		return jsonResponse({ ok: true, deleted: result.results.length > 0 });
	}

	return jsonResponse({ error: 'Invalid views action' }, 400);
};

const handleReactionsAction = async (request: Request, env: Env): Promise<Response> => {
	const body = await readBoundedJson<{ action?: unknown; slug?: unknown }>(request);
	const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
	if (!SLUG_PATTERN.test(slug)) {
		return jsonResponse({ error: 'Invalid slug (expected issue-N)' }, 400);
	}
	if (body.action !== 'reset') {
		return jsonResponse({ error: 'Invalid reactions action' }, 400);
	}
	const result = await env.DB.prepare('DELETE FROM post_reactions WHERE slug = ? RETURNING slug')
		.bind(slug)
		.all<{ slug: string }>();
	logEvent('INFO', 'admin.reactions.reset', request, { slug, deleted: result.results.length });
	return jsonResponse({ ok: true, deleted: result.results.length });
};

const renderHtml = (identity: AccessIdentity, siteOrigin: string, nonce: string): string => `<!doctype html>
<html lang="vi">
<head>
	<meta charset="utf-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1" />
	<meta name="robots" content="noindex, nofollow" />
	<title>Admin · Tech Memo</title>
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
	<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600&family=Newsreader:opsz,wght@6..72,500;6..72,600;6..72,700&display=swap" rel="stylesheet" />
	<style>
		:root {
			--color-paper:       oklch(96.5% 0.011 82);
			--color-paper-2:     oklch(93.5% 0.014 80);
			--color-ink:         oklch(18% 0.012 65);
			--color-ink-2:       oklch(38% 0.011 68);
			--color-muted:       oklch(52% 0.010 70);
			--color-rule:        oklch(83% 0.012 78);
			--color-rule-strong: oklch(24% 0.012 65);
			--color-accent:      oklch(50% 0.19 28);
			--color-accent-ink:  oklch(97% 0.008 82);
			--color-focus:       oklch(50% 0.19 28);
			--color-ok:          oklch(44% 0.12 152);

			--font-display: "Newsreader", Georgia, serif;
			--font-body:    "IBM Plex Sans", ui-sans-serif, system-ui, sans-serif;
			--font-mono:    "IBM Plex Mono", ui-monospace, monospace;

			--space-3xs: 0.25rem;
			--space-2xs: 0.5rem;
			--space-xs:  0.75rem;
			--space-sm:  1rem;
			--space-md:  1.5rem;
			--space-lg:  2rem;
			--space-xl:  3rem;

			--text-xs: 0.75rem;
			--text-sm: 0.875rem;
			--text-md: 1rem;
			--text-lg: 1.25rem;
			--text-xl: 1.6rem;

			--radius-sm: 2px;
			--dur-short: 160ms;
			--ease-out: cubic-bezier(0.16, 1, 0.3, 1);
		}

		.dark {
			--color-paper:       oklch(15% 0.010 65);
			--color-paper-2:     oklch(19% 0.011 65);
			--color-ink:         oklch(93% 0.009 80);
			--color-ink-2:       oklch(75% 0.009 78);
			--color-muted:       oklch(60% 0.008 75);
			--color-rule:        oklch(30% 0.010 68);
			--color-rule-strong: oklch(86% 0.009 80);
			--color-accent:      oklch(65% 0.17 30);
			--color-accent-ink:  oklch(14% 0.010 65);
			--color-focus:       oklch(68% 0.17 30);
			--color-ok:          oklch(70% 0.13 152);
		}

		*, *::before, *::after { box-sizing: border-box; }

		html, body {
			margin: 0;
			padding: 0;
			background: var(--color-paper);
			color: var(--color-ink);
			font-family: var(--font-body);
			line-height: 1.55;
			-webkit-font-smoothing: antialiased;
		}

		:focus-visible {
			outline: 2px solid var(--color-focus);
			outline-offset: 2px;
		}

		.shell {
			max-width: 72rem;
			margin: 0 auto;
			padding: var(--space-md) clamp(1rem, 3vw, 1.5rem) var(--space-xl);
		}

		.masthead {
			display: flex;
			flex-wrap: wrap;
			align-items: flex-end;
			justify-content: space-between;
			gap: var(--space-sm);
			padding-bottom: var(--space-sm);
			border-bottom: 2px solid var(--color-rule-strong);
		}

		.kicker {
			margin: 0 0 var(--space-3xs);
			font-family: var(--font-mono);
			font-size: var(--text-xs);
			font-weight: 600;
			text-transform: uppercase;
			letter-spacing: 0.08em;
			color: var(--color-accent);
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2xs);
		}

		.kicker-identity {
			color: var(--color-muted);
			font-weight: 400;
			text-transform: none;
			letter-spacing: normal;
		}

		.masthead-title {
			margin: 0;
			font-family: var(--font-display);
			font-size: clamp(1.6rem, 2.6vw, 2.1rem);
			font-weight: 600;
			letter-spacing: -0.02em;
			line-height: 1.1;
		}

		.masthead-controls {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2xs);
		}

		.btn {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			gap: var(--space-3xs);
			font-family: var(--font-body);
			font-size: var(--text-sm);
			font-weight: 500;
			color: var(--color-ink);
			background: transparent;
			border: 1px solid var(--color-rule);
			border-radius: var(--radius-sm);
			padding: 0.38rem 0.75rem;
			cursor: pointer;
			text-decoration: none;
			white-space: nowrap;
			transition: border-color var(--dur-short) var(--ease-out), background-color var(--dur-short) var(--ease-out), color var(--dur-short) var(--ease-out);
		}

		.btn:hover:not(:disabled) {
			border-color: var(--color-ink);
			background: var(--color-paper-2);
		}

		.btn:disabled {
			opacity: 0.5;
			cursor: not-allowed;
		}

		.btn-primary {
			background: var(--color-ink);
			color: var(--color-paper);
			border-color: var(--color-ink);
			font-weight: 600;
		}

		.btn-primary:hover:not(:disabled) {
			background: var(--color-accent);
			border-color: var(--color-accent);
			color: var(--color-accent-ink);
		}

		.btn-danger {
			color: var(--color-accent);
		}

		.btn-danger:hover:not(:disabled) {
			border-color: var(--color-accent);
			background: var(--color-accent);
			color: var(--color-accent-ink);
		}

		.btn-sm {
			font-size: var(--text-xs);
			padding: 0.25rem 0.55rem;
		}

		.ledger {
			display: grid;
			grid-template-columns: repeat(5, minmax(0, 1fr));
			border-bottom: 1px solid var(--color-rule);
		}

		.ledger-cell {
			padding: var(--space-sm) var(--space-sm) var(--space-sm) 0;
		}

		.ledger-cell + .ledger-cell {
			padding-left: var(--space-sm);
			border-left: 1px solid var(--color-rule);
		}

		.ledger-label {
			margin: 0;
			font-family: var(--font-mono);
			font-size: var(--text-xs);
			text-transform: uppercase;
			letter-spacing: 0.06em;
			color: var(--color-muted);
		}

		.ledger-value {
			margin: var(--space-3xs) 0 0;
			font-family: var(--font-display);
			font-size: var(--text-xl);
			font-weight: 600;
			font-variant-numeric: tabular-nums;
			line-height: 1.1;
		}

		.ledger-sub {
			margin: 0.15rem 0 0;
			font-family: var(--font-mono);
			font-size: var(--text-xs);
			color: var(--color-muted);
		}

		.ledger-value.is-pending-hot {
			color: var(--color-accent);
		}

		.notice {
			margin-top: var(--space-sm);
			padding: var(--space-xs) var(--space-sm);
			border: 1px solid var(--color-rule-strong);
			border-radius: var(--radius-sm);
			background: var(--color-paper-2);
			font-size: var(--text-sm);
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-xs);
		}

		.notice[data-kind="error"] {
			border-color: var(--color-accent);
		}

		.notice[hidden] {
			display: none;
		}

		.tabs-bar {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-sm);
			margin-top: var(--space-md);
			border-bottom: 1px solid var(--color-rule);
		}

		.tabs {
			display: flex;
			gap: var(--space-md);
		}

		.tab-btn {
			position: relative;
			padding: var(--space-xs) 0;
			font-family: var(--font-display);
			font-size: var(--text-lg);
			font-weight: 600;
			color: var(--color-muted);
			background: none;
			border: 0;
			border-bottom: 2px solid transparent;
			margin-bottom: -1px;
			cursor: pointer;
		}

		.tab-btn:hover {
			color: var(--color-ink);
		}

		.tab-btn[aria-selected="true"] {
			color: var(--color-ink);
			border-bottom-color: var(--color-accent);
		}

		.sync-meta {
			font-family: var(--font-mono);
			font-size: var(--text-xs);
			color: var(--color-muted);
		}

		.toolbar {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-xs);
			padding-block: var(--space-sm);
			border-bottom: 1px solid var(--color-rule);
		}

		.toolbar-group {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2xs);
		}

		.chip {
			display: inline-flex;
			align-items: center;
			gap: 0.35rem;
			font-family: var(--font-mono);
			font-size: var(--text-xs);
			color: var(--color-ink-2);
			background: transparent;
			border: 1px solid var(--color-rule);
			border-radius: var(--radius-sm);
			padding: 0.3rem 0.6rem;
			cursor: pointer;
			white-space: nowrap;
		}

		.chip:hover,
		.chip.is-active {
			border-color: var(--color-accent);
			color: var(--color-accent);
		}

		.chip.is-active {
			background: var(--color-paper-2);
			font-weight: 600;
		}

		.input, .select {
			font-family: var(--font-body);
			font-size: 1rem;
			color: var(--color-ink);
			background: var(--color-paper-2);
			border: 1px solid var(--color-rule);
			border-radius: var(--radius-sm);
			padding: 0.38rem 0.65rem;
		}

		.input-search {
			min-width: min(18rem, 100%);
		}

		.input-num {
			width: 7rem;
			font-family: var(--font-mono);
			font-size: var(--text-sm);
			padding: 0.24rem 0.45rem;
		}

		.bulk-bar {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-xs);
			padding: var(--space-xs) var(--space-sm);
			background: var(--color-paper-2);
			border-bottom: 1px solid var(--color-rule);
			font-size: var(--text-sm);
		}

		.bulk-bar[hidden] {
			display: none;
		}

		.checkbox-label {
			display: inline-flex;
			align-items: center;
			gap: var(--space-2xs);
			font-family: var(--font-mono);
			font-size: var(--text-xs);
			color: var(--color-ink-2);
			cursor: pointer;
			user-select: none;
		}

		.comment-rows {
			list-style: none;
			margin: 0;
			padding: 0;
		}

		.comment-row {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr) auto;
			gap: var(--space-sm);
			padding: var(--space-sm) 0;
			border-bottom: 1px solid var(--color-rule);
			align-items: start;
		}

		.comment-check {
			margin-top: 0.25rem;
			accent-color: var(--color-accent);
			width: 1rem;
			height: 1rem;
			cursor: pointer;
		}

		.comment-head {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2xs);
			margin: 0 0 var(--space-3xs);
			font-family: var(--font-mono);
			font-size: var(--text-xs);
			color: var(--color-muted);
		}

		.comment-author {
			color: var(--color-ink);
			font-weight: 600;
		}

		.badge {
			display: inline-block;
			font-family: var(--font-mono);
			font-size: 0.6875rem;
			text-transform: uppercase;
			letter-spacing: 0.05em;
			padding: 0.1rem 0.4rem;
			border: 1px solid var(--color-rule);
			border-radius: var(--radius-sm);
		}

		.badge-pending {
			color: var(--color-accent);
			border-color: var(--color-accent);
		}

		.badge-approved {
			color: var(--color-ok);
			border-color: var(--color-ok);
		}

		.issue-link {
			color: var(--color-ink-2);
			text-decoration: underline;
			text-underline-offset: 2px;
		}

		.issue-link:hover {
			color: var(--color-accent);
		}

		.comment-body {
			margin: var(--space-3xs) 0 0;
			white-space: pre-wrap;
			overflow-wrap: anywhere;
			color: var(--color-ink);
			font-size: var(--text-md);
		}

		.row-actions {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-3xs);
			justify-content: flex-end;
		}

		.empty-state {
			padding: var(--space-xl) 0;
			text-align: center;
			color: var(--color-muted);
			font-size: var(--text-sm);
		}

		.table-wrap {
			width: 100%;
			overflow-x: auto;
		}

		table {
			width: 100%;
			border-collapse: collapse;
			font-size: var(--text-sm);
		}

		th {
			text-align: left;
			padding: var(--space-xs) var(--space-xs);
			border-bottom: 1px solid var(--color-rule-strong);
			font-family: var(--font-mono);
			font-size: var(--text-xs);
			font-weight: 600;
			text-transform: uppercase;
			letter-spacing: 0.05em;
			color: var(--color-muted);
			white-space: nowrap;
		}

		td {
			padding: 0.65rem var(--space-xs);
			border-bottom: 1px solid var(--color-rule);
			vertical-align: middle;
		}

		th.num, td.num {
			text-align: right;
			font-family: var(--font-mono);
			font-variant-numeric: tabular-nums;
		}

		.issue-cell-slug {
			font-family: var(--font-mono);
			font-size: var(--text-xs);
			color: var(--color-muted);
			margin-right: var(--space-2xs);
		}

		.issue-cell-title {
			font-weight: 500;
			color: var(--color-ink);
		}

		.link-btn {
			background: none;
			border: 0;
			padding: 0;
			font-family: var(--font-mono);
			font-size: var(--text-xs);
			color: var(--color-ink-2);
			text-decoration: underline;
			text-underline-offset: 2px;
			cursor: pointer;
		}

		.link-btn:hover {
			color: var(--color-accent);
		}

		.inline-edit {
			display: inline-flex;
			align-items: center;
			gap: var(--space-3xs);
			justify-content: flex-end;
		}

		@media (max-width: 720px) {
			.ledger {
				grid-template-columns: repeat(2, minmax(0, 1fr));
			}
			.ledger-cell:nth-child(odd) {
				padding-left: 0;
				border-left: 0;
			}
			.ledger-cell:nth-child(-n+4) {
				border-bottom: 1px solid var(--color-rule);
			}
			.comment-row {
				grid-template-columns: auto minmax(0, 1fr);
			}
			.row-actions {
				grid-column: 2;
				justify-content: flex-start;
			}
		}
	</style>
</head>
<body>
	<div class="shell">
		<header class="masthead">
			<div>
				<p class="kicker">
					<span>Tech Memo · Admin</span>
					<span id="identity-pill" class="kicker-identity"></span>
				</p>
				<h1 class="masthead-title">Comments, Reactions &amp; Views</h1>
			</div>
			<div class="masthead-controls">
				<button type="button" id="refresh-btn" class="btn">Refresh</button>
				<button type="button" id="theme-btn" class="btn" aria-label="Toggle theme">Theme</button>
				<a id="logout-link" href="/cdn-cgi/access/logout" class="btn" hidden>Sign out</a>
			</div>
		</header>

		<section class="ledger" aria-label="Summary">
			<div class="ledger-cell">
				<p class="ledger-label">Pending Queue</p>
				<p id="stat-pending" class="ledger-value">—</p>
				<p class="ledger-sub">awaiting review</p>
			</div>
			<div class="ledger-cell">
				<p class="ledger-label">Approved</p>
				<p id="stat-approved" class="ledger-value">—</p>
				<p class="ledger-sub">public comments</p>
			</div>
			<div class="ledger-cell">
				<p class="ledger-label">Reactions</p>
				<p id="stat-reactions" class="ledger-value">—</p>
				<p class="ledger-sub">likes / dislikes</p>
			</div>
			<div class="ledger-cell">
				<p class="ledger-label">Total Views</p>
				<p id="stat-views" class="ledger-value">—</p>
				<p class="ledger-sub">all tracked issues</p>
			</div>
			<div class="ledger-cell">
				<p class="ledger-label">Tracked Issues</p>
				<p id="stat-issues" class="ledger-value">—</p>
				<p id="stat-issues-sub" class="ledger-sub">in post_views</p>
			</div>
		</section>

		<div id="notice" class="notice" role="status" hidden>
			<span id="notice-text"></span>
		</div>

		<div class="tabs-bar">
			<div class="tabs" role="tablist">
				<button type="button" class="tab-btn" role="tab" id="tab-comments" aria-selected="true" data-tab="comments">Comments</button>
				<button type="button" class="tab-btn" role="tab" id="tab-views" aria-selected="false" data-tab="views">Views &amp; Reactions</button>
			</div>
			<span id="sync-meta" class="sync-meta">Loading…</span>
		</div>

		<section id="panel-comments" role="tabpanel" aria-labelledby="tab-comments">
			<div class="toolbar">
				<div class="toolbar-group">
					<button type="button" class="chip is-active" data-status-filter="pending">Pending <span id="chip-pending-count">(0)</span></button>
					<button type="button" class="chip" data-status-filter="approved">Approved <span id="chip-approved-count">(0)</span></button>
					<button type="button" class="chip" data-status-filter="all">All <span id="chip-all-count">(0)</span></button>
					<button type="button" id="slug-filter-chip" class="chip is-active" hidden></button>
				</div>
				<div class="toolbar-group">
					<label class="checkbox-label">
						<input type="checkbox" id="select-all-comments" class="comment-check" style="margin:0" />
						<span>Select visible</span>
					</label>
					<input type="search" id="comment-search" class="input input-search" placeholder="Search issue, author, text… (/)" />
				</div>
			</div>

			<div id="bulk-bar" class="bulk-bar" hidden>
				<span id="bulk-count">0 selected</span>
				<div class="toolbar-group">
					<button type="button" class="btn btn-sm btn-primary" data-bulk="approve">Approve</button>
					<button type="button" class="btn btn-sm" data-bulk="hide">Hide (set pending)</button>
					<button type="button" class="btn btn-sm btn-danger" data-bulk="delete">Delete</button>
					<button type="button" class="btn btn-sm" id="bulk-clear">Clear</button>
				</div>
			</div>

			<ul id="comment-list" class="comment-rows"></ul>
			<div id="comment-empty" class="empty-state" hidden></div>
		</section>

		<section id="panel-views" role="tabpanel" aria-labelledby="tab-views" hidden>
			<div class="toolbar">
				<div class="toolbar-group">
					<button type="button" class="chip is-active" data-views-filter="all">All issues</button>
					<button type="button" class="chip" data-views-filter="tracked">With views &gt; 0</button>
					<button type="button" class="chip" data-views-filter="reacted">With reactions</button>
				</div>
				<div class="toolbar-group">
					<select id="views-sort" class="select" aria-label="Sort issues">
						<option value="views">Sort: Views ↓</option>
						<option value="likes">Sort: Likes ↓</option>
						<option value="dislikes">Sort: Dislikes ↓</option>
						<option value="number">Sort: Issue # ↓</option>
						<option value="updated">Sort: Recently updated ↓</option>
						<option value="comments">Sort: Comments ↓</option>
					</select>
					<input type="search" id="views-search" class="input input-search" placeholder="Search issue-N or title…" />
				</div>
			</div>

			<div class="table-wrap">
				<table>
					<thead>
						<tr>
							<th>Issue</th>
							<th class="num">Views</th>
							<th class="num">Likes</th>
							<th class="num">Dislikes</th>
							<th class="num">Comments</th>
							<th class="num">Updated</th>
							<th class="num">Actions</th>
						</tr>
					</thead>
					<tbody id="views-tbody"></tbody>
				</table>
			</div>
			<div id="views-empty" class="empty-state" hidden>No matching issues.</div>
		</section>
	</div>

	<script nonce="${nonce}">
		const CONFIG = ${JSON.stringify({
			email: identity.email,
			mode: identity.mode,
			siteOrigin: siteOrigin.replace(/\/+$/, ''),
		}).replace(/</g, '\\u003c')};

		const state = {
			tab: 'comments',
			statusFilter: 'pending',
			slugFilter: '',
			commentSearch: '',
			viewsFilter: 'all',
			viewsSort: 'views',
			viewsSearch: '',
			editingSlug: null,
			selectedIds: new Set(),
			loading: false,
			data: null,
		};

		document.getElementById('identity-pill').textContent = '· ' + CONFIG.email;
		document.getElementById('logout-link').hidden = CONFIG.mode !== 'access';

		const applySavedTheme = () => {
			const saved = localStorage.getItem('theme');
			const dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
			document.documentElement.classList.toggle('dark', dark);
		};
		applySavedTheme();

		document.getElementById('theme-btn').addEventListener('click', () => {
			const next = !document.documentElement.classList.contains('dark');
			document.documentElement.classList.toggle('dark', next);
			localStorage.setItem('theme', next ? 'dark' : 'light');
		});

		const el = (tag, props = {}, children = []) => {
			const node = document.createElement(tag);
			for (const [k, v] of Object.entries(props)) {
				if (v === undefined || v === null) continue;
				if (k === 'className') node.className = v;
				else if (k === 'textContent') node.textContent = v;
				else if (k === 'dataset') Object.assign(node.dataset, v);
				else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
				else if (typeof v === 'boolean') node[k] = v;
				else node.setAttribute(k, String(v));
			}
			for (const child of children) {
				if (child !== null && child !== undefined && child !== false) {
					node.append(typeof child === 'string' ? document.createTextNode(child) : child);
				}
			}
			return node;
		};

		const fmtNum = (n) => Number(n || 0).toLocaleString('en-US');

		const fmtDate = (utcStr) => {
			if (!utcStr) return '—';
			const iso = utcStr.includes('T') ? utcStr : utcStr.replace(' ', 'T') + 'Z';
			const d = new Date(iso);
			if (Number.isNaN(d.getTime())) return utcStr;
			return d.toLocaleString('vi-VN', {
				year: 'numeric',
				month: '2-digit',
				day: '2-digit',
				hour: '2-digit',
				minute: '2-digit',
			});
		};

		const issueUrl = (slug) => CONFIG.siteOrigin + '/issues/' + encodeURIComponent(slug);

		const showNotice = (message, kind = 'info') => {
			const box = document.getElementById('notice');
			const text = document.getElementById('notice-text');
			text.textContent = message;
			box.dataset.kind = kind;
			box.hidden = !message;
		};

		const apiFetch = async (url, options = {}) => {
			const response = await fetch(url, {
				...options,
				headers: {
					'Content-Type': 'application/json',
					'X-Requested-With': 'weekly-admin',
					...(options.headers || {}),
				},
			});
			const payload = await response.json().catch(() => ({}));
			if (!response.ok) {
				throw new Error(payload.error || 'HTTP ' + response.status);
			}
			return payload;
		};

		const getVisibleComments = () => {
			if (!state.data) return [];
			const q = state.commentSearch.trim().toLowerCase();
			return state.data.comments.filter((c) => {
				if (state.statusFilter !== 'all' && c.status !== state.statusFilter) return false;
				if (state.slugFilter && c.slug !== state.slugFilter) return false;
				if (!q) return true;
				return (
					c.slug.toLowerCase().includes(q) ||
					c.issueTitle.toLowerCase().includes(q) ||
					c.name.toLowerCase().includes(q) ||
					c.body.toLowerCase().includes(q) ||
					String(c.id) === q
				);
			});
		};

		const getVisibleViews = () => {
			if (!state.data) return [];
			const q = state.viewsSearch.trim().toLowerCase();
			const filtered = state.data.views.filter((v) => {
				if (state.viewsFilter === 'tracked' && v.views <= 0) return false;
				if (state.viewsFilter === 'reacted' && (v.likes || 0) + (v.dislikes || 0) <= 0) return false;
				if (!q) return true;
				return v.slug.toLowerCase().includes(q) || v.title.toLowerCase().includes(q);
			});
			filtered.sort((a, b) => {
				if (state.viewsSort === 'likes') return (b.likes || 0) - (a.likes || 0) || b.views - a.views;
				if (state.viewsSort === 'dislikes') return (b.dislikes || 0) - (a.dislikes || 0) || b.views - a.views;
				if (state.viewsSort === 'number') return b.number - a.number;
				if (state.viewsSort === 'updated') return (b.updatedAt || '').localeCompare(a.updatedAt || '') || b.views - a.views;
				if (state.viewsSort === 'comments') {
					return (b.approvedComments + b.pendingComments) - (a.approvedComments + a.pendingComments) || b.views - a.views;
				}
				return b.views - a.views || b.number - a.number;
			});
			return filtered;
		};

		const renderBulkBar = (visibleComments) => {
			const bar = document.getElementById('bulk-bar');
			const count = state.selectedIds.size;
			bar.hidden = count === 0;
			document.getElementById('bulk-count').textContent = count + ' comment(s) selected';

			const allCheck = document.getElementById('select-all-comments');
			allCheck.checked = visibleComments.length > 0 && visibleComments.every((c) => state.selectedIds.has(c.id));
		};

		const runCommentAction = async (action, ids) => {
			if (!ids.length) return;
			if (action === 'delete') {
				if (!window.confirm('Delete ' + ids.length + ' comment(s) permanently?')) return;
			}
			try {
				setBusy(true);
				const res = await apiFetch('/api/comments/action', {
					method: 'POST',
					body: JSON.stringify({ action, ids }),
				});
				for (const id of ids) state.selectedIds.delete(id);
				const verb = action === 'approve' ? 'Approved' : action === 'hide' ? 'Moved to pending' : 'Deleted';
				await loadDashboard({ silentNotice: true });
				showNotice(verb + ' ' + res.changed + ' comment(s).');
			} catch (err) {
				showNotice(err.message, 'error');
			} finally {
				setBusy(false);
			}
		};

		const runViewsAction = async (action, slug, views) => {
			if (action === 'delete') {
				if (!window.confirm('Reset views for ' + slug + '?')) return;
			}
			try {
				setBusy(true);
				await apiFetch('/api/views/action', {
					method: 'POST',
					body: JSON.stringify({ action, slug, views }),
				});
				state.editingSlug = null;
				await loadDashboard({ silentNotice: true });
				showNotice(action === 'set' ? 'Updated ' + slug + ' views to ' + fmtNum(views) + '.' : 'Reset views for ' + slug + '.');
			} catch (err) {
				showNotice(err.message, 'error');
			} finally {
				setBusy(false);
			}
		};

		const runReactionsReset = async (slug) => {
			if (!window.confirm('Clear all likes/dislikes for ' + slug + '?')) return;
			try {
				setBusy(true);
				const res = await apiFetch('/api/reactions/action', {
					method: 'POST',
					body: JSON.stringify({ action: 'reset', slug }),
				});
				await loadDashboard({ silentNotice: true });
				showNotice('Cleared ' + fmtNum(res.deleted) + ' vote(s) for ' + slug + '.');
			} catch (err) {
				showNotice(err.message, 'error');
			} finally {
				setBusy(false);
			}
		};

		const renderComments = () => {
			const list = document.getElementById('comment-list');
			const empty = document.getElementById('comment-empty');
			const slugChip = document.getElementById('slug-filter-chip');

			for (const btn of document.querySelectorAll('[data-status-filter]')) {
				btn.classList.toggle('is-active', btn.dataset.statusFilter === state.statusFilter);
			}

			if (state.slugFilter) {
				slugChip.hidden = false;
				slugChip.textContent = 'Issue: ' + state.slugFilter + ' ×';
			} else {
				slugChip.hidden = true;
			}

			if (!state.data) {
				list.replaceChildren();
				empty.hidden = true;
				return;
			}

			document.getElementById('chip-pending-count').textContent = '(' + fmtNum(state.data.summary.pendingComments) + ')';
			document.getElementById('chip-approved-count').textContent = '(' + fmtNum(state.data.summary.approvedComments) + ')';
			document.getElementById('chip-all-count').textContent = '(' + fmtNum(state.data.comments.length) + ')';

			const visible = getVisibleComments();
			renderBulkBar(visible);

			if (visible.length === 0) {
				list.replaceChildren();
				empty.hidden = false;
				empty.replaceChildren();
				if (state.statusFilter === 'pending' && !state.slugFilter && !state.commentSearch && state.data.comments.length > 0) {
					empty.append(
						el('p', { textContent: 'Queue is clear — no pending comments.' }),
						el('button', {
							type: 'button',
							className: 'btn btn-sm',
							textContent: 'Show all comments (' + state.data.comments.length + ')',
							onClick: () => {
								state.statusFilter = 'all';
								renderComments();
							},
						})
					);
				} else {
					empty.textContent = 'No matching comments.';
				}
				return;
			}

			empty.hidden = true;
			const rows = visible.map((c) => {
				const checked = state.selectedIds.has(c.id);
				const checkbox = el('input', {
					type: 'checkbox',
					className: 'comment-check',
					checked,
					'aria-label': 'Select comment #' + c.id,
					onChange: (e) => {
						if (e.target.checked) state.selectedIds.add(c.id);
						else state.selectedIds.delete(c.id);
						renderBulkBar(visible);
					},
				});

				const badge = el('span', {
					className: 'badge ' + (c.status === 'approved' ? 'badge-approved' : 'badge-pending'),
					textContent: c.status,
				});

				const head = el('p', { className: 'comment-head' }, [
					el('span', { textContent: '#' + c.id }),
					badge,
					el('span', { className: 'comment-author', textContent: c.name || 'Ẩn danh' }),
					el('span', { textContent: '· ' + fmtDate(c.createdAt), title: c.createdAt + ' UTC' }),
					el('span', { textContent: '·' }),
					el('a', {
						className: 'issue-link',
						href: issueUrl(c.slug),
						target: '_blank',
						rel: 'noopener noreferrer',
						textContent: c.slug + (c.issueTitle && c.issueTitle !== c.slug ? ' — ' + c.issueTitle : ''),
					}),
				]);

				const body = el('p', { className: 'comment-body', textContent: c.body });

				const actions = el('div', { className: 'row-actions' }, [
					c.status === 'pending'
						? el('button', {
								type: 'button',
								className: 'btn btn-sm btn-primary',
								textContent: 'Approve',
								disabled: state.loading,
								onClick: () => runCommentAction('approve', [c.id]),
						  })
						: el('button', {
								type: 'button',
								className: 'btn btn-sm',
								textContent: 'Hide',
								disabled: state.loading,
								onClick: () => runCommentAction('hide', [c.id]),
						  }),
					el('button', {
						type: 'button',
						className: 'btn btn-sm btn-danger',
						textContent: 'Delete',
						disabled: state.loading,
						onClick: () => runCommentAction('delete', [c.id]),
					}),
				]);

				return el('li', { className: 'comment-row' }, [checkbox, el('div', {}, [head, body]), actions]);
			});

			list.replaceChildren(...rows);
		};

		const renderViews = () => {
			const tbody = document.getElementById('views-tbody');
			const empty = document.getElementById('views-empty');

			for (const btn of document.querySelectorAll('[data-views-filter]')) {
				btn.classList.toggle('is-active', btn.dataset.viewsFilter === state.viewsFilter);
			}

			if (!state.data) {
				tbody.replaceChildren();
				empty.hidden = true;
				return;
			}

			const visible = getVisibleViews();
			empty.hidden = visible.length > 0;

			const rows = visible.map((item) => {
				const isEditing = state.editingSlug === item.slug;
				let viewsCellContent;
				let actionCellContent;

				if (isEditing) {
					const input = el('input', {
						type: 'number',
						min: '0',
						step: '1',
						className: 'input input-num',
						value: String(item.views),
						onKeydown: (e) => {
							if (e.key === 'Enter') runViewsAction('set', item.slug, Number(input.value));
							if (e.key === 'Escape') {
								state.editingSlug = null;
								renderViews();
							}
						},
					});
					viewsCellContent = input;
					actionCellContent = el('div', { className: 'inline-edit' }, [
						el('button', {
							type: 'button',
							className: 'btn btn-sm btn-primary',
							textContent: 'Save',
							disabled: state.loading,
							onClick: () => runViewsAction('set', item.slug, Number(input.value)),
						}),
						el('button', {
							type: 'button',
							className: 'btn btn-sm',
							textContent: 'Cancel',
							onClick: () => {
								state.editingSlug = null;
								renderViews();
							},
						}),
					]);
				} else {
					viewsCellContent = fmtNum(item.views);
					actionCellContent = el('div', { className: 'inline-edit' }, [
						el('button', {
							type: 'button',
							className: 'btn btn-sm',
							textContent: 'Set',
							disabled: state.loading,
							onClick: () => {
								state.editingSlug = item.slug;
								renderViews();
							},
						}),
						item.tracked &&
							el('button', {
								type: 'button',
								className: 'btn btn-sm btn-danger',
								textContent: 'Reset views',
								disabled: state.loading,
								onClick: () => runViewsAction('delete', item.slug),
							}),
						((item.likes || 0) + (item.dislikes || 0) > 0) &&
							el('button', {
								type: 'button',
								className: 'btn btn-sm btn-danger',
								textContent: 'Clear votes',
								disabled: state.loading,
								onClick: () => runReactionsReset(item.slug),
							}),
					]);
				}

				const totalItemComments = item.approvedComments + item.pendingComments;
				const commentsCell =
					totalItemComments > 0
						? el('button', {
								type: 'button',
								className: 'link-btn',
								textContent:
									item.approvedComments +
									' approved' +
									(item.pendingComments > 0 ? ' · ' + item.pendingComments + ' pending' : ''),
								onClick: () => {
									state.slugFilter = item.slug;
									state.statusFilter = item.pendingComments > 0 ? 'pending' : 'all';
									switchTab('comments');
								},
						  })
						: '—';

				return el('tr', {}, [
					el('td', {}, [
						el('span', { className: 'issue-cell-slug', textContent: item.slug }),
						el(
							'a',
							{
								className: 'issue-link issue-cell-title',
								href: issueUrl(item.slug),
								target: '_blank',
								rel: 'noopener noreferrer',
								textContent: item.title !== item.slug ? item.title : 'Open issue',
							}
						),
					]),
					el('td', { className: 'num' }, [viewsCellContent]),
					el('td', { className: 'num', textContent: fmtNum(item.likes || 0) }),
					el('td', { className: 'num', textContent: fmtNum(item.dislikes || 0) }),
					el('td', { className: 'num' }, [commentsCell]),
					el('td', { className: 'num', textContent: fmtDate(item.updatedAt) }),
					el('td', { className: 'num' }, [actionCellContent]),
				]);
			});

			tbody.replaceChildren(...rows);
		};

		const renderSummary = () => {
			if (!state.data) return;
			const s = state.data.summary;
			const pendingEl = document.getElementById('stat-pending');
			pendingEl.textContent = fmtNum(s.pendingComments);
			pendingEl.classList.toggle('is-pending-hot', s.pendingComments > 0);
			document.getElementById('stat-approved').textContent = fmtNum(s.approvedComments);
			document.getElementById('stat-reactions').textContent = fmtNum(s.totalLikes || 0) + ' / ' + fmtNum(s.totalDislikes || 0);
			document.getElementById('stat-views').textContent = fmtNum(s.totalViews);
			document.getElementById('stat-issues').textContent = fmtNum(s.trackedIssues);
			document.getElementById('stat-issues-sub').textContent = 'of ' + fmtNum(s.totalIssues) + ' published';
		};

		const renderAll = () => {
			renderSummary();
			renderComments();
			renderViews();
		};

		const switchTab = (tab) => {
			state.tab = tab;
			document.getElementById('tab-comments').setAttribute('aria-selected', String(tab === 'comments'));
			document.getElementById('tab-views').setAttribute('aria-selected', String(tab === 'views'));
			document.getElementById('panel-comments').hidden = tab !== 'comments';
			document.getElementById('panel-views').hidden = tab !== 'views';
			renderAll();
		};

		const setBusy = (busy) => {
			state.loading = busy;
			document.getElementById('refresh-btn').disabled = busy;
		};

		const loadDashboard = async ({ silentNotice = false } = {}) => {
			setBusy(true);
			if (!silentNotice) showNotice('');
			document.getElementById('sync-meta').textContent = 'Syncing D1…';
			try {
				state.data = await apiFetch('/api/dashboard');
				document.getElementById('sync-meta').textContent =
					'D1 synced · ' + new Date(state.data.fetchedAt).toLocaleTimeString('vi-VN');
				renderAll();
			} catch (err) {
				document.getElementById('sync-meta').textContent = 'Sync failed';
				showNotice(String(err.message || 'Failed to load D1 data'), 'error');
			} finally {
				setBusy(false);
			}
		};

		for (const btn of document.querySelectorAll('.tab-btn')) {
			btn.addEventListener('click', () => switchTab(btn.dataset.tab));
		}

		for (const btn of document.querySelectorAll('[data-status-filter]')) {
			btn.addEventListener('click', () => {
				state.statusFilter = btn.dataset.statusFilter;
				state.selectedIds.clear();
				renderComments();
			});
		}

		document.getElementById('slug-filter-chip').addEventListener('click', () => {
			state.slugFilter = '';
			renderComments();
		});

		document.getElementById('comment-search').addEventListener('input', (e) => {
			state.commentSearch = e.target.value;
			renderComments();
		});

		document.getElementById('select-all-comments').addEventListener('change', (e) => {
			const visible = getVisibleComments();
			if (e.target.checked) {
				for (const c of visible) state.selectedIds.add(c.id);
			} else {
				for (const c of visible) state.selectedIds.delete(c.id);
			}
			renderComments();
		});

		for (const btn of document.querySelectorAll('[data-bulk]')) {
			btn.addEventListener('click', () => runCommentAction(btn.dataset.bulk, Array.from(state.selectedIds)));
		}

		document.getElementById('bulk-clear').addEventListener('click', () => {
			state.selectedIds.clear();
			renderComments();
		});

		for (const btn of document.querySelectorAll('[data-views-filter]')) {
			btn.addEventListener('click', () => {
				state.viewsFilter = btn.dataset.viewsFilter;
				renderViews();
			});
		}

		document.getElementById('views-sort').addEventListener('change', (e) => {
			state.viewsSort = e.target.value;
			renderViews();
		});

		document.getElementById('views-search').addEventListener('input', (e) => {
			state.viewsSearch = e.target.value;
			renderViews();
		});

		document.getElementById('refresh-btn').addEventListener('click', () => loadDashboard());

		document.addEventListener('keydown', (e) => {
			const tag = document.activeElement?.tagName;
			if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
			if (e.key === '/') {
				e.preventDefault();
				document.getElementById(state.tab === 'comments' ? 'comment-search' : 'views-search').focus();
			} else if (e.key === 'r' && !e.metaKey && !e.ctrlKey) {
				e.preventDefault();
				loadDashboard();
			}
		});

		loadDashboard();
	</script>
</body>
</html>`;

export default {
	async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
		try {
			const url = new URL(request.url);
			const auth = await verifyAccessRequest(request, env, url);
			if (!auth.ok) {
				logEvent('WARN', 'admin.auth.denied', request, {
					path: url.pathname,
					status: auth.status,
					reason: auth.reason,
				});
				if (url.pathname.startsWith('/api/')) {
					return jsonResponse({ error: auth.reason }, auth.status);
				}
				return new Response(`403 Forbidden — ${auth.reason}`, {
					status: auth.status,
					headers: securityHeaders({ 'Content-Type': 'text/plain; charset=utf-8' }),
				});
			}

			if (request.method === 'GET' && url.pathname === '/') {
				const nonce = crypto.randomUUID().replace(/-/g, '');
				const csp = [
					"default-src 'none'",
					`script-src 'nonce-${nonce}'`,
					"style-src 'unsafe-inline' https://fonts.googleapis.com",
					'font-src https://fonts.gstatic.com',
					"connect-src 'self'",
					"img-src 'self' data:",
					"base-uri 'none'",
					"frame-ancestors 'none'",
				].join('; ');
				return new Response(renderHtml(auth.identity, env.SITE_ORIGIN || 'https://techmemo.cc', nonce), {
					status: 200,
					headers: securityHeaders({
						'Content-Type': 'text/html; charset=utf-8',
						'Content-Security-Policy': csp,
					}),
				});
			}

			if (url.pathname.startsWith('/api/')) {
				if (request.method === 'GET' && url.pathname === '/api/dashboard') {
					return await handleDashboardGet(env);
				}

				if (request.method === 'POST') {
					const csrfError = verifySameOriginMutation(request, url);
					if (csrfError) {
						logEvent('WARN', 'admin.csrf.denied', request, { path: url.pathname, reason: csrfError });
						return jsonResponse({ error: csrfError }, 403);
					}

					if (url.pathname === '/api/comments/action') {
						return await handleCommentsAction(request, env);
					}

					if (url.pathname === '/api/views/action') {
						return await handleViewsAction(request, env);
					}

					if (url.pathname === '/api/reactions/action') {
						return await handleReactionsAction(request, env);
					}
				}
			}

			return jsonResponse({ error: 'Not found' }, 404);
		} catch (error) {
			const status = (error as { statusCode?: number })?.statusCode ?? 500;
			const message = error instanceof Error ? error.message : 'Internal server error';
			logEvent('ERROR', 'admin.unhandled_error', request, { status, error: message });
			return jsonResponse({ error: status >= 500 ? 'Internal server error' : message }, status);
		}
	},
};
