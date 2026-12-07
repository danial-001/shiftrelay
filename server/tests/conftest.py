import pytest
from django.db import connection
from rest_framework.test import APIClient

from relay.models import Handover, Member
from relay.services import seed


@pytest.fixture
def plant(db):
    """A freshly seeded Northgate Line 3. Returns (workspace, team members by key)."""
    ws = seed.create_example_workspace()
    team = seed.seed_line(ws)
    return ws, team


@pytest.fixture
def current(plant):
    ws, _ = plant
    return Handover.objects.get(workspace=ws, status="submitted")


@pytest.fixture
def client_for():
    def make(member: Member) -> APIClient:
        c = APIClient()
        c.force_login(member.user)
        return c

    return make


def raw(sql: str, params=None):
    with connection.cursor() as cur:
        cur.execute(sql, params or [])
        return cur.fetchall() if cur.description else None
