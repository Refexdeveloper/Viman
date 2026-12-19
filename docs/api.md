# API

Base URL when called directly: `http://localhost:4000`.

The staff UI calls `/backend/...` on port 3000, which is proxied to this API.

Cookies: `viman_session`, httpOnly, SameSite=Lax, path `/`. Lifetime is `SESSION_TTL_HOURS` (default 12).

Every POST, PUT, PATCH, and DELETE, including sign-in, requires header `X-Viman-Request: 1`.

Errors are JSON: `{ "message": "..." }`.

## POST /auth/login

Public.

```json
{ "email": "admin@viman.local", "password": "...", "locationCode": "TOWERS" }
```

`locationCode` is optional. The /towers/sign-in and /bazullah/sign-in pages send it. If the account belongs to a different location, the reply is `403` `{ "message": "This account does not belong to this location." }`. This is checked after the password, so it does not reveal which emails exist. An account with no location (Super Admin) may sign in at either. `400` `Choose a location.` for an unknown code.

`200` `{ "ok": true }` and `Set-Cookie`.

`401` `{ "message": "Email or password is wrong." }` for an unknown email, a wrong password, or an inactive user.

`429` `{ "message": "Too many sign-in attempts. Wait and try again." }` after 8 failures from the same IP within 15 minutes.

## POST /auth/logout

Signed in.

`200` `{ "ok": true }` and the cookie is cleared.

## GET /auth/me

Signed in.

```json
{
  "user": {
    "id": "uuid",
    "name": "Admin",
    "email": "admin@viman.local",
    "role": "Super Administrator",
    "permissions": ["dashboard.view"]
  },
  "locationName": "Head office"
}
```

`401` `{ "message": "Sign in required." }` when the cookie is missing, expired, or the user is inactive.

## GET /dashboard

Permission: `dashboard.view`.

```json
{
  "today": 0,
  "onSite": 0,
  "expected": 0,
  "waitingForApproval": 0,
  "rejected": 0,
  "checkedOut": 0,
  "onSiteNow": []
}
```

`today` is the number of registrations for today's visit date. `expected` is how many of those can still arrive. `onSite` is who is checked in now, and `onSiteNow` lists them. `checkedOut` is who checked out today. `waitingForApproval` and `rejected` count today's rows only while the `host_approval` setting is on. `since` is the check-in time.

## GET /users

Permission: `users.view`.

```json
{
  "users": [
    {
      "id": "uuid",
      "name": "Admin",
      "email": "admin@viman.local",
      "status": "ACTIVE",
      "role": { "id": "uuid", "name": "Super Administrator" }
    }
  ],
  "roles": [{ "id": "uuid", "name": "Reception" }]
}
```

`roles` is the list used by Add user.

## POST /users

Permission: `users.create`.

```json
{
  "name": "Front desk",
  "email": "desk@viman.local",
  "password": "at least 8 characters",
  "roleId": "uuid"
}
```

`201` returns the created user, same shape as a list row, with no password.

`409` `{ "message": "A user with this email already exists." }`

## POST /users/:id/deactivate

Permission: `users.deactivate`.

`200` returns the user with `status` `INACTIVE`.

`400` `{ "message": "You cannot deactivate your own account." }`

`400` `{ "message": "This user is already deactivated." }`

`400` `{ "message": "The last Super Administrator cannot be deactivated." }`

## GET /roles

Permission: `roles.view`.

```json
{
  "permissions": [{ "id": "uuid", "key": "users.view", "label": "View users" }],
  "roles": [{ "id": "uuid", "name": "HR", "permissionIds": ["uuid"] }]
}
```

## PUT /roles/:id/permissions

Permission: `roles.update`.

```json
{ "permissionIds": ["uuid"] }
```

`200` returns the role with the saved `permissionIds`.

`400` `{ "message": "Super Administrator must keep user and role access." }` if that role would lose dashboard, user, or role permissions.

`403` `{ "message": "You do not have access." }` when the signed-in user lacks the permission. This is enforced for every route above except login.

## GET /settings/security

Permission: `settings.view`.

Returns `{ idProofViewDecrypted, encryptionConfigured, lastMigration }`. `lastMigration` is `{ ok, at, message }` from the last Super Admin migrate run, or `null`.

## PUT /settings/id-proof-view

Permission: `settings.update`. **Super Administrator only** (API enforces role). Header `X-Viman-Request: 1`.

Body `{ "enabled": true | false }`. Persists system setting `id_proof_view_decrypted`. When `false` (default), visitor APIs never return decrypted ID proof number/name — only `idProofMasked`. When `true`, responses may include decrypted `idProofNumber` and `idProofName`. Audits as `id_proof_view_toggle`.

## POST /settings/migrations/deploy

Permission: `settings.update`. **Super Administrator only**. Header `X-Viman-Request: 1`.

Runs `npx prisma migrate deploy` from `apps/api` with the API process environment (`DATABASE_URL`). Does not return credentials. Stores outcome in `db_migrate_last` and audits as `db_migrate_deploy`. On Windows the Nest process spawns via shell; the API must be able to reach `npx`/`prisma` on PATH. Prefer a quiet window; long migrations can block the request until the child exits.

## GET /settings/integrations

Permission: `settings.view`.

Reads the root `.env` file. Passwords, API keys, client ids, and usernames are not returned. Each secret is `true` or `false` on a `*Set` field. Base URLs are returned without a username, password, or query string.

`adrenalin.sync.implemented` is `true`. This route does not call Adrenalin. Sync runs from `POST /employees/sync`. This route does not call Dial4SMS.

## PUT /settings/integrations

Permission: `settings.update`.

Header `X-Viman-Request: 1` is required.

Text fields are optional: `adrenalinBaseUrl`, `adrenalinCompanyId`, `smsBaseUrl`, `smsSenderId`, `smsTemplateId`, `smtpHost`, `smtpPort`, `smtpFrom`, `smtpFrontDesk`.

Secret fields are optional and write-only: `adrenalinUsername`, `adrenalinPassword`, `smsUsername`, `smsPassword`, `smsApiKey`, `smsClientId`, `smtpUser`, `smtpPassword`. A blank secret is left unchanged. A provided secret is written to the root `.env` and is not included in the response.

`200` returns the same shape as GET.

The audit row `integrations_update` stores the env key names that changed, not the values.

Email and employee sync read the root `.env` on each use, so they apply straight away. Restart the API after a save before SMS uses the new values.

## POST /settings/integrations/test-email

Permission: `settings.update`. Header `X-Viman-Request: 1` is required.

Body `{ "to": "name@example.com" }`. `to` is optional and defaults to the Front Desk address. Sends one test message through the saved SMTP settings.

`200` `{ "sentTo": "..." }`. `503` with a short reason when email is not configured, the server rejects the username or password, or it cannot be reached. The password is never returned or logged.

## Registration emails

When a visit is registered (desk, phone, or mobile), the host and the Front Desk address (`SMTP_FRONT_DESK`, else `SMTP_FROM`) get one email. A group sends one email listing everyone. It has no photographs. It is sent after the registration is saved and a failure never affects the registration. A visit that continues an existing registration sends nothing.

## GET /employees

Permission: `employees.view`.

Optional query `q` searches the local employee table by employee code, first name, last name, or department. It does not call Adrenalin.

```json
{
  "total": 1,
  "page": 1,
  "pageSize": 25,
  "employees": [
    {
      "id": "uuid",
      "employeeCode": "E001",
      "name": "Ada Lovelace",
      "departmentCode": "IT",
      "departmentName": "Technology",
      "designation": "Engineer",
      "email": "ada@example.com",
      "mobile": null,
      "location": "Head office",
      "companyName": "Refex",
      "employmentStatus": "1",
      "employmentStatusDescription": "Active",
      "employeeStatusDescription": "",
      "dateOfExit": null,
      "canHost": true,
      "syncedAt": "2026-12-10T08:00:00.000Z"
    }
  ]
}
```

Query `page` starts at 1. Each page has 25 rows. The response includes `page` and `pageSize`. `canHost` is true only when `employmentStatus` is `"1"` and `dateOfExit` is empty. Mobile `"0"` or blank is stored as `null`.

## POST /employees/sync

Permission: `employees.sync`.

Header `X-Viman-Request: 1` is required. No body.

Reads `ADRENALIN_BASE_URL`, `ADRENALIN_USERNAME`, `ADRENALIN_PASSWORD`, and `ADRENALIN_COMPANY_ID` from the root `.env`. Calls only `POST {ADRENALIN_BASE_URL}/Authorization/UserLogin` and `POST {ADRENALIN_BASE_URL}/Employee/GetEmployeeDetails`. Upserts on employee code. A failed call leaves the previous rows in place.

`200` `{ "synced": 10, "canHost": 8 }`

`400` `{ "message": "Employee master is not configured." }`

`503` `{ "message": "Employee master could not be reached. The last sync is unchanged." }`

The audit row `employee_sync` stores the outcome and the counts. It does not store credentials, the token, or employee field values.

## GET /purposes

Permission: `purposes.view`. Returns every purpose, active and inactive.

## GET /purposes/active

Permission: `visitors.create`. Returns active purposes for the registration form.

## POST /purposes

Permission: `purposes.create`. Body `{ "name": "Site visit" }`. `Other` cannot be created again.

## PATCH /purposes/:id

Permission: `purposes.update`. Body may include `name` and `active`. The Other purpose keeps the name Other.

## GET /visitor-registrations/phone-invite?origin=

Permission: `visitors.create`. Returns a QR for the phone registration page (`/register?location=…`). URL preference: `PUBLIC_WEB_ORIGIN`, else non-localhost `WEB_ORIGIN`, else the desk `origin` (localhost → LAN IP). Response: `{ url, locationName, locationCode, apiBase, qrDataUrl }` where `apiBase` is `{webOrigin}/backend` for the mobile app.

## GET /public/purposes

No sign-in. Active purposes for the phone form.

## GET /public/hosts?q=

No sign-in. Same host search as the desk, limited per address.

## POST /public/registrations

When mobile verification is on, the body must carry `mobileProof` for the lead visitor's mobile, or the reply is `400` `Verify your mobile number with the code we send.` Group members are not verified. Desk registrations (`POST /visitor-registrations`) do not need it.


No sign-in. Header `X-Viman-Request: 1`. Same registration rules as the desk. The phone page asks the visitor to open the VIMAN app or use this form. A repeat visit for the same mobile and date keeps one open registration and returns a pass. A returning visitor may send `proof` from `POST /public/visitors/match`. That save updates the confirmed visitor, including a changed mobile number when the new number is free. If that visit date has no photograph yet, the previous photograph is kept.

## GET /public/visitors?q=

No sign-in. `q` matches the visitor name and must be at least 2 characters. Up to 20 rows. Each row has `id`, `name`, and `mobileMasked` (for example `98••••3210`). Email, company, photograph, host, and registration number are not included. Limited per address the same way as host search.

## POST /public/visitors/match

No sign-in. Header `X-Viman-Request: 1`. Body `{ "visitorId", "mobile" }`. When the mobile matches that visitor, the response has `proof`, the saved name, mobile, email, company, and photograph, and the next open visit when one exists. A mismatch returns `That mobile number does not match.` Limited per address the same way as host search.

## GET /visitor-registrations/hosts?q=

Permission: `visitors.create`. Returns up to 20 active hosts. `q` must be at least 2 characters. The response has id, name, employee code, and department.

## GET /visitor-registrations?page=

Permission: `visitors.view`. Open registrations, 25 per page. ID proof numbers are masked. The response does not include the photograph bytes.

## POST /visitor-registrations

Permission: `visitors.create`. Header `X-Viman-Request: 1`.

Creates a registration, or updates the open registration for the same mobile number and visit date. A photograph is required unless that open registration already has one. An ID proof is optional (`idProofType`, `idProofNumber`, `idProofName`). When a photograph is sent, it is a `data:image/jpeg` or `data:image/png` value stored as a file, and **`photoLatitude` / `photoLongitude` (WGS84) are required** — captured at camera time on web and mobile. Stored on `visitor_registrations.photo_latitude` / `photo_longitude`. The response includes `continued` and the registration (including those coordinates when present).

**ID proof at rest:** when `ID_PROOF_ENCRYPTION_KEY` is set, `idProofNumber` and `idProofName` are stored with AES-256-GCM (`enc:v1:…`). **Encrypt-on-write:** new or replaced values are encrypted on save; legacy plaintext rows stay until the next write that replaces them (no bulk migrate). Plaintext proof numbers/names are never logged. Lists always include `idProofMasked`. Full `idProofNumber` / `idProofName` are returned only when system setting `id_proof_view_decrypted` is `true`.

Optional `faceMatchConsent` (boolean, also on each group member) stores an appearance embedding with that registration when a photograph is present. The response includes `face: { stored, reason }` for the lead visitor. The embedding is encrypted, omitted from audit logs, kept for `FACE_RETENTION_DAYS` (default 90), and is not stored when the ID proof type is Aadhaar. Model, thresholds, and limits: `docs/face-recognition.md`.

## POST /visitor-registrations/face-suggest

Permission: `visitors.create`. Header `X-Viman-Request: 1`.

Body `{ "photo": "data:image/jpeg;base64,...", "locationId": "...", "faceMatchConsent": true }`. Compares the photograph with consented embeddings at that location inside the retention window. Does not store the probe and does not check anyone in. `autoCheckIn` is false. A strong suggestion can fill the desk form after staff confirm it. A weak suggestion returns name and registration number only, with `canConfirm: false`. Without consent the body is rejected.

## GET /visitor-registrations/:id/photo

Signed in, with `visitors.view`, `visitors.create`, or `visitors.checkin`. Returns the image. It is not a public URL.

## POST /visitor-registrations/ocr

Permission: `visitors.create`. Header `X-Viman-Request: 1`.

Body `{ "documentType": "DRIVING LICENCE" | "PAN" | "VOTER ID", "image": "data:image/jpeg;base64,..." }` (PNG and PDF also accepted, max 8 MB). Calls Unfyd `ExtractData`, returns mapped `idProofType`, `idProofNumber`, and `name` for the desk form. Does not save the registration and does not return the raw Unfyd payload. If nothing maps, `message` includes the Unfyd key names (not the values).

Env: `UNFYD_OCR_BASE_URL` (default live Unfyd prism), `UNFYD_OCR_BOT_ID`, `UNFYD_PUBLIC_BASE_URL` (public https API origin, or that origin plus `/backend`). Unfyd must be able to GET `{UNFYD_PUBLIC_BASE_URL}/visitor-registrations/ocr-temp/<id>`. When the website is the only public host, use `https://viman.refexone.com/backend`. On a laptop only, ngrok or Cloudflare can expose port 4000. Restart the API after changing the origin. The temp file is deleted when Unfyd responds.

## GET /visitor-registrations/ocr-temp/:id

Public. Serves `uploads/ocr-temp/<uuid>.jpg`, `.png`, or `.pdf`. A file is served when the in-memory entry is gone, the file exists, and it is younger than 15 minutes. The file is removed when ExtractData returns. Older files are deleted. On the hosted website this file is reached at `/backend/visitor-registrations/ocr-temp/:id`.

## POST /visitor-registrations/:id/pass

Permission: `visitors.create`. Header `X-Viman-Request: 1`.

Issues a new random token for an open registration and replaces the previous one. The response has the pass fields and `token`. The QR image contains only that token. The database stores the SHA-256 hash, not the token. A checked-in or checked-out visit cannot be reprinted.

Validity is the system setting `qr_validity_hours` (seeded as 12). The pass is valid from the expected arrival time on the visit date for that many hours.

## POST /visitor-registrations/lookup

Permission: `visitors.checkin`. Body `{ "token": "..." }`. Returns the visit for that token. It does not check anyone in.

## POST /visitor-registrations/check-in

Permission: `visitors.checkin`. Body is `{ "token": "..." }` or `{ "registrationId": "..." }`. Records the check-in time. An expired token, a second check-in, and a token that was already checked out are rejected.

## POST /visitor-registrations/check-out

Permission: `visitors.checkin`. Same body as check-in. Records the check-out time. A token that was already checked out, or a visitor who is not checked in, is rejected. Checking out from the on-site list uses the registration id so a visitor already inside can leave after the pass expires.

## GET /visitor-registrations/search?q=

Permission: `visitors.checkin`. `q` matches name, mobile, or registration number. At least 2 characters. Up to 20 visits.

## GET /reports

Permission: `reports.view`. Query `from` and `to` are visit dates (`YYYY-MM-DD`). If one is omitted, that day is used. If both are omitted, the report is today. The range is at most one year. Optional `purposeId`, `hostId`, `status` (`EXPECTED`, `WAITING`, `REJECTED`, `ON_SITE`, `CHECKED_OUT`), and `page`. Each page has 25 rows. ID proof numbers are not included. `approvalEnabled` says whether a host must approve. `canDecide` is true when the signed-in person may confirm or reject that open visit.

## GET /reports/export

Permission: `reports.view`. Same filters as `GET /reports`, without paging. Returns a CSV file of every matching visit: number, visitor, mobile, email, company, location, host, purpose, date, time, and status. ID proof numbers are not included.

## GET /reports/hosts?q=

Permission: `reports.view`. Host search for the report filter.

## PATCH /reports/approval

Permission: `settings.update`. Body `{ "enabled": true }`. Turns the `host_approval` system setting on or off. While it is off, check-in does not wait for a host.

## POST /reports/:id/approve

## POST /reports/:id/reject

Permission: `reports.view`. The signed-in person must have `visitors.approve`, or their email must match the host employee. The visit must still be open, and host approval must be on.

## GET /visitor-registrations/on-site

Permission: `visitors.checkin`. Visitors who are checked in and not yet checked out.

## GET /public/otp

Public. `{ "required": true }` when mobile verification is switched on (the SMS settings are complete). The forms use it to show the verify step.

## POST /public/otp/send

Public. Header `X-Viman-Request: 1`. Body `{ "mobile": "9876543210" }`. Sends a 6 digit code by SMS. `200` `{ "sent": true, "resendAfterSeconds": 30 }`. `429` when asked too soon or too often. `503` `The code could not be sent. Try again.` when the SMS service fails.

## POST /public/otp/verify

Public. Body `{ "mobile": "...", "otp": "123456" }`. `200` `{ "mobileProof": "..." }`, valid 30 minutes for that number. Send it as `mobileProof` on `POST /public/registrations`. `400` for a wrong, expired, or missing code.

## GET /locations
Returns the locations the signed-in user can use: their own, or all for a user without a location. GET /public/locations returns the active locations for the visitor forms.

## Location scoping
These accept an optional locationId: GET /employees, GET /dashboard, GET /reports, GET /reports/hosts, GET /visitor-registrations (and /hosts, /search, /on-site, /phone-invite). A user with a location is always limited to it, and asking for another returns 403. POST /visitor-registrations, POST /public/registrations, and GET /public/hosts need a location, and the host must work there. POST /users takes locationId, which Reception requires. Towers and Bazullah take their location from the role.

## Group registration
POST /visitor-registrations and POST /public/registrations accept members (name, mobile, optional email, company, photo). isitorCount must equal members.length + 1, with at most 20 people and no repeated mobile number. The response is { continued, registration, pass, members: [{ registration, pass }] }.
