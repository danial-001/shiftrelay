from datetime import UTC, date, datetime, timedelta, timezone
from decimal import Decimal

import pytest

from relay.services.canonical import canonical_json
from relay.services.chain import GENESIS, seal_hash


def test_key_order_and_whitespace_do_not_matter():
    a = {"b": 1, "a": [1, {"z": 2, "y": 3}]}
    b = {"a": [1, {"y": 3, "z": 2}], "b": 1}
    assert canonical_json(a) == canonical_json(b) == '{"a":[1,{"y":3,"z":2}],"b":1}'


def test_times_are_utc_with_microseconds():
    london = timezone(timedelta(hours=1))
    t = datetime(2026, 6, 1, 8, 30, tzinfo=london)
    assert canonical_json({"t": t}) == '{"t":"2026-06-01T07:30:00.000000Z"}'
    assert canonical_json({"t": t}) == canonical_json({"t": t.astimezone(UTC)})


def test_dates_decimals_and_unicode():
    assert canonical_json({"d": date(2026, 12, 9), "v": Decimal("8.0"), "n": "Tomás"}) == (
        '{"d":"2026-12-09","n":"Tomás","v":"8"}'
    )


def test_naive_datetime_is_refused():
    with pytest.raises(ValueError):
        canonical_json({"t": datetime(2026, 1, 1)})


def test_seal_hash_chains_on_previous_hash():
    doc = canonical_json({"station": 12})
    first = seal_hash(GENESIS, doc)
    assert len(first) == 64
    assert seal_hash(first, doc) != first
    assert seal_hash(GENESIS, doc) == first
    assert seal_hash(GENESIS, canonical_json({"station": 13})) != first
