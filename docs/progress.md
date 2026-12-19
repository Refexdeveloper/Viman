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
- The visitor entrance at `/visit` is separate from staff sign-in. A new visitor uses the registration form. A returning visitor searches by name or mobile number; typing a full mobile unlocks their saved details in one step. Staff can look up a returning visitor the same way on the Visitors page. The mobile app has the same New / Returning choice.
- Before save, every registration (desk, browser, and mobile) requires the visitor to tick agreement to the Privacy Notice & Terms and Conditions. The Save button stays disabled until it is checked, and the API refuses a save without it. The full notice is at `/privacy`.
- Reports filter visits by date, purpose, host, and status. The Reports page can download those visits as a CSV file.
- Host approval is a system setting, off by default. While it is on, a host confirms or rejects a visit before check-in.

Locations, group registration, and the Refex One logo are in place.

- Two locations exist: Towers and Bazullah Office. An employee is placed at one from the Adrenalin location text during sync ("Refex Tower" maps to Towers, "Bazullah" to Bazullah Office). Employees at other sites have no location.
- A user can be tied to one location. Reception must be. Towers and Bazullah are tied to that site by the role name. Such a user only sees that location's employees, hosts, visitors, passes, dashboard, and reports, and cannot reach another location by id. A user with no location can see everything and filter by location.
- A visit has a location, and its host must work at that location. Host search, the phone QR code, the visitors list, On site, the dashboard, and reports all follow the chosen location. The public form, /visit, and the mobile app ask for a location first.
- When the number of visitors is above 1, the form asks for each other person (name, mobile, optional email, optional photograph, up to 20 people in all). Each person gets their own registration, number, and pass, and all share a group id. Passes print one per page.
- The Refex One logo is on sign-in, the staff rail, visitor passes, the phone pages, and the mobile app.
- /towers/sign-in and /bazullah/sign-in are the same sign-in with the location name. An account from the other location is refused. /sign-in still works. Access control comes from the account's location, not the URL.
- Reception, Towers, and Bazullah have dashboard, employees view, reports view, and visitors view, create, and check-in. The seed adds these to existing roles without removing anything.
- The visitor pass (web and mobile print) is: Refex One logo, VISITOR PASS, photograph, NAME in capitals, "Visitor ID: VIS-000125", then Visitor Details (company, mobile as 98765 43210, purpose, host, department, date as 11-Dec-2026), and a small QR code for check-in. Registration numbers now read VIS-000125; the migration rewrote the earlier VM-1001 numbers.
- Mobile numbers on public registrations (browser and mobile app) are verified by an SMS code through Dial4SMS, once the SMS key and client id are set. Desk registrations are not asked for it. Group members' numbers are not verified.
- Email: Gmail SMTP (smtp.gmail.com, port 587) is set up for the Front Desk mailbox, with a Send test email button on Settings. A new registration emails the host and the Front Desk. The test email was received. The registration email itself has not been checked end to end.
- Visitors have work email (required) and personal email (optional).
- Desk Visitors can OCR PAN / Voter ID / Driving Licence via Unfyd ExtractData. Staff confirm fields before save. Local OCR needs ngrok on port 4000 and `UNFYD_PUBLIC_BASE_URL` + `UNFYD_OCR_BOT_ID` in `.env`. On the hosted website, `UNFYD_PUBLIC_BASE_URL` is `https://viman.refexone.com/backend`.
- Optional face match (`docs/face-recognition.md`): a consented new photograph stores an encrypted appearance embedding on that registration. Staff can ask for a returning visitor at the same location inside the retention window and must confirm a strong match. A weak match cannot fill the form or check anyone in. Face match is not tied to Aadhaar and is not a watchlist.
