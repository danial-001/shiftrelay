"""The carried-count SQL must agree with the plain-Python rule on any history (ADR 003)."""

import random
from datetime import date, time, timedelta

import pytest
from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

from relay.models import (
    Action,
    EntryAction,
    Handover,
    HandoverEntry,
    Issue,
    Member,
    ShiftDef,
    Station,
    Workspace,
)
from relay.services.carried import carried_counts, reference_counts

pytestmark = pytest.mark.django_db

# Shift patterns, including night shifts that cross midnight and one that starts at midnight.
PATTERNS = [
    [(time(7), time(19, 30)), (time(19), time(7, 30))],
    [(time(0), time(8)), (time(8), time(16)), (time(16), time(0))],
    [(time(6), time(14, 30)), (time(14), time(22, 30)), (time(22), time(6, 30))],
]

history_strategy = st.fixed_dictionaries(
    {
        "pattern": st.sampled_from(range(len(PATTERNS))),
        "n_handovers": st.integers(min_value=1, max_value=10),
        "n_actions": st.integers(min_value=1, max_value=4),
        "cells": st.lists(st.sampled_from(["open", "open", "done", None]), min_size=40, max_size=40),
        "skip_days": st.lists(st.booleans(), min_size=10, max_size=10),
        "shuffle_seed": st.integers(min_value=0, max_value=10_000),
        "as_of": st.integers(min_value=0, max_value=9),
    }
)


@pytest.fixture
def people(db):
    User = get_user_model()
    a = User.objects.create_user("prop-a@example.invalid")
    b = User.objects.create_user("prop-b@example.invalid")
    return a, b


@settings(max_examples=200, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture])
@given(spec=history_strategy)
def test_sql_matches_python_reference(people, spec):
    sid = transaction.savepoint()
    try:
        _check(people, spec)
    finally:
        transaction.savepoint_rollback(sid)


def _check(people, spec):
    ws = Workspace.objects.create(name="Prop", plant_name="Prop", timezone="Europe/London")
    shifts = [
        ShiftDef.objects.create(workspace=ws, name=f"S{i}", starts_at=s, ends_at=e, position=i)
        for i, (s, e) in enumerate(PATTERNS[spec["pattern"]])
    ]
    m1 = Member.objects.create(workspace=ws, user=people[0], display_name="A", initials="A", role="shift_lead")
    m2 = Member.objects.create(workspace=ws, user=people[1], display_name="B", initials="B", role="shift_lead")
    station = Station.objects.create(workspace=ws, number=1, zone="T")
    issue = Issue.objects.create(
        workspace=ws, station=station, title="P", ticket_ref="R", detail="R", raised_at=timezone.now()
    )
    actions = [
        Action.objects.create(issue=issue, text=f"a{i}", opened_at=timezone.now()) for i in range(spec["n_actions"])
    ]

    # Consecutive shift slots in time order (gaps in days are allowed: a gap is just no handover).
    slots = []
    day = date(2026, 3, 27)  # spans the UK clock change at the end of March
    while len(slots) < spec["n_handovers"]:
        for s in shifts:
            if len(slots) < spec["n_handovers"]:
                slots.append((s, day))
        day += timedelta(days=2 if spec["skip_days"][len(slots) % 10] else 1)

    states = []
    for i in range(len(slots)):
        row = {}
        for j, a in enumerate(actions):
            cell = spec["cells"][(i * 4 + j) % 40]
            if cell:
                row[a.id] = cell
        states.append(row)

    # Insert in a shuffled order so ids don't match time order: the query must order by shift start.
    order = list(range(len(slots)))
    random.Random(spec["shuffle_seed"]).shuffle(order)
    for i in order:
        s, d = slots[i]
        h = Handover.objects.create(
            workspace=ws, shift_def=s, shift_date=d, from_member=m1, status="submitted", submitted_at=timezone.now()
        )
        e = HandoverEntry.objects.create(
            handover=h,
            issue=issue,
            station_number=1,
            station_code="T-01",
            title="P",
            severity="note",
            summary="",
            position=0,
        )
        EntryAction.objects.bulk_create(
            [
                EntryAction(entry=e, action_id=aid, text="t", owner_label="o", status_at_handover=st_)
                for aid, st_ in states[i].items()
            ]
        )
        Handover.objects.filter(id=h.id).update(
            status="acknowledged", acknowledged_by=m2, acknowledged_at=timezone.now(), content_hash="x" * 64
        )
        slots[i] = (s, d, h.id)

    assert carried_counts(ws.id) == reference_counts(states)
    as_of = spec["as_of"] % len(slots)
    assert carried_counts(ws.id, slots[as_of][2]) == reference_counts(states, as_of=as_of)
