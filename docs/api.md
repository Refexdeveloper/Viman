# API

Base URL when called directly: `http://localhost:4000`.

The staff UI calls `/backend/...` on port 3000, which is proxied to this API.

Cookies: `viman_session`, httpOnly, SameSite=Lax, path `/`. Lifetime is `SESSION_TTL_HOURS` (default 12).

Every POST, PUT, PATCH, and DELETE, including sign-in, requires header `X-Viman-Request: 1`.

Errors are JSON: `{ "message": "..." }`.

## POST /auth/login

Public.

```json
{ "email": "admin@viman.local", "password": "..." }
```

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

## GET /settings/integrations

Permission: `settings.view`.

Reads the root `.env` file. Passwords, API keys, client ids, and usernames are not returned. Each secret is `true` or `false` on a `*Set` field. Base URLs are returned without a username, password, or query string.

`adrenalin.sync.implemented` is `true`. This route does not call Adrenalin. Sync runs from `POST /employees/sync`. This route does not call Dial4SMS.

## PUT /settings/integrations

Permission: `settings.update`.

Header `X-Viman-Request: 1` is required.

Text fields are optional: `adrenalinBaseUrl`, `adrenalinCompanyId`, `smsBaseUrl`, `smsSenderId`, `smsTemplateId`, `smtpHost`, `smtpPort`, `smtpFrom`.

Secret fields are optional and write-only: `adrenalinUsername`, `adrenalinPassword`, `smsUsername`, `smsPassword`, `smsApiKey`, `smsClientId`, `smtpUser`, `smtpPassword`. A blank secret is left unchanged. A provided secret is written to the root `.env` and is not included in the response.

`200` returns the same shape as GET.

The audit row `integrations_update` stores the env key names that changed, not the values.

Restart the API after a save before SMS or email uses the new values. Employee sync reads the root `.env` on each sync.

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

Permission: `visitors.create`. Returns a QR for the phone registration page. The code contains only that page address. `origin` must be this desk's address. A localhost address is rewritten to the computer's network address so a phone on the same Wi-Fi can open it.

## GET /public/purposes

No sign-in. Active purposes for the phone form.

## GET /public/hosts?q=

No sign-in. Same host search as the desk, limited per address.

## POST /public/registrations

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

Creates a registration, or updates the open registration for the same mobile number and visit date. A photograph is required unless that open registration already has one. An ID proof is optional. When a photograph is sent, it is a `data:image/jpeg` or `data:image/png` value stored as a file. The response includes `continued` and the registration. `idProofMasked` is empty when no ID number was stored. The full ID number is not returned.

## GET /visitor-registrations/:id/photo

Signed in, with `visitors.view`, `visitors.create`, or `visitors.checkin`. Returns the image. It is not a public URL.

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

## GET /reports/hosts?q=

Permission: `reports.view`. Host search for the report filter.

## PATCH /reports/approval

Permission: `settings.update`. Body `{ "enabled": true }`. Turns the `host_approval` system setting on or off. While it is off, check-in does not wait for a host.

## POST /reports/:id/approve

## POST /reports/:id/reject

Permission: `reports.view`. The signed-in person must have `visitors.approve`, or their email must match the host employee. The visit must still be open, and host approval must be on.

## GET /visitor-registrations/on-site

Permission: `visitors.checkin`. Visitors who are checked in and not yet checked out.
