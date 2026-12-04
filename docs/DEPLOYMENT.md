# CoreBMS Production Deployment & Operations Guide

This guide covers deploying **CoreBMS** (Next.js App Router + PostgreSQL + Prisma 7 + Better Auth) to production, managing secrets, running safe migrations, and performing database backups and restores.

---

## 0. Zero-Cost ($0/month) Free-Tier Deployment

CoreBMS can be hosted with **$0 ongoing cost** and **no credit card required** using:

| Layer                    | Provider                    | Permanent Free Tier Limits                                         | Key Caveats                                                         |
| ------------------------ | --------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------- |
| **PostgreSQL**           | **Neon Free**               | 1 GB storage/project, 100 CU-hours/mo, 5 GB egress/mo, 10 branches | Scales to zero after 5 min idle (~0.5–2s wake-up); no auto-deletion |
| **App (Primary)**        | **Vercel Hobby**            | 100 GB bandwidth/mo, 100 deploys/day, 15-min max function timeout  | Non-commercial / personal use only per Vercel Hobby ToS             |
| **App (Commercial Alt)** | **Render Free Web Service** | 750 hrs/mo, 512 MB RAM, Docker (`render.yaml` + `Dockerfile`)      | Spins down after 15 min idle (~50–60s cold start)                   |
| **Email (Optional)**     | **Resend Free**             | 3,000 emails/mo (100/day)                                          | Required only for self-service password reset emails                |

> **Avoid Render's free PostgreSQL** for persistent data: it expires 30 days after creation and is deleted after a 14-day grace period. Always pair Render or Vercel with **Neon Free PostgreSQL**.

### Quick Deploy: Neon + Vercel Hobby

1. **Create a Neon PostgreSQL database** (no credit card): copy the pooled connection string (`?sslmode=require`).
2. **Import the GitHub repo in Vercel** (no credit card): `vercel.json` automatically runs `npx prisma migrate deploy` (when `DATABASE_URL` is set) and `npm run build`.
3. **Set Vercel Environment Variables**:
   - `NODE_ENV=production`
   - `DATABASE_URL=<your-neon-url>`
   - `BETTER_AUTH_SECRET=<32+ char random base64 secret>`
   - `BETTER_AUTH_URL=https://<your-project>.vercel.app`
   - `NEXT_PUBLIC_APP_URL=https://<your-project>.vercel.app`
   - `NEXT_PUBLIC_APP_NAME=CoreBMS`
   - `AUTH_ALLOW_SIGNUP=false`
   - `DB_POOL_MAX=5`
   - `DB_HEALTHCHECK_TIMEOUT_MS=5000`
4. **Bootstrap initial admin** from your local machine pointing `DATABASE_URL` to Neon:
   ```bash
   ADMIN_EMAIL="admin@example.com" ADMIN_PASSWORD="StrongPassword123!" npm run db:seed-admin
   ```
5. **Verify**: Visit `https://<your-project>.vercel.app/api/health` (expect HTTP `200` with `status: "ok"`).

---

## 1. Environment Variables & Secrets Management

Never commit `.env` files or real credentials to source control. Inject secrets via your platform's secret manager (e.g., AWS Secrets Manager, GCP Secret Manager, Vault, Kubernetes Secrets, or Render/Fly/Railway environment settings).

### Required Production Variables

| Variable                    | Description                                          | Example / Notes                                                                |
| --------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------ |
| `NODE_ENV`                  | Runtime mode                                         | `production`                                                                   |
| `DATABASE_URL`              | Managed PostgreSQL connection string                 | `postgresql://user:pass@host:5432/core_bms?schema=public&sslmode=require`      |
| `BETTER_AUTH_SECRET`        | 32+ character cryptographically random secret        | Generate with `openssl rand -base64 32`                                        |
| `BETTER_AUTH_URL`           | Canonical HTTPS origin of the app                    | `https://bms.example.com`                                                      |
| `NEXT_PUBLIC_APP_URL`       | Public browser origin (must match `BETTER_AUTH_URL`) | `https://bms.example.com`                                                      |
| `NEXT_PUBLIC_APP_NAME`      | Application display name                             | `CoreBMS`                                                                      |
| `AUTH_ALLOW_SIGNUP`         | Public self-registration toggle                      | Keep `"false"` for invite-only / admin-provisioned production                  |
| `DB_POOL_MAX`               | Max `pg.Pool` connections per app instance           | `10` (size according to `(instance_count * DB_POOL_MAX) < pg_max_connections`) |
| `DB_HEALTHCHECK_TIMEOUT_MS` | Health check query timeout in ms                     | `2000`                                                                         |
| `RESEND_API_KEY`            | Optional Resend API key for password reset emails    | Required in production for self-service password reset                         |
| `EMAIL_FROM`                | Optional sender address for transactional emails     | e.g. `CoreBMS <no-reply@example.com>`                                          |

### Secret Rotation

- Rotating `BETTER_AUTH_SECRET` invalidates existing signed session cookies; schedule during a maintenance window.
- Rotate database credentials via your managed PostgreSQL provider and update `DATABASE_URL` across all instances.

---

## 2. Managed PostgreSQL Configuration

1. **Require TLS/SSL**: Append `?sslmode=require` (or `sslmode=verify-full` with your provider's CA bundle) to `DATABASE_URL`.
2. **Connection Pooling**:
   - CoreBMS uses `pg.Pool` via `@prisma/adapter-pg` (`src/db/prisma.ts`).
   - Keep `DB_POOL_MAX` conservative (e.g., `5`–`15` per container) so total connections across horizontal replicas stay below your PostgreSQL `max_connections` limit.
   - If using PgBouncer / RDS Proxy in transaction mode for runtime traffic, keep a direct (non-pooled) connection string for `prisma migrate deploy`.
3. **PostgreSQL Version**: PostgreSQL 15+ (tested against PostgreSQL 17).

---

## 3. Docker & Container Deployment

CoreBMS is configured with `output: "standalone"` in `next.config.ts` and includes a multi-stage `Dockerfile` and `docker-compose.yml`.

### Build and Run with Docker

```bash
# Build the production app image and dedicated migrator image
docker build -t core-bms:latest .
docker build --target migrator -t core-bms-migrator:latest .

# Run migrations before starting the new application version
docker run --rm --env-file .env.production core-bms-migrator:latest

# Start the application container
docker run -d \
  --name core-bms \
  -p 3000:3000 \
  --env-file .env.production \
  core-bms:latest
```

### Docker Compose (Self-Hosted / Staging)

```bash
# Supply required secrets in .env or shell environment, then:
docker compose up -d --build

# Run migrations via the dedicated migrator profile
docker compose --profile migrate run --rm migrate
```

### Health Check

- Endpoint: `GET /api/health`
- Returns `200 OK` when the application and PostgreSQL (`SELECT 1`) are healthy, or `503 Service Unavailable` when degraded.
- Configured with `Cache-Control: no-store, max-age=0`.

---

## 4. Safe Database Migration Process

Never run `prisma migrate dev` or `prisma db push` against production. Always use `prisma migrate deploy` (`npm run db:migrate:deploy`).

### Pre-Migration Checklist

1. **Back up the database** (see Section 5) before applying any migration.
2. **Review migration SQL** in `prisma/migrations/*/migration.sql` for destructive operations (`DROP TABLE`, `DROP COLUMN`, locking `ALTER TABLE`).
3. **Run in staging first** against a sanitized snapshot of production data.

### Deployment Order

1. Take a pre-migration snapshot/backup.
2. Run `npm run db:migrate:deploy` (using a direct PostgreSQL connection, not a transaction-mode pooler).
3. Deploy the new application build.
4. Verify `GET /api/health` returns `200 OK`.

### Rollback Strategy

- Prisma does not auto-revert applied migrations.
- For additive migrations (new tables/columns/indexes), roll back the application container while keeping the schema.
- For breaking schema changes, restore from the pre-migration backup taken in step 1.

---

## 5. Database Backup & Restore

### Managed PostgreSQL (Recommended)

- Enable automated daily snapshots and Point-in-Time Recovery (PITR / WAL archiving) in your cloud provider (AWS RDS, Cloud SQL, Neon, Supabase, Azure).
- Enable deletion protection on the production database instance.

### Manual Logical Backups (`pg_dump`)

```bash
# Create a compressed custom-format backup
pg_dump "$DATABASE_URL" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file="core_bms_$(date -u +%Y%m%dT%H%M%SZ).dump"
```

### Restore (`pg_restore`)

```bash
# Restore into a fresh target database (test this regularly!)
createdb core_bms_restore
pg_restore \
  --dbname="postgresql://USER:PASSWORD@HOST:5432/core_bms_restore" \
  --no-owner \
  --no-privileges \
  --clean \
  --if-exists \
  core_bms_YYYYMMDDTHHMMSSZ.dump
```

> **Verification:** Periodically restore backups into an isolated staging database and run `npm run db:validate` + smoke tests to confirm backups are recoverable.

---

## 6. Initial Administrator Bootstrap

With `AUTH_ALLOW_SIGNUP="false"` in production:

1. Run `npm run db:seed-admin` from a secure operator shell with `ADMIN_EMAIL` and `ADMIN_PASSWORD` (or interactive prompt).
2. Sign in at `/sign-in`, create your initial company workspace, and invite team members via **Settings → Team & Invitations**.
3. Do **not** run `npm run db:seed` (demo data) in production.

---

## 7. CI Checks

The GitHub Actions workflow (`.github/workflows/ci.yml`) runs on every push and pull request to `main`/`master`:

- `npm run db:validate`
- `npm run db:migrate:deploy` (against a PostgreSQL 17 service container)
- `npm run lint`
- `npm run typecheck`
- `npm test`
- `npm run build`
