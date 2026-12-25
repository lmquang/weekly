# Comments

Readers can comment on an issue without an account. A comment stays hidden until you approve it.

## Daily use

There are no notifications, so check the queue from time to time.

### Local admin dashboard

Run a local web UI to moderate comments (single or bulk approve/hide/delete) and inspect or edit post views:

```sh
make admin           # connects to production D1 (--remote)
make admin LOCAL=1   # connects to local D1 (--local)
```

Opens at <http://127.0.0.1:4322> (override with `PORT=4323`). You can also switch between Production and Local D1 in the header. The script lives in `scripts/admin.mjs`, binds strictly to `127.0.0.1`, and is never bundled or deployed to `techmemo.cc`.

### CLI commands

| Task | Command |
| --- | --- |
| Show the queue | `make comments-pending` |
| Show the last 50 comments | `make comments-list` |
| Approve | `make comments-approve ID=1` |
| Hide an approved comment | `make comments-hide ID=1` |
| Delete for good | `make comments-delete ID=1` |

- Several at once: `ID=1,2,3`
- These commands change **production**. Add `LOCAL=1` to use the local database.
- An approved comment shows on the next page load. No deploy needed.
- Deleting cannot be undone. Use `comments-hide` if unsure.
- Not logged in? Run `npx wrangler login`.

You can also run SQL in the Cloudflare dashboard: Storage & databases → D1 → `weekly-views` → Console.

## How it works

| Part | File |
| --- | --- |
| Comments UI | `src/components/Comments.astro` |
| Comments API (`GET`, `POST /api/comments/issue-N`) | `functions/api/comments/[slug].ts` |
| Reactions UI (Like / Dislike) | `src/components/Reactions.astro` |
| Reactions API (`GET`, `POST /api/reactions/issue-N`) | `functions/api/reactions/[slug].ts` |
| Local Admin (`127.0.0.1:4322`) | `scripts/admin.mjs` |
| Edge Admin Worker (`admin.techmemo.cc`) | `workers/admin/` |
| Tables | `migrations/0002_create_comments.sql`, `migrations/0003_create_post_reactions.sql` |

Spam protection:

- Cloudflare Turnstile, checked on the server.
- A hidden field that only bots fill in.
- At most 3 comments per IP address in 10 minutes.
- Name up to 50 characters, comment up to 2000. Shown as plain text only.

The database stores a keyed hash of the IP address, not the address itself. For Like / Dislike reactions (`post_reactions`), each voter is identified by an HMAC-signed `HttpOnly` cookie (`weekly_vid`, scoped to `Path=/api/reactions`) hashed into `voter_hash`, while `ip_hash` enforces per-IP rate limits (at most 10 distinct voters per IP per issue, 25 across all issues per 10 minutes).

## Setup

Production is set up once:

| Item | Where | How |
| --- | --- | --- |
| Turnstile widget for `techmemo.cc` | Cloudflare dashboard → Turnstile | Managed mode |
| Site key (public) | GitHub Actions variable | `gh variable set TURNSTILE_SITE_KEY` |
| Secret key | Cloudflare Pages secret | `npx wrangler pages secret put TURNSTILE_SECRET_KEY --project-name=weekly` |
| Table | D1 | `make comments-migrate` |

- The deploy workflow does not run migrations. Run `make comments-migrate` before deploying a new one.
- Without the site key at build time, the comment section is not rendered. For `make deploy`, export `PUBLIC_TURNSTILE_SITE_KEY` first, or the deploy removes the section.
- A new secret takes effect on the next deploy.

## Edge Admin Worker (`admin.techmemo.cc`)

`workers/admin/` is a standalone Cloudflare Worker bound to the same `weekly-views` D1 database, isolated from the public Pages site (`workers_dev: false`, `preview_urls: false`) and protected by **Cloudflare Zero Trust (Access + WARP / Gateway)** plus in-Worker RS256 verification of `Cf-Access-Jwt-Assertion`.

### 1. Create the Cloudflare Access + Gateway policy

1. Open **Cloudflare One (Zero Trust)** → **Access** → **Applications** → **Add an application** → **Self-hosted**.
2. Set **Application domain** to `admin.techmemo.cc` (leave path empty so the entire hostname is protected).
3. Add an **Allow** policy (or attach your existing reusable allow policy):
   - **Include**: `Emails` → your admin email address.
   - *(Optional)* **Require**: `WARP` or `Gateway` if your admin devices are enrolled in the Cloudflare One / WARP client.
4. Save the application and copy its **Application Audience (AUD) Tag** from the Overview tab. Note your Zero Trust **Team domain** (`<your-team>.cloudflareaccess.com`, found under **Settings** → **Custom Pages**).

### 2. Deploy the Worker and set Access secrets

```sh
make admin-worker-deploy
npx wrangler secret put CF_ACCESS_TEAM_DOMAIN -c workers/admin/wrangler.jsonc
npx wrangler secret put CF_ACCESS_AUD -c workers/admin/wrangler.jsonc
```

- `CF_ACCESS_TEAM_DOMAIN` accepts `<your-team>` or `https://<your-team>.cloudflareaccess.com`.
- Until both secrets are set, the Worker fails closed (`503` / `403`).
- `custom_domain: true` in `workers/admin/wrangler.jsonc` automatically provisions the `admin.techmemo.cc` DNS record and TLS certificate on the `techmemo.cc` zone.

### 3. Local Worker development

```sh
make comments-migrate LOCAL=1
make admin-worker-dev
```

Opens at <http://127.0.0.1:8789> against local D1 (`DEV_BYPASS_ACCESS=1` only works on `localhost` / `127.0.0.1`).

## Local development

```sh
echo 'TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA' > .dev.vars  # Cloudflare test secret
make comments-migrate LOCAL=1
npm run build && make dev
```

Open <http://localhost:4321/issues/issue-423>. Local dev uses Cloudflare's test site key.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| No comment section on the site | `TURNSTILE_SITE_KEY` variable, then deploy again |
| "Không tải được bình luận" | Table exists (`make comments-migrate`) |
| Sending always fails with a verification error | Secret key matches the widget |
| Sending fails with "Không gửi được" | `npx wrangler pages deployment tail --project-name=weekly` |
