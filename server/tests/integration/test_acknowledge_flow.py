"""Seeded demo, the full acknowledge flow, the race, and the seal chain."""

import threading
from datetime import datetime, time
from zoneinfo import ZoneInfo

import pytest
from django.db import connection, connections

from relay.errors import ApiError
from relay.models import Action, Handover, HandoverEntry, Workspace
from relay.services import carried, chain, handover, seed
from relay.views import purge_workspace
from tests.conftest import raw


def midday():
    return datetime.combine(seed.anchor_date(), time(12), tzinfo=ZoneInfo(seed.TZ))


READ_BACK = "I have it: hand torque at C-15 on every car until the 07:30 re-calibration passes."


def take(h: Handover, member) -> None:
    for e in h.entries.all():
        handover.mark_opened(h.id, e.id, member)
        if e.severity in ("stop", "warn"):
            handover.save_readback(e.id, member, READ_BACK)


@pytest.mark.django_db
def test_seeded_demo_counts_come_from_history(plant):
    ws, _ = plant
    counts = carried.carried_counts(ws.id)
    by_text = {a.text: counts.get(a.id, 0) for a in Action.objects.filter(issue__workspace=ws, status="open")}
    assert by_text["Re-calibrate the nutrunner with the tool supplier"] == 4
    assert carried.label(by_text["Re-calibrate the nutrunner with the tool supplier"]) == "STUCK 4×"
    assert carried.label(by_text["Clean and re-teach the primer nozzle path"]) == "CARRIED 2×"
    assert by_text["Confirm the truck's arrival time with logistics"] == 1
    assert by_text["Quality check on the last 40 cars built before 05:10"] == 1
    assert by_text["Hand torque check on every car at C-15"] == 0
    assert chain.verify(ws.id) == {"ok": True, "count": 20, "head": chain.last_hash(ws.id)}


@pytest.mark.django_db
def test_acknowledge_seals_and_extends_the_chain(current, plant, client_for):
    ws, team = plant
    daniel = team["daniel"]
    take(current, daniel)
    h = handover.acknowledge(current.id, daniel)
    assert h.status == "acknowledged" and h.acknowledged_by == daniel
    assert (
        h.prev_hash
        == Handover.objects.filter(workspace=ws, status="acknowledged")
        .exclude(id=h.id)
        .order_by("-acknowledged_at")
        .first()
        .content_hash
    )
    assert chain.verify(ws.id)["count"] == 21
    # Now the re-calibration has been passed on through 5 sealed handovers.
    recal = h.entries.get(station_code="C-14").actions.get(text="Re-calibrate the nutrunner with the tool supplier")
    assert carried.carried_counts(ws.id)[recal.action_id] == 5

    # Editing the signed entry through the API: refused by Postgres, shown as a plain sentence.
    client = client_for(team["hannah"])  # the author, the only one allowed to fix a typo before signing
    entry = h.entries.get(station_code="C-14")
    res = client.patch(f"/api/entries/{entry.id}", {"summary": "rewritten"}, format="json")
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "handover_sealed"
    assert "can't be changed. Add a correction instead." in res.json()["error"]["message"]

    res = client.post(
        f"/api/entries/{entry.id}/corrections", {"text": "3 spindles read 116 Nm at 05:00, not 114 Nm."}, format="json"
    )
    assert res.status_code == 201
    assert chain.verify(ws.id)["ok"] is True  # corrections sit beside the seal, they don't break it


@pytest.mark.django_db
def test_tampering_is_found_by_verify(plant):
    ws, _ = plant
    victim = Handover.objects.filter(workspace=ws, status="acknowledged").order_by("acknowledged_at")[5]
    with connection.cursor() as cur:
        cur.execute("SET LOCAL shiftrelay.purge = 'on'")  # simulate someone with superuser access
        cur.execute("UPDATE relay_handoverentry SET summary = 'quietly changed' WHERE handover_id = %s", [victim.id])
        cur.execute("SET LOCAL shiftrelay.purge = 'off'")
    result = chain.verify(ws.id)
    assert result["ok"] is False
    assert result["first_broken"]["id"] == victim.id


@pytest.mark.django_db(transaction=True)
def test_two_leads_acknowledge_at_once_and_exactly_one_wins():
    ws = seed.create_example_workspace()
    team = seed.seed_line(ws)
    h = Handover.objects.get(workspace=ws, status="submitted")
    take(h, team["daniel"])
    take(h, team["isabel"])
    barrier = threading.Barrier(2)
    results: dict[str, str] = {}

    def attempt(key: str) -> None:
        try:
            barrier.wait()
            handover.acknowledge(h.id, team[key])
            results[key] = "won"
        except ApiError as exc:
            results[key] = exc.code
        finally:
            connections.close_all()

    threads = [threading.Thread(target=attempt, args=(k,)) for k in ("daniel", "isabel")]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(results.values()) == ["already_acknowledged", "won"], results
    h.refresh_from_db()
    assert h.status == "acknowledged"
    assert chain.verify(ws.id)["count"] == 21
    purge_workspace(Workspace.objects.get(id=ws.id))


@pytest.mark.django_db
def test_hand_over_the_next_shift(current, plant):
    ws, team = plant
    take(current, team["daniel"])
    handover.acknowledge(current.id, team["daniel"])
    # Daniel now runs the morning shift and hands over to the afternoon.
    draft = handover.start_draft(team["daniel"], at=midday())
    assert draft.status == "draft"
    h = handover.submit(draft.id, team["daniel"])
    assert h.status == "submitted"
    assert h.entries.count() == HandoverEntry.objects.filter(handover=current).count()
    with pytest.raises(ApiError) as info:
        handover.submit(draft.id, team["daniel"])
    assert info.value.code == "already_submitted"


@pytest.mark.django_db
def test_an_action_without_owner_blocks_hand_over(current, plant):
    ws, team = plant
    take(current, team["daniel"])
    handover.acknowledge(current.id, team["daniel"])
    action = Action.objects.filter(issue__workspace=ws, status="open").first()
    raw("UPDATE relay_action SET owner_id = NULL, owner_label = '' WHERE id = %s", [action.id])
    draft = handover.start_draft(team["daniel"], at=midday())
    with pytest.raises(ApiError) as info:
        handover.submit(draft.id, team["daniel"])
    assert info.value.code == "action_incomplete"
    assert "needs an owner and a time" in info.value.message
