# CoreBMS Demo Data & Portfolio Guide

> **Public Portfolio Demo:** The demo accounts below are public, isolated demo workspaces (`Northstar Supply Co.`, `Harbor Retail Group`, and `Summit Logistics Asia`). Seeding demo data never touches or exposes your private administrator account or non-demo company workspaces.

## 1. Public Demo Account Credentials

All seeded demo accounts share the documented public demo password:

- **Public Demo Password:** `CoreBmsDemo!2026` (override by setting `SEED_DEMO_PASSWORD` before running `npm run db:seed:demo`)

| Email                    | Name           | Platform Role | Company & Role                                                  | Branch Scope                         |
| ------------------------ | -------------- | ------------- | --------------------------------------------------------------- | ------------------------------------ |
| `owner@northstar.demo`   | Elena Vance    | `STAFF`       | Northstar Supply Co. (`OWNER`), Harbor Retail Group (`MANAGER`) | All branches                         |
| `admin@northstar.demo`   | Marcus Chen    | `ADMIN`       | Northstar Supply Co. (`ADMIN`)                                  | All branches (`HQ`, `NORTH`, `EAST`) |
| `manager@northstar.demo` | Priya Patel    | `MANAGER`     | Northstar Supply Co. (`MANAGER`)                                | `NORTH`, `EAST` (default: `NORTH`)   |
| `staff@northstar.demo`   | Liam O'Connor  | `STAFF`       | Northstar Supply Co. (`STAFF`)                                  | `EAST` only                          |
| `owner@harbor.demo`      | Claire Bennett | `STAFF`       | Harbor Retail Group (`OWNER`)                                   | All branches (`LDN-HQ`, `MAN-01`)    |
| `staff@summit.demo`      | Kenji Sato     | `STAFF`       | Summit Logistics Asia (`STAFF`)                                 | `SG-HQ`                              |

### How to Sign In

1. Ensure PostgreSQL is running and migrations are applied (`npm run db:migrate:deploy`).
2. Seed the demo data (`npm run db:seed:demo`).
3. Start the app (`npm run dev`) and open `/sign-in`.
4. Use any **Login as Demo** button in the **Explore Demo Accounts** panel or sign in manually with any email above and `CoreBmsDemo!2026`.

## 2. Local & Production (Neon PostgreSQL) Seeding

### Local Development

```bash
npm run db:seed:demo
```

### Production / Neon PostgreSQL

Run from a secure local terminal with your production `DATABASE_URL` and explicit `SEED_DEMO_PASSWORD`:

```bash
# PowerShell
$env:DATABASE_URL="postgresql://..."
$env:NODE_ENV="production"
$env:SEED_DEMO_PASSWORD="CoreBmsDemo!2026"
npm run db:seed:demo
```

```bash
# Bash
DATABASE_URL="postgresql://..." NODE_ENV=production SEED_DEMO_PASSWORD="CoreBmsDemo!2026" npm run db:seed:demo
```

- Populates 3 isolated demo companies (`Northstar Supply Co.`, `Harbor Retail Group`, `Summit Logistics Asia`), 6 branches/warehouses, 6 demo users, 14+ customers, 14+ suppliers, 14+ products, stock balances/movements/transfers, sales quotations/orders/invoices/payments, purchase orders/receipts/bills/payments, chart of accounts, fiscal periods, financial accounts, cash transfers, expenses, and balanced double-entry journal entries.
- Safe to rerun: uses stable unique identifiers and non-overwriting upserts (`update: {}`), so rerunning does not create duplicates or overwrite existing workspaces.
- Protected in demo mode: password changes for demo accounts, removing/suspending demo members, and deactivating demo branches are blocked server-side.

### Reset Demo Data (Explicitly Invoked Only)

```bash
npm run db:seed:reset -- --confirm
```

- **Never runs automatically.** Refuses to execute without `--confirm` (or `CONFIRM_DEMO_RESET=true`) and is blocked when `NODE_ENV=production`.
- Deletes only the known seeded demo companies and demo users; non-demo companies and bootstrap admin accounts are preserved.

## 3. Isolated Test Database

Automated PostgreSQL integration and E2E tests run against an isolated test database (`core_bms_test`) configured via `.env.test` (see `.env.test.example`), never against the development (`core_bms`) or production database.

```bash
# Copy the test environment template if needed
cp .env.test.example .env.test

# Run all tests (unit, UI, API, PostgreSQL integration, and E2E)
npm test
```
