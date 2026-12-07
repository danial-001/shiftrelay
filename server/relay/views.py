"""HTTP API. Thin: every rule lives in services/ or in Postgres."""

import hashlib
import hmac
import secrets
from datetime import timedelta
from decimal import Decimal, InvalidOperation

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model, login, logout
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import connection, transaction
from django.middleware.csrf import get_token
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.authentication import CSRFCheck
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .errors import ApiError
from .models import (
    Action,
    ActionUpdate,
    Contingency,
    Handover,
    HandoverEntry,
    Invite,
    Issue,
    IssueLog,
    LoginFailure,
    Member,
    Observation,
    Workspace,
)
from .services import chain, clock, console, handover, insights, seed

User = get_user_model()
LIMITS = {"members": 25, "stations": 40, "handovers": 2000, "actions": 5000}


# ---------------------------------------------------------------- context


def ctx(request) -> Member:
    """The member acting in this request (the 'View as' member in an example plant)."""
    real = real_member(request)
    acting_id = request.session.get("acting_member_id")
    if acting_id and real.workspace.is_example and real.role == "manager":
        acting = Member.objects.select_related("workspace").filter(id=acting_id, workspace=real.workspace).first()
        if acting:
            return acting
    return real


def real_member(request) -> Member:
    qs = Member.objects.select_related("workspace").filter(user=request.user)
    ws_id = request.session.get("workspace_id")
    m = (qs.filter(workspace_id=ws_id).first() if ws_id else None) or qs.order_by("id").first()
    if not m:
        raise ApiError(403, "no_line", "You aren't on a line yet. Ask your plant manager for an invite link.")
    return m


def require_manager(member: Member) -> None:
    if member.role != "manager":
        raise ApiError(403, "not_allowed", "Only the plant manager can do this.")


def text_field(data, key: str, *, min_len: int = 1, max_len: int = 200, required: bool = True) -> str:
    value = str(data.get(key, "") or "").strip()
    if required and len(value) < min_len:
        raise ApiError(400, "invalid", f"Please fill in {key.replace('_', ' ')}.", field=key)
    if len(value) > max_len:
        raise ApiError(400, "invalid", f"Keep {key.replace('_', ' ')} under {max_len} characters.", field=key)
    return value


# ---------------------------------------------------------------- public


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def health(request):
    with connection.cursor() as cur:
        cur.execute("SELECT 1")
    return Response({"status": "ok", "version": settings.APP_VERSION, "db": "ok"})


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def csrf(request):
    return Response({"csrf": get_token(request)})


def enforce_csrf(request) -> None:
    """Sign-up and sign-in have no session yet, so DRF won't check CSRF for us."""
    check = CSRFCheck(lambda req: None)
    check.process_request(request._request)
    if check.process_view(request._request, None, (), {}):
        raise ApiError(403, "csrf", "Your session expired. Reload the page and try again.")


def _me(request) -> dict:
    real = real_member(request)
    acting = ctx(request)
    ws = real.workspace
    data = {
        "user": {"name": request.user.get_full_name() or request.user.email, "email": request.user.email},
        "member": console.member_json(acting),
        "real_member": console.member_json(real),
        "workspace": {
            "id": ws.id,
            "name": ws.name,
            "plant": ws.plant_name,
            "timezone": ws.timezone,
            "is_example": ws.is_example,
            "station_count": ws.station_count,
        },
        "view_as": None,
    }
    if ws.is_example and real.role == "manager":
        data["view_as"] = [
            console.member_json(m)
            for m in Member.objects.filter(workspace=ws).exclude(role="operator").order_by("role", "display_name")
        ]
    return data


@api_view(["POST"])
@permission_classes([AllowAny])
def signup(request):
    enforce_csrf(request)
    data = request.data
    name = text_field(data, "name", max_len=80)
    email = text_field(data, "email", max_len=200).lower()
    password = str(data.get("password", ""))
    if "@" not in email or "." not in email.split("@")[-1]:
        raise ApiError(400, "invalid", "Enter a valid work email.", field="email")
    if User.objects.filter(username=email).exists():
        raise ApiError(409, "email_taken", "An account with this email already exists. Sign in instead.", field="email")
    try:
        validate_password(password)
    except DjangoValidationError as exc:
        raise ApiError(400, "invalid", exc.messages[0], field="password") from exc
    example = bool(data.get("example", True))
    line_name = text_field(data, "line", max_len=80, required=not example) or "Final assembly · Line 3"
    plant_name = text_field(data, "plant", max_len=80, required=not example) or "Northgate Motors · Plant 2"

    with transaction.atomic():
        first, _, last = name.partition(" ")
        user = User.objects.create_user(
            username=email, email=email, password=password, first_name=first, last_name=last
        )
        initials = "".join(p[0] for p in name.split()[:2]).upper() or "ME"
        if example:
            ws = seed.create_example_workspace(line_name, plant_name)
            team = seed.seed_line(ws)
            Member.objects.create(workspace=ws, user=user, display_name=name, initials=initials, role="manager")
            acting = team["daniel"].id
        else:
            ws = Workspace.objects.create(name=line_name, plant_name=plant_name, timezone=seed.TZ, station_count=24)
            seed.create_shifts(ws)
            seed.create_stations(ws)
            Member.objects.create(workspace=ws, user=user, display_name=name, initials=initials, role="manager")
            acting = None
    login(request, user, backend="django.contrib.auth.backends.ModelBackend")
    request.session["workspace_id"] = ws.id
    if acting:
        request.session["acting_member_id"] = acting
    return Response(_me(request), status=201)


@api_view(["POST"])
@permission_classes([AllowAny])
def login_view(request):
    enforce_csrf(request)
    email = str(request.data.get("email", "")).strip().lower()
    password = str(request.data.get("password", ""))
    ip = request.META.get("HTTP_X_FORWARDED_FOR", request.META.get("REMOTE_ADDR", "")).split(",")[0].strip()
    key = f"{email}|{ip}"
    since = timezone.now() - timedelta(minutes=15)
    if LoginFailure.objects.filter(key=key, at__gte=since).count() >= 5:
        raise ApiError(429, "too_many_attempts", "Too many attempts. Wait 15 minutes and try again.")
    user = authenticate(request, username=email, password=password)
    if not user:
        LoginFailure.objects.create(key=key)
        raise ApiError(400, "bad_login", "That email and password don't match.")
    LoginFailure.objects.filter(key=key).delete()
    login(request, user)
    return Response(_me(request))


@api_view(["POST"])
def logout_view(request):
    logout(request)
    return Response({"ok": True})


@api_view(["GET"])
def me(request):
    return Response(_me(request))


@api_view(["POST"])
def view_as(request):
    real = real_member(request)
    if not (real.workspace.is_example and real.role == "manager"):
        raise ApiError(403, "not_allowed", "“View as” is only for the example plant.")
    target = get_object_or_404(Member, id=request.data.get("member_id"), workspace=real.workspace)
    if target.id == real.id:
        request.session.pop("acting_member_id", None)
    else:
        request.session["acting_member_id"] = target.id
    return Response(_me(request))


# ---------------------------------------------------------------- line (live open issues)


@api_view(["GET"])
def line_state(request):
    m = ctx(request)
    data = console.plant_state(m.workspace)
    data["team"] = [
        console.member_json(x) for x in Member.objects.filter(workspace=m.workspace).order_by("display_name")
    ]
    draft = (
        Handover.objects.filter(workspace=m.workspace, status="draft")
        .select_related("shift_def", "from_member")
        .order_by("-shift_date")
        .first()
    )
    slot = clock.slot_at(m.workspace)
    nxt = clock.next_slot(slot, clock.shifts_of(m.workspace))
    data["slot"] = {
        "shift": slot.shift.name,
        "date": slot.date.isoformat(),
        "next": nxt.shift.name,
        "label": clock.slot_label(slot),
    }
    data["draft"] = (
        {
            "id": draft.id,
            "shift": draft.shift_def.name,
            "date": draft.shift_date.isoformat(),
            "from": console.member_json(draft.from_member),
        }
        if draft
        else None
    )
    return Response(data)


def _issue(member: Member, issue_id: int) -> Issue:
    return get_object_or_404(Issue, id=issue_id, workspace=member.workspace, closed_at__isnull=True)


@api_view(["PATCH"])
def issue_detail(request, issue_id: int):
    m = ctx(request)
    issue = _issue(m, issue_id)
    changes = {}
    if "severity" in request.data:
        sev = request.data["severity"]
        if sev not in ("stop", "warn", "note"):
            raise ApiError(400, "invalid", "Pick stop, warn or note.", field="severity")
        changes["severity"] = [issue.severity, sev]
        issue.severity = sev
    if "summary" in request.data:
        summary = text_field(request.data, "summary", max_len=2000)
        changes["summary"] = [issue.summary, summary]
        issue.summary = summary
    with transaction.atomic():
        issue.save()
        IssueLog.objects.create(issue=issue, author=m, at=timezone.now(), changes=changes)
    return Response({"ok": True})


def _owner(m: Member, data) -> tuple[Member | None, str]:
    owner_id = data.get("owner_id")
    if owner_id:
        return get_object_or_404(Member, id=owner_id, workspace=m.workspace), ""
    return None, text_field(data, "owner_label", max_len=80, required=False)


@api_view(["POST"])
def issue_actions(request, issue_id: int):
    m = ctx(request)
    issue = _issue(m, issue_id)
    if Action.objects.filter(issue__workspace=m.workspace).count() >= LIMITS["actions"]:
        raise ApiError(422, "limit", "This demo plant has reached its action limit.")
    owner, label = _owner(m, request.data)
    with transaction.atomic():
        a = Action.objects.create(
            issue=issue,
            text=text_field(request.data, "text"),
            owner=owner,
            owner_label=label,
            due_label=text_field(request.data, "due", max_len=16, required=False),
            opened_at=timezone.now(),
        )
        ActionUpdate.objects.create(action=a, author=m, at=a.opened_at, changes={"created": a.text})
    return Response({"id": a.id}, status=201)


@api_view(["PATCH"])
def action_detail(request, action_id: int):
    m = ctx(request)
    a = get_object_or_404(Action, id=action_id, issue__workspace=m.workspace)
    changes = {}
    if "text" in request.data:
        changes["text"] = [a.text, text_field(request.data, "text")]
        a.text = changes["text"][1]
    if "due" in request.data:
        changes["due"] = [a.due_label, text_field(request.data, "due", max_len=16, required=False)]
        a.due_label = changes["due"][1]
    if "owner_id" in request.data or "owner_label" in request.data:
        owner, label = _owner(m, request.data)
        changes["owner"] = [a.owner_name, owner.display_name if owner else label]
        a.owner, a.owner_label = owner, label
    with transaction.atomic():
        a.save()
        ActionUpdate.objects.create(action=a, author=m, at=timezone.now(), changes=changes)
    return Response({"ok": True})


@api_view(["POST"])
def action_done(request, action_id: int):
    m = ctx(request)
    a = get_object_or_404(Action, id=action_id, issue__workspace=m.workspace)
    if a.status == "done":
        return Response({"ok": True})
    with transaction.atomic():
        a.status, a.done_at = "done", timezone.now()
        a.save(update_fields=["status", "done_at"])
        ActionUpdate.objects.create(action=a, author=m, at=a.done_at, changes={"status": ["open", "done"]})
    return Response({"ok": True})


@api_view(["PUT"])
def issue_contingencies(request, issue_id: int):
    m = ctx(request)
    issue = _issue(m, issue_id)
    items = request.data.get("items", [])
    if not isinstance(items, list) or len(items) > 8:
        raise ApiError(400, "invalid", "Up to 8 if → then plans per station.")
    with transaction.atomic():
        issue.contingencies.all().delete()
        for i, item in enumerate(items):
            Contingency.objects.create(
                issue=issue,
                if_text=text_field(item, "if", max_len=160),
                then_text=text_field(item, "then", max_len=160),
                position=i,
            )
        IssueLog.objects.create(issue=issue, author=m, at=timezone.now(), changes={"if_then": len(items)})
    return Response({"ok": True})


@api_view(["POST"])
def issue_observations(request, issue_id: int):
    m = ctx(request)
    issue = _issue(m, issue_id)
    kind = request.data.get("kind", "torque")
    if kind not in ("torque", "stops", "cycle"):
        raise ApiError(400, "invalid", "Unknown reading.", field="kind")
    try:
        value = Decimal(str(request.data.get("value")))
    except (InvalidOperation, ValueError) as exc:
        raise ApiError(400, "invalid", "Enter a number.", field="value") from exc
    if not (0 <= value <= 999):
        raise ApiError(400, "invalid", "Enter a reading between 0 and 999.", field="value")
    Observation.objects.create(issue=issue, kind=kind, value=value, at=timezone.now())
    del m
    return Response({"ok": True}, status=201)


# ---------------------------------------------------------------- handovers


@api_view(["GET", "POST"])
def handovers(request):
    m = ctx(request)
    if request.method == "POST":
        if Handover.objects.filter(workspace=m.workspace).count() >= LIMITS["handovers"]:
            raise ApiError(422, "limit", "This demo plant has reached its handover limit.")
        h = handover.start_draft(m)
        return Response({"id": h.id, "status": h.status}, status=201)
    return Response({"handovers": console.handover_list(m.workspace, int(request.GET.get("limit", 60)))})


@api_view(["GET"])
def handover_current(request):
    """The handover the console should open: the newest one waiting, else the newest sealed one."""
    m = ctx(request)
    qs = Handover.objects.filter(workspace=m.workspace).select_related(
        "workspace", "shift_def", "from_member", "acknowledged_by"
    )
    h = (
        qs.filter(status="submitted").order_by("-shift_date", "-shift_def__position").first()
        or qs.filter(status="acknowledged").order_by("-acknowledged_at").first()
    )
    if not h:
        return Response({"handover": None})
    return Response(console.console(h, m))


def _handover(m: Member, handover_id: int) -> Handover:
    return get_object_or_404(
        Handover.objects.select_related("workspace", "shift_def", "from_member", "acknowledged_by"),
        id=handover_id,
        workspace=m.workspace,
    )


@api_view(["GET"])
def handover_console(request, handover_id: int):
    m = ctx(request)
    return Response(console.console(_handover(m, handover_id), m))


@api_view(["POST"])
def handover_submit(request, handover_id: int):
    m = ctx(request)
    _handover(m, handover_id)
    h = handover.submit(handover_id, m)
    return Response({"id": h.id, "status": h.status})


@api_view(["POST"])
def handover_opened(request, handover_id: int):
    m = ctx(request)
    _handover(m, handover_id)
    entry_id = request.data.get("entry_id")
    get_object_or_404(HandoverEntry, id=entry_id, handover_id=handover_id)
    handover.mark_opened(handover_id, int(entry_id), m)
    return Response({"ok": True})


@api_view(["POST"])
def handover_acknowledge(request, handover_id: int):
    m = ctx(request)
    _handover(m, handover_id)
    h = handover.acknowledge(handover_id, m)
    return Response({"id": h.id, "status": h.status, "content_hash": h.content_hash})


@api_view(["GET"])
def handover_verify(request):
    m = ctx(request)
    return Response(chain.verify(m.workspace_id))


@api_view(["PATCH"])
def entry_detail(request, entry_id: int):
    m = ctx(request)
    get_object_or_404(HandoverEntry, id=entry_id, handover__workspace=m.workspace)
    handover.edit_entry(entry_id, m, text_field(request.data, "summary", max_len=2000))
    return Response({"ok": True})


@api_view(["PUT"])
def entry_readback(request, entry_id: int):
    m = ctx(request)
    get_object_or_404(HandoverEntry, id=entry_id, handover__workspace=m.workspace)
    rb = handover.save_readback(entry_id, m, str(request.data.get("text", "")))
    return Response({"text": rb.text, "at": rb.at.isoformat()})


@api_view(["POST"])
def entry_corrections(request, entry_id: int):
    m = ctx(request)
    get_object_or_404(HandoverEntry, id=entry_id, handover__workspace=m.workspace)
    c = handover.add_correction(entry_id, m, str(request.data.get("text", "")))
    return Response({"id": c.id, "text": c.text, "by": m.display_name, "at": c.at.isoformat()}, status=201)


@api_view(["GET"])
def insights_view(request):
    m = ctx(request)
    return Response(insights.insights(m.workspace))


# ---------------------------------------------------------------- team & settings


@api_view(["GET"])
def team(request):
    m = ctx(request)
    members = Member.objects.filter(workspace=m.workspace).order_by("role", "display_name")
    return Response(
        {
            "members": [console.member_json(x) for x in members],
            "limits": LIMITS,
            "shifts": console.shifts_json(m.workspace),
        }
    )


@api_view(["POST"])
def team_invites(request):
    m = ctx(request)
    require_manager(m)
    role = request.data.get("role", "operator")
    if role not in ("shift_lead", "operator", "manager"):
        raise ApiError(400, "invalid", "Unknown role.", field="role")
    token = secrets.token_urlsafe(24)
    Invite.objects.create(
        workspace=m.workspace,
        role=role,
        token_hash=hashlib.sha256(token.encode()).hexdigest(),
        expires_at=timezone.now() + timedelta(days=7),
    )
    return Response({"token": token, "path": f"/join/{token}", "expires_in_days": 7}, status=201)


@api_view(["POST"])
def join(request, token: str):
    digest = hashlib.sha256(token.encode()).hexdigest()
    with transaction.atomic():
        invite = Invite.objects.select_for_update().filter(token_hash=digest).first()
        if not invite or invite.used_at or invite.expires_at < timezone.now():
            raise ApiError(410, "invite_expired", "This invite link has expired or was already used.")
        if Member.objects.filter(workspace=invite.workspace).count() >= LIMITS["members"]:
            raise ApiError(422, "limit", "This plant has reached its member limit.")
        if Member.objects.filter(workspace=invite.workspace, user=request.user).exists():
            raise ApiError(409, "already_member", "You're already on this plant.")
        name = request.user.get_full_name() or request.user.email
        Member.objects.create(
            workspace=invite.workspace,
            user=request.user,
            display_name=name,
            initials="".join(p[0] for p in name.split()[:2]).upper(),
            role=invite.role,
        )
        invite.used_at = timezone.now()
        invite.save(update_fields=["used_at"])
    request.session["workspace_id"] = invite.workspace_id
    request.session.pop("acting_member_id", None)
    return Response(_me(request))


@api_view(["PATCH", "DELETE"])
def workspace_detail(request):
    real = real_member(request)
    require_manager(real)
    ws = real.workspace
    if request.method == "DELETE":
        if str(request.data.get("confirm", "")).strip() != ws.name:
            raise ApiError(400, "confirm", f"Type the plant name “{ws.name}” to delete it.", field="confirm")
        purge_workspace(ws)
        logout(request)
        return Response({"ok": True})
    if "name" in request.data:
        ws.name = text_field(request.data, "name", max_len=80)
    if "plant" in request.data:
        ws.plant_name = text_field(request.data, "plant", max_len=80)
    ws.save()
    return Response(_me(request))


def purge_workspace(ws: Workspace) -> None:
    """The one path that may remove sealed handovers: the whole plant goes, in one transaction."""
    with transaction.atomic():
        with connection.cursor() as cur:
            cur.execute("SET LOCAL shiftrelay.purge = 'on'")
        users = [m.user for m in ws.members.select_related("user")]
        ws.delete()
        with connection.cursor() as cur:
            # Switch it off at once, even if a caller wrapped us in a larger transaction.
            cur.execute("SET LOCAL shiftrelay.purge = 'off'")
        for u in users:
            if not u.memberships.exists():
                u.delete()


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def admin_reset(request):
    """Delete and re-seed the shared hosted demo (Daniel, Isabel, Hannah can sign in with DEMO_PASSWORD)."""
    secret = settings.RESET_SECRET
    given = request.headers.get("X-Reset-Secret", "")
    if not secret or not hmac.compare_digest(secret, given):
        raise ApiError(403, "forbidden", "Not allowed.")
    if not settings.DEMO_PASSWORD:
        raise ApiError(500, "config", "DEMO_PASSWORD is not set.")
    old = Workspace.objects.filter(members__user__username=f"daniel.okafor@{seed.DEMO_DOMAIN}").distinct()
    for ws in old:
        purge_workspace(ws)
    ws = seed.create_example_workspace()
    seed.seed_line(ws, login_domain=seed.DEMO_DOMAIN, password=settings.DEMO_PASSWORD)
    return Response({"ok": True, "workspace": ws.id})
