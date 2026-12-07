# ShiftRelay

**Shift handover for car assembly lines. Every open issue is handed over and read back, and nothing is quietly changed later.**

**Live:** https://shiftrelay-danialwajahat.vercel.app (choose **Open the example plant**)

The example plant (Northgate Motors, Plant 2, Final assembly Line 3) and everyone in it are made up.

![Line console](docs/launch/screenshot-console.png)

## The problem

A car assembly line runs three shifts. At 06:00 the night lead goes home, and what they knew goes with them: the wheel nut runner on Station C-14 that reads low, the robot that keeps stopping, the truck of door seals that's late.

On a whiteboard or in a shared spreadsheet, a line like *"Re-calibrate the nutrunner"* gets copied from shift to shift. Nobody owns it and it has no deadline. Four handovers later, the morning shift is still building cars on a tool that reads 3% low. The note can also be rewritten after something goes wrong.

## The fix

ShiftRelay is a dark line console built around how plants already work: andon colours, station codes, shift leads and a sign-off at shift change.

- **Line map:** all 24 stations in order, coloured by andon state (Stop, Warn, Note, Run). Cars move along the conveyor, and Stop stations pulse.
- **Carried N×:** an action still open when it is handed over gets counted. From 3 handovers in a row it shows as **Stuck 4×**. The count comes from sealed history in SQL and is never typed. The console also shows the shift-by-shift trail behind it.
- **Read-back:** the incoming lead opens every station. For each Stop and Warn station, they write the plan back in their own words before they can acknowledge.
- **Sealed:** once a handover is acknowledged, **Postgres triggers refuse any change**, even raw SQL. Mistakes are fixed by adding a correction under the original.
- **Hash chain:** each seal is `sha256(previous seal + canonical JSON)`. One click on Handovers re-checks every seal.

## Architecture

```mermaid
flowchart LR
  B[Browser · React 19 + Vite] -->|same origin /api| F[Vercel Python Function · Django 5.2 + DRF]
  B -->|static| CDN[Vercel CDN]
  F -->|psycopg 3, pooled| DB[(Neon Postgres)]
  DB --- T[Triggers: sealed handovers, append-only logs, read-back rule]
  DB --- Q[SQL: carried count, gaps and islands]
```

| Decision | Why | ADR |
|---|---|---|
| Django as a Vercel Python Function | One origin, first-party cookies, no CORS, no free-tier sleep | [001](docs/adr/001-django-on-vercel-functions.md) |
| Seal in the database, not just the app | A forgotten code path or a raw `UPDATE` still can't rewrite history | [002](docs/adr/002-sealed-handovers.md) |
| Carried count computed in SQL | Can't be faked or drift; checked against a Python reference with Hypothesis | [003](docs/adr/003-carried-count-in-sql.md) |
| One acknowledgement wins | `SELECT … FOR UPDATE`, so the loser of a race gets a clear 409 | [004](docs/adr/004-one-acknowledgement.md) |
| Session auth, three roles | Plant manager, shift lead, operator | [005](docs/adr/005-auth-and-roles.md) |
| Read-back required for Stop and Warn stations | Enforced by the API and a deferred constraint trigger | [006](docs/adr/006-read-back-required.md) |

Database errors are turned into plain sentences. For example, a refused edit returns `409 handover_sealed` with: *"This handover was acknowledged at 06:04 and can't be changed. Add a correction instead."*

## Run it locally

Needs Node 24+, Python 3.12 and Docker.

```bash
npm install
python -m venv .venv && .venv/Scripts/pip install -r requirements-dev.txt   # macOS/Linux: .venv/bin/pip
npm run db:up                       # Postgres 17 on 127.0.0.1:5436
.venv/Scripts/python server/manage.py migrate
npm run dev:api                     # Django on :8291
npm run dev                         # Vite on :3291
```

Open http://127.0.0.1:3291 and choose **Open the example plant**. You land as Daniel Okafor, the incoming morning lead. Press **R** to read stations and **J/K** to move between them. Write the read-backs, then press **⌘/Ctrl + Enter** to seal.

## Tests

| Suite | Command | Result |
|---|---|---|
| Python unit + Postgres integration: raw-SQL attacks on the triggers, a two-thread race, 200 Hypothesis histories, cross-line 404s | `npm run test:py` | 45 passed |
| Web unit: sort, carried labels, plant time, keyboard, **tokens + WCAG contrast** | `npm test` | 53 passed |
| End-to-end with axe: Chromium + WebKit locally, Firefox in CI | `npm run test:e2e` | 14 passed (7 per browser), axe clean |

## Demo limits

Each line allows 25 members, 40 stations, 2,000 handovers and 5,000 actions. The example's dates are relative to today, so the demo always opens on this morning's handover.

## Credits

Sign-in photo by [Lenny Kuhne](https://unsplash.com/@lennykuhne) on [Unsplash](https://unsplash.com/photos/gray-vehicle-being-fixed-inside-factory-using-robot-machines-jHZ70nRk7Ns), used under the Unsplash License. The credit is also shown on the sign-in page. The plant, people and readings are fictional.
