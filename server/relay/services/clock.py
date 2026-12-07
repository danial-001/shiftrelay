"""Shift arithmetic in the plant's time zone. A handover is named after the OUTGOING shift and its date."""

from dataclasses import dataclass
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from django.utils import timezone

from relay.models import ShiftDef, Workspace


@dataclass(frozen=True)
class ShiftSlot:
    shift: ShiftDef
    date: date

    def start(self, tz: ZoneInfo) -> datetime:
        return datetime.combine(self.date, self.shift.starts_at, tzinfo=tz)

    def end(self, tz: ZoneInfo) -> datetime:
        day = self.date + timedelta(days=1) if self.shift.crosses_midnight else self.date
        return datetime.combine(day, self.shift.ends_at, tzinfo=tz)


def tz_of(ws: Workspace) -> ZoneInfo:
    return ZoneInfo(ws.timezone)


def shifts_of(ws: Workspace) -> list[ShiftDef]:
    return list(ShiftDef.objects.filter(workspace=ws).order_by("position"))


def next_slot(slot: ShiftSlot, shifts: list[ShiftDef]) -> ShiftSlot:
    i = [s.id for s in shifts].index(slot.shift.id)
    if i + 1 < len(shifts):
        nxt = shifts[i + 1]
        day = slot.date
    else:
        nxt = shifts[0]
        day = slot.date + timedelta(days=1)
    return ShiftSlot(nxt, day)


def prev_slot(slot: ShiftSlot, shifts: list[ShiftDef]) -> ShiftSlot:
    i = [s.id for s in shifts].index(slot.shift.id)
    if i > 0:
        return ShiftSlot(shifts[i - 1], slot.date)
    return ShiftSlot(shifts[-1], slot.date - timedelta(days=1))


def slot_at(ws: Workspace, at: datetime | None = None, shifts: list[ShiftDef] | None = None) -> ShiftSlot:
    """The shift that most recently started at `at` (during an overlap, the incoming one)."""
    tz = tz_of(ws)
    shifts = shifts or shifts_of(ws)
    local = (at or timezone.now()).astimezone(tz)
    best: ShiftSlot | None = None
    for day in (local.date() - timedelta(days=1), local.date()):
        for s in shifts:
            slot = ShiftSlot(s, day)
            if slot.start(tz) <= local and (best is None or slot.start(tz) > best.start(tz)):
                best = slot
    assert best is not None
    return best


def window(slot: ShiftSlot, shifts: list[ShiftDef], tz: ZoneInfo) -> tuple[datetime, datetime]:
    """Handover window: from the next shift's start to the outgoing shift's end (the overlap)."""
    return next_slot(slot, shifts).start(tz), slot.end(tz)


def slot_label(slot: ShiftSlot) -> str:
    return f"{slot.date.strftime('%a').upper()} {slot.shift.name.upper()}"
