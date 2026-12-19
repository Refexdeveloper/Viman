# Viman

Staff desk and visitor registration for Refex. Sign-in uses the account role: admin sees every location, reception uses the desk, and a visitor account stays on registration for its site.

The website talks to the API through `/backend`. A laptop Flutter build can call the API origin directly. The hosted APK uses the website plus `/backend`, so a phone does not need port 4000. The API checks permissions on every route.

## First time

```powershell
npm install
npm run db:migrate
npm run db:seed
```

Copy `.env.example` to `.env` and fill it in before migrating. `.env` is not committed. On this machine `.env` is already filled.

The app uses the local MySQL server. `DATABASE_URL` looks like `mysql://root:password@localhost:3306/viman`. If the password contains `@`, encode it as `%40`. Create the database if it does not exist:

```sql
CREATE DATABASE viman CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

`docker-compose.yml` still starts Postgres only. The app does not use that database.

## Run

From the repo root, in two terminals:

```powershell
npm run dev:api
npm run dev:web
```

Web: http://localhost:3000  
API: http://localhost:4000

Sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`.

## Production

One Linux server runs a single API process and the Next.js site. OCR temp files and OTP codes live in that process, so do not start a second API.

1. Install Node.js, MySQL, and a TLS reverse proxy. Create the database. Copy `.env.example` to `.env` on the server and fill the production keys there. Do not commit `.env`.
2. From the repo root: `npm install`, `npm run db:migrate`, `npm run db:seed`.
3. `npm run build -w @viman/api` and `npm run build -w @viman/web`.
4. Start the API once with `npm run start -w @viman/api` (port `API_PORT`, default 4000, on this machine). Start the site with `npm run start -w @viman/web`.
5. Terminate TLS on the proxy. On this machine the site proxies `/backend` to `http://127.0.0.1:4000`. In Docker that target is `http://api:4000`. Allow a 12 MB request body and proxy read timeouts above 70 seconds so ID OCR can finish. Set `WEB_ORIGIN` and `PUBLIC_WEB_ORIGIN` to the public website origin. Set `UNFYD_PUBLIC_BASE_URL` to the public https API origin, or to `https://viman.refexone.com/backend` when the website is the only public host, and make sure Unfyd can GET that origin.

## Docker

On the Linux server, install Docker and copy this repo. Copy `.env.example` to `.env` and fill the production keys, plus `MYSQL_PASSWORD` and `MYSQL_ROOT_PASSWORD`. Do not commit `.env`.

```
docker compose up -d --build
```

This starts MySQL, one API container, and the website. The API runs the MySQL migrations and seed on startup. The site is on port 3000 and the API on port 4000. Put TLS in front of both. Do not start a second API container. OCR uploads and signatures are stored in the `viman_uploads` volume.
6. After a phone can open the API, build the release APK. It is debug-signed for sideload:

```
cd apps/flutter && flutter pub get && flutter build apk --release --dart-define=API_BASE=https://viman.refexone.com/backend
```

The file is `apps/flutter/build/app/outputs/flutter-apk/app-release.apk`. Copy it later to `apps/web/public/viman.apk`, which the site serves at `/viman.apk`. If that file is absent, the site returns a short plain message that the APK has not been published. Do not commit the APK.

SMS, SMTP, and Adrenalin are read from the repo-root `.env` through `integrationEnvPath()`. The keys to fill on the server, and never commit, are `UNFYD_OCR_BASE_URL`, `UNFYD_OCR_BOT_ID`, `UNFYD_PUBLIC_BASE_URL`, `WEB_ORIGIN`, `PUBLIC_WEB_ORIGIN`, `ID_PROOF_ENCRYPTION_KEY`, `FACE_EMBEDDING_KEY`, `FACE_RETENTION_DAYS`, `SMS_BASE_URL`, `SMS_API_KEY`, `SMS_CLIENT_ID`, `SMS_SENDER_ID`, `SMS_TEMPLATE_ID`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_FRONT_DESK`, `ADRENALIN_BASE_URL`, `ADRENALIN_USERNAME`, `ADRENALIN_PASSWORD`, and `ADRENALIN_COMPANY_ID`.
