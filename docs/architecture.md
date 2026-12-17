# Architecture

Phase 1 is a monorepo with two apps and one Postgres database.

```
d:\Viman
  apps/api          NestJS, Prisma, session cookie, permission checks
  apps/web          Next.js staff UI
  docker-compose.yml
  docs
```

## Request path

The browser calls only `http://localhost:3000`. Next.js rewrites `/backend/*` to `http://127.0.0.1:4000/*`. The API sets an httpOnly cookie named `viman_session`. Because the browser sees the web origin, the cookie is sent on later `/backend` calls.

The Android app is not in this phase. It will call the API directly later.

## Auth

The cookie is an HMAC-signed payload: user id and expiry. The API loads the user on every request and rejects missing, expired, or inactive sessions. Password hashes are bcrypt. Wrong email and wrong password return the same message.

Mutating requests must send header `X-Viman-Request: 1`. A cross-site form cannot set that header.

## Permissions

Route handlers declare the permission they require. The guard reads the signed-in user's roles from the database. Hiding a menu does not grant access.

Phase 1 permissions:

| Key | Super Administrator | Other roles |
| --- | --- | --- |
| dashboard.view | yes | yes |
| users.view | yes | no |
| users.create | yes | no |
| users.deactivate | yes | no |
| roles.view | yes | no |
| roles.update | yes | no |
| settings.view | yes | no |
| settings.update | yes | no |
| employees.view | yes | no |
| employees.sync | yes | no |
| purposes.view | yes | no |
| purposes.create | yes | no |
| purposes.update | yes | no |
| visitors.view | yes | no |
| visitors.create | yes | no |
| visitors.checkin | yes | no |
| visitors.approve | yes | no |
| reports.view | yes | no |

Other roles are Administrator, HR, Reception, Towers, Bazullah, and Employee. They can sign in and open the dashboard. A Super Administrator can grant them more of the permissions above.

## Dashboard counts

`GET /dashboard` counts today's registrations, who is still expected, who is inside, and who checked out today. Waiting for approval and rejected count today's rows while host approval is on. The on-site list is the people checked in.

## Integrations

Employee, SMS, and email settings are in the root `.env` only. The settings screen reads that file and can write the integration keys. It never returns a password or API key. No code calls Adrenalin or Dial4SMS. The contracts are in `docs/integrations.md`. Restart the API after a settings save.
