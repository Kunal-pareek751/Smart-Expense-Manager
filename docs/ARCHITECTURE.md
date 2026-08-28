# Architecture

Smart Expense Manager is a Django + Django REST Framework monolith that
serves a REST API consumed by a vanilla-JS single-page-style frontend.
Django also renders the HTML shells; all dynamic behaviour happens through
the API.

```
┌────────────────────────────────────────────────────────────┐
│ Browser                                                    │
│   HTML pages (project1/templates)                          │
│   JS modules (static/js): api.js → feature scripts         │
└──────────────▲─────────────────────────┬───────────────────┘
               │ JSON (JWT bearer)       │ HTML shells
┌──────────────┴─────────────────────────▼───────────────────┐
│ Django                                                     │
│   project1/urls.py        page routes (/dashboard/ …)      │
│   <app>/urls.py           API routes under /api/           │
│                                                            │
│   accounts    auth, profile, preferences                   │
│   expenses    categories + expenses CRUD + summaries       │
│   budgets     monthly/category budgets + alerts            │
│   reports     aggregation endpoints                        │
│   ai_advisor  context builder → provider → rules fallback  │
└──────────────▲─────────────────────────┬───────────────────┘
               │ ORM                     │ HTTP (optional)
        ┌──────┴──────┐          ┌───────▼────────┐
        │ SQLite/Postgres │      │ AI provider    │
        └─────────────┘          └────────────────┘
```

## Modules

| App | Responsibility |
|-----|----------------|
| `accounts` | Registration, JWT login/logout, password change, Profile + UserPreference models and APIs |
| `expenses` | Category & expense CRUD, filtering, pagination, summary aggregations |
| `budgets` | Monthly + category budgets, spend tracking, status thresholds, alerts, insights |
| `reports` | Read-only analytics: monthly totals, category/daily/payment breakdowns, trend, dashboard payload |
| `ai_advisor` | Builds a financial snapshot, calls an optional LLM provider, validates output, falls back to deterministic rules |
| `project1` | Settings, URL wiring, HTML page views |

Business logic is concentrated where it is most reused: `reports/services.py`
(aggregation functions shared by all report endpoints) and `ai_advisor/`
(`services.py`, `fallback.py`, `providers.py`, `validators.py`). The other
apps keep their logic in DRF views and serializers.

## Request lifecycle

1. **Page request** (`/dashboard/` …): `project1.views.*` renders a template shell from `project1/templates/`. No server-side data injection — the page's JS fetches everything.
2. **Static assets**: `STATICFILES_DIRS` points at `project1/static/`; `runserver` serves them in DEBUG, `collectstatic` gathers them to `staticfiles/` otherwise.
3. **API request**: routed to the owning app → DRF view → `services.py` function → ORM (always filtered by `request.user`) → serializer response.

## Authentication

- **Simple JWT**: access token 15 min, refresh token 7 days, rotation enabled with blacklisting on logout.
- Login accepts **email or username** (`AUTHENTICATION_BACKENDS` includes a custom email backend).
- Frontend stores tokens in `localStorage`; `api.js` wraps every call, auto-refreshes once on `401`, and redirects to `/login/` when refresh fails.
- Every queryset in the codebase is scoped by `request.user` — object-level access to another user's row returns `404`.

## Budget model

Two budget kinds share one table:

- **Monthly budget** — `category IS NULL`, one per user/month/year
- **Category budget** — `category NOT NULL`, one per user+category/month/year (enforced by a unique constraint)

Status thresholds computed server-side from `usage_percentage`:
`≥100 exceeded · ≥90 almost_reached · ≥70 approaching_limit · else on_track`.
Budgets are read-only inputs to budgets/reports/AI — deleting an expense or
budget never mutates expense data.

## AI advisor pipeline

```
POST /api/ai/advice/
  ├─ rate limit: 20 requests/hour per user
  ├─ build snapshot from expenses/budgets services (never raw user text)
  ├─ if no expenses → return rule-based result immediately (no provider call)
  ├─ if provider configured → POST snapshot → validate schema
  │     ├─ valid, source="ai"   → return it
  │     └─ invalid / timeout / error → fall through
  └─ rule-based engine → identical response shape, source="fallback"
```

- Provider selection via env (`AI_PROVIDER=openai|none`), key never leaves the server.
- `/ai/quick-advice/` is always rule-based (latency-safe for UI badges).
- The fallback guarantees the endpoint contract even with zero external dependencies.

## Configuration

All environment-driven via `.env` (see `.env.example`):
secret key, debug flag, database credentials, CORS origins, allowed hosts,
AI provider settings, production security toggles (`ENABLE_PROD_SECURITY`
flips on SSL redirect, secure cookies, HSTS).

## Testing

60 Django tests across the five apps cover models, serializers, services,
permissions and cross-user isolation. A PowerShell end-to-end smoke script
(`scripts/e2e_smoke.ps1`) exercises ~40 live checks against a running
server, including registration → login → CRUD → isolation → logout →
blacklisted-token rejection.
