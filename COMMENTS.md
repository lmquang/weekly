# Comments

Readers can comment on an issue without an account. A comment stays hidden until you approve it.

## Daily use

There are no notifications, so check the queue from time to time.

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
| UI | `src/components/Comments.astro` |
| API (`GET`, `POST /api/comments/issue-N`) | `functions/api/comments/[slug].ts` |
| Table | `migrations/0002_create_comments.sql` |

Spam protection:

- Cloudflare Turnstile, checked on the server.
- A hidden field that only bots fill in.
- At most 3 comments per IP address in 10 minutes.
- Name up to 50 characters, comment up to 2000. Shown as plain text only.

The database stores a keyed hash of the IP address, not the address itself.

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
