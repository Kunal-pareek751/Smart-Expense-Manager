# Database Schema

Django ORM models. Default database: SQLite (`db.sqlite3`); PostgreSQL is
supported by changing the `DB_*` environment variables.

## Tables

### accounts_user

Custom user (email-based login, username kept for JWT compatibility).

| Column | Type | Constraints |
|--------|------|-------------|
| id | BIGINT PK | auto |
| password | VARCHAR(128) | hashed |
| last_login | DATETIME | null |
| is_superuser | BOOLEAN | default false |
| username | VARCHAR(150) | **unique** |
| first_name | VARCHAR(150) | |
| last_name | VARCHAR(150) | |
| email | VARCHAR(254) | **unique** |
| is_staff / is_active / date_joined | | standard |

### accounts_profile

One-to-one extension of the user (auto-created via `post_save` signal).

| Column | Type | Notes |
|--------|------|-------|
| id | PK | |
| user_id | FK → accounts_user, **OneToOne** | CASCADE |
| phone | CHAR(15), blank | free-form string, not validated as digits |
| occupation | VARCHAR(100), blank | |
| monthly_income | DECIMAL(12,2) | default 0 |
| bio | TEXT, blank | max 500 chars at serializer level |
| profile_image | IMAGE upload, null | not exposed for writing in the API yet |
| created_at / updated_at | DATETIME | auto |

### accounts_user_preference

Per-user display & notification settings (auto-created with the profile).

| Column | Type | Default |
|--------|------|---------|
| user_id | OneToOne FK → accounts_user | — |
| currency | CHAR(3) choices: INR/USD/EUR/GBP | INR |
| date_format | choices: DD/MM/YYYY, MM/DD/YYYY, YYYY-MM-DD | DD/MM/YYYY |
| first_day_of_week | choices: Monday, Sunday | Monday |
| theme | choices: light, dark, system | system |
| budget_alerts / budget_exceeded_alerts / monthly_report / spending_insights | BOOLEAN | true |
| product_updates / analytics / personalized_insights | BOOLEAN | false / false / true |
| private_financial_data | BOOLEAN | true |
| budget_threshold | POSITIVE small int | 80 (validated 0–100) |

### expenses_category

| Column | Type | Notes |
|--------|------|-------|
| id | PK | |
| user_id | FK → accounts_user | CASCADE; index |
| name | VARCHAR(50) | unique per user (`UniqueTogether(user, name)`) |
| icon | CHAR(10), blank | optional emoji/glyph |
| created_at | DATETIME | auto |

8 defaults are created on registration: Food, Travel, Shopping, Education,
Entertainment, Bills, Healthcare, Other.

### expenses_expense

| Column | Type | Constraints / Indexes |
|--------|------|------------------------|
| id | PK | |
| user_id | FK → accounts_user | CASCADE, indexed |
| category_id | FK → expenses_category | null allowed only for monthly budgets |
| description | VARCHAR(200) | required |
| amount | DECIMAL(12,2) | validated > 0 |
| payment_method | choices: cash, upi, debit_card, credit_card, bank_transfer, other | default cash |
| expense_date | DATE | indexed |
| notes | TEXT, blank | max 500 at serializer level |
| created_at / updated_at | DATETIME | auto; created_at indexed |

Composite index: `(user, expense_date)` — powers month/range queries.
Default ordering: `-expense_date, -created_at`.

### budgets_budget

Both budget kinds live here.

| Column | Type | Constraints |
|--------|------|-------------|
| id | PK | |
| user_id | FK → accounts_user | CASCADE, indexed |
| category_id | FK → expenses_category, **null** | NULL ⇒ monthly budget; CASCADE |
| amount | DECIMAL(12,2) | validated > 0 |
| month | POSITIVE int 1–12 | validated |
| year | POSITIVE int | sensible range validation |
| created_at / updated_at | DATETIME | auto |

**Constraints**
- `unique_together (user, category, month, year)` — one budget per
  category/month; combined with a DB check that a monthly row has
  `category IS NULL`.
- Monthly-budget uniqueness per period enforced in `clean()`/serializer too,
  giving friendly 400 errors instead of integrity errors.

> `spent`, `remaining`, `usage_percentage`, `status` are **computed fields**
> added by the serializer from live expense aggregates — they are never stored.

## Relationships

```
accounts_user ─1:1─ accounts_profile
accounts_user ─1:1─ accounts_user_preference
accounts_user ─1:N─ expenses_category ─1:N─ expenses_expense
accounts_user ─1:N─ expenses_expense
accounts_user ─1:N─ budgets_budget ─N:1─ expenses_category (nullable)
```

All ownership edges cascade from the user; every query filters by the
authenticated user so cross-account access is impossible through the API.

## Migrations

Standard Django migrations, one set per app. Verify with:

```
python manage.py makemigrations --check --dry-run   # no pending changes
python manage.py migrate                            # apply
```
