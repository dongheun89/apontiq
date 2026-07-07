# Repository Guidelines

## Project Structure & Module Organization

Apontiq is a small Node.js ESM app with no build step. Source lives in `src/`: `server.js` wires routes and startup, while helpers are split by concern (`config.js`, `store.js`, `auth.js`, `http.js`, `review-format.js`, `render-review.js`, `pr-comment.js`, `llm.js`, and `views.js`). `examples/` contains sample structured reviews, an AI prompt, and a legacy HTML review. `docs/` contains product, feature, ADR, and infra notes. `data/db.json` is runtime state; avoid treating it as source. `README.md` is the main user-facing reference.

## Build, Test, and Development Commands

- `npm install`: install dependencies from `package-lock.json`.
- `npm start`: run `node --env-file-if-exists=.env src/server.js`.
- `npm test`: run the automated test suite with `node --test`.
- `PORT=4000 ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=change-me npm start`: start locally with explicit first-boot admin credentials.
- `node src/server.js`: fallback if your Node version does not support `--env-file-if-exists`.

There is no build command; the server runs directly from `src/`.

## Coding Style & Naming Conventions

Use modern JavaScript modules (`import`/`export`) and keep dependencies minimal. Follow the existing two-space indentation, semicolon-terminated statements, double-quoted strings, and small focused helper functions. Prefer descriptive camelCase for functions and variables (`parseReviewSource`, `sendJson`) and lowercase hyphenated filenames for modules. Keep comments short and useful, especially around security, routing, or async job behavior.

## Testing Guidelines

Tests live in `test/` and use Node's built-in `node:test` runner. Prefer focused unit tests for pure modules (`review-format.js`, `pr-comment.js`) and integration tests that run `src/server.js` with a temporary `DATA_FILE` for route behavior. Use fixtures based on `examples/sample-review.md` and `examples/sample-review.json` when validating structured review parsing. Run `npm test` before finishing changes that touch parsing, routing, permissions, persistence, or review rendering.

## Documentation Guidelines

Every change must include a `README.md` update so the main project reference stays current. If the change affects admin/user-facing behavior inside the app, also update the embedded platform documentation in `src/views.js` (`docsPage`). Keep docs close to the behavior being changed and include concrete examples such as routes, commands, or review format snippets.

When adding deeper repository documentation, use the existing `docs/` tree with clear ownership:

- `docs/product/`: roadmap, next actions, and product direction.
- `docs/adr/`: architecture decision records for important technical choices.
- `docs/features/`: feature specs, flows, and product decisions.
- `docs/infra/`: deployment, hosting, secrets, backups, and operations notes.

Use short, dated filenames for ADRs, for example `docs/adr/2026-07-04-json-store.md`.

## Commit & Pull Request Guidelines

Git history is not available in this checkout, so no repository-specific commit convention can be inferred. Use concise imperative commit messages, for example `Add structured review validation tests` or `Fix viewer assignment check`. Pull requests should include a brief summary, manual verification steps, linked issue when applicable, and screenshots for visible UI changes.

## Security & Configuration Tips

Do not commit `.env`, secrets, real viewer data, or production `data/db.json` contents. Set a stable `SESSION_SECRET` outside local experiments. Keep `LLM_API_KEY` server-side only, and review changes touching CSRF, session cookies, password hashing, iframe sandboxing, or HTML sanitization carefully.
