# Muhalla

A hyper-local social network for Indian neighborhoods. Turbo monorepo: `apps/web` (Next.js), `apps/api` (Express + Prisma), `apps/mobile` (React Native), `packages/client` (shared Zustand stores).

---

## Production Checklist

Everything below must be in place before the app handles real users. Items are grouped by what you need to **host**, **configure**, or **change in code**.

---

### 1. Infrastructure to Host

| Service | What it does | Minimum viable option |
|---|---|---|
| **PostgreSQL 14+** | Primary database — users, sessions, posts, neighborhoods | Supabase, Railway, Neon, AWS RDS |
| **Node.js API server** | `apps/api` Express app on port 4000 | Railway, Render, Fly.io, AWS EC2 |
| **Next.js web app** | `apps/web` | Vercel (easiest), Netlify, self-hosted |
| **Object storage** | Avatar photo uploads | Cloudflare R2 (cheapest), AWS S3, Backblaze B2 |
| **Redis** _(recommended)_ | Shared rate-limit store across API instances | Upstash, Redis Cloud, AWS ElastiCache |
| **CDN** _(recommended)_ | Serve avatar images and static assets at the edge | Cloudflare (free tier covers this) |

---

### 2. Environment Variables

#### `apps/api` — required

| Variable | Description | Notes |
|---|---|---|
| `NODE_ENV` | `production` | Enables HSTS, disables dev escape hatches |
| `PORT` | API listen port | Default `4000` |
| `DATABASE_URL` | Prisma Postgres connection string | `postgresql://user:pass@host:5432/db?sslmode=require` |
| `JWT_ACCESS_SECRET` | Signs access tokens | **64+ random hex chars.** Rotate to invalidate all sessions. |
| `JWT_REFRESH_SECRET` | Signs refresh tokens | **64+ random hex chars.** Different from access secret. |
| `JWT_ACCESS_TTL_SECONDS` | Access token lifetime | Default `900` (15 min). Do not increase significantly. |
| `JWT_REFRESH_TTL_SECONDS` | Refresh token lifetime | Default `2592000` (30 days) |
| `JWT_ISSUER` | JWT `iss` claim | e.g. `muhalla-api` |
| `JWT_AUDIENCE` | JWT `aud` claim | e.g. `muhalla-client` |
| `OTP_PEPPER` | HMAC key for OTP hashing | **64+ random hex chars.** Rotating invalidates all pending OTPs. |
| `OTP_PROVIDER_URL` | Webhook URL for SMS/WhatsApp OTP delivery | Required in production — see §3 |
| `OTP_PROVIDER_TOKEN` | Bearer token for the OTP provider | Required in production |
| `CORS_ALLOWED_ORIGINS` | Comma-separated list of allowed browser origins | e.g. `https://muhalla.in,https://www.muhalla.in` |
| `TRUST_PROXY_HOPS` | Number of reverse proxy hops to trust | `1` for standard load balancer / PaaS |
| `API_PUBLIC_URL` | Public-facing base URL of the API | e.g. `https://api.muhalla.in` — used to build avatar URLs |
| `AVATAR_UPLOAD_DIR` | Filesystem path for local avatar storage | Only needed if **not** using S3 (see §5) |

#### `apps/web` — required

| Variable | Description | Notes |
|---|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | Full URL to the API | e.g. `https://api.muhalla.in/api` |

---

### 3. OTP Delivery — Code Change Required

In development the API just logs OTPs to the console (`console.info` in `deliverOtp`). This is intentionally disabled in production.

You must integrate a real SMS/WhatsApp provider before going live. The API calls:

```
POST {OTP_PROVIDER_URL}
Authorization: Bearer {OTP_PROVIDER_TOKEN}
Content-Type: application/json

{
  "to": "+919876543210",
  "channel": "SMS" | "WHATSAPP",
  "template": "MUHALLA_LOGIN_OTP",
  "variables": { "otp": "123456", "ttlMinutes": 5 }
}
```

Adapt the `deliverOtp` function in [apps/api/src/controllers/auth.controller.ts](apps/api/src/controllers/auth.controller.ts) to match your provider's API shape (Twilio, MSG91, Gupshup, etc.).

---

### 4. Rate Limiting — Code Change Required

The in-memory rate limiter works for a single-server deployment but resets on restart and is not shared across instances.

**For any multi-instance or auto-scaling deployment**, replace the in-memory store with a Redis-backed one:

```bash
pnpm add --filter @muhalla/api rate-limit-redis ioredis
```

Then in `apps/api/src/server.ts`, pass a `store` to `rateLimit(...)`:

```ts
import { RedisStore } from "rate-limit-redis";
import Redis from "ioredis";

const redis = new Redis(process.env.REDIS_URL);
// Pass `store: new RedisStore({ sendCommand: (...args) => redis.call(...args) })`
// to each rateLimit() call.
```

Add `REDIS_URL` to the API env vars.

---

### 5. Avatar Storage — Code Change Required

The default storage provider writes files to `AVATAR_UPLOAD_DIR` on the API server's local filesystem and serves them at `/uploads/avatars/:filename`. This works for a **single-server** deployment but breaks when:

- Multiple API instances run (each has its own disk)
- The server restarts and the disk is ephemeral (most PaaS platforms)
- You want a CDN in front of images

**To switch to S3/R2/B2**, implement the `AvatarStorageProvider` interface in [apps/api/src/lib/avatar-storage.ts](apps/api/src/lib/avatar-storage.ts):

```ts
import { S3Client, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";

class S3Storage implements AvatarStorageProvider {
  // store() → PutObjectCommand, return CDN URL
  // remove() → DeleteObjectCommand
}

export const avatarStorage: AvatarStorageProvider = new S3Storage(...);
```

Add env vars: `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AVATAR_S3_BUCKET`, `AVATAR_CDN_BASE_URL`.

Also update the Helmet CSP `imgSrc` in `server.ts` to include your S3/CDN domain.

---

### 6. Database Migrations

Run Prisma migrations before every deployment:

```bash
# From repo root
pnpm --filter @muhalla/api exec prisma migrate deploy
```

Never use `prisma migrate dev` against a production database. Back up before migrating.

Add `DATABASE_URL` to the environment where the migration runs (CI/CD step, pre-deploy hook, etc.).

---

### 7. Security Checklist

- [ ] All three secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `OTP_PEPPER`) are at least 64 random hex characters and stored in a secrets manager — **never committed to git**
- [ ] `JWT_ACCESS_SECRET` ≠ `JWT_REFRESH_SECRET` ≠ `OTP_PEPPER`
- [ ] HTTPS enforced on both API and web (HSTS header is set automatically when `NODE_ENV=production`)
- [ ] `CORS_ALLOWED_ORIGINS` lists only your actual production origins — no wildcards
- [ ] `NODE_ENV=production` is set so dev escape hatches (quiet OTP bypass, plain-text OTP logging) are disabled
- [ ] PostgreSQL user has only `SELECT`, `INSERT`, `UPDATE`, `DELETE` privileges — not `DROP` or `CREATE`
- [ ] Review `TRUST_PROXY_HOPS` for your exact deployment topology to avoid IP spoofing

---

### 8. CORS / Cross-Origin Image Loading

If your web app (`app.muhalla.in`) and API (`api.muhalla.in`) are on different subdomains, the Helmet `crossOriginResourcePolicy: "same-site"` header in `server.ts` will block avatar images from loading in the browser.

Change it to:

```ts
crossOriginResourcePolicy: { policy: "cross-origin" },
```

This only applies to the avatar static-file route. The API JSON routes are unaffected.

---

### 9. Logging & Monitoring

The error handler currently uses `console.error`. Before going live:

- Replace with a structured logger (pino is recommended — low overhead, JSON output)
- Wire to a log aggregation service (Datadog, Logtail, Axiom, CloudWatch)
- Add error tracking (Sentry) — one line in the error handler
- Set up uptime monitoring on the `/health` endpoint

---

### 10. Orphaned Avatar Cleanup

When a user uploads a new photo, the previous file is deleted from local storage. However, if the API crashes between the `store()` and `remove()` calls, orphaned files can accumulate. In production:

- If using S3: enable S3 lifecycle policies to delete files older than 90 days that aren't referenced by any user row
- If using local disk: run a periodic maintenance job that cross-references files in the upload directory against `avatarUrl` values in the database

---

### 11. Build & Deploy Commands

```bash
# Install dependencies
pnpm install

# Run database migrations (production)
pnpm --filter @muhalla/api exec prisma migrate deploy

# Build all apps
pnpm build

# Start API (after build)
node apps/api/dist/server.js

# Start web (after build — or use Vercel/Netlify)
pnpm --filter @muhalla/web start
```
