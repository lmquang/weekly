.PHONY: install build deploy all clean deploy-if-configured admin admin-worker-dev admin-worker-deploy comments-pending comments-list comments-approve comments-hide comments-delete comments-migrate

# Install dependencies
install:
	npm install

validate:
	python3 scripts/check_translation.py

fix:
	python3 scripts/fix_translation.py --fix

# Build the project (output will be in ./dist)
build: validate
	npm run build

# Deploy to Cloudflare Pages
# Note: Ensure you are logged in via 'npx wrangler login'
deploy: build
	rm -rf .wrangler/deploy
	npx wrangler pages deploy dist --project-name weekly
	
dev:
	@mkdir -p dist
	@wrangler pages dev --port 8788 & \
	WRANGLER_PID=$$!; \
	trap 'kill $$WRANGLER_PID 2>/dev/null || true' EXIT INT TERM; \
	npm run dev

# Clean build artifacts
clean:
	rm -rf dist .wrangler/deploy

# Local-only web dashboard for moderating comments and managing views (never deployed).
admin:
	@LOCAL="$(LOCAL)" PORT="$(PORT)" node scripts/admin.mjs

# Isolated Cloudflare Worker admin dashboard (admin.techmemo.cc, behind Cloudflare Access + WARP/Gateway).
admin-worker-dev:
	npx wrangler dev -c workers/admin/wrangler.jsonc --persist-to .wrangler/state --port 8789 --var DEV_BYPASS_ACCESS:1

admin-worker-deploy:
	npx wrangler deploy -c workers/admin/wrangler.jsonc

# Comment moderation (see COMMENTS.md). Targets production; add LOCAL=1 for the local database.
D1_TARGET = $(if $(LOCAL),--local,--remote)
D1 = npx wrangler d1 execute weekly-views $(D1_TARGET) --command
COMMENT_COLUMNS = id, slug, status, name, body, created_at
# ID goes into SQL and the shell, so accept only digits and commas.
CHECK_ID = @case '$(ID)' in ''|*[!0-9,]*) echo 'Usage: make $@ ID=1 (or ID=1,2,3)'; exit 1;; esac

comments-pending:
	@$(D1) "SELECT $(COMMENT_COLUMNS) FROM comments WHERE status = 'pending' ORDER BY id"

comments-list:
	@$(D1) "SELECT $(COMMENT_COLUMNS) FROM comments ORDER BY id DESC LIMIT 50"

comments-approve:
	$(CHECK_ID)
	@$(D1) "UPDATE comments SET status = 'approved' WHERE id IN ($(ID)) RETURNING id, status"

comments-hide:
	$(CHECK_ID)
	@$(D1) "UPDATE comments SET status = 'pending' WHERE id IN ($(ID)) RETURNING id, status"

comments-delete:
	$(CHECK_ID)
	@$(D1) "DELETE FROM comments WHERE id IN ($(ID)) RETURNING id"

comments-migrate:
	npx wrangler d1 migrations apply weekly-views $(D1_TARGET)
