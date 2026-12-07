"""The database itself refuses to change signed history. These tests go around the app with raw SQL."""

import pytest
from django.db import Error as DatabaseError
from django.db import IntegrityError, connection, transaction

from relay.errors import ApiError
from relay.models import (
    Action,
    ActionUpdate,
    Correction,
    EntryAction,
    Handover,
    HandoverEntry,
    IssueLog,
    Opened,
    ReadBack,
    Workspace,
)
from relay.services import handover
from relay.views import purge_workspace
from tests.conftest import raw

pytestmark = pytest.mark.django_db


def refused(sql: str, params=None, prefix: str = "sealed:"):
    with pytest.raises(DatabaseError) as info, transaction.atomic():
        raw(sql, params)
    assert str(info.value.__cause__).startswith(prefix), str(info.value.__cause__)


def sealed_handover(ws) -> Handover:
    return Handover.objects.filter(workspace=ws, status="acknowledged").order_by("-acknowledged_at").first()


def test_update_and_delete_of_a_sealed_handover_are_refused(plant):
    ws, _ = plant
    h = sealed_handover(ws)
    refused("UPDATE relay_handover SET note = 'rewritten' WHERE id = %s", [h.id])
    refused("UPDATE relay_handover SET status = 'submitted' WHERE id = %s", [h.id])
    refused("DELETE FROM relay_handover WHERE id = %s", [h.id])
    h.refresh_from_db()
    assert h.status == "acknowledged" and h.note == ""


def test_rows_of_a_sealed_handover_are_refused(plant):
    ws, _ = plant
    h = sealed_handover(ws)
    entry = HandoverEntry.objects.filter(handover=h).first()
    ea = EntryAction.objects.filter(entry__handover=h).first()
    rb = ReadBack.objects.filter(entry__handover=h).first()
    op = Opened.objects.filter(handover=h).first()
    refused("UPDATE relay_handoverentry SET summary = 'x' WHERE id = %s", [entry.id])
    refused("DELETE FROM relay_handoverentry WHERE id = %s", [entry.id])
    refused(
        "INSERT INTO relay_handoverentry (handover_id, issue_id, station_number, station_code, title, severity,"
        " summary, position, created_at) SELECT %s, issue_id, 99, 'X-99', 'x', 'note', 'x', 99, now()"
        " FROM relay_handoverentry WHERE id = %s",
        [h.id, entry.id],
    )
    refused("UPDATE relay_entryaction SET status_at_handover = 'done' WHERE id = %s", [ea.id])
    refused("DELETE FROM relay_entryaction WHERE id = %s", [ea.id])
    refused("UPDATE relay_readback SET text = 'I never said that' WHERE id = %s", [rb.id])
    refused("DELETE FROM relay_readback WHERE id = %s", [rb.id])
    refused("DELETE FROM relay_opened WHERE id = %s", [op.id])
    refused("UPDATE relay_entrycontingency SET then_text = 'x' WHERE entry_id = %s", [entry.id])


def test_rows_of_an_unsigned_handover_can_still_change(current):
    entry = current.entries.first()
    raw("UPDATE relay_handoverentry SET summary = 'typo fixed' WHERE id = %s", [entry.id])
    entry.refresh_from_db()
    assert entry.summary == "typo fixed"


def test_logs_and_corrections_are_append_only(plant):
    ws, _ = plant
    log = IssueLog.objects.filter(issue__workspace=ws).first()
    refused("UPDATE relay_issuelog SET note = 'x' WHERE id = %s", [log.id], "append_only:")
    refused("DELETE FROM relay_issuelog WHERE id = %s", [log.id], "append_only:")
    correction = Correction.objects.get(entry__handover__workspace=ws)
    refused("UPDATE relay_correction SET text = 'x' WHERE id = %s", [correction.id], "append_only:")
    refused("DELETE FROM relay_correction WHERE id = %s", [correction.id], "append_only:")


def test_action_updates_are_append_only(plant, client_for):
    ws, team = plant
    action = Action.objects.filter(issue__workspace=ws, status="open").first()
    res = client_for(team["chloe"]).patch(f"/api/actions/{action.id}", {"due": "09:00"}, format="json")
    assert res.status_code == 200
    update = ActionUpdate.objects.get(action=action)
    refused("UPDATE relay_actionupdate SET changes = '{}' WHERE id = %s", [update.id], "append_only:")
    refused("DELETE FROM relay_actionupdate WHERE id = %s", [update.id], "append_only:")


def test_a_correction_on_an_unsigned_handover_is_refused(current):
    entry = current.entries.first()
    refused(
        "INSERT INTO relay_correction (entry_id, author_id, text, at, created_at) VALUES (%s, %s, 'x', now(), now())",
        [entry.id, current.from_member_id],
        "not_sealed:",
    )


def test_acknowledge_without_read_back_is_refused_by_service_and_by_sql(current, plant):
    _, team = plant
    daniel = team["daniel"]
    for e in current.entries.all():
        handover.mark_opened(current.id, e.id, daniel)
    with pytest.raises(ApiError) as info:
        handover.acknowledge(current.id, daniel)
    assert info.value.code == "readback_missing"
    assert info.value.message == "C-14 needs a read-back before you can acknowledge."

    # Straight to the table, skipping the app: the deferred trigger refuses at commit.
    with pytest.raises(DatabaseError) as info, transaction.atomic():
        raw("SET CONSTRAINTS ALL IMMEDIATE")
        raw(
            "UPDATE relay_handover SET status='acknowledged', acknowledged_by_id=%s, acknowledged_at=now() WHERE id=%s",
            [daniel.id, current.id],
        )
    assert "readback_missing: station C-14" in str(info.value.__cause__)


def test_short_read_back_does_not_count(current, plant):
    _, team = plant
    daniel = team["daniel"]
    for e in current.entries.all():
        handover.mark_opened(current.id, e.id, daniel)
        if e.severity in ("stop", "warn"):
            text = "ok" if e.station_code == "T-03" else "I have it and I'll chase it before 08:00."
            handover.save_readback(e.id, daniel, text)
    with pytest.raises(ApiError) as info:
        handover.acknowledge(current.id, daniel)
    assert info.value.message == "T-03 needs a read-back before you can acknowledge."


def test_the_author_cannot_acknowledge_their_own_handover(current, plant):
    _, team = plant
    with pytest.raises(ApiError) as info:
        handover.acknowledge(current.id, team["hannah"])
    assert info.value.code == "own_handover"
    with pytest.raises(IntegrityError), transaction.atomic():
        raw("UPDATE relay_handover SET acknowledged_by_id = from_member_id WHERE id = %s", [current.id])


def test_operators_cannot_take_the_handover(current, plant):
    _, team = plant
    with pytest.raises(ApiError) as info:
        handover.acknowledge(current.id, team["chloe"])
    assert info.value.code == "not_allowed"


def test_every_station_must_be_opened(current, plant):
    _, team = plant
    with pytest.raises(ApiError) as info:
        handover.acknowledge(current.id, team["daniel"])
    assert info.value.code == "stations_unread"
    assert info.value.message == "5 stations still to read. Start with C-14."


def test_purge_removes_a_whole_plant_and_nothing_else_can(plant):
    ws, _ = plant
    other = Workspace.objects.create(name="Other", plant_name="Elsewhere")
    with pytest.raises(DatabaseError), transaction.atomic():
        Workspace.objects.filter(id=ws.id).delete()
    assert Handover.objects.filter(workspace=ws, status="acknowledged").count() == 20
    purge_workspace(ws)
    assert not Workspace.objects.filter(id=ws.id).exists()
    assert not Handover.objects.filter(workspace_id=ws.id).exists()
    assert Workspace.objects.filter(id=other.id).exists()
    # The purge flag was SET LOCAL: it ended with that transaction.
    with connection.cursor() as cur:
        cur.execute("SELECT current_setting('shiftrelay.purge', true)")
        assert cur.fetchone()[0] in (None, "", "off")
