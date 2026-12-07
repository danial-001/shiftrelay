"""Every endpoint is scoped to the caller's plant: another plant's ids answer 404."""

import pytest

from relay.models import Action, Handover, HandoverEntry, Issue
from relay.services import seed


@pytest.fixture
def other_ward(db):
    ws = seed.create_example_workspace("Body shop · Line 1", "Elsewhere Motors")
    seed.seed_line(ws)
    return ws


@pytest.mark.django_db
def test_cross_plant_ids_are_not_found(plant, other_ward, client_for):
    _, team = plant
    client = client_for(team["daniel"])
    h = Handover.objects.filter(workspace=other_ward, status="submitted").first()
    sealed = Handover.objects.filter(workspace=other_ward, status="acknowledged").first()
    entry = HandoverEntry.objects.filter(handover=h).first()
    issue = Issue.objects.filter(workspace=other_ward, closed_at__isnull=True).first()
    action = Action.objects.filter(issue=issue).first() or Action.objects.filter(issue__workspace=other_ward).first()
    calls = [
        ("get", f"/api/handovers/{h.id}/console", None),
        ("get", f"/api/handovers/{sealed.id}/console", None),
        ("post", f"/api/handovers/{h.id}/opened", {"entry_id": entry.id}),
        ("post", f"/api/handovers/{h.id}/acknowledge", {}),
        ("post", f"/api/handovers/{h.id}/submit", {}),
        ("put", f"/api/entries/{entry.id}/readback", {"text": "x" * 30}),
        ("patch", f"/api/entries/{entry.id}", {"summary": "x"}),
        ("post", f"/api/entries/{entry.id}/corrections", {"text": "xxxxxxxx"}),
        ("patch", f"/api/issues/{issue.id}", {"summary": "x"}),
        ("post", f"/api/issues/{issue.id}/actions", {"text": "x", "owner_label": "x", "due": "08:00"}),
        ("put", f"/api/issues/{issue.id}/contingencies", {"items": []}),
        ("post", f"/api/issues/{issue.id}/observations", {"kind": "torque", "value": 121}),
        ("patch", f"/api/actions/{action.id}", {"due": "09:00"}),
        ("post", f"/api/actions/{action.id}/done", {}),
    ]
    for method, url, body in calls:
        res = getattr(client, method)(url, body, format="json")
        assert res.status_code == 404, (method, url, res.status_code, res.content)
        assert res.json()["error"]["code"] == "not_found"


@pytest.mark.django_db
def test_signed_out_requests_get_401(client):
    res = client.get("/api/handovers/current")
    assert res.status_code == 401
    assert res.json() == {"error": {"code": "signed_out", "message": "Please sign in."}}


@pytest.mark.django_db
def test_console_payload_for_the_incoming_lead(plant, client_for):
    _, team = plant
    res = client_for(team["daniel"]).get("/api/handovers/current")
    assert res.status_code == 200
    data = res.json()
    assert data["handover"]["status"] == "submitted"
    assert data["handover"]["from"]["name"] == "Hannah Weber"
    assert data["me"]["can_acknowledge"] is True
    assert data["progress"] == {
        "opened": 0,
        "total": 5,
        "unread": ["C-14", "T-06", "T-03", "F-23", "F-19"],
        "missing_read_back": ["C-14", "T-06", "T-03", "F-23"],
    }
    first = data["entries"][0]
    assert (first["code"], first["severity"], first["issue"]["title"]) == ("C-14", "stop", "Wheel nut runner")
    recal = first["actions"][0]
    assert recal["label"] == "STUCK 4×"
    assert [t["n"] for t in recal["trail"]] == [0, 1, 2, 3, 4]
    assert recal["trail"][4]["note"] == "Still drifting. Watch the readings overnight."
    assert (first["chart"]["kind"], first["chart"]["threshold"], first["chart"]["bad"]) == ("torque", 118.0, "below")
    assert first["chart"]["out_for_shifts"] == 2
    assert len(first["chart"]["shifts"]) == 6
    assert [b["code"] for b in data["stations"] if b["occupied"]] == ["T-03", "T-06", "C-14", "F-19", "F-23"]


@pytest.mark.django_db
def test_signup_with_example_lands_as_daniel(client):
    client.get("/api/csrf")
    res = client.post(
        "/api/auth/signup",
        {"name": "Ava Lindgren", "email": "ava@example.org", "password": "correct horse battery", "example": True},
        content_type="application/json",
    )
    assert res.status_code == 201, res.content
    me = res.json()
    assert me["real_member"]["role"] == "manager"
    assert me["member"]["name"] == "Daniel Okafor"
    assert {m["name"] for m in me["view_as"]} >= {"Daniel Okafor", "Isabel Moreno", "Ava Lindgren"}
    res = client.post(
        "/api/auth/login", {"email": "ava@example.org", "password": "nope nope nope"}, content_type="application/json"
    )
    assert res.status_code == 400


@pytest.mark.django_db
def test_login_is_throttled(client, django_user_model):
    django_user_model.objects.create_user("t@example.org", "t@example.org", "correct horse battery")
    for _ in range(5):
        assert (
            client.post(
                "/api/auth/login",
                {"email": "t@example.org", "password": "wrong password"},
                content_type="application/json",
            ).status_code
            == 400
        )
    res = client.post(
        "/api/auth/login",
        {"email": "t@example.org", "password": "correct horse battery"},
        content_type="application/json",
    )
    assert res.status_code == 429


@pytest.mark.django_db
def test_health(client):
    assert client.get("/api/health").json()["db"] == "ok"
