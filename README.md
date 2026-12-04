# CoreBMS — Business Management System

A production-minded foundation for a multi-user Business Management System (BMS) serving small and medium-sized businesses. Built with Next.js App Router, TypeScript, PostgreSQL, Prisma ORM, Tailwind CSS, shadcn/ui, Zod, React Hook Form, and Better Auth.

> **Implemented Modules:** Multi-tenant company & branch workspaces, RBAC (`OWNER`, `ADMIN`, `MANAGER`, `STAFF`), Customers, Suppliers, Products, Sales (quotations, orders, invoices, payments), Purchasing (POs, receipts, bills, payments), Multi-warehouse Inventory (stock levels, movements, transfers, alerts), Expenses, Double-Entry Accounting (COA, journals, fiscal periods, cash/bank), Financial Reports (P&L, Balance Sheet, Trial Balance, Cash Flow, AR/AP Aging), and self-service Password Reset.

## Tech Stack

- **Framework:** Next.js 16 (App Router, Turbopack, Cache Components) & React 19
- **Language:** TypeScript (`strict: true`)
- **Database & ORM:** PostgreSQL + Prisma 7 (`@prisma/adapter-pg` + `pg`)
- **Authentication:** Better Auth (`better-auth/minimal` with Prisma PostgreSQL adapter, scrypt password hashing, database sessions, and role-based access helpers)
- **UI & Styling:** Tailwind CSS v4 + shadcn/ui (`base-nova`) + Lucide icons
- **Forms & Validation:** React Hook Form + `@hookform/resolvers` + Zod v4
- **Quality & Testing:** ESLint 9, Prettier, TypeScript (`tsc --noEmit`), Vitest, React Testing Library

## Architecture & Folder Structure

```text
prisma/
  schema.prisma              # PostgreSQL datasource, generator, and core auth models (UserRole, User, Session, Account, Verification)
  seed-admin.mjs             # Standalone launcher for initial ADMIN provisioning (`npm run db:seed-admin`)
prisma7.config.ts            # Prisma 7 CLI configuration loading env files via @next/env
src/
  app/
    api/
      auth/[...all]/route.ts # Better Auth catch-all Route Handler
      health/route.ts        # Live system & database readiness endpoint (GET /api/health)
    (auth)/
      sign-in/page.tsx       # Credential sign-in route
    error.tsx                # App segment error boundary
    globals.css              # Tailwind v4 & shadcn/ui theme tokens
    layout.tsx               # Root layout with Geist fonts and metadata
    not-found.tsx            # 404 fallback page
    page.tsx                 # Platform readiness overview
  cli/
    seed-admin.ts            # Interactive / env-driven CLI for initial ADMIN bootstrap
  components/
    auth/                    # Auth client forms (SignInForm, SignOutButton)
    system/                  # Server-rendered system readiness card
    ui/                      # Reusable shadcn/ui primitives
  db/
    health.ts                # PostgreSQL connectivity check (`SELECT 1` with timeout)
    prisma.ts                # Singleton pg.Pool + PrismaPg + PrismaClient
  generated/prisma/          # Generated Prisma Client output (git-ignored)
  lib/
    auth/
      auth.ts                # Server Better Auth configuration
      auth-client.ts         # Browser Better Auth React client
      session.ts             # Server Data Access Layer (getSession, requireSession, requireRole)
    env.ts                   # Lazy server environment accessors backed by Zod
    utils.ts                 # Classname utilities
  services/
    admin-bootstrap.service.ts # Transactional, idempotent initial ADMIN provisioning service
    health.service.ts        # System health aggregation service
  validation/
    auth.schema.ts           # Shared Zod schemas for sign-in, user registration, and admin bootstrap
    env.schema.ts            # Pure Zod schemas for server and public environment variables
tests/
  setup.ts                   # Vitest global setup
  unit/                      # Unit tests for validation schemas, DB health, services, and CLI
  api/                       # Route handler tests
  ui/                        # React Testing Library component tests
```

### Layering Rules

- **UI (`src/app`, `src/components`):** Renders pages, forms, and API route boundaries; delegates business operations to `src/services`.
- **Business Logic (`src/services`):** Houses domain rules and application workflows decoupled from HTTP/UI details.
- **Database Access (`src/db`):** Owns the Prisma client, connection pooling, and query helpers.
- **Validation (`src/validation`):** Defines shared Zod schemas reused by React Hook Form on the client and Server Actions / Route Handlers on the server.
- **Auth & DAL (`src/lib/auth`):** Enforces session verification (`requireSession`) and role checks (`requireRole`) close to data access.

## Prerequisites

- **Node.js:** `>= 22.12.0`
- **npm:** `>= 10`
- **PostgreSQL:** `15+` (or `17`) running locally or accessible over the network

## Setup Instructions

1. **Install dependencies** (automatically runs `prisma generate` via `postinstall`):

   ```bash
   npm install
   ```

2. **Configure environment variables:**

   Copy `.env.example` to `.env`:

   ```bash
   cp .env.example .env
   ```

   Update `.env` with your PostgreSQL credentials and a newly generated 32+ character `BETTER_AUTH_SECRET`:

   ```bash
   # Generate a secret with OpenSSL:
   openssl rand -base64 32
   ```

3. **Apply database migrations:**

   Make sure PostgreSQL is running and the target database exists, then run:

   ```bash
   npm run db:migrate
   ```

   For production / CI deployments where migration files already exist:

   ```bash
   npm run db:migrate:deploy
   ```

4. **Provision the initial administrator account** (see [Initial Administrator Bootstrap](#initial-administrator-bootstrap) below):

   ```bash
   npm run db:seed-admin
   ```

5. **Start the development server:**

   ```bash
   npm run dev
   ```

   Open `http://localhost:3000` in your browser.

## Initial Administrator Bootstrap

Public self-registration remains disabled (`AUTH_ALLOW_SIGNUP="false"`). Provision the first `ADMIN` user strictly from the server using the idempotent CLI script:

```bash
npm run db:seed-admin
```

### Required Environment Variables

Ensure `.env` (or your shell environment) provides the platform runtime configuration:

- `DATABASE_URL` — PostgreSQL connection string
- `BETTER_AUTH_SECRET` — 32+ character cryptographically random secret
- `BETTER_AUTH_URL` — Canonical application origin (required when `NODE_ENV="production"`)

Supply the initial administrator credentials via either an interactive prompt (run `npm run db:seed-admin` with no extra variables so password input stays hidden) or transient shell environment variables:

- `ADMIN_EMAIL` — Administrator email address (validated and normalized to lowercase)
- `ADMIN_PASSWORD` — Strong password (8–128 characters, at least one letter and one number; no default password exists)
- `ADMIN_NAME` _(optional)_ — Display name (defaults to `System Administrator`)

Do not commit administrator credentials or persist `ADMIN_PASSWORD` inside `.env` files.

### Windows PowerShell Example

**Option A — Interactive prompt (recommended so credentials never enter shell history):**

```powershell
npm run db:seed-admin
```

**Option B — Session-scoped environment variables (prompted securely in PowerShell and cleared immediately after):**

```powershell
$env:ADMIN_EMAIL = Read-Host "Admin email"
$securePass = Read-Host "Admin password" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePass)
try {
  $env:ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
  npm run db:seed-admin
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  Remove-Item Env:ADMIN_EMAIL, Env:ADMIN_PASSWORD, Env:ADMIN_NAME -ErrorAction SilentlyContinue
}
```

### Verifying Administrator Sign-In

1. Start the application (`npm run dev` or `npm run start`).
2. Open `/sign-in` in your browser and submit the provisioned `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
3. Confirm you are redirected to `/` and the **System Readiness** card displays the administrator's email alongside `Signed in (ADMIN)`.

### Behavior When an Administrator Already Exists

- **Existing `ADMIN` account with the same email:** The script reports that the administrator account already exists, preserves the existing password and user/account/session records unchanged, and exits with code `0`.
- **Existing `STAFF` or `MANAGER` account with the same email:** The script refuses to promote the user, makes no database changes, prints a `NON_ADMIN_USER_EXISTS` error, and exits with code `1`. To provision an administrator in that situation, supply a different dedicated administrator email address rather than escalating a non-admin user.

## Available Scripts

| Script                      | Description                                                |
| --------------------------- | ---------------------------------------------------------- |
| `npm run dev`               | Start Next.js development server with Turbopack            |
| `npm run build`             | Generate Prisma Client and create production Next.js build |
| `npm run start`             | Start production Next.js server                            |
| `npm run lint`              | Run ESLint across the repository                           |
| `npm run typecheck`         | Run TypeScript compiler type checking (`tsc --noEmit`)     |
| `npm run format`            | Format files with Prettier                                 |
| `npm run format:check`      | Verify formatting with Prettier                            |
| `npm run test`              | Run Vitest unit, API, and UI tests                         |
| `npm run test:watch`        | Run Vitest in watch mode                                   |
| `npm run db:validate`       | Validate `prisma/schema.prisma`                            |
| `npm run db:generate`       | Regenerate Prisma Client into `src/generated/prisma`       |
| `npm run db:migrate`        | Create and apply Prisma migrations in development          |
| `npm run db:migrate:deploy` | Apply pending migrations in production                     |
| `npm run db:seed-admin`     | Idempotently create the initial `ADMIN` user               |
| `npm run db:studio`         | Open Prisma Studio                                         |

## Health Check Endpoint

`GET /api/health` runs dynamically on every request (`Cache-Control: no-store`) and verifies:

- Application liveness (`status: "up"`, uptime)
- PostgreSQL connectivity (`SELECT 1` with bounded timeout and latency reporting)
- Authentication configuration readiness (`BETTER_AUTH_SECRET` and `DATABASE_URL` presence)

It returns HTTP `200` when the database is reachable (`status: "ok"`) and HTTP `503` (`status: "degraded"`) if PostgreSQL is unconfigured or unreachable.

## Authentication & Password Reset Notes

- Passwords use Better Auth's default scrypt hashing stored in `accounts.password`.
- Sessions are persisted in PostgreSQL (`sessions`) with `HttpOnly` cookies and a short-lived signed cookie cache.
- Public self-sign-up is disabled by default (`AUTH_ALLOW_SIGNUP="false"`), and privileged fields (`role`, `isActive`) cannot be set from client sign-up payloads (`input: false`).
- Self-service password reset (`/forgot-password`, `/reset-password`) uses Better Auth tokens and optional Resend delivery (`RESEND_API_KEY` + `EMAIL_FROM`).
- The initial `ADMIN` user is provisioned server-side via `npm run db:seed-admin`, which hashes the password with Better Auth's configured scrypt hasher (`getAuth().$context`) and stores `role: "ADMIN"` and `isActive: true` atomically.

## Production Deployment

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for production environment variables, Docker & migrator builds, backup/restore procedures, and CI checks. See [DEMO.md](DEMO.md) for local demo seeding (`npm run db:seed`).
