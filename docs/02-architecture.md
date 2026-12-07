# ShiftRelay — Architecture

Status: proposed · 2026-12-06 · stack fixed by the roadmap: **React + TypeScript + Vite**, **Django + Django REST Framework**, **PostgreSQL**.

## 1. The picture

```
 Browser (React SPA, Vite build)
   │  same origin: https://shiftrelay-danialwajahat.vercel.app
   │
   ├── /            static files from Vercel's CDN (index.html, JS, CSS, fonts)
   └── /api/*  ──►  Vercel Python Function (Django 5.2 + DRF, WSGI)   region sin1
                       │  psycopg 3, pooled connection, CONN_MAX_AGE=0
                       ▼
                    Neon PostgreSQL 17/18 (Singapore)
                       ├── tables + constraints
                       ├── triggers: seal handovers, append-only updates
                       └── SQL: carried-count query, hash chain
```

One Vercel project serves both the SPA and the API, so the browser only ever talks to **one origin**: no CORS, cookies are first-party, and CSRF works the standard Django way.

## 2. Where the Django API runs (decision)

| Option | Works with Vercel? | Cold start | Cost | Verdict |
|---|---|---|---|---|
| **Vercel Python Functions** (Django WSGI in `api/index.py`) | Same project, same domain, same region as Neon | ~1–2 s on first hit, then warm (Fluid compute) | Free tier | **Chosen** |
| Render web service (Docker) | Separate domain → CORS + cross-site cookies, or a Vercel rewrite proxy | Free tier sleeps after 15 min (30–50 s wake) | Free / $7 | Fallback |
| Railway / Fly.io | Same as Render | Always on | Paid | Not needed |

**Why Vercel Functions:** one deploy, one URL, first-party session cookies, the function sits in `sin1` next to Neon (≈2 ms to the database instead of a cross-region hop). Django runs fine as a WSGI function; we keep it stateless (no local files, DB-backed sessions, no background threads).

**Rules this forces on the code:**
- Migrations never run at cold start. They run in CI / the deploy script (`python manage.py migrate` against Neon's direct URL) before the new build is promoted.
- `CONN_MAX_AGE = 0` and Neon's **pooled** URL (`-pooler` host) for requests; the **direct** URL only for migrations (triggers need it).
- Static files of Django are not used (no Django admin in production; the SPA is the only UI).
- Function bundle < 250 MB: Django + DRF + psycopg[binary] ≈ 40 MB.

**Fallback, written down now:** if Vercel's Python runtime blocks us (bundle size, a missing system library), the same `server/` folder runs on Render from its `Dockerfile`, and `vercel.json` rewrites `/api/:path*` to the Render URL so the browser still sees one origin. Nothing in the frontend changes.

## 3. Repository layout

```
shiftrelay/
├── web/                     React 19 + TypeScript + Vite 7
│   ├── src/app/             routes (React Router 7), layout, auth guard
│   ├── src/features/        console/, handover/, history/, insights/, settings/, auth/
│   ├── src/ui/              Button, Card, Badge, Sheet, Dialog, Timeline… (Radix primitives)
│   ├── src/lib/api.ts       typed fetch client (CSRF header, error mapping)
│   └── src/styles/          tokens.css generated from docs/brand/tokens.json
├── server/                  Django 5.2 project
│   ├── config/              settings (env-driven), urls, wsgi
│   ├── relay/               the app: models, serializers, views, services, sql/
│   │   ├── migrations/      includes RunSQL for triggers and the hash function
│   │   ├── services/        handover.py (compose, submit, acknowledge), carried.py, chain.py
│   │   └── seed/            alder_finch.py (example week)
│   └── tests/               pytest-django: unit + integration on real Postgres
├── api/index.py             Vercel entry: exposes Django's WSGI app as `app`
├── e2e/                     Playwright + @axe-core/playwright
├── docs/                    product, architecture, design, ADRs, brand, launch
├── docker-compose.yml       postgres:17 on 127.0.0.1:5436
├── requirements.txt         pinned Python deps for the function
└── vercel.json              build web/, route /api/* to api/index.py, region sin1
```

## 4. Data model

```
workspace (line) ─┬─ member (user, role: manager | shift_lead | operator)
                  ├─ shift_def (Day 07:00–19:30, Night 19:00–07:30, overlap)
                  ├─ station (number, zone T/C/F, name; code C-14) ── issue (title, kind, ticket ref, raised_at, closed_at)
                  │                          ├─ bed_state_log   (severity, summary changes; append-only)
                  │                          ├─ action ── action_update (append-only)
                  │                          ├─ contingency ("if" → "then")
                  │                          └─ observation (torque, stops, cycle time, at)
                  └─ handover ── handover_entry (one per open issue: snapshot, with station code)
                                   ├─ entry_action (snapshot of each open action)
                                   ├─ readback (receiver's text, required for Stop and Warn)
                                   └─ correction (append-only, after sealing)
```

| Table | Key columns | Rules |
|---|---|---|
| `workspace` | name, timezone, bed_count | demo limits |
| `member` | workspace, user, role, display_name | unique (workspace, user) |
| `shift_def` | name, starts_at, ends_at, position | crosses midnight when ends_at < starts_at |
| `station` / `issue` | number, zone, name / title, kind, ticket ref, detail, safety note, raised_at, closed_at | one open issue per station (partial unique index) |
| `action` | stay, text, owner, due_at, status (open/done), opened_at | every change also writes `action_update` (append-only trigger) |
| `contingency` | stay, if_text, then_text | |
| `observation` | issue, kind (torque/stops/cycle), value, at | feeds the reading chart, with a limit per kind |
| `handover` | workspace, shift_def, shift_date, from_member, status (draft/submitted/acknowledged), submitted_at, acknowledged_by, acknowledged_at, content_hash, prev_hash | unique (workspace, shift_def, shift_date); **sealed** when acknowledged |
| `handover_entry` | handover, stay, severity, summary, position | snapshot; sealed with its handover |
| `entry_action` | entry, action, text, owner, due_at, status_at_handover | snapshot; drives "carried N×" |
| `readback` | entry, author, text, at | required for every Stop and Warn entry before acknowledge (ADR 006) |
| `correction` | entry, author, at, text | append-only; only on sealed entries |

Snapshots, not references: an entry copies severity, summary and actions **as they were**, so later edits never change what the incoming lead read.

## 5. Key flows

**Submit** (`POST /api/handovers/{id}/submit`): shift lead only; status draft → submitted; entries are validated (every open issue present, every open action has an owner and due time).

**Acknowledge** (`POST /api/handovers/{id}/acknowledge`, body: `opened_entry_ids`): one transaction —
1. `SELECT … FOR UPDATE` the handover row; must be `submitted`; caller must be a shift lead or manager and not the author.
2. Every entry must be in `opened_entry_ids`, and every **Stop** and **Warn** entry needs a read-back of 20+ characters (ADR 006).
3. Build canonical JSON of the handover + entries → `content_hash = sha256(prev_hash || canonical_json)`.
4. Set `status='acknowledged'`, `acknowledged_by`, `acknowledged_at`, `content_hash`, `prev_hash`. From here the trigger refuses changes (ADR 002).

**Carried N×** (ADR 003): computed in SQL over acknowledged handovers, ordered by shift start time, per action: the length of the current run of consecutive handovers where the action appears with `status_at_handover = 'open'`. 3+ = **Stuck**.

**Corrections**: `POST /api/entries/{id}/corrections` → insert only. The briefing renders the original entry with its corrections below it.

**Verify chain** (`GET /api/handovers/verify`): recomputes every hash in order and returns `ok` or the first handover whose hash doesn't match.

## 6. API (REST, JSON, all under `/api`)

| Method & path | Who | Purpose |
|---|---|---|
| `POST auth/signup` · `auth/login` · `auth/logout` · `GET auth/me` | public / user | Session auth; sign-up can load the example |
| `GET line` · `PATCH issues/{id}` · `POST issues/{id}/actions` · `PATCH actions/{id}` · `POST issues/{id}/observations` | member | Open issues; every change writes a log row |
| `GET handovers?shift_date=` · `POST handovers` (start draft) | lead | List / start |
| `GET/PATCH handovers/{id}` | lead (draft only) | Compose |
| `POST handovers/{id}/submit` · `/acknowledge` | lead | State changes |
| `GET handovers/{id}/console` | member | Console payload (stations by andon state, carried counts and trail, readings, corrections) |
| `PUT entries/{id}/readback` | incoming shift lead | Save read-back text |
| `POST entries/{id}/corrections` | member | Append a correction |
| `GET handovers/verify` | manager | Hash chain check |
| `GET insights` | manager | Most carried, time to resolve, late acks |
| `GET/POST team` · `POST team/invites` · `POST join/{token}` | manager | Team |
| `POST admin/reset` (header `X-Reset-Secret`) | ops | Re-seed the hosted demo (in-region) |
| `GET health` | public | Status, version, DB reachable |

Errors use one shape: `{"error": {"code": "handover_sealed", "message": "This handover was acknowledged at 07:04 and can't be changed. Add a correction instead."}}`. A Postgres trigger error (SQLSTATE `P0001`, message starting `sealed:`) is mapped to that same response, so even a code path we forgot returns a clear message.

## 7. Security

- Sessions in the database, cookie `HttpOnly; Secure; SameSite=Lax`; CSRF token cookie read by the SPA and sent as `X-CSRFToken`.
- Argon2id hashing (`django[argon2]`), login throttle 5 / 15 min per email+IP (DRF throttling backed by the DB cache table).
- Every query is scoped by the caller's workspace (a `WorkspaceScopedViewSet` base class + an integration test that tries cross-workspace IDs).
- Security headers from Vercel config: CSP (self only, Google-free: fonts are self-hosted), HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`.
- Secrets only in Vercel env (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `DJANGO_SECRET_KEY`, `RESET_SECRET`) and the scratchpad's `prod-secrets.json`.

## 8. Frontend

- React 19, TypeScript strict, Vite 7, React Router 7, TanStack Query for server state, Radix UI primitives, lucide-react icons, **Motion** for animated cards and the seal moment.
- No marketing site: `/` is **sign-in**, with the problem stated over a credited assembly-line photo (see 03-design.md).
- Dark line-console theme from `tokens.json` (the owner's Color Hunt brand palette plus added text tints and andon colours); charts are hand-written SVG.
- Keyboard: J/K move between stations, R marks read, ⌘↵ acknowledges, ⌘K opens search.
- Fonts self-hosted (Inter, JetBrains Mono) via `@fontsource-variable`.
- Every route works with keyboard only; Motion respects `prefers-reduced-motion`.

## 9. Testing

| Layer | Tool | What it proves |
|---|---|---|
| Unit (Python) | pytest | Canonical JSON + hash, carried-count rules on in-memory histories (incl. midnight shifts), permission rules |
| Integration | pytest-django on **real Postgres** (docker-compose, and a service container in CI) | Triggers refuse `UPDATE`/`DELETE` on sealed rows even with raw SQL; corrections allowed; concurrent acknowledge → exactly one wins; carried-count SQL equals the Python reference; cross-workspace access is refused |
| Unit (web) | Vitest + Testing Library | Briefing grouping and sort, carried badge thresholds, tokens.css ↔ tokens.json sync and contrast |
| E2E | Playwright (Chromium + WebKit locally, + Firefox in CI) with axe | Sign up with the example plant → read every station → read-backs → acknowledge → correction → verify chain → hand over the next shift; acknowledge blocked without read-back; axe on every page |
| Hosted smoke | Playwright against the live URL | Sign-up, handover, acknowledge, sealed edit refused, cleanup |

CI: GitHub Actions — lint (ruff, eslint), typecheck (mypy-lite via django-stubs optional, tsc), pytest with Postgres service, Vitest, Playwright.

## 10. Deploy

1. `vercel integration add neon --meta region=sin1 --name shiftrelay-db` (pooled + unpooled URLs land in env).
2. `python manage.py migrate` against `DATABASE_URL_UNPOOLED`.
3. Deploy from a git-free copy in the scratchpad (known Vercel team-author quirk).
4. Seed the demo through `POST /api/admin/reset` (in-region), never from this PC.
5. Hosted smoke test.
