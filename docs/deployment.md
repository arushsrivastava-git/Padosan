# Production Deployment

This repo ships two deployable apps:

- `@muhalla/api`: Express API compiled to `apps/api/dist`
- `@muhalla/web`: Next.js web app compiled to `apps/web/.next`

## Required Infrastructure

- Node.js 24.x
- pnpm 11.x
- PostgreSQL 15+ with PostGIS available
- An OTP delivery provider reachable from the API
- A secret manager for `DATABASE_URL`, JWT secrets, OTP pepper, and OTP provider token

Before applying migrations to a fresh database, ensure PostGIS can be created by the database role. The initial migration runs:

```sql
CREATE EXTENSION IF NOT EXISTS postgis;
```

## Environment

Start from `.env.production.example` and inject real values through the hosting platform or secret manager. Do not copy local `.env` files into production.

Secret requirements:

- `JWT_ACCESS_SECRET`: 32+ random characters.
- `JWT_REFRESH_SECRET`: 32+ random characters and different from `JWT_ACCESS_SECRET`.
- `OTP_PEPPER`: 32+ random characters. Rotating it invalidates pending OTPs.
- `OTP_PROVIDER_TOKEN`: provider-issued credential or webhook token.
- `DATABASE_URL`: production PostgreSQL URL, normally with SSL enabled.

Production auth will refuse to boot without `OTP_PROVIDER_URL` and `OTP_PROVIDER_TOKEN`.

## Build And Release

Install dependencies with the lockfile:

```sh
pnpm install --frozen-lockfile
```

Generate Prisma Client:

```sh
pnpm --filter @muhalla/db prisma:generate
```

Apply migrations with deploy mode:

```sh
pnpm --filter @muhalla/db prisma:migrate
```

Build both apps:

```sh
pnpm build
```

Start the API:

```sh
pnpm --filter @muhalla/api start
```

Start the web app:

```sh
pnpm --filter @muhalla/web start
```

## Test Gates

Run type checks and the production build before release:

```sh
pnpm typecheck
pnpm build
```

Run API integration tests against a migrated database. Prefer a dedicated `TEST_DATABASE_URL`; if it is absent, the tests use `DATABASE_URL` and clean up their own records.

```sh
TEST_DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/muhalla_test pnpm test:api
```

Install the Chromium browser once in CI before web smoke tests:

```sh
pnpm --filter @muhalla/web test:install
pnpm test:web
```

Run the full suite:

```sh
pnpm test
```

## Deployment Order

1. Provision or verify PostgreSQL and PostGIS.
2. Inject production environment variables.
3. Run `pnpm --filter @muhalla/db prisma:migrate`.
4. Deploy and start the API.
5. Check `GET /health`.
6. Deploy and start the web app with `NEXT_PUBLIC_API_BASE_URL` pointing at the API `/api` base.
7. Confirm browser login, neighborhood selection, feed read, and post creation.

## Operational Notes

- API CORS is deny-by-default for browser origins. Add each production web origin to `CORS_ALLOWED_ORIGINS`.
- Set `TRUST_PROXY_HOPS` to the exact number of trusted proxy hops in front of the API.
- The API uses an in-memory rate-limit store today. Before horizontal production scaling, replace it with a shared Redis-backed store.
- Access and refresh tokens are tied to `auth_sessions`; logout revokes the active session server-side.
- Refresh-token rotation is enabled. Reusing an older refresh token revokes that session.
