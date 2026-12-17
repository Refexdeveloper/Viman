# Database schema

Postgres. Prisma schema: `apps/api/prisma/schema.prisma`. Migration: `apps/api/prisma/migrations/20261210120000_init`.

Visitor, OTP, QR, and notification tables are not created in Phase 1.

## users

| Column | Notes |
| --- | --- |
| id | UUID primary key |
| email | Unique, stored lowercase |
| name | Display name |
| password_hash | bcrypt |
| status | `ACTIVE` or `INACTIVE` |
| created_at, updated_at | |

Index: `status`.

## roles

| Column | Notes |
| --- | --- |
| id | UUID primary key |
| name | Unique |
| created_at, updated_at | |

Seeded names: Super Administrator, Administrator, HR, Reception, Towers, Bazullah, Employee.

## permissions

| Column | Notes |
| --- | --- |
| id | UUID primary key |
| key | Unique, for example `users.view` |
| label | Text shown on the Roles screen |
| created_at, updated_at | |

## role_permissions

Composite primary key `(role_id, permission_id)`. Foreign keys cascade on delete. `created_at`, `updated_at`.

## user_roles

Composite primary key `(user_id, role_id)`. Foreign keys cascade on delete. `created_at`, `updated_at`. The staff UI assigns one role. The table allows more than one.

## audit_logs

| Column | Notes |
| --- | --- |
| id | UUID primary key |
| actor_user_id | Nullable. Set null if the user row is removed |
| action | `sign_in`, `sign_out`, `user_create`, `user_deactivate`, `permissions_change` |
| entity_type | `session`, `user`, or `role` |
| entity_id | Nullable |
| metadata | JSON. Never a password or an integration secret |
| ip_address | Nullable |
| created_at, updated_at | |

Indexes: `created_at`, `actor_user_id`, `action`.

Failed and successful sign-ins both use action `sign_in`. Metadata `outcome` is `success` or `failed`.

## system_settings

| Column | Notes |
| --- | --- |
| id | UUID primary key |
| key | Unique |
| value | Text |
| created_at, updated_at | |

Seeded key: `location_name` = `Head office`. The top bar reads this value.

## Not in this phase

`employees` and visitor tables start in later phases. Dashboard counts stay at zero until those tables exist. Do not store PAN, date of birth, or personal email from Adrenalin.
