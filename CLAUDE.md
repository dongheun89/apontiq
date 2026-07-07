# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Apontiq is a self-hosted viewer for shareable code reviews with per-viewer access control. It is a **no-build Node.js ESM app** with no web framework and minimal dependencies. The product language is **Portuguese** — comments, UI strings, and validation messages are all pt-BR (see `src/i18n.js` for the pt-BR/en split).

`AGENTS.md` holds the contribution conventions (coding style, testing, docs discipline); this file focuses on architecture and the things that require reading several files to understand. Both apply.

## Commands

- `npm start` — runs `node --env-file-if-exists=.env src/server.js` on port 4000. No build step; the server runs directly from `src/`.
- `npm test` — runs the whole suite via the Node built-in runner (`node --test`, files in `test/*.test.js`).
- Single file: `node --test test/review-format.test.js`. Single test by name: `node --test --test-name-pattern="<regex>"`.
- Postgres helpers: `npm run db:postgres:smoke` (validate `DATABASE_URL` + schema), `npm run db:postgres:migrate-json ./data/db.json` (migrate JSON store into Postgres), `npm run wasmer:postgres:check-env`, `npm run wasmer:postgres:manifest`.

Operational gotchas:
- The app does **not** load `.env` on its own — `config.js` reads `process.env`, and the `--env-file-if-exists` flag (Node ≥20.6) is what applies `.env`. Running bare `node src/server.js` skips it.
- The admin is seeded **only on first boot** (`seedAdmin`, when no admin exists). Changing `ADMIN_EMAIL`/`ADMIN_PASSWORD` later has no effect until you delete the store (`data/db.json`) and reboot. If `ADMIN_PASSWORD` is empty, a random password is generated and printed once to the console.
- **On this machine**, bare `node`/`npm` in the automated shell fail with `_load_nvm: command not found` (broken nvm lazy-load stub). Use the absolute paths `/opt/homebrew/bin/node` and `/opt/homebrew/bin/npm` in tool calls. The user's own terminal is unaffected.

## Architecture: ports & adapters

The whole app is wired around a single **ports object**. Understanding this is the key to working here.

1. `server.js` boots by awaiting `createApplicationRuntime()` (`infrastructure/application-runtime.js`), which picks an adapter from `config.storeDriver` and returns `{ ports, seeded, close }`.
2. `ports` (referred to as `appPorts`) is a plain object with namespaced async methods: `reviews`, `viewers`, `assignments`, `findingStatus`, `findingComments`, `magicLinks`, `settings`, `auth`, `ai`, `email`, `i18n`, `storage`. **Two adapters implement this exact same shape:**
   - `infrastructure/json-application-ports.js` → delegates to `store.js` (JSON file, atomic tmp+rename write).
   - `infrastructure/postgres-application-ports.js` → runs SQL against a `pg` pool; schema in `infrastructure/postgres-schema.js`.
3. **Two HTTP surfaces, both thin:** `server.js` (server-rendered HTML, `application/x-www-form-urlencoded`) and `api-json.js` (JSON `/api/*`). Neither touches the store directly — they parse the request, enforce CSRF/auth, call a use-case with `{ ...args, ports: appPorts }`, and render/serialize the result.
4. `application/*-use-cases.js` hold app logic **and authorization**. They receive `ports` and return **plain result objects**, never HTTP responses. The conventions the HTTP layer maps on:
   - success: `{ ok: true, ... }`
   - failure with HTTP status: `{ ok: false, statusCode, error }` (e.g. `finding-status-use-cases.js` returns 403/404/400)
   - form-validation failure: `{ ok: false, reason: "validation_error" | "not_found", errors, ... }`
5. `domain/review-findings.js` holds **pure** functions (finding id slugging, severity sort, aggregates) shared by use-cases and rendering. No I/O belongs here.

**Consequences when extending:**
- Adding a persisted capability means implementing it in **both** adapters with an identical port signature — `json-application-ports.js` (+ a `store.js` function) and `postgres-application-ports.js` (+ `postgres-schema.js` if a new table/column is needed). Tests will otherwise pass on JSON and break on Postgres.
- Adding an endpoint means a route in `server.js` (HTML) and/or `api-json.js` (JSON), with the actual logic in a use-case so both surfaces can share it.
- SQLite is documented in `docs/infra/` but **not implemented** — only `json` and `postgres` drivers exist.

## The review contract

A review's `format` is either `"html"` (legacy: raw `bodyHtml` served inside a sandboxed `<iframe>`) or `"structured"` (validated `data` + original `source`, rendered by the app in-theme, still inside the iframe for defense in depth).

- **`review-format.js` is the single source of truth for the structured contract.** `parseReviewSource()` accepts JSON **or** Markdown+YAML-frontmatter and normalizes both into one shape, then validates. Any problem throws `ReviewValidationError` carrying an `errors` string[] (pt-BR messages) that the form/API surface back. Exported enums: `SEVERITIES` = critical|high|medium|low|info, `VERDICTS` = approve|comment|request_changes. Required: `title` + ≥1 finding, each with `severity`/`title`/`body`.
- `render-review.js` turns the normalized structure into themed HTML (severity badges, verdict, file:line, suggestion before/after diffs, search/severity filters). Prose runs through `marked` + `sanitize-html`.
- **Finding identity is derived, not stored.** `domain/review-findings.js` `findingId(finding, index)` produces a stable slug (`finding-<n>-<slug>`) based on the severity-sorted order. Per-finding status, status history, and comments key off this id and live **separate from `data`** (`findingStates` / `findingStatusHistory` / `findingComments`). Finding-status enum (`finding-status.js`): open|resolved|ignored|discussing.
- Markdown gotcha: a frontmatter `title:` containing `#` must be quoted, or YAML treats `#` as a comment — PR titles almost always contain `#`.
- Fixtures for the two encodings: `examples/sample-review.md`, `examples/sample-review.json`. The AI-targeting prompt is `examples/prompt-ia.md`.

## Security model (`auth.js`)

- Passwords: `scrypt` with per-user salt, compared with `timingSafeEqual`.
- Sessions: **stateless HMAC-SHA256-signed cookie** (`sid`); the signing secret lives in the store's `meta.secret` (seeded from `SESSION_SECRET` or generated). Set a stable `SESSION_SECRET` so sessions survive restarts.
- CSRF: **double-submit token** — a non-HttpOnly `csrf` cookie must match the `_csrf` form field or `x-csrf-token` header. `server.js` enforces this for **every** non-GET/HEAD/OPTIONS request before routing.
- Access control: **admin sees all reviews; a viewer sees only reviews assigned to them** — `assignments` is the access gate, checked in both HTTP surfaces. Magic links are single-use viewer-login tokens; the store keeps only the `sha256` hash, plus expiry/used/revoked state.

## AI formatting (optional, async)

`llm.js` calls an OpenAI-compatible endpoint (default NVIDIA NIM, a slow reasoning model) to **reshape** a messy pasted review into the structured contract — it must not invent findings. Because the model is slow, formatting is a **background job**: `POST /admin/ai/format` returns `{ jobId }` immediately and the client polls `GET /admin/ai/format/:jobId`. Jobs live in an in-memory Map (`createAiFormatJobManager` in `application/ai-format-use-cases.js`). `/admin/ai/validate` validates without the LLM. If `LLM_API_KEY` is unset, `ports.ai.enabled()` is false and the feature is hidden; everything else works unchanged. The key is server-side only.

## Docs discipline

Per `AGENTS.md`: every change should update `README.md`, and if in-app admin/viewer behavior changes, also update the embedded docs page (`docsPage` in `src/views.js`, which pulls enums live from `review-format.js`). Deeper docs live under `docs/` — `product/`, `adr/` (dated filenames like `docs/adr/2026-07-04-json-file-store.md`), `features/`, `infra/`. The full HTTP route table and data model are in `README.md`; JSON API contracts in `docs/infra/api-contracts.md`.
