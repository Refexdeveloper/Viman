# Viman

Staff desk for Refex visitor management. Phase 1 is sign-in, the dashboard shell, users, roles, and integration settings. Visitor registration is not built yet. The settings screen does not call Adrenalin or send SMS.

The browser talks only to the web app. The web app proxies `/backend` to the API, so the session cookie stays on the web origin. The API checks permissions on every route.

## First time

```powershell
npm install
docker compose up -d
npm run db:migrate
npm run db:seed
```

Copy `.env.example` to `.env` and fill it in before migrating. `.env` is not committed. On this machine `.env` is already filled.

`DATABASE_URL` for the Compose database is `postgresql://viman:viman@localhost:5432/viman`.

## Run

From `d:\Viman`, in three terminals:

```powershell
docker compose up -d
npm run dev:api
npm run dev:web
```

Web: http://localhost:3000  
API: http://localhost:4000

Sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`.

## Phase 1 limits

Dashboard counts are real queries against Postgres and are zero until visitor tables exist. Adrenalin and Dial4SMS are documented in `docs/integrations.md` and are not called.
