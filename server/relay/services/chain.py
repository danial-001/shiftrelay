"""Seal hashes: content_hash = sha256(prev_hash + canonical_json(handover))."""

import hashlib

from django.db.models import Prefetch

from relay.models import EntryAction, Handover, HandoverEntry

from .canonical import canonical_json

GENESIS = "0" * 64


def seal_hash(prev_hash: str, document_json: str) -> str:
    return hashlib.sha256((prev_hash + document_json).encode("utf-8")).hexdigest()


def handover_document(h: Handover) -> dict:
    """Everything the incoming shift lead agreed to, in a fixed shape."""
    entries = (
        HandoverEntry.objects.filter(handover=h)
        .select_related("readback", "readback__author")
        .prefetch_related(Prefetch("actions", queryset=EntryAction.objects.order_by("id")), "contingencies")
        .order_by("position")
    )
    return {
        "handover": h.id,
        "workspace": h.workspace_id,
        "shift": h.shift_def.name,
        "date": h.shift_date,
        "from": h.from_member.display_name,
        "to": h.acknowledged_by.display_name if h.acknowledged_by_id else None,
        "submitted_at": h.submitted_at,
        "acknowledged_at": h.acknowledged_at,
        "entries": [
            {
                "station": e.station_code,
                "issue": e.title,
                "severity": e.severity,
                "summary": e.summary,
                "actions": [
                    {"text": a.text, "owner": a.owner_label, "due": a.due_label, "status": a.status_at_handover}
                    for a in e.actions.all()
                ],
                "if_then": [{"if": c.if_text, "then": c.then_text} for c in e.contingencies.all()],
                "read_back": (
                    {"by": e.readback.author.display_name, "text": e.readback.text} if hasattr(e, "readback") else None
                ),
            }
            for e in entries
        ],
    }


def compute_hash(h: Handover, prev_hash: str) -> str:
    return seal_hash(prev_hash, canonical_json(handover_document(h)))


def chain_order(workspace_id: int):
    return (
        Handover.objects.filter(workspace_id=workspace_id, status="acknowledged")
        .select_related("shift_def", "from_member", "acknowledged_by")
        .order_by("acknowledged_at", "id")
    )


def last_hash(workspace_id: int) -> str:
    last = (
        Handover.objects.filter(workspace_id=workspace_id, status="acknowledged")
        .order_by("-acknowledged_at", "-id")
        .values_list("content_hash", flat=True)
        .first()
    )
    return last or GENESIS


def verify(workspace_id: int) -> dict:
    prev = GENESIS
    count = 0
    for h in chain_order(workspace_id):
        if h.prev_hash != prev or compute_hash(h, prev) != h.content_hash:
            return {
                "ok": False,
                "count": count,
                "first_broken": {"id": h.id, "shift": h.shift_def.name, "date": h.shift_date.isoformat()},
            }
        prev = h.content_hash
        count += 1
    return {"ok": True, "count": count, "head": prev}
