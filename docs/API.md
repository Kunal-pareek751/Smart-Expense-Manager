# API Reference

Base URL (development): `http://127.0.0.1:8000/api`

All endpoints return JSON. Except where marked **Public**, every request must
carry a JWT access token:

```
Authorization: Bearer <access_token>
```

Tokens are obtained from `/auth/login/`. When an access token expires
(15 minutes), POST the refresh token to `/auth/token/refresh/`.

Error format (DRF standard):

```json
{ "field": ["Human readable message."] }
```
or
```json
{ "detail": "Message." }
```

---

## Authentication — `/api/auth/`

### POST `/auth/register/` — Public

Create an account. A username is auto-generated from the email when omitted.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| first_name | string | yes | |
| email | string | yes | unique |
| password | string | yes | min 8, validated by Django validators |
| password2 | string | yes | must match password |

Response `201`:

```json
{ "message": "Account created successfully",
  "user": { "id": 1, "username": "kunal", "email": "k@example.com", "first_name": "Kunal", "last_name": "" } }
```

Errors: `400` duplicate email / weak password / mismatch.

### POST `/auth/login/` — Public

Authenticate with **email or username** + password.

Request: `{ "username": "k@example.com", "password": "..." }`

Response `200`:

```json
{
  "access": "<jwt>",
  "refresh": "<jwt>",
  "user": { "id": 1, "username": "kunal", "email": "k@example.com", "first_name": "Kunal", "last_name": "" }
}
```

Errors: `401` invalid credentials / disabled account.

### POST `/auth/token/refresh/` — Public

Request: `{ "refresh": "<jwt>" }` → Response `200`: `{ "access": "<jwt>" }`

Errors: `401` invalid/expired/blacklisted refresh token.

### POST `/auth/logout/` — Auth required

Blacklists the supplied refresh token (server-side session revocation).

Request: `{ "refresh": "<jwt>" }` → Response `200`: `{ "message": "Logged out successfully" }`

Errors: `400` missing/invalid token.

### GET `/auth/me/` — Auth required

Returns the current user object (same shape as `user` above).

### POST `/auth/change-password/` — Auth required

| Field | Notes |
|-------|-------|
| old_password | must be correct |
| new_password | min 8, validated |
| new_password2 | must match |

Response `200`: `{ "message": "Password changed successfully" }` · Errors: `400`

---

## Profile — `/api/profile/`

### GET `/profile/` — Auth required

```json
{
  "user": { "...": "..." },
  "profile": { "phone": "", "occupation": "", "monthly_income": "0.00",
               "bio": "", "profile_image": null },
  "preferences": {
    "currency": "INR", "date_format": "DD/MM/YYYY", "first_day_of_week": "Monday",
    "theme": "system", "budget_alerts": true, "budget_exceeded_alerts": true,
    "monthly_report": true, "spending_insights": true, "product_updates": false,
    "budget_threshold": 80, "analytics": false, "personalized_insights": true,
    "private_financial_data": true
  }
}
```

### PATCH `/profile/` — Auth required

Partial update. Accepts user fields (`first_name`, `last_name`) and profile
fields (`phone`, `occupation`, `monthly_income`, `bio`).

Response `200`: `{ "message", "user", "profile" }` · Errors: `400`

### GET/PATCH `/profile/preferences/` — Auth required

PATCH accepts any subset of the preference fields shown above.
Validation: `budget_threshold` must be 0–100. Errors: `400`

---

## Expenses — `/api/expenses/`

### GET `/expenses/categories/` — Auth required

Lists the authenticated user's categories (8 defaults are auto-created at
registration: Food, Travel, Shopping, Education, Entertainment, Bills,
Healthcare, Other).

Response: `[{ "id": 1, "name": "Food", "icon": "", ... }]`

### GET `/expenses/` — Auth required

Paginated list. Default page size 10.

| Query param | Example | Description |
|-------------|---------|-------------|
| page | `2` | page number |
| page_size | `20` | max 100 |
| search | `lunch` | matches description, notes, category name |
| category | `3` | category id |
| payment_method | `upi` | cash/upi/debit_card/credit_card/bank_transfer/other |
| date | `2026-08-21` | exact day |
| date_from / date_to | `2026-08-01` | inclusive range |
| min_amount / max_amount | `100` | amount range |
| ordering | `-amount` | expense_date, amount, created_at (with optional `-`) |

Response `200`:

```json
{ "count": 42, "next": "…?page=2", "previous": null,
  "results": [ { "id": 9, "amount": "250.00", "category": 1,
                 "category_name": "Food", "description": "Lunch",
                 "payment_method": "upi", "expense_date": "2026-08-21",
                 "notes": "", "created_at": "…" } ] }
```

### POST `/expenses/` — Auth required

Body: `{ "description", "amount", "category", "payment_method", "expense_date", "notes"? }`
(`amount` > 0; `category` = category id owned by the user; ISO date.)

Errors: `400` validation · using another user's category id → `400`

### GET/PATCH/DELETE `/expenses/{id}/` — Auth required

Another user's id → `404` (data is scoped per user). DELETE → `204`.

### GET `/expenses/summary/` — Auth required

All-time aggregates plus current-month totals and per-category breakdown.

### GET `/expenses/summary/monthly/?year=2026&month=8` — Auth required

Aggregates for one month.

---

## Budgets — `/api/budgets/`

A budget row has either a **category** (category budget) or `category: null`
(monthly budget). One budget per user/category/month/year (DB-enforced).

Status thresholds (computed server-side from usage percentage):
`>=100 exceeded`, `>=90 almost_reached`, `>=70 approaching_limit`, else `on_track`.

Serializer fields for budget rows:
`id, category, category_name, month, year, amount, spent, remaining, usage_percentage, status`.

| Endpoint | Methods | Notes |
|----------|---------|-------|
| `/budgets/monthly/` | GET, POST | list/create monthly budgets (`GET ?year=`) |
| `/budgets/monthly/{id}/` | PATCH, PUT, DELETE | |
| `/budgets/categories/` | GET, POST | `GET ?month=&year=`; create body: `{category, month, year, amount}` |
| `/budgets/categories/{id}/` | PATCH, PUT, DELETE | |
| `/budgets/summary/?month=&year=` | GET | `{monthly_budget, total_spent, remaining, over_budget, usage_percentage, status}` (monthly budget only) |
| `/budgets/summary/categories/?month=&year=` | GET | per-category totals for the month |
| `/budgets/alerts/?month=&year=` | GET | `{alerts:[{type,title,message}]}` |
| `/budgets/highest-risk/?month=&year=` | GET | most-used category budget, `404` when none exist |
| `/budgets/insights/?month=&year=` | GET | `{insights:[...]}` rule-based tips |

Errors: `400` duplicate budget for period / invalid category / non-positive amount.

---

## Reports — `/api/reports/`

All GET, all auth-scoped, all accept optional `?year=&month=` (default:
current month) unless noted. Money values are strings (`"850.00"`).

| Endpoint | Returns |
|----------|---------|
| `/reports/monthly/` | totals: total_expenses, transaction_count, average_expense, highest_expense, lowest_expense, days_with_expenses, average_daily_spending |
| `/reports/categories/` | `{total_expenses, categories:[{category_id, category, total, transaction_count, percentage}]}` sorted desc |
| `/reports/daily/` | `{days:[{date,total,transaction_count}], total_expenses}` (only days with expenses) |
| `/reports/payment-methods/` | distribution across payment methods |
| `/reports/trend/?months=6` | last N months zero-filled: `{trend:[{year,month,label,total,transaction_count}]}` |
| `/reports/summary/` | current vs previous month + comparison `{change_amount, change_percentage, direction}` + `budget_usage` |
| `/reports/insights/` | `{insights:[...]}` rule-based observations |
| `/reports/dashboard/` | one aggregated payload for the dashboard page (summary, categories, trend, recent transactions, alerts, insight) |

Errors: `400` invalid query params (e.g. `month=13`).

---

## AI Advisor — `/api/ai/`

The frontend never talks to an AI provider directly. Django builds a
summarized financial context, optionally calls the provider, validates the
response, and falls back to deterministic rules on any failure.

### POST `/ai/advice/` — Auth required, rate limited (20/hour)

Request: `{ "year": 2026, "month": 8 }`

Response `200`:

```json
{
  "source": "ai",              // "ai" or "fallback"
  "period": { "year": 2026, "month": 8 },
  "advice": {
    "summary": "…",
    "overall_status": "on_track",   // on_track|warning|danger|info
    "insights":       [{ "title", "message", "severity": "info|warning|danger" }],
    "recommendations":[{ "title", "message", "priority": "low|medium|high" }],
    "budget_advice":  [{ "category", "message", "priority" }]
  }
}
```

Errors: `400` bad period · `429` throttle exceeded.
With no expenses in the period no AI call is made (`source: "fallback"`).

### GET `/ai/quick-advice/?year=&month=` — Auth required

Fast, always rule-based (never calls the provider).
→ `{ "period", "advice": { summary, overall_status, insights, recommendations, budget_advice } }`

### POST `/ai/category-advice/` — Auth required

Request: `{ "category_id": 3, "year": 2026, "month": 8 }`

Response includes `stats` (spent, transaction_count, percentage_of_total,
budget, usage_percentage, previous_month_spent, month_over_month_change)
plus rule-based `advice` items.
Errors: `404` category not owned by user.

### GET `/ai/saving-suggestions/?year=&month=` — Auth required

Rule-based saving tips → `{ "period", "suggestions": [{title,message,priority}] }`

---

## Health — `/api/health/` — Public

`{ "status": "success", "message": "Smart Expense Manager API is running" }`
