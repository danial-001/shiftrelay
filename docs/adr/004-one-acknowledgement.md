# ADR 004 — One handover per shift, exactly one acknowledgement

Status: proposed · 2026-12-06

## Context
Two incoming shift leads may open the console at 06:00 and both press Acknowledge. Two outgoing leads might start a handover for the same shift.

## Decision
- Unique constraint `(workspace_id, shift_def_id, shift_date)` on `handover`: starting a second draft returns the existing one.
- Acknowledge runs in one transaction with `SELECT … FOR UPDATE` on the handover row and checks `status = 'submitted'`. The loser gets 409 `already_acknowledged` with who and when.
- The author can't acknowledge their own handover (check in the service + a `CHECK (acknowledged_by <> from_lead)` constraint).
- An integration test fires two acknowledges in parallel threads against real Postgres and asserts exactly one success.

## Consequences
- No duplicate signatures in the record; the UI shows "Already acknowledged by Daniel Okafor at 07:04" and refreshes.
