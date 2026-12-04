# CoreBMS Demo Data & Testing Guide

> **Development Only:** The demo credentials and seed scripts in this guide are intended strictly for local development, QA, and staging environments. Never seed demo accounts into production.

## 1. Demo Account Credentials

All seeded demo accounts share the development-only default password:

- **Default Demo Password:** `CoreBmsDemo!2026` (override by setting `SEED_DEMO_PASSWORD` before running `npm run db:seed`)

| Email                    | Name           | Platform Role | Company & Role                                                  | Branch Scope                         |
| ------------------------ | -------------- | ------------- | --------------------------------------------------------------- | ------------------------------------ |
| `admin@northstar.demo`   | Marcus Chen    | `ADMIN`       | Northstar Supply Co. (`ADMIN`)                                  | All branches (`HQ`, `NORTH`, `EAST`) |
| `owner@northstar.demo`   | Elena Vance    | `STAFF`       | Northstar Supply Co. (`OWNER`), Harbor Retail Group (`MANAGER`) | All branches                         |
| `manager@northstar.demo` | Priya Patel    | `MANAGER`     | Northstar Supply Co. (`MANAGER`)                                | `NORTH`, `EAST` (default: `NORTH`)   |
| `staff@northstar.demo`   | Liam O'Connor  | `STAFF`       | Northstar Supply Co. (`STAFF`)                                  | `EAST` only                          |
| `owner@harbor.demo`      | Claire Bennett | `STAFF`       | Harbor Retail Group (`OWNER`)                                   | All branches (`LDN-HQ`, `MAN-01`)    |
| `staff@summit.demo`      | Kenji Sato     | `STAFF`       | Summit Logistics Asia (`STAFF`)                                 | `SG-HQ`                              |

### How to Sign In

1. Ensure PostgreSQL is running and migrations are applied (`npm run db:migrate:deploy`).
2. Seed the demo data (`npm run db:seed`).
3. Start the app (`npm run dev`) and open `http://localhost:3000/sign-in`.
4. Sign in with any email above and password `CoreBmsDemo!2026`.

## 2. Seeding & Safe Reset Commands

### Seed Demo Data (Idempotent)

```bash
npm run db:seed
```

- Populates 3 companies (`Northstar Supply Co.`, `Harbor Retail Group`, `Summit Logistics Asia`), 6 branches/warehouses, 6 demo users, 14 customers, 14 suppliers, 14 products, stock balances/movements/transfers, sales quotations/orders/invoices/payments, purchase orders/receipts/bills/payments, chart of accounts, fiscal periods, financial accounts, cash transfers, expenses, and balanced double-entry journal entries.
- Safe to rerun: uses stable unique identifiers and non-overwriting upserts (`update: {}`), so rerunning does not create duplicates or overwrite your manual edits.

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
