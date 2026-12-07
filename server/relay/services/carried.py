""" "Carried N×" (ADR 003): how many sealed handovers in a row passed an action on while it was still open.

Computed from sealed history with one SQL query (gaps and islands), never stored. `reference_counts` is a
plain-Python version of the same rule; the test suite checks that both agree on random histories.
"""

from collections.abc import Iterable, Mapping, Sequence

from django.db import connection

# Each acknowledged handover gets g = its position in shift-start order. Each open snapshot of an action
# gets r = its position among that action's open snapshots. Consecutive appearances share g - r (one island).
RUNS_SQL = """
WITH h AS (
  SELECT h.id,
         ROW_NUMBER() OVER (ORDER BY (h.shift_date + sd.starts_at) AT TIME ZONE w.timezone, h.id) AS g
    FROM relay_handover h
    JOIN relay_shiftdef sd ON sd.id = h.shift_def_id
    JOIN relay_workspace w ON w.id = h.workspace_id
   WHERE h.workspace_id = %(ws)s AND h.status = 'acknowledged'
), open_rows AS (
  SELECT ea.action_id, h.g,
         h.g - ROW_NUMBER() OVER (PARTITION BY ea.action_id ORDER BY h.g) AS island
    FROM relay_entryaction ea
    JOIN relay_handoverentry e ON e.id = ea.entry_id
    JOIN h ON h.id = e.handover_id
   WHERE ea.status_at_handover = 'open'
), runs AS (
  SELECT action_id, MIN(g) AS first_g, MAX(g) AS last_g FROM open_rows GROUP BY action_id, island
)
"""

CURRENT_SQL = (
    RUNS_SQL
    + """
SELECT r.action_id, %(asof)s - r.first_g + 1 AS carried
  FROM runs r
 WHERE r.first_g <= %(asof)s AND r.last_g >= %(asof)s
"""
)

MAX_SQL = (
    RUNS_SQL
    + """
SELECT r.action_id, MAX(r.last_g - r.first_g + 1) AS longest FROM runs r GROUP BY r.action_id
"""
)

POSITION_SQL = """
SELECT h.id, ROW_NUMBER() OVER (ORDER BY (h.shift_date + sd.starts_at) AT TIME ZONE w.timezone, h.id) AS g
  FROM relay_handover h
  JOIN relay_shiftdef sd ON sd.id = h.shift_def_id
  JOIN relay_workspace w ON w.id = h.workspace_id
 WHERE h.workspace_id = %(ws)s AND h.status = 'acknowledged'
"""


def label(n: int) -> str:
    if n <= 0:
        return "NEW"
    if n >= 3:
        return f"STUCK {n}×"
    return f"CARRIED {n}×"


def handover_positions(workspace_id: int) -> dict[int, int]:
    with connection.cursor() as cur:
        cur.execute(POSITION_SQL, {"ws": workspace_id})
        return {hid: g for hid, g in cur.fetchall()}


def carried_counts(workspace_id: int, as_of_handover_id: int | None = None) -> dict[int, int]:
    """action_id -> current run length, as of the given sealed handover (default: the latest one).

    Actions not in the result have a count of 0 (new since the last sealed handover, or the run ended).
    """
    positions = handover_positions(workspace_id)
    if not positions:
        return {}
    asof = positions.get(as_of_handover_id) if as_of_handover_id else max(positions.values())
    if asof is None:
        raise ValueError("as_of_handover_id must be an acknowledged handover of this workspace")
    with connection.cursor() as cur:
        cur.execute(CURRENT_SQL, {"ws": workspace_id, "asof": asof})
        return {aid: int(n) for aid, n in cur.fetchall()}


def longest_runs(workspace_id: int) -> dict[int, int]:
    with connection.cursor() as cur:
        cur.execute(MAX_SQL, {"ws": workspace_id})
        return {aid: int(n) for aid, n in cur.fetchall()}


def reference_counts(handovers: Sequence[Mapping[int, str]], as_of: int | None = None) -> dict[int, int]:
    """Plain-Python rule. `handovers` are in shift-start order; each maps action_id -> 'open' | 'done'.

    Walk backwards from `as_of` (default: last) and count consecutive handovers where the action is 'open'.
    """
    if not handovers:
        return {}
    end = len(handovers) - 1 if as_of is None else as_of
    result: dict[int, int] = {}
    candidates: Iterable[int] = {a for a, s in handovers[end].items() if s == "open"}
    for action in candidates:
        n = 0
        i = end
        while i >= 0 and handovers[i].get(action) == "open":
            n += 1
            i -= 1
        result[action] = n
    return result
