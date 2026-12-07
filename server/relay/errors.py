"""One error shape everywhere: {"error": {"code": "...", "message": "plain sentence"}}.

Postgres trigger errors (SQLSTATE P0001) are mapped by their message prefix, so a rule enforced only in the
database still reaches the shift lead as a clear sentence.
"""

import logging
import re
from zoneinfo import ZoneInfo

from django.db import Error as DatabaseError
from django.http import Http404
from rest_framework import exceptions, status
from rest_framework.response import Response

log = logging.getLogger(__name__)


class ApiError(Exception):
    def __init__(self, http_status: int, code: str, message: str, **extra):
        super().__init__(message)
        self.status = http_status
        self.code = code
        self.message = message
        self.extra = extra


def body(code: str, message: str, **extra) -> dict:
    return {"error": {"code": code, "message": message, **extra}}


def _sealed_message(text: str) -> str:
    from relay.models import Handover

    match = re.search(r"handover (\d+)", text)
    when = ""
    if match:
        h = Handover.objects.select_related("workspace").filter(id=int(match.group(1))).first()
        if h and h.acknowledged_at:
            when = " at " + h.acknowledged_at.astimezone(ZoneInfo(h.workspace.timezone)).strftime("%H:%M")
    return f"This handover was acknowledged{when} and can't be changed. Add a correction instead."


def from_database(exc: DatabaseError) -> ApiError | None:
    cause = exc.__cause__
    sqlstate = getattr(cause, "sqlstate", None) or getattr(getattr(cause, "diag", None), "sqlstate", None)
    if sqlstate != "P0001":
        return None
    text = str(getattr(getattr(cause, "diag", None), "message_primary", None) or cause)
    if text.startswith("sealed:"):
        return ApiError(409, "handover_sealed", _sealed_message(text))
    if text.startswith("append_only:"):
        return ApiError(409, "append_only", "History can't be edited.")
    if text.startswith("not_sealed:"):
        return ApiError(409, "not_sealed", "Corrections are for signed handovers. Edit the draft instead.")
    if text.startswith("readback_missing:"):
        station = re.search(r"station ([A-Z]-\d+)", text)
        name = station.group(1) if station else "A Stop or Warn station"
        return ApiError(422, "readback_missing", f"{name} needs a read-back before you can acknowledge.")
    return None


def handle(exc, context):
    if isinstance(exc, ApiError):
        return Response(body(exc.code, exc.message, **exc.extra), status=exc.status)
    if isinstance(exc, DatabaseError):
        mapped = from_database(exc)
        if mapped:
            return Response(body(mapped.code, mapped.message), status=mapped.status)
        log.exception("database error")
        return Response(body("server_error", "Something went wrong. Try again."), status=500)
    if isinstance(exc, Http404):
        return Response(body("not_found", "Not found."), status=404)
    if isinstance(exc, exceptions.NotAuthenticated | exceptions.AuthenticationFailed):
        return Response(body("signed_out", "Please sign in."), status=401)
    if isinstance(exc, exceptions.PermissionDenied):
        message = str(exc.detail)
        if "CSRF" in message:
            message = "Your session expired. Reload the page and try again."
        return Response(body("forbidden", message), status=403)
    if isinstance(exc, exceptions.Throttled):
        return Response(body("too_many_attempts", "Too many attempts. Wait a few minutes."), status=429)
    if isinstance(exc, exceptions.ValidationError):
        detail = exc.detail
        if isinstance(detail, dict):
            field, msgs = next(iter(detail.items()))
            msg = msgs[0] if isinstance(msgs, list) else str(msgs)
            return Response(body("invalid", str(msg), field=field), status=400)
        return Response(body("invalid", str(detail[0] if isinstance(detail, list) else detail)), status=400)
    if isinstance(exc, exceptions.APIException):
        return Response(body("error", str(exc.detail)), status=exc.status_code)
    return None


__all__ = ["ApiError", "body", "from_database", "handle", "status"]
