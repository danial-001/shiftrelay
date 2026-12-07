from types import SimpleNamespace

import pytest
from django.db import InternalError

from relay.errors import from_database
from relay.models import Member


class FakePgError(Exception):
    def __init__(self, message: str, sqlstate: str):
        super().__init__(message)
        self.sqlstate = sqlstate
        self.diag = SimpleNamespace(message_primary=message, sqlstate=sqlstate)


def db_error(message: str, sqlstate: str = "P0001") -> InternalError:
    exc = InternalError(message)
    exc.__cause__ = FakePgError(message, sqlstate)
    return exc


@pytest.mark.parametrize(
    ("message", "status", "code", "text"),
    [
        ("append_only: relay_staylog rows can't be changed", 409, "append_only", "History can't be edited."),
        (
            "not_sealed: add corrections only after",
            409,
            "not_sealed",
            "Corrections are for signed handovers. Edit the draft instead.",
        ),
        (
            "readback_missing: station C-14 needs a read-back",
            422,
            "readback_missing",
            "C-14 needs a read-back before you can acknowledge.",
        ),
        (
            "readback_missing: station T-03 needs a read-back",
            422,
            "readback_missing",
            "T-03 needs a read-back before you can acknowledge.",
        ),
    ],
)
def test_trigger_messages_map_to_plain_sentences(message, status, code, text):
    mapped = from_database(db_error(message))
    assert (mapped.status, mapped.code, mapped.message) == (status, code, text)


def test_sealed_without_a_known_handover_still_reads_well(db):
    mapped = from_database(db_error("sealed: handover 999999 was acknowledged at 2026-01-01"))
    assert mapped.code == "handover_sealed"
    assert mapped.message == "This handover was acknowledged and can't be changed. Add a correction instead."


def test_other_database_errors_are_not_mapped():
    assert from_database(db_error("duplicate key", "23505")) is None


@pytest.mark.parametrize(("role", "leads"), [("manager", True), ("shift_lead", True), ("operator", False)])
def test_who_can_lead_a_handover(role, leads):
    assert Member(role=role).can_lead is leads
