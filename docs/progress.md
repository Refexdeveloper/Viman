# Progress

## Phase 1 — Foundation

Status: finished.

Done:

- Monorepo, Docker Compose for Postgres, `.env.example`, gitignore.
- Tables: users, roles, permissions, role_permissions, user_roles, audit_logs, system_settings.
- Seeded roles and permissions. One Super Administrator from `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
- Sign-in, sign-out, session expiry, same error for a wrong email and a wrong password.
- Permission checks on the API.
- Screens: Sign in, Dashboard, Users, Roles.
- Audit rows for sign-in, sign-out, user create, deactivate, and permission changes.
- Integration notes for Adrenalin and Dial4SMS. Neither service is called.
- Settings screen reads and writes integration keys in the root `.env`. Secrets are write-only. Employee sync is not called.

Dashboard counts are queried from Postgres and are zero because visitor tables are not created yet.

## Phase 2 — Employee integration

Status: local sync is in place.

Done:

- `employees` table. Upsert on employee code.
- `POST /employees/sync` calls only the two Adrenalin methods in `docs/integrations.md`.
- `GET /employees?q=` searches the local table.
- Employees screen with search and Sync.
- A failed sync keeps the last successful rows.

Visitor registration, the purpose master, QR passes, and check-in are in place. Reports and Android are not started.

- Visit purposes can be added, renamed, activated, and deactivated. Other keeps its name and asks for a custom purpose.
- Visitor registration requires a photograph. The desk and the phone take it with the camera. An open visit keeps its photograph until a new one is taken. ID proof stays optional.
- The same mobile and visit date updates the open registration instead of creating a second one.
- ID proof numbers are masked in the API response.
- The employee list is paged at 25 rows.
- A registration pass carries a random token in the QR. The database stores only the hash. The pass is valid for the hours in `qr_validity_hours`.
- Reception can search, scan or paste the token, and record check-in and check-out. The dashboard and On site list show who is inside.
- A visitor can scan the desk QR and choose the VIMAN app or the phone browser form. The browser form creates the same registration.
- The visitor entrance at `/visit` is separate from staff sign-in. A new visitor uses the registration form. A returning visitor searches by name, confirms the mobile number, and updates that same visitor.
- Reports filter visits by date, purpose, host, and status.
- Host approval is a system setting, off by default. While it is on, a host confirms or rejects a visit before check-in.
