"""Read models: the JSON the screens need, built in a few queries."""

from collections import defaultdict
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.db.models import Count, Prefetch

from relay.models import (
    SEVERITY_ORDER,
    Action,
    Correction,
    EntryAction,
    Handover,
    HandoverEntry,
    Issue,
    Member,
    Observation,
    Opened,
    Station,
)

from . import carried, clock

# What each kind of reading means on a chart. "bad" says which side of the limit is a problem.
CHARTS = {
    "torque": {"label": "Wheel nut torque", "unit": "Nm", "limit": 118.0, "bad": "below"},
    "stops": {"label": "Stops per hour", "unit": "stops", "limit": 3.0, "bad": "above"},
    "cycle": {"label": "Cycle time", "unit": "s", "limit": 66.0, "bad": "above"},
}


def iso(dt: datetime | None) -> str | None:
    return dt.isoformat() if dt else None


def member_json(m: Member | None) -> dict | None:
    if not m:
        return None
    return {"id": m.id, "name": m.display_name, "initials": m.initials, "role": m.role}


def shifts_json(ws) -> list[dict]:
    return [
        {"id": s.id, "name": s.name, "starts_at": s.starts_at.strftime("%H:%M"), "ends_at": s.ends_at.strftime("%H:%M")}
        for s in clock.shifts_of(ws)
    ]


def handover_head(h: Handover, shifts, tz: ZoneInfo) -> dict:
    slot = clock.ShiftSlot(h.shift_def, h.shift_date)
    nxt = clock.next_slot(slot, shifts)
    win_start, win_end = clock.window(slot, shifts, tz)
    late = bool(h.acknowledged_at and h.acknowledged_at > win_end)
    return {
        "id": h.id,
        "status": h.status,
        "shift": {"name": h.shift_def.name, "date": h.shift_date.isoformat(), "label": clock.slot_label(slot)},
        "next_shift": {"name": nxt.shift.name, "date": nxt.date.isoformat(), "label": clock.slot_label(nxt)},
        "window": {"start": iso(win_start), "end": iso(win_end)},
        "from": member_json(h.from_member),
        "to": member_json(h.acknowledged_by) if h.acknowledged_by_id else None,
        "submitted_at": iso(h.submitted_at),
        "acknowledged_at": iso(h.acknowledged_at),
        "late": late,
        "content_hash": h.content_hash or None,
        "prev_hash": h.prev_hash or None,
    }


def _chain_links(workspace_id: int) -> int:
    """Cheap link check for the seal panel: each seal points at the one before. Full check: /handovers/verify."""
    rows = list(
        Handover.objects.filter(workspace_id=workspace_id, status="acknowledged")
        .order_by("acknowledged_at", "id")
        .values_list("prev_hash", "content_hash")
    )
    prev = "0" * 64
    for p, c in rows:
        if p != prev:
            return -1
        prev = c
    return len(rows)


def _out_of_spec(value: float, spec: dict) -> bool:
    return value < spec["limit"] if spec["bad"] == "below" else value > spec["limit"]


def _reading_chart(issue_id: int, end: datetime, shifts, tz: ZoneInfo) -> dict | None:
    start = end - timedelta(hours=48)
    rows = list(
        Observation.objects.filter(issue_id=issue_id, at__gte=start, at__lte=end).values_list("kind", "at", "value")
    )
    if len(rows) < 2:
        return None
    kind = rows[0][0]
    spec = CHARTS[kind]
    points = [(at, v) for k, at, v in rows if k == kind]
    # Shift blocks over the window: walk shifts backwards from the one that ends at `end`.
    blocks = []
    slot = clock.slot_at(shifts[0].workspace, end - timedelta(minutes=45), shifts)
    for _ in range(6):
        s_start = slot.start(tz)
        s_end = clock.next_slot(slot, shifts).start(tz)
        if s_end <= start:
            break
        blocks.append({"label": clock.slot_label(slot), "start": iso(max(s_start, start)), "end": iso(min(s_end, end))})
        slot = clock.prev_slot(slot, shifts)
    blocks.reverse()
    # How many shifts in a row (newest first) had a reading above the threshold.
    above = 0
    for b in reversed(blocks):
        b_start, b_end = datetime.fromisoformat(b["start"]), datetime.fromisoformat(b["end"])
        values = [float(v) for at, v in points if b_start <= at < b_end]
        if values and any(_out_of_spec(v, spec) for v in values):
            above += 1
        else:
            break
    return {
        "kind": kind,
        "label": spec["label"],
        "unit": spec["unit"],
        "bad": spec["bad"],
        "from": iso(start),
        "to": iso(end),
        "threshold": spec["limit"],
        "points": [{"at": iso(at), "value": float(v)} for at, v in points],
        "shifts": blocks,
        "out_for_shifts": above,
    }


def _trails(workspace_id: int, action_ids: list[int], counts: dict[int, int], asof_pos: int | None, shifts, tz):
    """For each carried action: where it started and every sealed handover that passed it on."""
    if not action_ids:
        return {}
    positions = carried.handover_positions(workspace_id)
    rows = (
        EntryAction.objects.filter(
            action_id__in=action_ids, status_at_handover="open", entry__handover_id__in=positions
        )
        .select_related("entry__handover__shift_def", "action")
        .order_by("id")
    )
    by_action: dict[int, list] = defaultdict(list)
    for ea in rows:
        by_action[ea.action_id].append((positions[ea.entry.handover_id], ea))
    trails = {}
    for aid, items in by_action.items():
        n = counts.get(aid, 0)
        if n <= 0 or asof_pos is None:
            continue
        run = sorted([x for x in items if asof_pos - n < x[0] <= asof_pos], key=lambda x: x[0])
        if not run:
            continue
        action = run[0][1].action
        opened_slot = clock.slot_at(run[0][1].entry.handover.workspace, action.opened_at, shifts)
        trail = [{"label": clock.slot_label(opened_slot), "n": 0, "note": action.note or "Action added."}]
        for i, (_, ea) in enumerate(run, start=1):
            slot = clock.ShiftSlot(ea.entry.handover.shift_def, ea.entry.handover.shift_date)
            trail.append(
                {
                    "label": clock.slot_label(clock.next_slot(slot, shifts)),
                    "n": i,
                    "note": ea.note or "Handed over open.",
                }
            )
        trails[aid] = trail
    return trails


def console(h: Handover, viewer: Member) -> dict:
    ws = h.workspace
    tz = ZoneInfo(ws.timezone)
    shifts = clock.shifts_of(ws)
    head = handover_head(h, shifts, tz)
    sealed = h.status == "acknowledged"
    positions = carried.handover_positions(ws.id)
    if sealed:
        asof_pos = positions.get(h.id)
        counts = carried.carried_counts(ws.id, h.id)
    else:
        # Not signed yet: how many sealed handovers in a row have already carried it.
        earlier = [g for hid, g in positions.items() if hid != h.id]
        asof_pos = max(earlier) if earlier else None
        counts = carried.carried_counts(ws.id) if earlier else {}

    entries = list(
        HandoverEntry.objects.filter(handover=h)
        .select_related("issue", "readback__author")
        .prefetch_related(
            Prefetch("actions", queryset=EntryAction.objects.select_related("action").order_by("id")),
            "contingencies",
            Prefetch("corrections", queryset=Correction.objects.select_related("author")),
        )
        .order_by("position")
    )
    opened = set(Opened.objects.filter(handover=h, member=viewer).values_list("entry_id", flat=True))
    action_ids = [ea.action_id for e in entries for ea in e.actions.all()]
    trails = _trails(ws.id, action_ids, counts, asof_pos, shifts, tz)
    window_start = datetime.fromisoformat(head["window"]["start"])

    out_entries = []
    for e in entries:
        issue = e.issue
        rb = getattr(e, "readback", None)
        acts = []
        for ea in e.actions.all():
            n = counts.get(ea.action_id, 0) if ea.status_at_handover == "open" else 0
            acts.append(
                {
                    "id": ea.id,
                    "action_id": ea.action_id,
                    "text": ea.text,
                    "owner": ea.owner_label,
                    "due": ea.due_label,
                    "status": ea.status_at_handover,
                    "carried": n,
                    "label": carried.label(n) if ea.status_at_handover == "open" else "DONE",
                    "trail": trails.get(ea.action_id, []) if n else [],
                }
            )
        out_entries.append(
            {
                "id": e.id,
                "station": e.station_number,
                "code": e.station_code,
                "issue": {
                    "title": e.title,
                    "kind": issue.kind,
                    "ref": issue.ticket_ref,
                    "detail": issue.detail,
                    "safety": issue.safety,
                    "subline": issue.subline,
                },
                "severity": e.severity,
                "summary": e.summary,
                "actions": acts,
                "max_carried": max([a["carried"] for a in acts], default=0),
                "if_then": [{"if": c.if_text, "then": c.then_text} for c in e.contingencies.all()],
                "chart": _reading_chart(issue.id, min(window_start, h.submitted_at or window_start), shifts, tz),
                "opened": e.id in opened,
                "read_back": ({"text": rb.text, "by": rb.author.display_name, "at": iso(rb.at)} if rb else None),
                "corrections": [
                    {"id": c.id, "text": c.text, "by": c.author.display_name, "at": iso(c.at)}
                    for c in e.corrections.all()
                ],
            }
        )

    in_handover = {e.station_number: e for e in entries}
    open_issues = {
        s.station.number: s
        for s in Issue.objects.filter(workspace=ws, closed_at__isnull=True).select_related("station")
    }
    stations = []
    for station in Station.objects.filter(workspace=ws).order_by("number"):
        e = in_handover.get(station.number)
        issue = open_issues.get(station.number)
        stations.append(
            {
                "number": station.number,
                "zone": station.zone,
                "code": station.code,
                "name": station.name,
                "entry_id": e.id if e else None,
                "severity": e.severity if e else (issue.severity if issue and not sealed else None),
                "occupied": bool(e or issue),
            }
        )

    me_can = viewer.can_lead and viewer.id != h.from_member_id and h.status == "submitted"
    unread = [e["code"] for e in out_entries if not e["opened"]]
    missing_rb = [
        e["code"]
        for e in out_entries
        if e["severity"] in ("stop", "warn") and (not e["read_back"] or len(e["read_back"]["text"].strip()) < 20)
    ]
    chain_count = _chain_links(ws.id) if sealed else None
    return {
        "handover": head,
        "workspace": {
            "id": ws.id,
            "name": ws.name,
            "plant": ws.plant_name,
            "timezone": ws.timezone,
            "station_count": ws.station_count,
        },
        "shifts": shifts_json(ws),
        "me": {**member_json(viewer), "can_acknowledge": me_can, "is_author": viewer.id == h.from_member_id},
        "stations": stations,
        "entries": out_entries,
        "progress": {
            "opened": len(out_entries) - len(unread),
            "total": len(out_entries),
            "unread": unread,
            "missing_read_back": missing_rb,
        },
        "seal": (
            {"by": head["to"], "at": head["acknowledged_at"], "hash": h.content_hash, "chain_count": chain_count}
            if sealed
            else None
        ),
    }


def handover_list(ws, limit: int = 60) -> list[dict]:
    tz = ZoneInfo(ws.timezone)
    shifts = clock.shifts_of(ws)
    qs = (
        Handover.objects.filter(workspace=ws)
        .exclude(status="draft")
        .select_related("shift_def", "from_member", "acknowledged_by")
        .annotate(n_entries=Count("entries", distinct=True), n_corrections=Count("entries__corrections", distinct=True))
        .order_by("-shift_date", "-shift_def__position")[:limit]
    )
    out = []
    for h in qs:
        item = handover_head(h, shifts, tz)
        item["entries"] = h.n_entries
        item["corrections"] = h.n_corrections
        out.append(item)
    return out


def plant_state(ws) -> dict:
    """Live open issues for the outgoing shift lead (Hand over screen)."""
    counts = carried.carried_counts(ws.id)
    issues = (
        Issue.objects.filter(workspace=ws, closed_at__isnull=True)
        .select_related("station")
        .prefetch_related(
            Prefetch("actions", queryset=Action.objects.select_related("owner").order_by("opened_at", "id")),
            "contingencies",
        )
    )
    rows = []
    for s in issues:
        acts = [
            {
                "id": a.id,
                "text": a.text,
                "owner_id": a.owner_id,
                "owner": a.owner_name,
                "due": a.due_label,
                "status": a.status,
                "carried": counts.get(a.id, 0) if a.status == "open" else 0,
                "label": carried.label(counts.get(a.id, 0)) if a.status == "open" else "DONE",
                "done_at": iso(a.done_at),
            }
            for a in s.actions.all()
        ]
        rows.append(
            {
                "issue_id": s.id,
                "station": s.station.number,
                "zone": s.station.zone,
                "code": s.station.code,
                "issue": {
                    "title": s.title,
                    "kind": s.kind,
                    "ref": s.ticket_ref,
                    "detail": s.detail,
                    "safety": s.safety,
                    "subline": s.subline,
                },
                "severity": s.severity,
                "summary": s.summary,
                "actions": [a for a in acts if a["status"] == "open"],
                "done_actions": [a for a in acts if a["status"] == "done"][-3:],
                "if_then": [{"if": c.if_text, "then": c.then_text} for c in s.contingencies.all()],
            }
        )
    rows.sort(key=lambda r: (SEVERITY_ORDER[r["severity"]], r["station"]))
    stations = [
        {"number": b.number, "zone": b.zone, "code": b.code, "name": b.name}
        for b in Station.objects.filter(workspace=ws).order_by("number")
    ]
    return {"issues": rows, "stations": stations}
