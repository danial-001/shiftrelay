# ShiftRelay: Product

**One-line pitch.** ShiftRelay is a shift handover console for car assembly lines. The outgoing shift lead hands over every open issue with an andon state, a short summary, owned actions and "if this happens, do this" plans. The incoming lead reads every station, says back the Stop and Warn ones, and signs. Anything passed on unresolved three times is flagged as **stuck**, and a signed handover can't be rewritten.

Roadmap entry: project 06, Enterprise automation (posted as **Project 05/50**). Changed on 2026-12-07 from a hospital ward to a car plant: plants buy shift-handover software, and the cost of a dropped issue is easy to see. The example plant and its people are fictional.

## Grounded in how plants hand over

| Real-world practice | What ShiftRelay takes from it |
|---|---|
| **Andon** (stop/warn lights at each station, cord pulls) | Each station has an andon state: Stop, Warn, Note or Run. The line map shows them in order, and Stop stations pulse. |
| **Shift logbooks / e-logbooks** (manufacturing and process plants): open items roll over to the next shift until closed, with sign-off | Open actions roll forward automatically. **"Carried N×"** counts the rollovers, and signed handovers are sealed. |
| **Structured handover with read-back** (the receiver says the plan back) | The incoming lead must write a read-back for every Stop and Warn station before signing. |

## The problem (stated on the sign-in page)

"At 06:00 the night lead goes home. What they knew about Station C-14 goes with them."

Northgate Motors, Plant 2, Final assembly Line 3 (fictional). Three shifts: **Morning 06:00–14:30**, **Afternoon 14:00–22:30** and **Night 22:00–06:30**, with 30 minutes of overlap for handover.

- **Saturday afternoon.** The wheel nut runner on C-14 starts reading low. "Re-calibrate the nutrunner" goes on the whiteboard.
- **Four shifts later.** The line has been copied from shift to shift, a spindle was swapped with no change, and torque drops under the 118 Nm limit. The andon is pulled at 05:10 and every car is re-torqued by hand.
- When the plant manager asks "who knew, and when?", the whiteboard can't answer, and it can be wiped.

ShiftRelay fixes this with an **owner and a time on every action**, a visible **"Stuck 4×"**, a **read-back** from the incoming lead, and a **sealed** handover once it is signed.

## Users

| Person | Role | Needs |
|---|---|---|
| **Hannah Weber** | Night shift lead (outgoing) | Hand over the open issues in 30 minutes, starting with what has stopped the line. |
| **Daniel Okafor** | Morning shift lead (incoming) | See what he is inheriting, read every station, say back the risky ones, and sign. |
| **Isabel Moreno** | Afternoon shift lead | Takes the line from Daniel later. |
| Plant manager (the person who signs up) | Plant manager | See what keeps getting carried, and trust the record. |
| Marcus Lindqvist, Chloe Martin, Tomás Rivera | Operators (maintenance, quality, line) | Own actions and update them during the shift. |

The example's open issues:

| Station | Issue | State | Carried |
|---|---|---|---|
| C-14 | Wheel nut runner reads 3% low | Stop | **Stuck 4×** |
| T-06 | Glazing robot primer bead skips | Warn | 2× |
| T-03 | Door seal kits running out | Warn | 1× |
| F-23 | 12 cars held for orange peel | Warn | New |
| F-19 | Oil spot cleaned, cone in place | Note | New |

## Primary workflow

1. The plant manager creates the line (email and password; the first account is the manager). **Open the example plant** loads a week of fictional handovers.
2. **During the shift** the team keeps each open issue up to date: andon state, summary, actions with owner and due time, "if → then" plans, and readings (torque, stops per hour, cycle time). Every change is logged and can't be edited.
3. **At 06:00 Hannah hands over.** ShiftRelay copies every open issue as it is right now and orders them: Stop first, then the longest-carried action, then station.
4. **Daniel opens the line console.** He sees the shift bar (who to whom, what's open, how long is left), the line map, the issue list, and the selected station: summary, safety note, reading chart with the limit, actions with **carried N×**, the trail behind "stuck", and "if → then" plans.
5. He reads each station (**R**), writes a **read-back** for every Stop and Warn station, and presses **Acknowledge and seal (⌘↵)**. The handover is **sealed** as a plate: acknowledged by Daniel at 06:04, seal hash, chain ✓.
6. Hannah spots a wrong reading. She can't edit the sealed handover, so she adds a **correction**. It shows under the original with her name and the time.
7. The plant manager opens **Trends**: most-carried actions, time to close by andon state, late acknowledgements, and read-back completeness.

## v1 scope

| # | Feature | Notes |
|---|---|---|
| F1 | Sign up / in / out | Django sessions + CSRF, Argon2id, login throttle. |
| F2 | Team & roles | Plant manager, shift lead, operator. One-time invite links. |
| F3 | Line setup | 24 stations in three zones (Trim, Chassis, Final), three shifts with overlap, time zone. |
| F4 | Open issue | Title, kind (fault, quality hold, parts, safety), ticket ref, andon state, summary, safety note, actions, if → then plans, readings. |
| F5 | Hand over | Live issues, then "Hand over to Morning". |
| F6 | Line console | Shift bar, line map with conveyor, issue list, station detail, carried trail, reading chart, read progress. |
| F7 | Read-back & acknowledge | Every station opened; read-back for each Stop and Warn station; seal. Keys: J/K, R, ⌘↵, ⌘K. |
| F8 | Corrections | Added under any sealed entry. |
| F9 | Handovers | Timeline, read-only view, **Verify chain**. |
| F10 | Trends | Most carried, time to close, late acknowledgements, read-back completeness. |
| F11 | Example plant | 24 stations, 6 people, 21 shifts (7 days) of fictional handovers. |
| F12 | Health | `GET /api/health`. |

## Not in v1

PLC or MES integration, live andon feeds, notifications, a mobile app, SSO, or dashboards across several lines.

## Success criteria

- The sign-in page explains the problem in under 15 seconds.
- A sealed handover can't be changed by the app or by raw SQL (integration test).
- "Carried N×" matches a hand-counted history, including shifts that cross midnight.
- Acknowledge is refused while any Stop or Warn station lacks a read-back.
- axe finds no serious or critical issues, and all text is at least 4.5:1 on the dark theme.
