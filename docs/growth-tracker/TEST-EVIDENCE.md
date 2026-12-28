# Actual test evidence

Development run: 2026-12-05. Synthetic fixtures only; no real financial/contact records changed.

| Check | Actual result |
|---|---|
| Integer financial model | PASS — 43 assertions: rounding, negotiated/flat rates, actual vs estimated, payment bounds, dates, periods, annual vs contact filtering, calculator, CSV safety |
| API and authorization | PASS — 32 assertions: actual handlers, synthetic Clerk/persisted billing/DB, trial editing, expired read/export, cross-owner denial, missing/failed persistence, retries, conflicts, no sends |
| Exact migration in PGlite PostgreSQL | PASS — 26 assertions: RLS/grants, rollback, tenant contact/task binding, uniqueness, CAS, replay after later revisions, immutable versions |
| Actual UI + HTTP handlers | PASS — 19 assertions: synthetic session, failed-save retry/preserved inputs, confirmed persistence after refresh, goals, calculations, period controls, CSV, tenant exclusion, no AI/outbound, desktop/tablet/mobile overflow |

The browser fixture stubs the contact-directory hook. Genuine Clerk, contact search, Tasks link selection, logout/login and hosted latency require isolated authenticated staging acceptance. No live authenticated PASS is claimed.

A separate PostgreSQL 17 CI job exercises real simultaneous connections for CAS, idempotent replay and duplicate prevention (`scripts/growth-postgres-concurrency.cjs`). PGlite concurrency is not presented as independent hosted session evidence.

Screenshots are actual implemented UI with an explicit synthetic banner: desktop, tablet, mobile, transaction editor and compact Dashboard card. Existing shell is omitted from the isolated component fixture, not redesigned by this PR.

Additional executed checks: TypeScript PASS; full unit suite PASS; security audit checks PASS; regression checks PASS; lint PASS with seven pre-existing warnings outside this feature. Initial parallel build compiled successfully then was killed during TypeScript; the second build hit workspace disk exhaustion. Disposable build output was cleared; the standalone final Production build then PASSED with credentials stripped. Hosted authenticated acceptance remains NOT RUN.
