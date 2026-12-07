"""Local recording only: start the server's clock at a chosen moment (SHIFTRELAY_DEMO_CLOCK=ISO time).

Used to film the 07:00 handover at any time of day. Never active in production (settings refuses it there).
The clock then runs forward in real time from that moment.
"""

import time
from datetime import datetime, timedelta

from django.utils import timezone


def install(iso: str) -> None:
    start = datetime.fromisoformat(iso)
    if start.tzinfo is None:
        raise ValueError("SHIFTRELAY_DEMO_CLOCK needs a UTC offset, e.g. 2026-12-09T07:04:30+00:00")
    began = time.monotonic()

    def fake_now() -> datetime:
        return start + timedelta(seconds=time.monotonic() - began)

    timezone.now = fake_now
