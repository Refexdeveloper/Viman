# Face matching

Viman can suggest a returning visitor from a photograph. It does not check anyone in from that photograph.

## Model

`viman-appearance-128-v1` is a local appearance descriptor computed in the API. No face image and no embedding is sent to a third party.

Pipeline:

1. Decode the JPEG or PNG visitor photograph.
2. Resample to 64×64 grayscale.
3. Build a 128-number unit vector: 8×8 block mean luminance, with more weight toward the center of the frame, and 8×8 block gradient energy.
4. Compare candidates with cosine similarity.

This is not a neural face recognizer (not ArcFace, FaceNet, or InsightFace) and it is not a certified biometric. It is a same-photograph and similar-framing hint for reception.

Thresholds on that cosine:

| Band | Cosine | What staff can do |
| --- | --- | --- |
| Strong | 0.92 or above | Confirm, which fills the registration form. It does not check the visitor in. |
| Weak | 0.80 up to 0.92 | See the name and registration number only. The form is not filled. Check-in is refused from this match. |
| None | below 0.80 | Not shown. |

`faceMatchCheckInAllowed` is always false. `POST /visitor-registrations/check-in` still accepts only a pass token or a registration id.

## Limits

- Lighting, pose, glasses, masks, distance from the camera, and a busy background move the score. The same person on a later visit can fall below the strong band. That is a miss, and staff use name or mobile as they do today.
- Two different people in a similar framed shot can land in the weak band. Weak matches do not fill the form and do not check anyone in.
- The descriptor is not reliable for twins, children versus adults, or ageing. Do not lower the strong threshold to “make it match”.
- Comparison is the latest 500 consented embeddings at the **same location** that have not expired. Another location is never searched. There is no external gallery.
- A blank or nearly uniform image is rejected and nothing is stored.

## Out of scope

No watchlist. No person-of-interest list. No law-enforcement sharing or export. Those are not implemented.

Aadhaar is not a face identifier. The embedding table has no Aadhaar column. Suggest does not read an ID-proof number. If the registration’s ID proof type is Aadhaar, the embedding is not stored and that registration is skipped during suggest.

## DPDP

Purpose, stored on the row: `returning_visitor_recognition`. Suggest a returning visitor to reception at that location. Not access control, not a watchlist.

Consent is a separate checkbox from the privacy notice. The API stores an embedding only when `faceMatchConsent` is true. Withholding it still allows registration. A new photograph without that consent removes any embedding already stored for that registration. Sending `faceMatchConsent: false` removes it as well.

Retention: `FACE_RETENTION_DAYS`, default 90, allowed range 1–365. Expired rows are deleted when a photograph is saved or a suggestion is requested.

Storage: AES-256-GCM (`face:v1:`) under `FACE_EMBEDDING_KEY`, or `ID_PROOF_ENCRYPTION_KEY` if the face key is unset. There is no plaintext fallback. Audit actions `face_embedding_store`, `face_embedding_delete`, and `face_suggest` record the registration or location, the model, the purpose, and match counts. The allow-list drops embeddings, photographs, ciphertext, and ID numbers.

The visitor photograph file is unchanged. This retention rule applies to the embedding.

## API

`POST /visitor-registrations/face-suggest` (permission `visitors.create`)

Body: `{ "photo", "locationId", "faceMatchConsent": true }`

Response: `{ model, purpose, retentionDays, autoCheckIn: false, suggestions, note }`

A strong suggestion includes the visitor fields needed to fill the desk form. A weak suggestion includes `name` and `registrationNo` only. `autoCheckIn` is false on the response and on every suggestion.

`POST /visitor-registrations` and `POST /public/registrations` accept optional `faceMatchConsent`. Group members have their own flag. The save response adds `face: { stored, reason }` for the lead visitor. Public save does not return other people’s matches.

## Tests

From `apps/api`:

```
npm test
npm run typecheck
```

From `apps/web` and `apps/mobile`:

```
npx tsc --noEmit
```

Apply the migration before using the feature against Postgres:

```
npm run db:migrate
```

The unit tests cover bands, the location and retention window, consent, audit redaction, ciphertext, same-photo versus different-photo scores, and that no band can check a visitor in. They do not start the API or the database.
