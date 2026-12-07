# ShiftRelay: Design

Tokens: [`brand/tokens.json`](brand/tokens.json) (v4). Every text pair is at least 4.5:1 and controls at least 3:1; `tokens.test.ts` checks this. Approved mock-ups: `design/redesign-auto/*.html` (open them in a browser), with screenshots in `design/redesign-auto/shots/`.

## Look: "instrument cluster at night"

A dark, simple line console. It uses the owner's brand palette from Color Hunt, **#1A1A1D · #3B1C32 · #6A1E55 · #A64D79** (asphalt, plum, magenta, rose). I added colours only where the palette can't do the job:

| Added colour | Job |
|---|---|
| Neutrals `#141416` → `#2E2A33` and text `#F4EFF2 / #BDB2BA / #A3979F` | Panels, lines and readable text on asphalt |
| Rose tints `#D98BB2 / #EBB5D0 / #F7DDEA` | Focus ring, links, chart line, current shift |
| Andon **Stop** `#FF5C6C`, **Warn** `#F5B841`, **Note** `#6CB4FF`, **Run** `#3DDC97` | The plant's own colour language. They carry meaning and are never decoration. |
| Carried stripes `#E585B4` | "Carried 2×" and "Stuck 4×" tags, striped like hazard tape |

Type: **Barlow Condensed** for headings, station codes and big numbers (a dashboard feel), **Inter** for text, and **JetBrains Mono** for times and hashes.

It also looks different from the earlier posts: MenuMint, LoanShelf and DropDesk were light, and the first ShiftRelay draft was teal.

## Car touches, kept small
- A real assembly-line photo behind the problem on sign-in, credited on the page.
- A **line map**: 24 station tiles in order with zone labels (Trim, Chassis, Final) and an EOL test tile. Small car outlines ride a moving conveyor, and Stop stations pulse like an andon light.
- The seal is a **stamped plate** with rivets, like a vehicle ID plate.

## Screens
| # | Screen | Content |
|---|---|---|
| S1 | **Sign in** (`/`) | Photo with plum tint; "At 06:00 the night lead goes home. What they knew about Station C-14 goes with them."; three steps (Hand over, Read back, Seal); conveyor; photo credit. Right side: sign-in form, then **Open the example plant**. |
| S2 | **Sign up** | One form, with ☐ "Start with the Northgate example" ticked by default. |
| S3 | **Line** (console) | Top bar (line, nav, ⌘K, clock, avatar) · shift bar (who to whom, open/stop/carried/read, time left or late) · line map · issue list · station detail (code, title, summary, safety note, reading chart with limit, actions with carried tags, "why it says stuck", if → then, corrections) · sign pane (handoff, read-back checklist, read-back box, progress, **Acknowledge and seal**) → sealed plate. |
| S4 | **Hand over** | Issue list with **Hand over to Morning**, plus an editor: andon state, summary, actions, if → then, readings. |
| S5 | **Handovers** | Timeline by day, late tags, **Verify chain**. |
| S6 | **Trends** | Four numbers, most-carried actions, time to close, late acknowledgements, read-back completeness. |
| S7 | **Team** | Line, shifts, people and roles, invite link, danger zone. |

## Motion
- Issue cards slide in with a 40 ms stagger.
- The chart line draws in, and the out-of-limit part turns red.
- The conveyor runs constantly and Stop stations pulse.
- Acknowledging stamps the plate in (scale 1.1 → 1 with a slight tilt).
- With reduced motion on, everything is still.

## Layout
- Above 1180 px: three panes (360 / fluid / 360).
- 900–1180 px: the sign pane moves below.
- Below 900 px: one column with bottom tabs (Stations, the selected station's code, Sign). The line map becomes an 8-column grid, and the top bar shows icons only.
