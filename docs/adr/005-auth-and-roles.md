# ADR 005 — Django sessions, three roles, one workspace per account

Status: proposed · 2026-12-06

## Decision
- Same-origin SPA → Django's own session auth (DB sessions, `HttpOnly; Secure; SameSite=Lax`) and CSRF cookie + `X-CSRFToken` header. No JWT: nothing to store in JavaScript.
- Argon2id password hashing. Login throttle 5 failures / 15 min per email + IP.
- Roles: **plant manager** (line, team, trends, verify chain), **shift lead** (hand over, read back, acknowledge), **operator** (open issues, actions, readings). First sign-up = manager.
- Invites are one-time join links (hashed token, 7-day expiry); no email sending in v1.
- Every viewset inherits `WorkspaceScopedViewSet`, which filters by the caller's membership; integration tests try other workspaces' IDs and expect 404.

## Alternatives rejected
- JWT in localStorage: XSS-exposed and needless on one origin.
- django-allauth: more than v1 needs.
