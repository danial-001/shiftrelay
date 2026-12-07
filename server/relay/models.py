"""ShiftRelay data model.

One workspace is one assembly line in a plant. Open issues at stations (with actions, if→then plans and
readings) are the live working state. A handover copies that state into snapshot rows (entries) when it is
submitted, and once the incoming shift lead acknowledges it, Postgres refuses any change to it (migration 0002).
"""

from django.conf import settings
from django.db import models
from django.db.models import Q

SEVERITIES = [("stop", "Stop"), ("warn", "Warn"), ("note", "Note")]
KINDS = [("fault", "Fault"), ("quality", "Quality hold"), ("parts", "Parts"), ("safety", "Safety")]
ZONES = {"T": "Trim", "C": "Chassis", "F": "Final"}
SEVERITY_ORDER = {"stop": 0, "warn": 1, "note": 2}


class Workspace(models.Model):
    name = models.CharField(max_length=80)
    plant_name = models.CharField(max_length=80)
    timezone = models.CharField(max_length=64, default="Europe/Berlin")
    station_count = models.PositiveSmallIntegerField(default=24)
    is_example = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=Q(station_count__gte=1, station_count__lte=40), name="station_count_range")
        ]


class Member(models.Model):
    ROLES = [("manager", "Plant manager"), ("shift_lead", "Shift lead"), ("operator", "Operator")]
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="members")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="memberships")
    display_name = models.CharField(max_length=80)
    initials = models.CharField(max_length=3)
    role = models.CharField(max_length=16, choices=ROLES)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["workspace", "user"], name="one_member_per_user")]

    @property
    def can_lead(self) -> bool:
        return self.role in ("manager", "shift_lead")


class Invite(models.Model):
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="invites")
    token_hash = models.CharField(max_length=64, unique=True)
    role = models.CharField(max_length=16, choices=Member.ROLES)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class LoginFailure(models.Model):
    key = models.CharField(max_length=200, db_index=True)
    at = models.DateTimeField(auto_now_add=True, db_index=True)


class ShiftDef(models.Model):
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="shifts")
    name = models.CharField(max_length=20)
    starts_at = models.TimeField()
    ends_at = models.TimeField()
    position = models.PositiveSmallIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["position"]
        constraints = [models.UniqueConstraint(fields=["workspace", "position"], name="shift_position_unique")]

    @property
    def crosses_midnight(self) -> bool:
        return self.ends_at < self.starts_at


class Station(models.Model):
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="stations")
    number = models.PositiveSmallIntegerField()
    zone = models.CharField(max_length=1)
    name = models.CharField(max_length=40, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["number"]
        constraints = [models.UniqueConstraint(fields=["workspace", "number"], name="station_number_unique")]

    @property
    def code(self) -> str:
        return station_code(self.zone, self.number)


def station_code(zone: str, number: int) -> str:
    """T-03, C-14, F-23: the code people say out loud on the line."""
    return f"{zone}-{number:02d}"


def zone_for(number: int, count: int) -> str:
    """Stations split into three equal zones: Trim, Chassis, Final."""
    third = max(1, -(-count // 3))
    return "T" if number <= third else "C" if number <= 2 * third else "F"


class Issue(models.Model):
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="issues")
    station = models.ForeignKey(Station, on_delete=models.CASCADE, related_name="issues")
    title = models.CharField(max_length=80)
    kind = models.CharField(max_length=8, choices=KINDS, default="fault")
    ticket_ref = models.CharField(max_length=24, blank=True, default="")
    detail = models.CharField(max_length=160)
    safety = models.CharField(max_length=120, blank=True, default="")
    subline = models.CharField(max_length=60, blank=True, default="")
    severity = models.CharField(max_length=10, choices=SEVERITIES, default="note")
    summary = models.TextField(blank=True, default="")
    raised_at = models.DateTimeField()
    closed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["station"], condition=Q(closed_at__isnull=True), name="one_open_issue_per_station"
            ),
        ]


class IssueLog(models.Model):
    """Append-only: who changed a station record and what changed."""

    issue = models.ForeignKey(Issue, on_delete=models.CASCADE, related_name="log")
    author = models.ForeignKey(Member, on_delete=models.CASCADE, related_name="+")
    at = models.DateTimeField()
    changes = models.JSONField(default=dict)
    note = models.CharField(max_length=200, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)


class Action(models.Model):
    issue = models.ForeignKey(Issue, on_delete=models.CASCADE, related_name="actions")
    text = models.CharField(max_length=200)
    owner = models.ForeignKey(Member, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    owner_label = models.CharField(max_length=80, blank=True, default="")
    due_label = models.CharField(max_length=16, blank=True, default="")
    status = models.CharField(max_length=6, choices=[("open", "Open"), ("done", "Done")], default="open")
    opened_at = models.DateTimeField()
    done_at = models.DateTimeField(null=True, blank=True)
    note = models.CharField(max_length=200, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["opened_at", "id"]

    @property
    def owner_name(self) -> str:
        return self.owner.display_name if self.owner_id else self.owner_label


class ActionUpdate(models.Model):
    """Append-only: every change to an action."""

    action = models.ForeignKey(Action, on_delete=models.CASCADE, related_name="updates")
    author = models.ForeignKey(Member, on_delete=models.CASCADE, related_name="+")
    at = models.DateTimeField()
    changes = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)


class Contingency(models.Model):
    issue = models.ForeignKey(Issue, on_delete=models.CASCADE, related_name="contingencies")
    if_text = models.CharField(max_length=160)
    then_text = models.CharField(max_length=160)
    position = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["position", "id"]


class Observation(models.Model):
    KINDS = [("torque", "Torque (Nm)"), ("stops", "Stops per hour"), ("cycle", "Cycle time (s)")]
    issue = models.ForeignKey(Issue, on_delete=models.CASCADE, related_name="observations")
    kind = models.CharField(max_length=8, choices=KINDS)
    value = models.DecimalField(max_digits=5, decimal_places=1)
    at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["at"]
        indexes = [models.Index(fields=["issue", "kind", "at"])]


class Handover(models.Model):
    STATUSES = [("draft", "Draft"), ("submitted", "Submitted"), ("acknowledged", "Acknowledged")]
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="handovers")
    shift_def = models.ForeignKey(ShiftDef, on_delete=models.CASCADE, related_name="+")
    shift_date = models.DateField()
    from_member = models.ForeignKey(Member, on_delete=models.CASCADE, related_name="+")
    status = models.CharField(max_length=12, choices=STATUSES, default="draft")
    note = models.CharField(max_length=300, blank=True, default="")
    submitted_at = models.DateTimeField(null=True, blank=True)
    acknowledged_by = models.ForeignKey(Member, null=True, blank=True, on_delete=models.CASCADE, related_name="+")
    acknowledged_at = models.DateTimeField(null=True, blank=True)
    content_hash = models.CharField(max_length=64, blank=True, default="")
    prev_hash = models.CharField(max_length=64, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["workspace", "shift_def", "shift_date"], name="one_handover_per_shift"),
            models.CheckConstraint(condition=~Q(acknowledged_by=models.F("from_member")), name="ack_not_author"),
            models.CheckConstraint(
                condition=Q(status="acknowledged", acknowledged_by__isnull=False, acknowledged_at__isnull=False)
                | ~Q(status="acknowledged"),
                name="ack_has_who_and_when",
            ),
        ]


class HandoverEntry(models.Model):
    handover = models.ForeignKey(Handover, on_delete=models.CASCADE, related_name="entries")
    issue = models.ForeignKey(Issue, on_delete=models.CASCADE, related_name="entries")
    station_number = models.PositiveSmallIntegerField()
    station_code = models.CharField(max_length=6)
    title = models.CharField(max_length=80)
    severity = models.CharField(max_length=10, choices=SEVERITIES)
    summary = models.TextField()
    position = models.PositiveSmallIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["position"]
        constraints = [models.UniqueConstraint(fields=["handover", "issue"], name="one_entry_per_issue")]


class EntryAction(models.Model):
    entry = models.ForeignKey(HandoverEntry, on_delete=models.CASCADE, related_name="actions")
    action = models.ForeignKey(Action, on_delete=models.CASCADE, related_name="snapshots")
    text = models.CharField(max_length=200)
    owner_label = models.CharField(max_length=80)
    due_label = models.CharField(max_length=16, blank=True, default="")
    status_at_handover = models.CharField(max_length=6, choices=[("open", "Open"), ("done", "Done")])
    note = models.CharField(max_length=200, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]
        constraints = [models.UniqueConstraint(fields=["entry", "action"], name="one_snapshot_per_action")]


class EntryContingency(models.Model):
    entry = models.ForeignKey(HandoverEntry, on_delete=models.CASCADE, related_name="contingencies")
    if_text = models.CharField(max_length=160)
    then_text = models.CharField(max_length=160)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]


class ReadBack(models.Model):
    entry = models.OneToOneField(HandoverEntry, on_delete=models.CASCADE, related_name="readback")
    author = models.ForeignKey(Member, on_delete=models.CASCADE, related_name="+")
    text = models.TextField()
    at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)


class Opened(models.Model):
    handover = models.ForeignKey(Handover, on_delete=models.CASCADE, related_name="opened")
    entry = models.ForeignKey(HandoverEntry, on_delete=models.CASCADE, related_name="+")
    member = models.ForeignKey(Member, on_delete=models.CASCADE, related_name="+")
    at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["entry", "member"], name="opened_once")]


class Correction(models.Model):
    entry = models.ForeignKey(HandoverEntry, on_delete=models.CASCADE, related_name="corrections")
    author = models.ForeignKey(Member, on_delete=models.CASCADE, related_name="+")
    text = models.TextField()
    at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["at", "id"]
