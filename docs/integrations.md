# Integrations

Credentials stay in `.env`. Employee sync calls only the two Adrenalin methods below. SMS is not called yet. Do not invent endpoints. Do not put secrets in the browser, logs, or this file.

## Employee master (Adrenalin)

Source: https://documenter.getpostman.com/view/28858123/2sB3WyJGUw

Environment:

- `ADRENALIN_BASE_URL` — `https://refex.myadrenalin.com/JASON_DYNAMIC_API/SHERISHA/V1/JasonBase`
- `ADRENALIN_USERNAME`
- `ADRENALIN_PASSWORD`
- `ADRENALIN_COMPANY_ID` — `SHERISHA`

### Login

`POST {ADRENALIN_BASE_URL}/Authorization/UserLogin`

`Content-Type: application/json`

```json
{ "UserName": "", "Password": "", "CompanyId": "" }
```

Success: `IsValid` true. The token is `Data[0]`, a JWT string.

Send it as `Authorization: Bearer <token>`. Log in again when the API returns 401 or the token is near expiry.

### Employees

`POST {ADRENALIN_BASE_URL}/Employee/GetEmployeeDetails`

`Authorization: Bearer <token>`

```json
{
  "PAGE_NUMBER": 1,
  "PAGE_SIZE": 10000,
  "CREATED_ON_AND_AFTER": "",
  "MODIFIED_ON_AND_AFTER": ""
}
```

Response: `IsValid`, `ErrorMessage`, and `Data[0]` as an array of employees.

There is no search endpoint. Sync pages into a local employees table and search that table by employee code, name, or department.

Keep these fields only:

- `EMPLOYEE_ID`
- `FIRST_NAME`
- `LAST_NAME`
- `DEPARTMENT_CODE`
- `DEPARTMENT_NAME`
- `DESIGNATION`
- `EMAIL_ADDRESS`
- `REFEX_WORK_MOBILE_NUMBER`
- `REFEX_LOCATION`
- `REFEX_COMPANY_NAME`
- `EMPLOYMENT_STATUS`
- `EMPLOYMENT_STATUS_DESCRIPTION`
- `EMPLOYEE_STATUS_DESCRIPTION`
- `DATE_OF_EXIT`

A host must be `EMPLOYMENT_STATUS` `"1"` / Active, with no exit date.

Treat mobile `"0"` or blank as no mobile.

Do not request or store `PAN_NUMBER`, `DATE_OF_BIRTH`, `PERSONAL_EMAIL_ID`, address, bank, payslip, or any other Adrenalin method. Department and location come from the employee row. Do not invent master-data URLs.

## SMS (Dial4SMS)

Environment:

- `SMS_BASE_URL` — `https://smsssl.dial4sms.com`
- `SMS_USERNAME`
- `SMS_PASSWORD`
- `SMS_SENDER_ID` — `REFVMN`
- `SMS_TEMPLATE_ID` — `1107172838780372043`
- `SMS_API_KEY`
- `SMS_CLIENT_ID`

### Send

`GET https://smsssl.dial4sms.com/api/v2/SendSMS`

Query parameters: `SenderId`, `Message`, `MobileNumbers`, `TemplateId`, `ApiKey`, `ClientId`.

`SenderId` is `REFVMN`. `TemplateId` is `1107172838780372043`. `ApiKey` and `ClientId` come from the environment.

Approved text, with the real OTP in place of the token:

```
Hi Visitor, Thanks for the registration. Use the following one-time password (OTP) to sign in to the VIMAN App. OTP Token: 123456 REFEX
```

URL-encode `Message`. Send one number per request.

Do not send to `7358481818` unless someone is actually registering with that number.

Username and password stay in the environment. The working call uses `ApiKey` and `ClientId`.

### Mobile verification (OTP)

Public registrations (the browser pages and the mobile app) ask the visitor to verify their mobile number. The desk registration screen does not. The API sends the approved text above to that one number. The code has 6 digits, lasts 10 minutes, and is kept only as a salted hash in memory. It is never logged or stored in the database.

The step is switched on when `SMS_BASE_URL`, `SMS_API_KEY`, `SMS_CLIENT_ID`, `SMS_SENDER_ID` and `SMS_TEMPLATE_ID` are all set. With any of them blank, registration works without it. The settings are read on each send, so no restart is needed.

Limits: one code per number every 30 seconds, 5 per number per hour, 12 OTP requests per IP per 15 minutes, 5 wrong tries per code. A Dial4SMS reply with a non-zero `ErrorCode` counts as a failed send.

Do not log the request URL. The API key is a query parameter. A later OTP step stores delivery status, not the OTP digits.

## Email

Environment, all optional until email is sent:

- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_USER`
- `SMTP_PASSWORD`
- `SMTP_FROM`

The settings screen can store these in the root `.env`. `SMTP_USER` and `SMTP_PASSWORD` are write-only. This release does not open an SMTP connection.

## Phone registration QR (hosted)

Set a reachable web origin so desk QR codes work without ngrok or opening the desk on a LAN IP:

- `PUBLIC_WEB_ORIGIN` — preferred QR host (e.g. `http://10.5.7.225:3000` or `https://visitors.company.com`)
- or non-localhost `WEB_ORIGIN` — used for CORS and, when public, for the QR

Phones open `/register?location=…` on that host. The website calls the API through Next `/backend`. A laptop Flutter build can call the API origin directly. The hosted APK uses `https://viman.refexone.com/backend`.

## Unfyd ID proof OCR

Desk Visitors uploads exactly one of Driving Licence, PAN Card, or Election Voter ID. The API posts to Unfyd `ExtractData` with DocumentType `DRIVING LICENCE`, `PAN`, or `VOTER ID` and maps field aliases (DL: `DLNO` / `Name`; PAN: `PAN_Number` / `PAN` / `Name`; Voter: `EPIC` / `Voter_ID_Number` / `Name`, plus common variants). Matching ignores case and spacing. The desk gets the mapped number and name only. The temp upload is deleted when Unfyd responds.

- `UNFYD_OCR_BASE_URL` — default live prism host
- `UNFYD_OCR_BOT_ID`
- `UNFYD_PUBLIC_BASE_URL` — public https API origin, or that origin plus `/backend`. Unfyd must be able to GET it. Hosted site: `https://viman.refexone.com/backend`. ngrok or Cloudflare is laptop-only.

**Unfyd Document Configuration checklist (exact names + primary fields):** see [`docs/unfyd-ocr-setup.md`](unfyd-ocr-setup.md). Hand that file to whoever configures the bot / ExtractData entities.

## ID proof encryption

- `ID_PROOF_ENCRYPTION_KEY` — any long secret; hashed to a 32-byte AES-256-GCM key
- Stores `id_proof_number` and `id_proof_name` as `enc:v1:…` when the key is set
- **Encrypt-on-write** (not a one-time bulk migrate): legacy plaintext values remain until that registration’s proof fields are saved again
- Decrypted values are returned only when system setting `id_proof_view_decrypted` is `true` (Super Admin toggle on Settings)
- Never log plaintext proof numbers or proof names
