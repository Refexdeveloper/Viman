# Unfyd OCR setup (Viman visitor ID proofs)

Use this sheet when configuring **Document Configuration** / `ExtractData` in Unfyd so Viman can fill Driving Licence, PAN, and Voter ID on the desk Visitors form.

Viman sends **one** document type per upload. Staff confirm number + name before save. Face recognition and multi-proof are out of scope.

## Viman → Unfyd request

`POST {UNFYD_OCR_BASE_URL}/api/admin/ExtractData`

```json
{
  "BotId": "<from UNFYD_OCR_BOT_ID>",
  "InteractionId": "${{custom}}InteractionID$",
  "DocumentType": "DRIVING LICENCE | PAN | VOTER ID",
  "Documents": ["https://<public-host>/visitor-registrations/ocr-temp/<uuid>"]
}
```

| Item | Notes |
| --- | --- |
| `BotId` | Must match the bot that owns these document configs |
| `InteractionId` | Sent unchanged as `${{custom}}InteractionID$` |
| `DocumentType` | **Exact string** — must match Unfyd Document Configuration names below |
| `Documents[0]` | Public HTTPS URL Unfyd can GET (JPG / PNG / PDF). Direct API: `https://<api-host>/visitor-registrations/ocr-temp/<uuid>`. Hosted website: `https://viman.refexone.com/backend/visitor-registrations/ocr-temp/<uuid>`. The file is deleted when Unfyd responds. A file still on disk is served for 15 minutes if the in-memory entry is gone. Older leftovers are removed. |

`UNFYD_PUBLIC_BASE_URL` is the hosted public https API origin, or that origin plus `/backend` when the website is the only public host. Unfyd must be able to GET `{UNFYD_PUBLIC_BASE_URL}/visitor-registrations/ocr-temp/<id>`. Restart the API after changing it.

When the desk is `https://viman.refexone.com`, set `UNFYD_PUBLIC_BASE_URL=https://viman.refexone.com/backend`. The website proxies `/backend` to the API. `https://viman.refexone.com/visitor-registrations/ocr-temp/<id>` is a website 404.

On a laptop only, use ngrok or Cloudflare to tunnel port 4000 (the API, not the web app) and set `UNFYD_PUBLIC_BASE_URL` to that HTTPS origin.

## Document types to create in Unfyd

Create **three** document types with these **exact** names (spacing and casing matter):

| Unfyd `DocumentType` | Viman form option | Internal `idProofType` |
| --- | --- | --- |
| `DRIVING LICENCE` | Driving Licence | `DRIVING_LICENCE` |
| `PAN` | PAN Card | `PAN_CARD` |
| `VOTER ID` | Election Voter ID | `VOTER_ID` |

If Unfyd uses different display names, either rename them to match the table or tell the Viman team — the API will not map unknown type strings.

## Entity / field names Unfyd should return

Viman walks the ExtractData JSON, including `Field` / `Value` pairs and `{ "value": "..." }` objects. It maps the first non-empty alias. Matching ignores case, and treats spaces, hyphens, and underscores as the same (`DL No` matches `DL_No`). Prefer the **primary** names so mapping is stable. The desk response contains only the mapped number and name — not the raw Unfyd payload. If nothing maps, the error lists Unfyd **key names** (not values).

### Driving Licence (`DRIVING LICENCE`)

| Purpose | Primary field name | Also accepted |
| --- | --- | --- |
| Licence number | `DLNO` | `DL_No`, `DL_Number`, `DLNumber`, `Licence_Number`, `License_Number`, `Driving_Licence_Number`, `Driving_License_Number` |
| Name on ID | `Name` | `Full_Name`, `FullName`, `Holder_Name`, `Applicant_Name`, `Card_Holder_Name` |

### PAN (`PAN`)

| Purpose | Primary field name | Also accepted |
| --- | --- | --- |
| PAN number | `PAN_Number` | `PAN`, `PANNumber`, `Permanent_Account_Number` |
| Name on ID | `Name` | `Full_Name`, `FullName`, `PAN_Name`, `Holder_Name`, `Card_Holder_Name` |

### Election Voter ID (`VOTER ID`)

| Purpose | Primary field name | Also accepted |
| --- | --- | --- |
| EPIC / voter number | `EPIC` | `Voter_ID_Number`, `VoterID`, `EPIC_Number`, `Election_ID`, `Voter_Card_Number` |
| Name on ID | `Name` | `Full_Name`, `FullName`, `Elector_Name`, `Holder_Name`, `Card_Holder_Name` |

**Minimum for a successful desk fill:** at least one of number or name. Both preferred.

## Viman environment

Root `.env` (see `.env.example`):

```env
UNFYD_OCR_BASE_URL=https://refex-uat.unfyd.com/unfyd-prism
UNFYD_OCR_BOT_ID=
UNFYD_PUBLIC_BASE_URL=https://viman.refexone.com/backend
ID_PROOF_ENCRYPTION_KEY=
```

| Variable | Purpose |
| --- | --- |
| `UNFYD_OCR_BASE_URL` | Prism host (no trailing slash) |
| `UNFYD_OCR_BOT_ID` | Bot id for ExtractData |
| `UNFYD_PUBLIC_BASE_URL` | Public https API origin, or that origin plus `/backend`. Unfyd downloads the upload from here. Hosted site: `https://viman.refexone.com/backend`. Laptop-only: ngrok or Cloudflare. |
| `ID_PROOF_ENCRYPTION_KEY` | Encrypts stored proof number + proof name after save (optional until go-live) |

## How to verify Unfyd is feeding correctly

1. In Unfyd, confirm the three document types and primary field names above.
2. Set BotId + public base URL; restart API.
3. Desk → Visitors → choose one type → upload a clear scan → OCR fills **ID proof number** and **Name on ID proof**.
4. If mapping fails, the desk error lists Unfyd key names (not the extracted values). Add those keys as aliases in `apps/api/src/visitors/ocr.service.ts` (`OCR_NUMBER_ALIASES` / `OCR_NAME_ALIASES`) and in the tables above, or rename the Unfyd fields to the primary names.
5. Postman (same body as above) with a real public URL of that document type — wrong sample URLs often return Unfyd `500` / `DOC_ID` extract errors.

## Out of scope for this bot feed

Aadhaar, Passport, multi-file upload, face match, WhatsApp.
