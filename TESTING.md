# Testing — سجل الأراضي الزراعية

Three layers of tests. All of them can run without touching real data.

| Layer | Where | What it checks | Runs |
|---|---|---|---|
| Unit | `client/tests/unit/*.test.js` (Vitest) | Area math in فدان/قيراط/سهم, ownership chain, ownership chart, transfer parties, boundaries | `npm test` — under a second |
| End-to-end | `client/tests/e2e/*.spec.js` (Playwright) | The real app in a real browser against a fake in-memory backend: guest view, transfers, new parcel, boundaries, operations page, first-time guide, documents (compression + OCR), account page, contact page | `npm run test:e2e` |
| Database | `supabase/tests/db_scenarios.sql` | The real database rules: valid operations succeed, invalid ones are rejected, permissions | Paste into the Supabase SQL editor |

## Running

```bash
cd client
npm install
npm test                     # unit tests
npx playwright install chromium   # once
npm run test:e2e             # end-to-end (builds the app and serves it on :4173)
npm run test:all             # both
```

To use an installed Chrome instead of downloading one: `CHROME_PATH=/path/to/chrome npm run test:e2e`.

Every push to GitHub runs the unit and end-to-end tests (`.github/workflows/tests.yml`).

## Database tests

Open the Supabase dashboard → SQL editor, paste `supabase/tests/db_scenarios.sql`, run.
The script always ends with an error that carries the report, so **every change it makes is rolled back**.
Read the result in the error message:

```
TEST REPORT — 26 passed, 0 failed (all changes rolled back)
PASS U1 area_feddan derived from area_sahm (24 فدان)
PASS V1 partial sale of 2 قيراط
...
PASS R2 co-owners left out rejected: حصة TEST-C ستنقص بمقدار ...
```

It needs at least one admin user in `public.profiles`.

## What the tests cover

**Areas** — 1 فدان = 24 قيراط = 576 سهم; areas are stored as whole سهم so totals never drift; every value round-trips.

**Transfers (valid)** — partial sale (seller stays a current owner with the remainder), full sale (seller becomes a former owner),
inheritance to several heirs with uneven shares, gift to someone who already owns part of the parcel, two operations on the same day.
Total land is conserved after every operation.

**Transfers (must be rejected)** — a non-owner "selling", co-owners left out of the record, back-dated operations,
selling more than one's share, owners' total above the parcel area (even by 1 سهم), an operation that transfers nothing,
negative areas, transfers on a split parcel, guests recording or writing anything.

**Screens** — guests never see national IDs or scanned documents; the transfer form blocks over-selling and unbalanced
transfers before saving; database rejections are shown in Arabic; new parcels save areas in سهم and boundaries;
owners with two roles on one parcel are counted once; split parcels show their parent history.

## Defects found by these tests (December 2026)

| # | Defect | Fix |
|---|---|---|
| 1 | Database accepted a "sale" by someone who is not an owner | `0007_transfer_validation.sql` |
| 2 | Database accepted a sale that leaves co-owners out (they would disappear) | 0007 |
| 3 | Back-dated operations were accepted but never became "current" | 0007 |
| 4 | An owner could sell more than his share | 0007 |
| 5 | An operation that transfers nothing was accepted | 0007 |
| 6 | Two operations on the same day in one transaction had no defined order | 0007 (`clock_timestamp()`) |
| 7 | An owner with two roles on one parcel was counted as owning two parcels | `byParcel()` in the owners pages |

## Writing a new test

* Pure logic → put it in a function (see `buildTransferParties` in `src/components.jsx`) and test it in `tests/unit`.
* A screen → add a spec in `tests/e2e`; add the data you need to `makeData()` in `tests/e2e/fake-backend.js`.
  `useFakeBackend(page, { role: 'admin' })` logs in; the returned object records what the app sent (`rpc`, `inserts`).
* A database rule → add a block to `db_scenarios.sql`: do the action, then `raise exception 'ACCEPTED'` if it must be rejected.
