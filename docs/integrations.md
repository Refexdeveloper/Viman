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

Do not log the request URL. The API key is a query parameter. A later OTP step stores delivery status, not the OTP digits.

## Email

Environment, all optional until email is sent:

- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_USER`
- `SMTP_PASSWORD`
- `SMTP_FROM`

The settings screen can store these in the root `.env`. `SMTP_USER` and `SMTP_PASSWORD` are write-only. This release does not open an SMTP connection.
