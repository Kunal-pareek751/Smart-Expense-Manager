# Smart Expense Manager

A full-stack expense management system for students: track expenses, set
monthly and per-category budgets, view analytics, and get personalized
spending advice (rule-based, optionally enhanced by an LLM).

## Documentation

| Document | Contents |
|----------|----------|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System design, module responsibilities, auth flow, AI pipeline |
| [docs/API.md](docs/API.md) | Complete endpoint reference with request/response examples |
| [docs/DATABASE.md](docs/DATABASE.md) | All tables, columns, constraints, relationships |

## Tech Stack

- **Backend:** Python 3, Django 5, Django REST Framework
- **Auth:** drestframework-simplejwt (JWT access + refresh, blacklisting)
- **Database:** SQLite (dev default) / MySQL or PostgreSQL via env vars
- **Frontend:** Django templates + vanilla JS modules + Chart.js
- **AI advisor:** optional OpenAI integration with rule-based fallback
- **CORS:** django-cors-headers

## Quick Start

```bash
# 1. Virtual environment
python -m venv venv
venv\Scripts\activate            # Windows
# source venv/bin/activate       # Linux/Mac

# 2. Dependencies
pip install -r requirements.txt

# 3. Environment — copy .env.example to .env and edit values
copy .env.example .env           # Windows

# 4. Database
python manage.py migrate

# 5. Optional demo data (user: demo@smartspend.app / Demo1234!)
python manage.py seed_demo_data

# 6. Run
python manage.py runserver
```

Open `http://127.0.0.1:8000/` → register or log in → dashboard.

Pages: `/` `/login/` `/register/` `/dashboard/` `/expenses/` `/add-expense/`
`/edit-expense/?id=` `/budgets/` `/reports/` `/ai-advisor/` `/profile/`
`/settings/`.

## Features

- **Expenses** — CRUD with categories, payment methods, search, filters,
  date ranges, ordering, pagination; all-time/monthly summaries.
- **Budgets** — one monthly budget plus per-category budgets per period;
  server-computed spent/remaining/usage/status (`on_track`,
  `approaching_limit`, `almost_reached`, `exceeded`); alerts & insights.
- **Reports** — monthly totals, category/daily/payment-method breakdowns,
  N-month trend, month-over-month comparison, dashboard payload.
- **AI Advisor** — rate-limited personalized advice; summarized,
  privacy-safe context only; validated responses; deterministic fallback
  so it always works without external services.
- **Security** — per-user data scoping on every query, JWT rotation +
  logout blacklisting, env-driven production hardening.

## Testing

```bash
python manage.py test          # 60 tests across all five apps
```

End-to-end HTTP smoke script (~40 checks incl. cross-user isolation and
token blacklisting):

```powershell
python manage.py runserver     # in one terminal
powershell -File scripts\e2e_smoke.ps1
```

## Deployment Preparation

1. Set real env values from `.env.example` (strong `SECRET_KEY`,
   `DEBUG=False`, DB credentials, hosts/CORS origins).
2. Enable production hardening behind HTTPS: `ENABLE_PROD_SECURITY=True`.
3. Collect static files:

```bash
python manage.py check --deploy
python manage.py collectstatic --noinput
python manage.py migrate --noinput
```

## Project Structure

```
project1/
├── manage.py
├── project1/            # settings, URL wiring, HTML page views
│   ├── templates/       # 12 HTML pages (served via TEMPLATES DIRS)
│   └── static/          # css/, js/, img/ (served via STATICFILES_DIRS)
├── accounts/            # auth, profile, preferences (+ tests)
├── expenses/            # categories & expenses (+ tests)
├── budgets/             # budgets, alerts, insights (+ tests)
├── reports/             # analytics services & endpoints (+ tests)
├── ai_advisor/          # providers, validators, rules engine (+ tests)
├── docs/                # architecture, API reference, database schema
├── scripts/             # e2e_smoke.ps1 end-to-end checks
├── .env.example         # template for required environment variables
└── requirements.txt
```

`.env` is never committed. Secrets come from the environment only.
