# ADR 001 — Run the Django API as a Vercel Python Function, same origin as the SPA

Status: proposed · 2026-12-06

## Context
The roadmap fixes Django/DRF + Postgres + a React SPA, and the series deploys on Vercel. The API needs a host that works with Vercel. Separate hosts (Render, Railway) mean a second domain, CORS, cross-site cookies, and on free tiers a 30–50 s wake-up that would ruin a demo.

## Decision
- One Vercel project: Vite builds `web/` to static files; `api/index.py` exposes Django's WSGI application; `vercel.json` routes `/api/*` to it. Region `sin1`, next to Neon Singapore.
- Django is stateless: DB-backed sessions and cache, no media files, no admin in production, `CONN_MAX_AGE = 0`, Neon pooled URL for requests and the direct URL only for migrations.
- Migrations run before promotion (deploy script / CI), never at cold start.

## Consequences
- One origin: first-party `HttpOnly` session cookie, standard Django CSRF, no CORS.
- First request after idle pays a 1–2 s cold start; later ones are warm.
- If the Python runtime blocks us, `server/Dockerfile` runs on Render and a Vercel rewrite keeps one origin (documented fallback).

## Alternatives rejected
- Render free tier: sleeps; cross-origin cookies.
- Rewriting the API in Next.js route handlers: breaks the roadmap's Django requirement.
