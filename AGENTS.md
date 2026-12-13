# Repository Guidelines

## Project Structure & Module Organization

This repository publishes Vietnamese translations of Ruanyifeng’s weekly technology newsletter at `techmemo.cc`.

- `docs/`: upstream source articles and reference lists.
- `docs-vi/`: Vietnamese articles named `issue-<number>.md`; loaded by `src/content.config.ts`.
- `src/pages/`: Astro routes, including issue pages, search index, RSS, and sitemap.
- `src/components/`, `src/layouts/`, `src/lib/`, `src/styles/`: shared UI, page shell, issue helpers, and CSS.
- `public/`: static assets and hosting headers; `dist/`: generated build output.
- `scripts/`: Python content checks and date maintenance. `.github/workflows/` handles localization and deployment.

## Build, Test, and Development Commands

Use Node.js 22.12.0 or newer, npm, and Python 3. Run commands from repository root.

- `npm ci`: install dependencies from `package-lock.json`.
- `npm run dev`: start local development at `localhost:4321`.
- `make validate`: check translations for image parity, untranslated Chinese text, frontmatter, and Markdown problems.
- `make build`: validate translations, then build site into `dist/`.
- `npm run build`: build site directly, without Python translation validation.
- `npm run preview`: preview generated site locally.

## Coding Style & Naming Conventions

Use strict TypeScript configuration, ES module imports, and Astro components. Follow surrounding indentation: existing files mix tabs and spaces; avoid unrelated reformatting. Python validation code uses tabs and snake_case names. Use PascalCase component filenames such as `IssueSearch.astro`. No formatter or linter is configured.

For translations, preserve source links and image targets. Include YAML frontmatter with `date` and exactly ten `tags`, following existing issues.

## Testing Guidelines

No dedicated test framework, test naming convention, or coverage threshold is configured. Run `make validate` and `npm run build` before submitting. For UI changes, preview affected pages and check search, issue navigation, and mobile layout. Report commands run and any failures in the pull request.

## Commit & Pull Request Guidelines

History uses `localize issues 423` for localization and scoped subjects such as `docs(vi): polish issue 420 article` or `ci(localize): use writing model for translations`. Follow these patterns with concise, specific subjects.

Keep pull requests focused. Describe changed behavior or issue numbers, link relevant issues, list validation results, and include screenshots for visible UI changes.

## Deployment & Configuration

Cloudflare credentials belong in GitHub secrets. Deployment workflow runs on qualifying pushes to `master`. Obtain explicit approval for a specific production deployment before triggering that workflow or running `make deploy`.
