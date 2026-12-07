"""Manager view: where handovers leak."""

from collections import defaultdict
from statistics import median
from zoneinfo import ZoneInfo

from relay.models import Action, Handover, HandoverEntry

from . import carried, clock


def insights(ws) -> dict:
    tz = ZoneInfo(ws.timezone)
    shifts = clock.shifts_of(ws)
    runs = carried.longest_runs(ws.id)
    top_ids = sorted(runs, key=lambda a: (-runs[a], a))[:6]
    actions = Action.objects.filter(id__in=top_ids).select_related("issue__station")
    by_id = {a.id: a for a in actions}
    most_carried = [
        {
            "action_id": aid,
            "text": by_id[aid].text,
            "station": by_id[aid].issue.station.code,
            "issue": by_id[aid].issue.title,
            "times": runs[aid],
            "status": by_id[aid].status,
        }
        for aid in top_ids
        if aid in by_id and runs[aid] >= 1
    ]

    hours: dict[str, list[float]] = defaultdict(list)
    for a in Action.objects.filter(issue__workspace=ws, status="done", done_at__isnull=False).select_related("issue"):
        hours[a.issue.severity].append((a.done_at - a.opened_at).total_seconds() / 3600)
    open_now = Action.objects.filter(issue__workspace=ws, issue__closed_at__isnull=True, status="open").count()

    sealed = list(
        Handover.objects.filter(workspace=ws, status="acknowledged").select_related(
            "shift_def", "from_member", "acknowledged_by"
        )
    )
    late = []
    waits = []
    for h in sealed:
        slot = clock.ShiftSlot(h.shift_def, h.shift_date)
        start, end = clock.window(slot, shifts, tz)
        if h.submitted_at:
            waits.append((h.acknowledged_at - h.submitted_at).total_seconds() / 60)
        if h.acknowledged_at > end:
            late.append(
                {
                    "id": h.id,
                    "label": f"{clock.slot_label(slot)} → {clock.slot_label(clock.next_slot(slot, shifts))}",
                    "minutes_late": round((h.acknowledged_at - end).total_seconds() / 60),
                    "by": h.acknowledged_by.display_name,
                }
            )
    late.sort(key=lambda x: -x["id"])

    sealed_ids = [h.id for h in sealed]
    entries = HandoverEntry.objects.filter(handover_id__in=sealed_ids)
    stop = entries.filter(severity="stop")
    warn = entries.filter(severity="warn")
    return {
        "most_carried": most_carried,
        "time_to_close": [
            {"severity": sev, "hours": round(median(hours[sev]), 1) if hours[sev] else None, "count": len(hours[sev])}
            for sev in ("stop", "warn", "note")
        ],
        "late": late[:6],
        "late_count": len(late),
        "sealed_count": len(sealed),
        "open_actions": open_now,
        "median_wait_minutes": round(median(waits)) if waits else None,
        "read_back": {
            "stop_total": stop.count(),
            "stop_with": stop.filter(readback__isnull=False).count(),
            "warn_total": warn.count(),
            "warn_with": warn.filter(readback__isnull=False).count(),
        },
    }
