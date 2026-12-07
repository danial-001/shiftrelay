"""Compose, submit, read, read back, acknowledge and correct a handover."""

from datetime import datetime
from zoneinfo import ZoneInfo

from django.db import transaction
from django.utils import timezone

from relay.errors import ApiError
from relay.models import (
    SEVERITY_ORDER,
    Action,
    Correction,
    EntryAction,
    EntryContingency,
    Handover,
    HandoverEntry,
    Issue,
    Member,
    Opened,
    ReadBack,
    Workspace,
)

from . import carried, chain, clock

READBACK_MIN = 20


def _hhmm(dt: datetime, ws: Workspace) -> str:
    return dt.astimezone(ZoneInfo(ws.timezone)).strftime("%H:%M")


def _require_lead(member: Member, doing: str) -> None:
    if not member.can_lead:
        raise ApiError(403, "not_allowed", f"Only a shift lead or the plant manager can {doing}.")


def start_draft(member: Member, at: datetime | None = None) -> Handover:
    """Start (or return) the draft for the shift that is running now."""
    _require_lead(member, "start a handover")
    ws = member.workspace
    slot = clock.slot_at(ws, at)
    existing = Handover.objects.filter(workspace=ws, shift_def=slot.shift, shift_date=slot.date).first()
    if existing:
        return existing
    return Handover.objects.create(workspace=ws, shift_def=slot.shift, shift_date=slot.date, from_member=member)


def snapshot(h: Handover, at: datetime) -> int:
    """Copy every open issue into entries, as it is right now."""
    tz = ZoneInfo(h.workspace.timezone)
    shift_start = clock.ShiftSlot(h.shift_def, h.shift_date).start(tz)
    issues = list(
        Issue.objects.filter(workspace=h.workspace, closed_at__isnull=True, raised_at__lte=at)
        .select_related("station")
        .prefetch_related("contingencies")
    )
    # Most urgent first: severity, then the longest-carried open action, then station number.
    counts = carried.carried_counts(h.workspace_id)
    longest: dict[int, int] = {}
    for aid, issue_id in Action.objects.filter(issue__in=issues, status="open").values_list("id", "issue_id"):
        longest[issue_id] = max(longest.get(issue_id, 0), counts.get(aid, 0))
    issues.sort(key=lambda s: (SEVERITY_ORDER[s.severity], -longest.get(s.id, 0), s.station.number))
    for position, issue in enumerate(issues):
        entry = HandoverEntry.objects.create(
            handover=h,
            issue=issue,
            station_number=issue.station.number,
            station_code=issue.station.code,
            title=issue.title,
            severity=issue.severity,
            summary=issue.summary,
            position=position,
        )
        actions = Action.objects.filter(issue=issue, opened_at__lte=at).select_related("owner")
        rows = []
        for a in actions:
            if a.status == "open" or (a.done_at and shift_start <= a.done_at <= at):
                rows.append(
                    EntryAction(
                        entry=entry,
                        action=a,
                        text=a.text,
                        owner_label=a.owner_name,
                        due_label=a.due_label,
                        status_at_handover="open" if a.status == "open" else "done",
                    )
                )
        EntryAction.objects.bulk_create(rows)
        EntryContingency.objects.bulk_create(
            [EntryContingency(entry=entry, if_text=c.if_text, then_text=c.then_text) for c in issue.contingencies.all()]
        )
    return len(issues)


def submit(handover_id: int, member: Member, at: datetime | None = None) -> Handover:
    _require_lead(member, "hand over")
    at = at or timezone.now()
    with transaction.atomic():
        h = (
            Handover.objects.select_for_update()
            .select_related("workspace", "shift_def")
            .get(id=handover_id, workspace=member.workspace)
        )
        if h.status != "draft":
            raise ApiError(409, "already_submitted", "This handover was already handed over.")
        if h.from_member_id != member.id and member.role != "manager":
            raise ApiError(403, "not_allowed", "Only the shift lead who started this handover can hand it over.")
        missing = (
            Action.objects.filter(issue__workspace=h.workspace, issue__closed_at__isnull=True, status="open")
            .select_related("issue__station", "owner")
            .order_by("issue__station__number")
        )
        for a in missing:
            if not a.owner_name or not a.due_label:
                raise ApiError(
                    422,
                    "action_incomplete",
                    f"Station {a.issue.station.code}: “{a.text}” needs an owner and a time.",
                )
        count = snapshot(h, at)
        if count == 0:
            raise ApiError(422, "nothing_open", "There are no open issues to hand over.")
        h.status = "submitted"
        h.submitted_at = at
        h.save(update_fields=["status", "submitted_at"])
    return h


def _incoming_check(h: Handover, member: Member) -> None:
    _require_lead(member, "take a handover")
    if h.from_member_id == member.id:
        raise ApiError(403, "own_handover", "You wrote this handover. Another shift lead must take it.")
    if h.status == "draft":
        raise ApiError(409, "not_submitted", "This handover hasn't been handed over yet.")


def mark_opened(handover_id: int, entry_id: int, member: Member, at: datetime | None = None) -> Opened:
    h = Handover.objects.get(id=handover_id, workspace=member.workspace)
    entry = HandoverEntry.objects.get(id=entry_id, handover=h)
    _incoming_check(h, member)
    with transaction.atomic():
        opened, _ = Opened.objects.get_or_create(
            handover=h, entry=entry, member=member, defaults={"at": at or timezone.now()}
        )
    return opened


def save_readback(entry_id: int, member: Member, text: str, at: datetime | None = None) -> ReadBack:
    entry = HandoverEntry.objects.select_related("handover").get(id=entry_id, handover__workspace=member.workspace)
    _incoming_check(entry.handover, member)
    text = text.strip()
    if len(text) > 1000:
        raise ApiError(400, "too_long", "Keep the read-back under 1,000 characters.")
    with transaction.atomic():
        readback, _ = ReadBack.objects.update_or_create(
            entry=entry, defaults={"author": member, "text": text, "at": at or timezone.now()}
        )
    return readback


def acknowledge(handover_id: int, member: Member, at: datetime | None = None) -> Handover:
    """Seal the handover. Exactly one acknowledgement can win (ADR 004)."""
    at = at or timezone.now()
    with transaction.atomic():
        # Lock order: plant, then handover. The plant lock keeps the seal chain linear.
        Workspace.objects.select_for_update().get(id=member.workspace_id)
        h = (
            Handover.objects.select_for_update()
            .select_related("workspace", "shift_def", "from_member")
            .get(id=handover_id, workspace=member.workspace)
        )
        if h.status == "acknowledged":
            who = Member.objects.get(id=h.acknowledged_by_id).display_name
            raise ApiError(
                409,
                "already_acknowledged",
                f"{who} already acknowledged this handover at {_hhmm(h.acknowledged_at, h.workspace)}.",
            )
        _incoming_check(h, member)
        entries = list(HandoverEntry.objects.filter(handover=h).select_related("readback").order_by("position"))
        opened = set(Opened.objects.filter(handover=h, member=member).values_list("entry_id", flat=True))
        unread = [e for e in entries if e.id not in opened]
        if unread:
            n = len(unread)
            raise ApiError(
                422,
                "stations_unread",
                f"{n} station{'s' if n != 1 else ''} still to read. Start with {unread[0].station_code}.",
            )
        for e in entries:
            rb = getattr(e, "readback", None)
            if e.severity in ("stop", "warn") and (rb is None or len(rb.text.strip()) < READBACK_MIN):
                raise ApiError(
                    422, "readback_missing", f"{e.station_code} needs a read-back before you can acknowledge."
                )
        prev = chain.last_hash(h.workspace_id)
        h.status = "acknowledged"
        h.acknowledged_by = member
        h.acknowledged_at = at
        h.prev_hash = prev
        h.content_hash = chain.compute_hash(h, prev)
        h.save(update_fields=["status", "acknowledged_by", "acknowledged_at", "prev_hash", "content_hash"])
    return h


def add_correction(entry_id: int, member: Member, text: str, at: datetime | None = None) -> Correction:
    text = text.strip()
    if len(text) < 5:
        raise ApiError(400, "too_short", "Write what was wrong and what is right.")
    entry = HandoverEntry.objects.get(id=entry_id, handover__workspace=member.workspace)
    # The database refuses corrections on unsigned handovers (not_sealed:); no Python check needed.
    with transaction.atomic():
        return Correction.objects.create(entry=entry, author=member, text=text[:1000], at=at or timezone.now())


def edit_entry(entry_id: int, member: Member, summary: str) -> HandoverEntry:
    """The author may fix a typo before the handover is acknowledged. After that, Postgres refuses."""
    entry = HandoverEntry.objects.select_related("handover").get(id=entry_id, handover__workspace=member.workspace)
    if entry.handover.from_member_id != member.id and member.role != "manager":
        raise ApiError(403, "not_allowed", "Only the shift lead who wrote this handover can change it.")
    entry.summary = summary.strip()[:2000]
    with transaction.atomic():  # Postgres refuses this once the handover is acknowledged (sealed:)
        entry.save(update_fields=["summary"])
    return entry
