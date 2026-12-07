"""The Northgate example: a fictional car assembly line with a week of sealed shift handovers.

Nothing here sets a carried count. The seed only writes what happened (when each action was opened and
closed, and which handovers were signed); "STUCK 4×" on C-14 then comes out of the real SQL query.
All dates are relative to today, so the demo always opens on this morning's Night → Morning handover.
"""

import secrets
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone

from relay.models import (
    SEVERITY_ORDER,
    Action,
    Correction,
    EntryAction,
    EntryContingency,
    Handover,
    HandoverEntry,
    Issue,
    IssueLog,
    Member,
    Observation,
    Opened,
    ReadBack,
    ShiftDef,
    Station,
    Workspace,
    station_code,
    zone_for,
)

from . import chain
from .handover import snapshot

TZ = "Europe/Berlin"
DEMO_DOMAIN = "northgate.example"

TEAM = [
    # key, name, initials, role, email local part
    ("daniel", "Daniel Okafor", "DO", "shift_lead", "daniel.okafor"),  # mornings
    ("isabel", "Isabel Moreno", "IM", "shift_lead", "isabel.moreno"),  # afternoons
    ("hannah", "Hannah Weber", "HW", "shift_lead", "hannah.weber"),  # nights
    ("marcus", "Marcus Lindqvist", "ML", "operator", "marcus.lindqvist"),  # maintenance
    ("chloe", "Chloe Martin", "CM", "operator", "chloe.martin"),  # quality
    ("tomas", "Tomás Rivera", "TR", "operator", "tomas.rivera"),  # line team
]

STATION_NAMES = [
    "Wiring harness",
    "Headliner",
    "Door seals",
    "Instrument panel",
    "Carpets",
    "Windshield glazing",
    "Seats",
    "Doors on",
    "Powertrain marriage",
    "Exhaust",
    "Fluid fill",
    "Struts",
    "Fuel tank",
    "Wheel nut runner",
    "Wheel check",
    "Underbody",
    "Bumpers",
    "Lamps",
    "Interior trim",
    "Electrical test",
    "Headlamp aim",
    "Wheel alignment",
    "Paint audit",
    "Water test",
]

# Shifts: Morning 06:00–14:30, Afternoon 14:00–22:30, Night 22:00–06:30. The 30 minutes of overlap is
# the handover window. A handover is named after the outgoing shift.
SHIFTS = [("Morning", time(6), time(14, 30)), ("Afternoon", time(14), time(22, 30)), ("Night", time(22), time(6, 30))]
SHIFT_START = {"M": "06:00", "A": "14:00", "N": "22:00"}


@dataclass
class A:
    """An action. Times are (day offset from today, "HH:MM") in plant time."""

    text: str
    owner: str  # team key, or a free-text label such as "Tool supplier"
    due: str
    opened: tuple[int, str]
    done: tuple[int, str] | None = None
    note: str = ""
    notes: dict[tuple[int, str], str] = field(default_factory=dict)  # handover slot -> note when handed over


@dataclass
class P:
    """An issue at a station."""

    station: int
    title: str
    kind: str
    ref: str
    detail: str
    subline: str
    severity: str
    summary: str
    raised: tuple[int, str]
    closed: tuple[int, str] | None = None
    safety: str = ""
    actions: list[A] = field(default_factory=list)
    ifs: list[tuple[str, str]] = field(default_factory=list)
    # Earlier states for history snapshots: (from (day, "HH:MM"), severity, summary)
    history: list[tuple[tuple[int, str], str, str]] = field(default_factory=list)
    reading: str = "torque"
    readings: list[tuple[tuple[int, str], float]] = field(default_factory=list)


def _torque_readings() -> list[tuple[tuple[int, str], float]]:
    """Every two hours for two days: 125 Nm drifting down, below the 118 Nm limit in the last night shift."""
    values = [
        125.6,
        125.1,
        125.4,
        124.9,
        124.6,
        124.8,
        124.2,
        123.9,
        123.5,
        123.6,
        123.0,
        122.6,
        122.1,
        121.7,
        121.0,
        120.6,
        120.2,
        119.8,
        119.4,
        119.1,
        118.6,
        118.3,
        117.4,
        116.2,
        115.1,
        114.2,
    ]
    out = []
    for i, v in enumerate(values[:24]):
        hours = i * 2
        out.append(((-2 + hours // 24, f"{hours % 24:02d}:10"), v))
    out += [((0, "01:40"), 116.2), ((0, "03:20"), 115.1), ((0, "05:10"), 114.2)]
    return out


FEATURED = [
    P(
        14,
        "Wheel nut runner",
        "fault",
        "MX-2304",
        "Nutrunner reads low on wheel nuts",
        "Hand torque check at C-15",
        "stop",
        "Nutrunner reads 3% low on 3 of 5 spindles. Andon pulled at 05:10 and every car since is re-torqued by "
        "hand at C-15. 31 minutes of downtime this shift.",
        (-2, "15:20"),
        safety="Lock out the nutrunner before touching the spindles.",
        actions=[
            A(
                "Re-calibrate the nutrunner with the tool supplier",
                "marcus",
                "07:30",
                (-2, "15:20"),
                note="Spindle 3 drifting low. Supplier technician requested.",
                notes={
                    (-2, "A"): "Supplier not booked yet. Handed over open.",
                    (-2, "N"): "Swapped spindle 3 at 02:40, no change.",
                    (-1, "M"): "Supplier booked for tomorrow 07:30.",
                    (-1, "A"): "Still drifting. Watch the readings overnight.",
                },
            ),
            A(
                "Quality check on the last 40 cars built before 05:10",
                "chloe",
                "09:00",
                (-1, "16:30"),
                note="Asked for when the readings went under 120 Nm.",
                notes={(-1, "A"): "Not started, quality team on another audit."},
            ),
            A(
                "Hand torque check on every car at C-15",
                "tomas",
                "Every car",
                (0, "05:10"),
                note="Started with the andon.",
            ),
            A("Swap spindle 3", "marcus", "03:00", (-2, "23:00"), done=(-1, "02:40"), note="Swapped, no change."),
        ],
        ifs=[
            ("Any spindle reads below 115 Nm", "Stop the line and call maintenance on radio channel 2"),
            ("Supplier not on site by 08:00", "Plant manager approves the spare nutrunner from stores"),
        ],
        history=[
            (
                (-2, "15:20"),
                "warn",
                "Spindle 3 reads 121 Nm: inside the limit but drifting down. Supplier technician requested.",
            ),
            ((-1, "06:10"), "warn", "Spindle 3 at 119 Nm after the swap. Supplier booked for tomorrow 07:30."),
            ((-1, "22:10"), "warn", "Two spindles near 118 Nm. Readings every hour overnight."),
        ],
        readings=_torque_readings(),
    ),
    P(
        6,
        "Glazing robot",
        "fault",
        "MX-2291",
        "Primer bead skips on the windshield",
        "6 stops last shift",
        "warn",
        "Primer bead skips on the windshield bonding robot. 6 stops last shift, 41 minutes lost. "
        "Glass is checked by hand before the car moves on.",
        (-1, "09:40"),
        actions=[
            A(
                "Clean and re-teach the primer nozzle path",
                "marcus",
                "08:00",
                (-1, "09:40"),
                note="Bead gaps on 3 cars.",
                notes={
                    (-1, "M"): "Nozzle ordered from stores.",
                    (-1, "A"): "Nozzle arrived. Fit planned for the morning.",
                },
            ),
        ],
        ifs=[("Bead skips on 2 cars in a row", "Stop T-06 and call the robot technician")],
        history=[((-1, "09:40"), "warn", "Primer bead skips on 3 cars. Hand check on glass started.")],
        reading="stops",
        readings=[
            ((-2, "08:00"), 0),
            ((-2, "12:00"), 1),
            ((-2, "16:00"), 0),
            ((-2, "20:00"), 1),
            ((-1, "00:00"), 0),
            ((-1, "04:00"), 1),
            ((-1, "08:00"), 2),
            ((-1, "10:00"), 4),
            ((-1, "12:00"), 3),
            ((-1, "16:00"), 4),
            ((-1, "20:00"), 3),
            ((0, "00:00"), 5),
            ((0, "02:00"), 4),
            ((0, "04:00"), 6),
        ],
    ),
    P(
        3,
        "Door seal kits",
        "parts",
        "PO 7731",
        "2 hours of stock left at 06:00",
        "Truck due 08:40",
        "warn",
        "2 hours of door seal kits left at 06:00. The truck is due at 08:40, so the line runs out near 08:00 "
        "unless the truck is early or stores finds spares.",
        (-1, "20:00"),
        actions=[
            A(
                "Confirm the truck's arrival time with logistics",
                "daniel",
                "07:00",
                (-1, "20:00"),
                note="Supplier truck delayed at the border.",
                notes={(-1, "A"): "Logistics says 08:40, not confirmed."},
            ),
        ],
        ifs=[("Truck not at gate 4 by 07:15", "Ask stores for the 2 spare boxes and slow the line to 52 jobs an hour")],
        history=[((-1, "20:00"), "warn", "Truck delayed. 6 hours of kits left at 20:00.")],
    ),
    P(
        23,
        "Paint audit",
        "quality",
        "QH-0412",
        "12 cars held for orange peel on the roof",
        "Parked in yard B",
        "warn",
        "12 cars held in yard B for orange peel on the roof. Paint shop told at 03:15. The VIN list is on the "
        "hold ticket.",
        (0, "03:15"),
        actions=[
            A(
                "Quality engineer to inspect the 12 held cars",
                "chloe",
                "10:00",
                (0, "03:20"),
                note="Hold ticket QH-0412.",
            )
        ],
        ifs=[("More than 20 cars on hold", "Tell the plant manager and stop releasing cars to yard B")],
    ),
    P(
        19,
        "Floor at F-19",
        "safety",
        "",
        "Oil spot cleaned",
        "Cone in place",
        "note",
        "Oil spot near F-19 cleaned at 04:30. The cone stays until the floor is dry.",
        (0, "04:30"),
        actions=[A("Remove the cone once the floor is dry", "tomas", "07:00", (0, "04:35"), note="Cleaned at 04:30.")],
    ),
]

PAST = [
    P(
        11,
        "Brake fluid fill",
        "fault",
        "MX-2260",
        "Fill nozzle leaking",
        "Nozzle seal worn",
        "warn",
        "Brake fluid fill nozzle drips after each car. Tray under the nozzle, floor checked every hour.",
        (-6, "10:20"),
        closed=(-4, "11:00"),
        actions=[
            A(
                "Replace the fill nozzle seal",
                "marcus",
                "14:00",
                (-6, "10:30"),
                done=(-4, "10:40"),
                note="Seal kit ordered.",
                notes={(-6, "M"): "Seal kit not in stores.", (-6, "A"): "Kit due tomorrow."},
            )
        ],
        ifs=[("Fluid on the floor", "Stop C-11, clean up, call maintenance")],
    ),
    P(
        21,
        "Headlamp aim camera",
        "quality",
        "QH-0398",
        "Camera rejects good cars",
        "Manual aim check",
        "stop",
        "Aim camera rejects about 1 car in 5 that passes the manual check. Manual check on every car.",
        (-5, "07:30"),
        closed=(-4, "15:00"),
        actions=[
            A(
                "Re-calibrate the aim camera",
                "Camera supplier",
                "12:00",
                (-5, "07:40"),
                done=(-4, "14:30"),
                note="Supplier called.",
            )
        ],
        ifs=[("Manual check also fails", "Hold the car in the repair bay")],
    ),
    P(
        2,
        "Headliner kits",
        "parts",
        "PO 7690",
        "Wrong colour delivered",
        "Grey instead of black",
        "warn",
        "Supplier sent grey headliners for the black trim cars. 3 hours of black kits left.",
        (-7, "08:10"),
        closed=(-6, "09:00"),
        actions=[
            A(
                "Swap the delivery with the supplier",
                "daniel",
                "12:00",
                (-7, "08:15"),
                done=(-7, "13:30"),
                note="Called supplier.",
            )
        ],
    ),
    P(
        12,
        "Strut lift assist",
        "safety",
        "",
        "Lift assist slow to release",
        "Two-person lift",
        "note",
        "Lift assist slow to release the strut. Two-person lift until it is fixed.",
        (-4, "18:00"),
        closed=(-2, "10:00"),
        actions=[
            A("Service the lift assist", "marcus", "Next stop", (-4, "18:10"), done=(-2, "09:30"), note="Logged.")
        ],
    ),
    P(
        24,
        "Water test booth",
        "fault",
        "MX-2281",
        "Nozzle 7 blocked",
        "Leak check by hand",
        "warn",
        "Nozzle 7 in the water booth is blocked. Rear doors checked for leaks by hand.",
        (-3, "13:00"),
        closed=(-1, "12:00"),
        actions=[
            A(
                "Clear nozzle 7 at the next stop",
                "marcus",
                "Next stop",
                (-3, "13:10"),
                done=(-1, "11:20"),
                note="Blocked with scale.",
                notes={
                    (-3, "M"): "No stop yet.",
                    (-3, "A"): "Line didn't stop.",
                    (-3, "N"): "Planned for the weekend stop.",
                },
            )
        ],
        ifs=[("Leak found on a rear door", "Send the car to the repair bay")],
    ),
]

# Who hands over to whom, by outgoing shift. Two acknowledgements in the week came late.
ROTA = {"M": ("daniel", "isabel"), "A": ("isabel", "hannah"), "N": ("hannah", "daniel")}
LATE = {(-5, "A"): 44, (-3, "N"): 41}
# (day offset, outgoing shift "M"/"A"/"N", from key, to key, minutes after window start that it was acknowledged)
SEALED = [
    (day, kind, *ROTA[kind], LATE.get((day, kind), 5 + (abs(day) * 7 + "MAN".index(kind) * 3) % 9))
    for day in range(-7, 0)
    for kind in "MAN"
    if (day, kind) != (-1, "N")
]
CURRENT = (-1, "N", "hannah")


def anchor_date(now: datetime | None = None) -> date:
    """'Today' for the demo: before 06:03 plant time, this morning's handover (06:02) hasn't happened yet."""
    local = (now or timezone.now()).astimezone(ZoneInfo(TZ))
    return local.date() if local.time() >= time(6, 3) else local.date() - timedelta(days=1)


class Seeder:
    def __init__(self, ws: Workspace, today: date):
        self.ws = ws
        self.today = today
        self.tz = ZoneInfo(ws.timezone)
        self.members: dict[str, Member] = {}
        self.shifts: dict[str, ShiftDef] = {}

    def t(self, at: tuple[int, str]) -> datetime:
        day, hhmm = at
        h, m = (int(x) for x in hhmm.split(":"))
        return datetime.combine(self.today + timedelta(days=day), time(h, m), tzinfo=self.tz)

    def window_start(self, day: int, kind: str) -> datetime:
        """When the next shift starts (the handover window opens)."""
        return {"M": self.t((day, "14:00")), "A": self.t((day, "22:00")), "N": self.t((day + 1, "06:00"))}[kind]

    def slot_time(self, day: int, kind: str) -> datetime:
        """When the handover of that outgoing shift was submitted."""
        return self.window_start(day, kind) + timedelta(minutes=2)


def create_shifts(ws: Workspace) -> dict[str, ShiftDef]:
    return {
        name[0]: ShiftDef.objects.create(workspace=ws, name=name, starts_at=start, ends_at=end, position=i)
        for i, (name, start, end) in enumerate(SHIFTS)
    }


def create_stations(ws: Workspace) -> dict[int, Station]:
    n = ws.station_count
    return {
        i: Station.objects.create(
            workspace=ws,
            number=i,
            zone=zone_for(i, n),
            name=STATION_NAMES[i - 1] if n == len(STATION_NAMES) else "",
        )
        for i in range(1, n + 1)
    }


def _team_users(login_domain: str | None, password: str | None) -> dict[str, object]:
    User = get_user_model()
    users = {}
    suffix = secrets.token_hex(4)
    for key, name, _initials, _role, local in TEAM:
        email = f"{local}@{login_domain}" if login_domain else f"{local}.{suffix}@example.invalid"
        user, _ = User.objects.get_or_create(username=email, defaults={"email": email})
        first, last = name.split(" ", 1)
        user.first_name, user.last_name, user.email = first, last, email
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save()
        users[key] = user
    return users


def _lower_first(text: str) -> str:
    return text[:1].lower() + text[1:]


@transaction.atomic
def seed_line(
    ws: Workspace,
    *,
    today: date | None = None,
    login_domain: str | None = None,
    password: str | None = None,
) -> dict[str, Member]:
    """Fill an empty workspace with Northgate Line 3. Returns the team members by key."""
    s = Seeder(ws, today or anchor_date())
    s.shifts = create_shifts(ws)

    users = _team_users(login_domain, password)
    for key, name, initials, role, _ in TEAM:
        s.members[key] = Member.objects.create(
            workspace=ws, user=users[key], display_name=name, initials=initials, role=role
        )

    stations = create_stations(ws)

    issues: list[tuple[P, Issue, list[tuple[A, Action]]]] = []
    for p in list(FEATURED) + list(PAST):
        issue = Issue.objects.create(
            workspace=ws,
            station=stations[p.station],
            title=p.title,
            kind=p.kind,
            ticket_ref=p.ref,
            detail=p.detail,
            safety=p.safety,
            subline=p.subline,
            severity=p.severity,
            summary=p.summary,
            raised_at=s.t(p.raised),
            closed_at=s.t(p.closed) if p.closed else None,
        )
        acts = []
        for a in p.actions:
            owner = s.members.get(a.owner)
            acts.append(
                (
                    a,
                    Action.objects.create(
                        issue=issue,
                        text=a.text,
                        owner=owner,
                        owner_label="" if owner else a.owner,
                        due_label=a.due,
                        status="done" if a.done else "open",
                        opened_at=s.t(a.opened),
                        done_at=s.t(a.done) if a.done else None,
                        note=a.note,
                    ),
                )
            )
        for i, (when, then) in enumerate(p.ifs):
            issue.contingencies.create(if_text=when, then_text=then, position=i)
        Observation.objects.bulk_create(
            [Observation(issue=issue, kind=p.reading, value=v, at=s.t(at)) for at, v in p.readings]
        )
        IssueLog.objects.create(
            issue=issue,
            author=s.members["hannah"],
            at=s.t(p.raised),
            note="Raised",
            changes={"severity": p.history[0][1] if p.history else p.severity},
        )
        issues.append((p, issue, acts))

    # A week of signed handovers, oldest first.
    for day, kind, from_key, to_key, ack_after in SEALED:
        at = s.slot_time(day, kind)
        h = Handover.objects.create(
            workspace=ws,
            shift_def=s.shifts[kind],
            shift_date=s.today + timedelta(days=day),
            from_member=s.members[from_key],
            status="submitted",
            submitted_at=at,
        )
        _snapshot_history(s, h, at, issues, (day, kind))
        ack_at = s.window_start(day, kind) + timedelta(minutes=ack_after)
        incoming = s.members[to_key]
        entries = list(h.entries.prefetch_related("actions", "contingencies"))
        Opened.objects.bulk_create(
            [
                Opened(handover=h, entry=e, member=incoming, at=ack_at - timedelta(seconds=20 * (len(entries) - i)))
                for i, e in enumerate(entries)
            ]
        )
        readbacks = []
        for e in entries:
            if e.severity in ("stop", "warn"):
                first = next((x for x in e.actions.all() if x.status_at_handover == "open"), None)
                plan = next(iter(e.contingencies.all()), None)
                text = (
                    f"I have {e.station_code}. "
                    + (f"{first.text}: {first.owner_label}, {first.due_label}." if first else "I'll check it first.")
                    + (f" If {_lower_first(plan.if_text)}: {_lower_first(plan.then_text)}." if plan else "")
                )
                readbacks.append(ReadBack(entry=e, author=incoming, text=text, at=ack_at - timedelta(seconds=30)))
        ReadBack.objects.bulk_create(readbacks)
        prev = chain.last_hash(ws.id)
        h.status, h.acknowledged_by, h.acknowledged_at, h.prev_hash = "acknowledged", incoming, ack_at, prev
        h.content_hash = chain.compute_hash(h, prev)
        h.save(update_fields=["status", "acknowledged_by", "acknowledged_at", "prev_hash", "content_hash"])

        if (day, kind) == (-2, "N"):
            entry = h.entries.get(station_number=14)
            Correction.objects.create(
                entry=entry,
                author=s.members["hannah"],
                at=ack_at + timedelta(minutes=8),
                text="Spindle 3 read 119 Nm at 02:00, not 121 Nm.",
            )

    # This morning's handover: handed over by the night lead, waiting for the morning lead.
    day, kind, from_key = CURRENT
    h = Handover.objects.create(
        workspace=ws,
        shift_def=s.shifts[kind],
        shift_date=s.today + timedelta(days=day),
        from_member=s.members[from_key],
        status="draft",
    )
    at = s.slot_time(day, kind)
    snapshot(h, at)
    h.status, h.submitted_at = "submitted", at
    h.save(update_fields=["status", "submitted_at"])
    return s.members


def _state_at(p: P, at: datetime, s: Seeder) -> tuple[str, str]:
    """The issue as it was at `at`: the latest history point before it, else the current record."""
    chosen = (p.severity, p.summary)
    for start, sev, text in p.history:
        if s.t(start) <= at:
            chosen = (sev, text)
    if p.history and s.t(p.history[0][0]) > at:
        return p.severity, p.summary
    return chosen


def _snapshot_history(s: Seeder, h: Handover, at: datetime, issues, slot_key) -> None:
    shift_start = s.t((slot_key[0], SHIFT_START[slot_key[1]]))
    present = []
    for p, issue, acts in issues:
        if issue.raised_at <= at and (issue.closed_at is None or issue.closed_at > at):
            sev, summary = _state_at(p, at, s)
            present.append((SEVERITY_ORDER[sev], p.station, p, issue, acts, sev, summary))
    present.sort(key=lambda x: (x[0], x[1]))
    n = s.ws.station_count
    entries = HandoverEntry.objects.bulk_create(
        [
            HandoverEntry(
                handover=h,
                issue=issue,
                station_number=station,
                station_code=station_code(zone_for(station, n), station),
                title=p.title,
                severity=sev,
                summary=summary,
                position=position,
            )
            for position, (_, station, p, issue, acts, sev, summary) in enumerate(present)
        ]
    )
    rows, plans = [], []
    for entry, (_, _station, p, _issue, acts, _sev, _summary) in zip(entries, present, strict=True):
        for a, action in acts:
            if action.opened_at > at:
                continue
            if action.done_at and action.done_at <= at:
                if action.done_at < shift_start:
                    continue
                status = "done"
            else:
                status = "open"
            rows.append(
                EntryAction(
                    entry=entry,
                    action=action,
                    text=action.text,
                    owner_label=action.owner_name,
                    due_label=action.due_label,
                    status_at_handover=status,
                    note=a.notes.get(slot_key, "Handed over open." if status == "open" else "Done this shift."),
                )
            )
        plans.extend(EntryContingency(entry=entry, if_text=w, then_text=t) for w, t in p.ifs)
    EntryAction.objects.bulk_create(rows)
    EntryContingency.objects.bulk_create(plans)


def create_example_workspace(
    name: str = "Final assembly · Line 3", plant: str = "Northgate Motors · Plant 2"
) -> Workspace:
    return Workspace.objects.create(name=name, plant_name=plant, timezone=TZ, station_count=24, is_example=True)
