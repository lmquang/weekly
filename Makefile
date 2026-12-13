.PHONY: install build deploy all clean deploy-if-configured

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
