# ADR 006: Read-back is required for Stop and Warn stations before signing

## Context
A good handover ends with the receiver saying back the key points and to-dos. It catches misunderstandings while the outgoing lead is still on the floor. A "tick to acknowledge" button alone proves nothing was understood.

## Decision
- The console tracks which stations the incoming lead opened; acknowledge needs every entry opened.
- Every entry with andon state **Stop** or **Warn** needs a `readback` row with at least 20 characters, written by the acknowledging lead.
- Enforced twice: in the acknowledge service, and by a deferred constraint trigger that refuses `status='acknowledged'` while a Stop or Warn entry has no read-back (`readback_missing: station C-14`).
- The read-back is sealed with the handover and shown in history ("I have C-14: hand torque at C-15 until the 07:30 re-calibration passes…").

## Consequences
- Signing takes a little longer when the line has problems, on purpose.
- Note stations (information only, such as a cleaned oil spot) don't need a read-back.

## Alternatives rejected
- A checkbox per station: shows attention, not understanding.
- A read-back for every station: too slow at shift change, and running stations don't need it.
