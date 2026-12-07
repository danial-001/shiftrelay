# ADR 003 — "Carried N×" is computed from the sealed history, never stored

Status: proposed · 2026-12-06

## Context
The standout feature is the briefing line "C-14 · Re-calibrate the nutrunner · Stuck 4×". If that number were a counter on the action, it could drift (a missed increment, a reopened action, a retried request) and would be the one number nobody can check.

## Decision
- The count is derived from acknowledged `handover_entry` rows: for each action, order its `entry_action` rows by the handover's shift start (date + shift start time, with midnight-crossing shifts handled in the workspace time zone) and take the length of the **current run** of consecutive handovers in which it was open. A resolved entry ends the run; reopening starts a new one.
- Implemented as one SQL query with window functions (`ROW_NUMBER` difference trick for runs), exposed by `services/carried.py`.
- A plain-Python reference implementation lives beside it; a property-based test (Hypothesis) generates random histories and checks SQL == Python.
- Thresholds: 0 = NEW, 1 = CARRIED 1× (neutral), 2 = CARRIED 2× (amber), ≥3 = **STUCK N×** (coral) with the trail of shifts it travelled through.

## Consequences
- The number is always explainable: the briefing can list the handovers it was carried through.
- Query cost is bounded by the demo limit (2,000 handovers per workspace) and an index on `(action_id, entry_id)`.

## Alternatives rejected
- Counter column on `action`: drifts; needs its own audit.
- Computing in the browser: the API would need to ship the whole history.
