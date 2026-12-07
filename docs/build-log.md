# Build log

## 2026-12-06: v1 build

**Stack as built:** React 19.3 + TypeScript 6 + Vite 7.3, React Router 7, TanStack Query 5, Motion 15, Radix Dialog/Tooltip. Django 5.2.9 + DRF 3.16.1, psycopg 3.2, Postgres 17 (Docker on 127.0.0.1:5436).

### Decisions made while building
- **Handover is named after the outgoing shift** (shift_def + date). The trail labels each step by the shift that received it (MON NIGHT 1×, TUE DAY 2×, TUE NIGHT 3×).
- **Carried count:**
  - For an unsigned handover, it counts sealed handovers in a row up to the latest one.
  - For a signed handover, it counts up to and including that handover. So after Daniel signs, Bed 12 reads STUCK 4×, which is the true count.
- **Bed order is urgency:** severity, then longest-carried action, then bed number. Bed 12 (STUCK) is listed before Bed 04.
- **20 occupied beds**, as the brief says: 6 featured patients plus 14 short stable records. Beds 3, 9, 17 and 23 are empty.
- **Example sign-up** makes you the ward manager and acts as Daniel Okafor through "View as". It is shown in a top-bar badge and is demo only.
- **Purge flag** (`SET LOCAL shiftrelay.purge`): the ward delete turns it back off right after the delete. A caller wrapping it in a larger transaction therefore can't leave triggers disabled. A test caught this.
- **Local recording clock** (`SHIFTRELAY_DEMO_CLOCK`, refused in production): used only to film the 07:00 handover on a Wednesday, so the video's Mon → Tue → Wed story lines up with the app.
- Seed text uses relative weekday names (`{d2}`), so "since Monday" is only said when it was Monday.

### Bugs found by the tests and fixed
- The Vite **preview** proxy shorthand rewrites `Host`, so Django's CSRF origin check rejected sign-in and sign-up on the production build. It now uses `changeOrigin: false`, as the dev proxy already did.
- axe found two issues, now fixed:
  - Empty-bed numbers had too little contrast; they now use `text-3`, 6.6:1.
  - The scrollable patient pane wasn't keyboard-focusable; it is now a focusable region.
- Writes now run inside savepoints, so a refused statement doesn't break the surrounding transaction.

### Commands and results
- `ruff check server api`: clean. `eslint web/src e2e scripts`: clean. `tsc` for web, e2e and video: clean.
- `vitest`: **45 passed** (4 files).
- `pytest` (real Postgres 17): **45 passed**. Covers unit tests, raw-SQL attacks on every trigger, the two-thread acknowledge race (exactly one wins), 200 Hypothesis histories (SQL = Python reference, including midnight shifts and the UK clock change), cross-ward 404s on 14 endpoints, and purge.
- `playwright` (Chromium + WebKit locally, 2 workers): **14 passed**, axe clean on every page. Firefox runs in CI only.
- Bugs the e2e run caught and that are now fixed:
  - On phones, the patient pane covered the Beds tab and swallowed taps.
  - The top bar overflowed by 125 px at 375 px wide.

### This PC
- pip needs `--use-feature=truststore` because of TLS interception.
- `postgres:17-alpine` failed with `exec format error`, so we use `postgres:17`.
- The machine was heavily loaded during the build, with seeds taking 5–60 s each. Integration tests are slow locally for that reason, not because of the code.

## 2026-12-07: redesign as a car assembly plant

The owner found the hospital ward hard to relate to and too small a use case. The product is now **shift handover for car assembly lines**: Northgate Motors, Plant 2, Final assembly Line 3 (fictional). The look uses the owner's brand palette (Color Hunt `1a1a1d / 3b1c32 / 6a1e55 / a64d79`). The mock-ups in `docs/design/redesign-auto/` were approved before the rebuild.

### What changed
- **Domain rename across the model, API and UI:**
  - ward → line;
  - bed → station (zone T/C/F, code `C-14`);
  - patient stay → issue (kind: fault, quality hold, parts or safety);
  - severity unstable/watcher/stable → **Stop/Warn/Note** (andon);
  - roles → plant manager, shift lead, operator;
  - observation kinds → torque, stops per hour, cycle time.
  
  Migrations were regenerated from scratch (nothing is deployed yet).
- **Read-back is now required for Stop and Warn**, not only the most severe state. Plants hand over fewer, more serious items, so each one gets said back. The deferred trigger, the service and the tests were all changed.
- Entries snapshot the **station code**, so seals, messages and the trigger say "C-14".
- **Seed:**
  - 3 shifts (06:00–14:30, 14:00–22:30, 22:00–06:30);
  - 20 sealed handovers over 7 days, plus this morning's handover from Hannah to Daniel;
  - C-14's re-calibration is **Stuck 4×** from real history;
  - torque readings fall under 118 Nm for 2 shifts;
  - 5 open issues and 5 closed ones for Trends.
- **UI rebuilt to match the mocks:** a shift bar, a line map with a moving conveyor and pulsing Stop stations, issue cards, station detail with the reading chart and limit, a read-back checklist, and a stamped seal plate. Top navigation replaced the side rail. The 24-hour shift band was removed to keep the console simple.
- **Sign-in:** a real assembly-line photo by Lenny Kuhne (Unsplash License), credited on the page and in the README. The hospital photo and mock-ups are archived in `docs/archive/`.
- Barlow Condensed was added as the display font.

### Results
- `pytest` (real Postgres 17, fresh DB): **45 passed**.
- `vitest`: **53 passed**. `format.test.ts` was added; the shift-band tests went with the band.
- `eslint`, `tsc` (web + e2e) and `ruff`: clean.
- `playwright` (Chromium + WebKit): **14 passed**, axe clean. On this loaded PC the two full shift-change tests need up to 4 minutes in WebKit, so the handover spec has a 5-minute timeout. Page-level `overflow-x: clip` guards against a WebKit-only 11 px overflow seen at load on phones.
- Video: recaptured at the recording clock (handover 06:04, sealed 06:05), rendered with Remotion at 1920×1080 60 fps, 69.8 s, 4,188 frames, no audio. The cover was exported at 1× and 2×.
- Bugs found while checking:
  - The top bar wrapped at 1600 px.
  - The add-action form stacked.
  - axe flagged "link-in-text-block" on the sign-in note. Inline links are now underlined.

## 2026-12-07: shipped

- **Public repo:** https://github.com/danial-001/shiftrelay
- **Live site:** https://shiftrelay-danialwajahat.vercel.app (also https://shiftrelay-two.vercel.app). Vercel project `shiftrelay`, region sin1, deployed from a git-free copy (`scripts/deploy-copy.mjs --prod`).
- **Database:**
  - Neon was added with `vercel integration add neon --meta region=sin1 --name shiftrelay-db`.
  - Migrations ran from this PC against `DATABASE_URL_UNPOOLED`, and the triggers are in place.
  - The shared demo was seeded through `POST /api/admin/reset`.
- **Environment:** `DJANGO_SECRET_KEY`, `RESET_SECRET` and `DEMO_PASSWORD` are stored as sensitive values. `ALLOWED_HOSTS=.vercel.app`, and `CSRF_TRUSTED_ORIGINS` lists the two production hosts. Secrets are kept only in Vercel and a local scratch file.
- **Bugs found while deploying, now fixed:**
  - The first deploy failed with `No module named 'django'`. Because `pyproject.toml` exists (it only held tool settings), Vercel's Python builder reads dependencies from it rather than from `requirements.txt`. The dependencies are now declared in `[project]` too.
  - `deploy-copy.mjs` now skips `.env*` and no longer crashes when Windows won't delete the temp folder.
- **Hosted smoke test** (`BASE_URL=… npx playwright test e2e/smoke.spec.ts --project=chromium`): **passed in 20 s**. It covers health, security headers, sign-up with the example, read-backs, acknowledge, the refused edit of a sealed entry, and deleting the line.
