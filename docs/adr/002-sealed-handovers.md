# ADR 002 — Acknowledged handovers are sealed by Postgres; fixes are appended corrections

Status: proposed · 2026-12-06

## Context
A handover is the record of what the incoming shift lead was told about each station. If it can be edited after it was signed, "who knew what, and when" can't be answered. App-level checks are not enough: one forgotten code path, an admin script or a direct SQL session would break the guarantee.

## Decision
- `handover.status` moves `draft → submitted → acknowledged` and never back.
- Trigger `handover_sealed` (BEFORE UPDATE OR DELETE on `handover`): if `OLD.status = 'acknowledged'`, raise `sealed: handover <id> was acknowledged at <time>`.
- Trigger `handover_entry_sealed` (BEFORE INSERT OR UPDATE OR DELETE on `handover_entry`): refuses any change whose handover is acknowledged.
- Triggers `action_update_append_only` and `correction_append_only`: refuse UPDATE and DELETE always. `correction` INSERT must target an entry of an acknowledged handover (before sealing you just edit the draft).
- Tamper evidence: on acknowledge, `content_hash = sha256(prev_hash || canonical_json(handover + entries))`, `prev_hash` = the previous acknowledged handover's hash in the workspace. `GET /api/handovers/verify` recomputes the chain.
- The only path that may delete sealed rows is "Delete workspace", which sets `SET LOCAL shiftrelay.purge = 'on'` inside its own transaction; the triggers allow DELETE only then.
- Django maps SQLSTATE `P0001` with `sealed:` to HTTP 409 `handover_sealed` with a plain message: "This handover was acknowledged at 07:04 and can't be changed. Add a correction instead."

## Consequences
- History is trustworthy and the integration tests prove it with raw SQL, not just through the API.
- The UI must make corrections easy and visible (original line, then "Correction · Hannah Weber · 06:15 · Spindle 3 read 119 Nm at 02:00, not 121 Nm").
- Storage grows only by appends; a busy desk writes ~3 handovers/day × ~10 entries, which is tiny.

## Alternatives rejected
- Soft "locked" flag checked only in Django: bypassable.
- Event sourcing the whole app: more than this product needs; we only need the signed record to be immutable.
