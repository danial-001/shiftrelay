# Build ShiftRelay — complete brief for Codex

You are building **ShiftRelay** end to end in this folder (`D:\LinkedIn Projects\06-shiftrelay`). This prompt is self-contained: everything you need is here. The `docs/` folder has the same decisions in more depth (product, architecture, design, ADRs 001–006, `docs/brand/tokens.json`), and `docs/design/reference-screens/*.dc.html` are the approved screen mock-ups. Open those HTML files in a browser to see the exact look. They are plain HTML with inline styles; the `<script>` at the bottom of each holds the example data. **Copy the visual design from them faithfully.**

Work in small, verified steps. Keep a running log in `docs/build-log.md`: what you did, commands you ran, test results, and any decision you had to make. Do not post anything anywhere, and do not deploy without the owner's go-ahead (see §12).

---

## 1. What the product is

ShiftRelay is a **ward handover console** for hospital nurses who work in shifts. The outgoing nurse in charge hands over every patient: a severity word, a short summary, actions with an owner and a time, and "if this happens → do this" plans. The incoming nurse in charge opens every bed, writes a **read-back** for each unstable patient, and **acknowledges**. Then:

1. The handover is **sealed**: the database refuses any edit. Mistakes are fixed by appending a **correction**, never by rewriting.
2. Any action that was passed on unresolved through 3 or more handovers in a row shows as **STUCK 3×**. The count is computed from the sealed history, never typed.

It's based on how real teams hand over:
- **I-PASS**, the hospital handover method: Illness severity, Patient summary, Action list, Situation awareness and contingency, Synthesis by the receiver.
- **Industrial e-logbooks** (Yokogawa eLogBook, Honeywell): open items roll over to the next shift until they are closed.
- **On-call handover tools** (incident.io, PagerDuty): outgoing and incoming names, a shift window, acknowledgement.

**Example (seed) data:** Ward 7B Surgical, St. Aldric General Hospital. All of it is **fictional**. Show "Demo ward with fictional patients. Not a medical device." on the sign-in page and in the console's right panel. Never store real patient data.

**Hard rules from the owner:**
- **No marketing or landing site.** `/` is the **sign-in page**. Its left half tells the problem as an animated story; its right half is the form.
- **Plain words** in the UI: hand over, read back, acknowledge, carried, stuck, correction. Never "entity", "immutable" or "audit log".
- **International, realistic names** (listed in §9). No regional or desi examples.
- **Animated, interactive UI** using the Motion library, not only CSS.
- It must look like a **real operations console** (incident.io / Linear / Grafana density), dark and keyboard-first. It must not look like a light card template.

---

## 2. Stack (fixed)

| Layer | Choice |
|---|---|
| Frontend | **React 19 + TypeScript (strict) + Vite 7**, React Router 7, TanStack Query 5, Radix UI primitives (Dialog, Popover, Tooltip, Tabs), **motion** (Motion for React), lucide-react icons, `@fontsource-variable/inter` and `@fontsource-variable/jetbrains-mono` (self-hosted fonts, no Google Fonts at runtime). Plain CSS with CSS variables generated from tokens (no Tailwind needed; Tailwind v4 is fine if you prefer, but tokens must come from `tokens.json`). |
| API | **Python 3.12, Django 5.2, Django REST Framework 3.16**, psycopg 3 (binary), `django[argon2]`, dj-database-url. |
| Database | **PostgreSQL 17** locally (docker-compose); **Neon** Postgres in production (Singapore). |
| Hosting | **One Vercel project**: Vite static build plus Django as a **Vercel Python Function** at `/api/*`, region `sin1` (ADR 001). Same origin, so no CORS. |
| Tests | pytest + pytest-django + Hypothesis (Python), Vitest + Testing Library (web), Playwright + @axe-core/playwright (e2e). |
| Lint | ruff (+ ruff format), eslint, prettier, `tsc --noEmit`. |

Pin exact versions in `requirements.txt` and `package-lock.json`. Node ≥ 24.

---

## 3. Repository layout

```
06-shiftrelay/
├── web/                         React app
│   ├── index.html
│   ├── src/
│   │   ├── main.tsx, app/routes.tsx, app/Shell.tsx, app/RequireAuth.tsx
│   │   ├── features/auth/       SignIn.tsx (with ProblemStory), SignUp.tsx
│   │   ├── features/console/    Console.tsx, ShiftBand.tsx, WardMap.tsx, BedList.tsx,
│   │   │                        PatientPanel.tsx, TrendChart.tsx, ActionsTable.tsx,
│   │   │                        CarriedTrail.tsx, ReadBackPanel.tsx, SealPanel.tsx
│   │   ├── features/handover/   Compose.tsx (outgoing view)
│   │   ├── features/beds/       BedEditor.tsx (bed record, actions, if→then, observations)
│   │   ├── features/history/    History.tsx (timeline + Verify chain)
│   │   ├── features/insights/   Insights.tsx
│   │   ├── features/settings/   Settings.tsx (Ward, Shifts, People, Invite, Danger zone)
│   │   ├── ui/                  Button, Badge, SeverityBadge, CarriedTag, Kbd, Panel, Sheet, Dialog, Toast, CommandBar
│   │   ├── lib/api.ts           typed fetch client (credentials: 'same-origin', X-CSRFToken)
│   │   ├── lib/keys.ts          keyboard shortcuts
│   │   └── styles/tokens.css    GENERATED from docs/brand/tokens.json by scripts/gen-tokens.mjs
│   └── public/photos/ward-night.jpg   (copy of docs/brand/photos/ward-night.jpg)
├── server/
│   ├── manage.py
│   ├── config/settings.py, urls.py, wsgi.py
│   ├── relay/
│   │   ├── models.py, serializers.py, views.py, urls.py, permissions.py, errors.py
│   │   ├── services/handover.py, carried.py, chain.py, canonical.py, seed.py
│   │   ├── migrations/          0001_initial + 0002_triggers (RunSQL, §5)
│   │   └── management/commands/seed_demo.py
│   └── tests/unit/, tests/integration/
├── api/index.py                 Vercel entry: from config.wsgi import application as app
├── e2e/                         Playwright specs + helpers
├── scripts/gen-tokens.mjs, scripts/deploy-copy.mjs
├── docs/                        (exists) + build-log.md
├── docker-compose.yml           postgres:17 on 127.0.0.1:5436 (user/pass/db: shiftrelay)
├── requirements.txt, pyproject.toml (ruff, pytest config)
├── package.json (root workspace scripts), vercel.json, .env.example, .gitignore
├── .github/workflows/ci.yml
├── AGENTS.md, README.md
```

Root `package.json` scripts: `dev` (Vite on port **3291** with `/api` proxied to Django on **8291**), `dev:api`, `build`, `lint`, `typecheck`, `test` (Vitest), `test:py` (pytest), `test:e2e` (Playwright), `db:up`. Avoid ports 3150 and 3270 on this PC (phantom servers).

---

## 4. Data model (Django models + Postgres)

All tables have `id` (bigserial) and `created_at`. Everything is scoped to a `workspace` (one ward).

| Model | Fields | Constraints |
|---|---|---|
| `Workspace` | name, hospital_name, timezone (default `Europe/London`), bed_count (1–40) | |
| `Member` | workspace, user (FK auth user), display_name, role (`manager` / `charge_nurse` / `staff_nurse`), initials | unique (workspace, user); demo limit 25 members |
| `Invite` | workspace, token_hash, role, expires_at, used_at | 7-day expiry, one use |
| `ShiftDef` | workspace, name (`Day`/`Night`), starts_at (time), ends_at (time), position | it crosses midnight when ends_at < starts_at. Default Day 07:00–19:30, Night 19:00–07:30 (30-min overlap) |
| `Bed` | workspace, number (int), bay (`A`–`D`) | unique (workspace, number) |
| `PatientStay` | workspace, bed, patient_name, age, patient_ref (e.g. `MRN 40-118-207`), reason, allergies, severity (`unstable`/`watcher`/`stable`), summary, admitted_at, discharged_at (null) | partial unique index: one open stay per bed |
| `StayLog` | stay, author (member), at, changes (jsonb), note | **append-only** (trigger) |
| `Action` | stay, text, owner (member, null → free text `owner_label` such as "Physio team"), due_label (text, e.g. `08:00`, `q2h`), due_at (nullable), status (`open`/`done`), opened_at, done_at | |
| `ActionUpdate` | action, author, at, changes (jsonb) | **append-only** |
| `Contingency` | stay, if_text, then_text, position | |
| `Observation` | stay, kind (`pain`/`hr`/`bp_sys`), value (numeric), at | |
| `Handover` | workspace, shift_def, shift_date, from_member, status (`draft`/`submitted`/`acknowledged`), submitted_at, acknowledged_by, acknowledged_at, content_hash (char 64), prev_hash (char 64) | unique (workspace, shift_def, shift_date); CHECK acknowledged_by <> from_member; **sealed** when acknowledged |
| `HandoverEntry` | handover, stay, bed_number, patient_name, severity, summary, position | snapshot of the bed when handed over |
| `EntryAction` | entry, action, text, owner_label, due_label, status_at_handover (`open`/`done`) | snapshot; drives "carried N×" |
| `EntryContingency` | entry, if_text, then_text | snapshot |
| `ReadBack` | entry (unique), author, text, at | required for every unstable entry before acknowledge |
| `Opened` | handover, entry, member, at | records which beds the incoming nurse opened |
| `Correction` | entry, author, at, text | append-only; only allowed on entries of acknowledged handovers |

Snapshots, not references: an entry copies severity, summary, actions and contingencies **as they were**, so later edits to the bed never change what the incoming nurse read.

---

## 5. The core rules, enforced in Postgres (migration `0002_triggers`, RunSQL)

Write these exactly in spirit. Message prefixes matter, because the API maps them (§6).

```sql
-- 1) Sealed handovers: no UPDATE/DELETE once acknowledged (purge flag only for "delete ward").
CREATE FUNCTION relay_handover_sealed() RETURNS trigger AS $$
BEGIN
  IF current_setting('shiftrelay.purge', true) = 'on' THEN RETURN COALESCE(NEW, OLD); END IF;
  IF OLD.status = 'acknowledged' THEN
    RAISE EXCEPTION 'sealed: handover % was acknowledged at %', OLD.id, OLD.acknowledged_at
      USING ERRCODE = 'P0001';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$ LANGUAGE plpgsql;
CREATE TRIGGER handover_sealed BEFORE UPDATE OR DELETE ON relay_handover
  FOR EACH ROW EXECUTE FUNCTION relay_handover_sealed();

-- 2) Child rows of a sealed handover (entry, entry_action, entry_contingency, readback, opened):
--    refuse INSERT/UPDATE/DELETE when the parent handover is acknowledged.
--    One function that looks up the handover via the row's handover_id or entry_id.

-- 3) Append-only logs: stay_log, action_update, correction → refuse UPDATE and DELETE always
--    (except purge). Message: 'append_only: <table> rows can''t be changed'.

-- 4) Correction INSERT must target an entry whose handover is acknowledged.
--    Message: 'not_sealed: add corrections only after the handover is acknowledged'.

-- 5) Read-back rule (ADR 006): a DEFERRABLE INITIALLY DEFERRED constraint trigger on
--    relay_handover AFTER UPDATE: if NEW.status = 'acknowledged' and any entry with
--    severity = 'unstable' has no readback with length(trim(text)) >= 20 →
--    'readback_missing: bed % needs a read-back'.
```

**Seal hash (ADR 002):** on acknowledge, build canonical JSON (sorted keys, no whitespace, ISO-8601 UTC times) of the handover: shift, date, from, to, every entry with its actions, contingencies and read-backs. Then `content_hash = sha256(prev_hash + canonical_json)`, where `prev_hash` is the previous acknowledged handover's hash in the workspace (64 zeros for the first). Store both. `GET /api/handovers/verify` recomputes the chain in order and returns `{ok: true, count}` or `{ok: false, first_broken: {id, shift, date}}`.

**Carried N× (ADR 003):** one SQL query in `services/carried.py`. For each action, order its `entry_action` rows by the handover's shift start (shift_date + shift_def.starts_at in the workspace time zone), keep only acknowledged handovers, and count the length of the **current run** of consecutive handovers in which the action was handed over `open`. Use the gaps-and-islands trick: `ROW_NUMBER()` over all of the workspace's acknowledged handovers minus `ROW_NUMBER()` over the action's rows. If the action is missing from a handover or `done`, the run ends. Also return the trail: the list of (shift name, date, note) the action travelled through, for the "why it says carried 3×" panel. Write a pure-Python reference implementation beside it, and a Hypothesis test that compares SQL against Python on random histories, including midnight-crossing night shifts.

Labels: 0 → `NEW`, 1 → `CARRIED 1×`, 2 → `CARRIED 2×`, ≥3 → `STUCK N×`.

**One acknowledgement (ADR 004):** acknowledge runs in `transaction.atomic()` with `select_for_update()` on the handover. Status must be `submitted`, and the caller must be a charge nurse or manager other than `from_member`. Every entry must appear in `Opened` for that caller, and every unstable entry needs a read-back. The loser of a race gets 409 `already_acknowledged` with who and when.

---

## 6. API (DRF, JSON, all under `/api`, session auth + CSRF)

| Method & path | Who | Purpose |
|---|---|---|
| `GET csrf` · `POST auth/signup` · `POST auth/login` · `POST auth/logout` · `GET auth/me` | public / user | Sign-up creates user + workspace + manager member in one transaction. `{"example": true}` seeds the Ward 7B demo (§9). Login throttle: 5 failures / 15 min per email+IP. |
| `GET beds` | member | Ward map + bed list: bed, bay, stay summary, severity, open action count, max carried |
| `GET stays/{id}` · `PATCH stays/{id}` | member | Bed record (writes StayLog) |
| `POST stays/{id}/actions` · `PATCH actions/{id}` · `POST actions/{id}/done` | member | Actions (write ActionUpdate) |
| `PUT stays/{id}/contingencies` · `POST stays/{id}/observations` | member | If→then list; trend data |
| `GET handovers?status=&limit=` · `POST handovers` (start draft for current shift) | charge nurse | List / start (returns the existing draft if one exists) |
| `GET handovers/{id}` · `PATCH handovers/{id}` · `POST handovers/{id}/submit` | charge nurse | Compose (draft only) and submit; submit snapshots every occupied bed |
| `GET handovers/{id}/console` | member | Everything for the console: shift band data, beds sorted by severity, per-entry actions with carried label and trail, contingencies, 48 h observations, opened/read-back state, seal info, corrections |
| `POST handovers/{id}/opened` `{entry_id}` · `PUT entries/{id}/readback` `{text}` | incoming charge nurse | Read progress and read-back |
| `POST handovers/{id}/acknowledge` | incoming charge nurse | Seal (§5) |
| `POST entries/{id}/corrections` `{text}` | member | Append correction |
| `GET handovers/verify` | manager | Verify seal chain |
| `GET insights` | manager | Most carried actions, time to close by severity, late acknowledgements (after 07:30 / 19:30), read-back completeness |
| `GET/POST team` · `POST team/invites` · `POST join/{token}` · `PATCH workspace` · `DELETE workspace` | manager | Team and settings. Delete sets `SET LOCAL shiftrelay.purge = 'on'` and needs typed confirmation |
| `POST admin/reset` (header `X-Reset-Secret`) | ops | Delete and re-seed the hosted demo workspace (in-region) |
| `GET health` | public | `{status, version, db: "ok"}` |

**One error shape everywhere:** `{"error": {"code": "...", "message": "plain sentence"}}`. Map Postgres `P0001` messages by prefix:

| Prefix | HTTP | code | Message shown |
|---|---|---|---|
| `sealed:` | 409 | `handover_sealed` | "This handover was acknowledged at 07:11 and can't be changed. Add a correction instead." |
| `append_only:` | 409 | `append_only` | "History can't be edited." |
| `not_sealed:` | 409 | `not_sealed` | "Corrections are for signed handovers. Edit the draft instead." |
| `readback_missing:` | 422 | `readback_missing` | "Bed 12 needs a read-back before you can acknowledge." |

Every viewset inherits a `WorkspaceScopedMixin` that filters by the caller's membership. Another workspace's IDs return **404**.

Settings: DB-backed sessions; cookie `HttpOnly`, `Secure` in prod, `SameSite=Lax`; `CSRF_COOKIE_HTTPONLY=False` so the SPA can read it; `CONN_MAX_AGE=0`; `DATABASE_URL` (pooled) for requests and `DATABASE_URL_UNPOOLED` for migrations; `ALLOWED_HOSTS` and `CSRF_TRUSTED_ORIGINS` from env; Argon2 first in `PASSWORD_HASHERS`; no Django admin in production.

---

## 7. Visual design (copy `docs/design/reference-screens/*.dc.html`)

### Tokens (from `docs/brand/tokens.json`; generate `tokens.css` from it, never hard-code hex in components)

Base palette (Color Hunt `040d12-183d3d-5c8374-93b1a6`) plus added colours:

| Token | Hex | Use |
|---|---|---|
| `--bg-0` | `#040D12` | app background |
| `--bg-1` | `#071519` | top bar, side panels |
| `--bg-2` | `#0B1E22` | cards, inputs |
| `--bg-3` | `#10292B` | raised controls, hover; `#133033` for subtle tags |
| `--line-1` | `#183D3D` | hairlines (decorative) |
| `--line-2` | `#5C8374` | input/control borders (≥3:1) |
| `--text-1` | `#E8F0EC` | primary text |
| `--text-2` | `#93B1A6` | secondary text |
| `--text-3` | `#7FA294` | hints, axis labels |
| `--signal-500` | `#9FE2C8` | primary buttons (text `#040D12`), focus ring, now-cursor |
| `--signal-300` | `#BEEBD9` | links, accent text |
| `--unstable-500/300` | `#FF7A6B` / `#FFB1A6` | unstable, STUCK |
| `--watcher-500/300` | `#F2C14E` / `#F6D58A` | watcher, CARRIED 2× |
| `--stable-500/300` | `#7CB9E8` / `#B5D8F2` | stable |
| tints | 14% of the 500 colour over `--bg-2` | badge backgrounds |
| `--paper` / `--paper-ink` | `#F4F1EA` / `#1F2328` | only the paper sheet in the sign-in story |

Fonts: **Inter** (UI, 14 px body, headings tracking −0.02em), **JetBrains Mono** (bed numbers, patient refs, times, section labels in caps with 0.08em tracking, severity words, shortcuts). Radius: tags 4, controls 6, cards 10. Spacing: 4-px base (4, 6, 8, 10, 12, 14, 16, 20, 24, 32, 40, 56). Dark theme only in v1. Every text pair ≥ 4.5:1 and controls ≥ 3:1. A Vitest test must read `tokens.json`, check that `tokens.css` matches it, and recompute these contrast ratios.

### Screens

**S1 · Sign in (`/`)** — reference `Main.dc.html`.
- Two columns that wrap on narrow screens.
- **Left:**
  - Logo: a mint rounded square with a dark pulse line, then "ShiftRelay", then a mono tag `WARD HANDOVER`.
  - Background: the photo `ward-night.jpg`, covering the right ~58% of the left column at 60% opacity, behind a left-to-right `#040D12` scrim so the text stays readable.
  - Headline: "Every patient handed over." with "Nothing dropped between shifts." on a second line in signal-300.
  - Intro paragraph.
  - Three mono step tabs, `01 MON 14:20`, `02 CARRIED 3×` and `03 WITH SHIFTRELAY`, that auto-advance every 4.5 s. Clicking a tab stops the autoplay. Each step cross-fades (Motion `AnimatePresence`):
    1. A slightly rotated **paper handover sheet** ("Bed 12 T. Reed — hip repl. day 0. Pain 7/10. <u>Pain team to review.</u>" …).
    2. Three timeline rows: MON NIGHT (neutral), TUE DAY (amber border), TUE NIGHT (coral border), "Three handovers, three signatures, no review."
    3. A ShiftRelay card: Bed 12 · Thomas Reed, 71, UNSTABLE, "Pain team review of pain plan · Daniel Okafor · by 08:00 · STUCK 3×", 'Read back: "I own it, escalate by 08:00"', "Sealed 07:11 · can't be rewritten".
  - Footer: a mono line of four promises.
- **Right:** "Sign in", "Pick up the ward where the last shift left it.", work email, password with "Forgot?", a mint **Sign in** button, "or", a **Create a ward workspace** outline button, and a small "Not a medical device" note. Respect `prefers-reduced-motion`.

**S2 · Sign up** — one screen with no scrolling at 1280×720: name, email, password, ward name, hospital name, ☑ "Start with the Ward 7B example (fictional patients)", checked by default.

**S3 · Console (`/ward`, the home screen)** — reference `Briefing.dc.html`.
- **Top bar** (`--bg-1`): logo · ward switcher button · command bar button "Search beds, patients, actions… ⌘K" (opens a Radix Dialog command palette that jumps to a bed) · mono clock `WED 09 DEC · 07:06` · avatar initials.
- **Shift band:**
  - Status line with a pulsing mint dot: "Handover in progress · Night → Day · window 07:00–07:30". When no handover is open it shows the next handover time.
  - A 28 px 24-hour bar: segments for Night, Day and Night with the charge nurse's name, overlap windows highlighted in mint at 35%, and a white **now-cursor** that moves every minute.
  - Hour labels at 00/06/12/18/24.
- **Left pane** (~300 px):
  - Header "Ward 7B · N of 24 beds" with a mono `x/6 READ`.
  - **Ward map**: a 6×4 grid of bed tiles. Each tile is tinted by severity. Empty beds have a dashed outline; the selected bed has a mint ring. Clicking a tile selects that bed.
  - Severity count chips.
  - **Bed list** sorted unstable → watcher → stable, then by bed number. Each row has a mono bed number, a severity dot, name and age, a subline, a carried tag (`STUCK`, `2×`) and a read tick. The selected row has a mint inset bar.
- **Centre pane:**
  - Patient header: mono `BED 12 · MRN 40-118-207`, an H1 with name and age, the reason and allergies, and a **severity badge** on the right.
  - **Summary** panel.
  - **Pain score · last 48 h** chart: hand-written SVG with alternating shift bands, a dashed amber threshold at 7, a coral line and the last point emphasised, mono shift labels underneath, and a right-hand flag "ABOVE 7 FOR 3 SHIFTS". It has `role="img"` and a sentence label. Show it when the stay has pain observations.
  - **Actions for day shift** table: text, owner, due (mono) and carried tag.
  - **If this happens → do this** rows (`IF` in amber mono, `THEN` in mint mono).
  - **Why it says carried 3×**: a 4-column trail with a coloured top rule per shift (neutral → amber → orange → coral) and the note for each shift.
  - Corrections, shown as dashed mint boxes under the original ("CORRECTION · ISABEL MORENO · 07:14 · original kept above").
  - Selecting a bed animates the pane with a Motion layout/opacity transition.
- **Right pane** (~340 px), before signing:
  - "Take the ward" with a short explanation.
  - A read progress bar that animates its width.
  - A **Mark Bed N as read** button that records `opened` and jumps to the next unread bed.
  - A read-back textarea with the label "Read-back for Bed 12 (required, unstable)", shown for unstable beds. It autosaves (debounced PUT).
  - **Acknowledge handover ⌘↵**, disabled until every bed is opened and every unstable bed has a read-back, with a hint line ("2 beds still to read.").
- **Right pane** after signing (**seal panel**): a mint ring with a lock icon (ring pulse 480 ms with Motion), "Handover sealed", "Acknowledged by Daniel Okafor at 07:11. It can't be edited now, only corrected.", a mono `seal 9f3c…e21a · chain ✓ N handovers`, and an **Add a correction** button that opens a Dialog. The pane's footer reads "Demo ward with fictional patients. Not a medical device."
- **Keyboard:** J/K = next/previous bed, R = mark read, ⌘/Ctrl+K = search, ⌘/Ctrl+Enter = acknowledge. Show the shortcuts in `Kbd` chips.

**S4 · Hand over (outgoing, `/handover`)** — the same three-pane shell. The centre pane is the editable bed record: severity segmented control (Unstable / Watcher / Stable), summary textarea, actions list (add, edit, done, owner select, due), if→then rows, add observation. The footer bar reads "6 beds · 2 unstable · 3 actions carried" with **Hand over to Day** (primary) and a draft autosave indicator.

**S5 · History (`/history`)** — a vertical timeline grouped by day. Each sealed handover shows a lock, shift, from → to, acknowledged time and a late badge if after the window. Clicking one opens a read-only console. **Verify chain** plays a check animation with "214 handovers, chain intact", or shows the first broken link.

**S6 · Insights (`/insights`)** — cards:
- Most carried actions: horizontal bars in coral or amber.
- Time to close by severity.
- Late acknowledgements this week.
- Read-back completeness.

Numbers tween in. Use hand-written SVG or CSS bars; no chart library is needed.

**S7 · Settings (`/settings`)** — a sectioned page: Ward (name, hospital, beds, bays), Shifts (times, overlap), People & roles, Invite link (copy), Demo limits, Danger zone (delete ward with typed confirmation).

**Navigation:** a slim left icon rail or top tabs: Console, Hand over, History, Insights, Settings. Keep one consistent spacing system and no stray scrollbars.

**Motion** (`motion` package): bed rows stagger in (6 px, 30 ms), the progress bar fills, panes cross-fade on bed change, the seal ring pulses, the story steps cross-fade, and insight numbers tween over 450 ms. With reduced motion, use opacity only.

**Responsive:** at 1280 px and wider, three panes. From 768 to 1279 px, the bed list collapses into the ward map and the read-back panel docks at the bottom. Below 768 px, one column with a bottom bar (Beds / Patient / Sign). No horizontal page scroll.

---

## 8. Frontend behaviour details

- `lib/api.ts`: GET `/api/csrf` once, then send `X-CSRFToken` on unsafe methods. Map the error shape to toasts with the plain message.
- TanStack Query keys per resource. Use optimistic updates for opened and read-back, and roll back on error.
- After acknowledge, invalidate the console query. Edit controls disappear and **Add a correction** appears.
- A 409 `handover_sealed` from any edit shows the plain message as a toast and refreshes.
- Times are shown in the ward's time zone in 24 h format with mono digits.
- Accessibility: real `<button>`, `<label>` and `<a>` elements, `aria-current` on the selected bed, `aria-live="polite"` for read progress, visible focus ring (`--signal-500`, 2 px offset), and 44 px minimum targets on touch.

---

## 9. Seed data (`services/seed.py`, used by sign-up example and `admin/reset`)

Ward: **Ward 7B Surgical**, hospital **St. Aldric General**, time zone `Europe/London`, 24 beds in bays A–D (6 each). Beds 3, 9, 17 and 23 are empty; the rest are occupied, some by background stable patients with short generic records.

Team (password for all demo users, from env `DEMO_PASSWORD`; never commit it):

| Name | Role |
|---|---|
| Hannah Weber | manager (ward manager) |
| Isabel Moreno | charge_nurse (nights) |
| Daniel Okafor | charge_nurse (days) |
| Chloe Martin, Marcus Lindqvist, Tomás Rivera | staff_nurse |

Dr. Sofia Brandt (surgical registrar) appears in text only.

Featured patients (exact content in `docs/design/reference-screens/Briefing.dc.html` script):

| Bed | Patient | Severity | Story |
|---|---|---|---|
| 12 | Thomas Reed, 71, MRN 40-118-207, day 2 after right hip replacement, allergy penicillin | unstable | Pain not controlled since Monday afternoon (8/10 at 04:10), BP 104/66. Actions: "Pain team review of pain plan" (Daniel Okafor, 08:00) — **carried through Mon Night, Tue Day, Tue Night → STUCK 3×**; "Repeat blood count (Hb 92 yesterday)" (Chloe Martin, 10:00, carried 1×); "Physio: walk with frame" (Physio team, 14:00, new). If pain > 7 after next dose → bleep Dr. Sofia Brandt; BP < 90 or new confusion → call rapid response team. Pain observations every ~4 h over 48 h rising 5 → 8. |
| 04 | Elena Kovacs, 58, bowel surgery 3 days ago | unstable | Temp 38.4 at 05:00, HR 104, cultures taken, antibiotics 05:30. Check lactate (Marcus Lindqvist, 07:45, 1×); fluid balance q2h. If HR > 120 or BP < 90 → start sepsis pathway, call outreach. |
| 07 | Margaret Hughes, 84, wrist fracture repair | watcher | Got up alone twice; bed alarm on. Falls assessment (Tomás Rivera, 09:00, **2×**); talk to daughter 11:00. If found on floor → don't move, call doctor, incident form. |
| 15 | Lars Nyberg, 66, abdominal pain under investigation | watcher | CT abdomen requested Monday, not booked; nil by mouth. Confirm CT slot (Chloe Martin, 08:30, **2×**). If not booked by 10:00 → escalate to Hannah Weber. |
| 19 | Amara Okoye, 43, gallbladder removal | stable | Home today; discharge medicines (Marcus Lindqvist, 12:00). |
| 21 | James Carter, 52, hernia repair today | stable | Admitted 03:40; pre-op checklist (Chloe Martin, 08:00). |

History: generate **7 days** of acknowledged Day/Night handovers (14), each sealed with a correct hash chain, so that the carried counts above come out of the real query (don't fake them). Add one correction on Tue Night (Isabel Moreno: "Pain score at 04:10 was 8/10, not 6/10."). The **current** handover (Tue Night → Wed Day, date relative to "today") is **submitted, not acknowledged**, from Isabel Moreno, so the demo opens mid-handover with Daniel Okafor as the incoming nurse. Seed dates are relative to the current date, so the demo always looks fresh.

The example sign-up logs the new user in as the **manager** of their own ward copy. They can switch to "Daniel Okafor" via a **"View as"** control (demo only, clearly labelled) to try acknowledging.

Demo limits per workspace: 25 members, 40 beds, 2,000 handovers, 5,000 actions.

---

## 10. Tests (all must be green; record counts in `docs/build-log.md`)

**Python unit (pytest):**
- canonical JSON is stable (key order, times)
- hash chain build and verify
- carried-count Python reference on hand-written histories
- permission matrix by role
- error mapping by prefix

**Python integration (pytest-django on real Postgres via docker-compose; CI service container):**
1. Raw `UPDATE relay_handover SET ...` on an acknowledged row raises `sealed:`, and so does `DELETE`.
2. Insert/update/delete on entry, entry_action, readback and opened of a sealed handover is refused.
3. `stay_log`, `action_update` and `correction` refuse UPDATE/DELETE. A correction on an unsealed entry is refused.
4. Acknowledge with an unstable entry missing its read-back → `readback_missing` (both the service and a raw SQL status update are refused).
5. **Race:** two threads acknowledge the same handover → exactly one succeeds and the other gets `already_acknowledged`.
6. The carried SQL equals the Python reference on 200 Hypothesis-generated histories, including midnight shifts.
7. Seeded demo: Bed 12's pain review is `STUCK 3×`, Bed 7's falls assessment is `CARRIED 2×`, and the chain verifies.
8. Cross-workspace IDs return 404 on every endpoint.
9. Purge path: delete ward removes sealed rows; nothing else can.

**Web unit (Vitest):**
- severity sort
- carried label thresholds
- shift band geometry (including the 30-min overlap and midnight)
- keyboard handler
- **tokens.css matches tokens.json, and all contrast pairs pass**

**E2E (Playwright, Chromium + WebKit locally with 2 workers; plus Firefox in CI; Firefox crashes locally on this PC, so mark it CI-only):**
1. Sign-in page shows the problem story; tabs switch steps; axe passes.
2. Sign up with the example → console loads at Bed 12 with STUCK 3×.
3. As Daniel: acknowledge is disabled → open all beds (J / R keys) → write the read-back → acknowledge → seal panel appears → editing a bed in that handover shows "can't be changed" → add a correction → it appears under the original.
4. Acknowledge is blocked when the read-back is cleared (message names the bed).
5. History → Verify chain shows intact.
6. Hand over flow as Isabel for the next shift: edit a bed, add an action, hand over.
7. Insights render numbers.
8. axe has no serious/critical violations on every page; no horizontal scroll at 375 px.

**Hosted smoke** (`e2e/smoke.spec.ts`, `BASE_URL` env): health, sign up with example, acknowledge flow, sealed edit refused, delete ward (cleanup), security headers present.

---

## 11. Security and quality bar

- CSP: `default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'`, plus HSTS, `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin` and `Permissions-Policy`. Set them in `vercel.json` headers.
- No secrets in the repo. `.env.example` lists `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `DJANGO_SECRET_KEY`, `RESET_SECRET`, `DEMO_PASSWORD`, `ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS`, `APP_VERSION`.
- ruff, eslint and tsc clean. No `any` in TypeScript unless commented.
- README: what it is (the problem → the fix), screenshots, an architecture diagram (mermaid), the key engineering decisions with links to the ADRs, how to run locally, tests and counts, demo limits, "fictional data · not a medical device", and photo credit (in the README, **not** on the site).

---

## 12. Deployment (prepare everything; deploy only when the owner says go)

1. `vercel.json`:
   - `buildCommand` builds `web/` into `web/dist` as the `outputDirectory`.
   - `functions: {"api/index.py": {"runtime": "python3.12", "maxDuration": 30}}` (adjust to what the Vercel Python runtime currently expects).
   - Rewrites `/api/(.*)` → `/api/index.py` and everything else → `/index.html` (SPA).
   - `"regions": ["sin1"]` and the security headers.
2. `requirements.txt` at the repo root is used by the function. Keep the bundle small: no dev deps.
3. Database: `vercel integration add neon --meta region=sin1 --name shiftrelay-db` (provides pooled and unpooled URLs).
4. Migrations: `python server/manage.py migrate` against `DATABASE_URL_UNPOOLED` **before** promoting. Never at cold start.
5. **This PC's quirk:** Vercel refuses CLI deploys from this repo because the git commit author isn't on the Vercel team. `scripts/deploy-copy.mjs` copies the project without `.git` into a temp folder and runs `vercel deploy --prod` there.
6. Seed the hosted demo with `POST /api/admin/reset` and the `X-Reset-Secret` header (runs in-region). Don't seed from this PC, because the round trips to Singapore time out.
7. Run the hosted smoke against the production URL; note the URL and results in `docs/build-log.md`.
8. **Fallback** (document only if needed): run the same `server/` on Render from a `server/Dockerfile`, and have Vercel rewrite `/api/:path*` to it.

GitHub: a public repo `danial-001/shiftrelay` (HTTPS remote; gh is at `C:\Program Files\GitHub CLI\gh.exe`). CI workflow: ruff, eslint, tsc, pytest (Postgres 17 service), Vitest, Playwright (Chromium, WebKit, Firefox) with the report uploaded as an artifact.

---

## 13. Definition of done

- [ ] `/` opens on sign-in with the animated ward story and photo; it looks like `Main.dc.html`.
- [ ] The console looks and behaves like `Briefing.dc.html`: shift band, ward map, bed list, patient panel with trend chart, carried tags and trail, if→then, read progress, read-back, acknowledge → seal → correction.
- [ ] Hand over, History (verify chain), Insights and Settings work.
- [ ] All triggers are in place and proven by integration tests with raw SQL; the race test passes.
- [ ] Carried counts come from the SQL query and match the Python reference (Hypothesis).
- [ ] All tests are green: unit, integration, e2e with axe. Counts are recorded.
- [ ] Tokens are generated from `tokens.json`; the contrast test passes; no hard-coded colours in components.
- [ ] README, `docs/build-log.md`, `.env.example` and CI are complete.
- [ ] Deployment is prepared (vercel.json, deploy-copy script, admin reset) and run only on the owner's go-ahead.
