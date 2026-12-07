# AGENTS.md — ShiftRelay

Shift handover for car assembly lines. Read `README.md`, then `docs/` (01-product, 02-architecture, 03-design, `adr/001–006`, `brand/tokens.json`). The approved screen mock-ups are in `docs/design/redesign-auto/` (open the `.html` files in a browser and match them). The old hospital-ward brief is archived in `docs/archive/`.

## Rules
- `/` is the sign-in page. Never add a landing or marketing site.
- All data is fictional (Northgate Motors, Plant 2, Line 3). Never use a real company's plant data or logos.
- Keep the UI simple and in plain words (hand over, read back, acknowledge, carried, stuck, correction, Stop/Warn/Note/Run).
- Colours only from `tokens.json` → `web/src/styles/tokens.css` (generated). The contrast test must stay green.
- Photos: freely licensed only (Unsplash), credited visibly on the page that uses them and in the README.
- Sealed handovers are enforced by Postgres triggers. Never weaken a trigger to make a test pass. Fixes are corrections (append-only).
- "Carried N×" is computed by SQL from sealed history. Never store or fake it, including in seed data.
- Keep `docs/build-log.md` updated with commands, results and decisions.
- Never post to social media. Deploy only when the owner says so.

## Commands
- `npm run db:up` — Postgres 17 on 127.0.0.1:5436
- `npm run dev` — Vite on :3291 proxying `/api` to Django on :8291 (`npm run dev:api`)
- `npm run lint` · `npm run typecheck` · `npm test` · `npm run test:py` · `npm run test:e2e`

## This PC
- Ports 3150 and 3270 can hold phantom servers; use the 3290s.
- Playwright Firefox crashes locally; run it only in CI. Use 2 local workers.
- Git needs `http.sslBackend schannel`; Node may need `--use-system-ca`.
- Vercel CLI deploys must run from a git-free copy (`scripts/deploy-copy.mjs`).
