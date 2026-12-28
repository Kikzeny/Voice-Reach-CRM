# PR #73 — Production availability and activation review

Verified December 5, 2026. No Production change made by this release-preparation work.

## Confirmed state

- PR #73 merged at `cdc9adf3442120537a7bb2e6787710e8db427e6f`.
- `www.myari.io` resolves to READY Production deployment `dpl_CSZSy9LQij9k1bSKie1gtnyKeumA`, that exact merge commit. Its merge-head CI succeeded.
- The feature-branch deployment exclusion does **not** exclude main. Production code is already present.
- Production Growth records/versions/receipts and save RPC are absent. Contact UUID/owner text and audit UUID/JSONB schema and required service privileges are compatible.
- Owner-observed signed-in `/api/growth/access` returned `growth_disabled`. The deployed runtime gate is closed. Vercel's bulk environment response omitted 999 items; absence in that truncated list was not treated as proof.
- Both approved internal accounts' latest saved billing snapshots are `canceled`: founder `user_3K3RSKGuUrGj35waMWovWke7S9K`, hello `user_3LbCsPoH76YvWJhXwzhHPzltnoR`. No claim is made about a new Stripe query. The existing code uses these saved snapshots, so neither could edit with only the original flag enabled.
- `task_transactions` is absent in Production/staging. Optional Tasks linkage is unavailable; contact-linked and standalone commission tracking still work. No extra Tasks migration is required for core Growth.

## Staging finding and focused fix

The exact original migration was applied to isolated staging `jojgdfpmaxvbhobjrsbm`. It passed actual save, revision, replay-after-newer-save, cross-owner mutation rejection and rolled-back fixture checks. Client grants/RLS passed. However, Supabase creator default grants left service_role UPDATE/DELETE/TRUNCATE privileges despite narrower GRANT statements. The original PGlite fixture did not reproduce those defaults.

Additive migration `20261205222304_growth_ledger_service_grants.sql` explicitly clears all table privileges for public/anon/authenticated/service_role and restores only SELECT/INSERT/UPDATE for current records and SELECT/INSERT for history/receipts. No tables or rows are removed. It is applied and verified in staging only: history mutation and record DELETE/TRUNCATE are denied, required reads/saves remain allowed, and client access stays denied. The original migration is unchanged. Regression fixtures now model the real default grants.

`PRODUCTION.sql` combines both source migrations in **one transaction**, with schema preconditions. It avoids an intermediate overprivileged schema. All three checksums are in `ACTIVATION-SHA256SUMS`. Do not apply the original migration alone as the final release.

## Complimentary internal access

A purpose-specific **server-only** `GROWTH_TRACKER_PILOT_OWNER_IDS` allows explicitly approved internal accounts to edit Growth without changing billing, AI entitlement, staff roles or other CRM access. Default empty. Exact authenticated owner matching; no wildcards or client-supplied grants. Existing active/trialing subscriber behavior is unchanged. AI allowlists never confer this entitlement.

Proposed Production value, **awaiting approval**:

`user_3K3RSKGuUrGj35waMWovWke7S9K,user_3LbCsPoH76YvWJhXwzhHPzltnoR`

`GROWTH_TRACKER_ENABLED=true` exposes the core tracker to authenticated accounts; eligible trial/paid subscribers can edit, others retain read/export of their own records. It is not an owner-only visibility flag. The optional pilot list only grants Growth editing to the approved internal IDs. No AI purchase is required.

## Exact approval and release order

1. Complete isolated protected Preview acceptance, with Development Clerk/staging Supabase. No mixed bindings. Guard must prove correct QA project, pk/sk test, verified synthetic user, staging service authorization and external/billing/off gates before a build proceeds.
2. Require final-head CI/repository approval for this focused permissions/pilot fix. No feature rebuild.
3. Confirm a **current completed Production backup or recoverable PITR point**. Earlier November backup evidence is not represented as current.
4. Obtain explicit approval for `PRODUCTION.sql` by its checksum, the narrow internal pilot list, `GROWTH_TRACKER_ENABLED=true`, and the exact application release commit.
5. Keep Growth flag off; apply the approved atomic SQL to `qlochlyyimulyzzrzyac`; verify all three RLS flags, client denials, current-record SIU only and history/receipt SI only. No existing contacts/campaigns/billing rows change.
6. Deploy approved application fix/config through normal release workflow, preserving all unrelated flags/allowlists. Only the two new Growth variables are needed; existing Clerk/Supabase configuration is reused. No AI, billing, messaging, retention or public-launch changes.
7. Verify founder/hello and an authorized eligible trial/paid subscriber: Dashboard card, `/dashboard/goals`, goal and transaction save/refresh/relogin, actual vs estimated/payment totals, export and cross-tenant denial. Destructive/high-volume tests remain in staging. Never create financial fixtures in a real customer's account without authorization.

## Authenticated acceptance status

Automated code/API/database/browser and real multi-session PostgreSQL evidence does not substitute for a genuine hosted Clerk session. A protected QA deployment is being prepared using the existing isolated QA project and existing secure bindings. No hosted signed-in PASS is claimed until actual requests are captured.

## Rollback

Set `GROWTH_TRACKER_ENABLED=false` and remove the two approved IDs from `GROWTH_TRACKER_PILOT_OWNER_IDS`, then redeploy configuration. Keep financial tables, immutable versions, receipts and restrictive grants. Revert application release only if needed; do not drop tables or restore unsafe service grants. Before-commit SQL failure rolls back the whole package. No customer-data restoration should be needed.

## Existing feature scope, unchanged

No year-over-year comparison UI or brokerage cap ledger is implemented. The year filter is not a year-over-year comparison. Brokerage share is a fixed negotiated percentage per record, with explicit documented manual adjustments; it does not track cap thresholds/resets. These are reported gaps, not rebuilt in this release.

## Owner-authorized broad Development editing

The owner subsequently requested broad test access. `GROWTH_TRACKER_PREVIEW_EDITING_ENABLED=true` applies only with VERCEL_ENV=preview, exact staging Supabase URLs and pk_test/sk_test Clerk bindings. It grants editing to authenticated Development owners only; every record remains owner-scoped. Production/mixed bindings always reject this override. This switch must not be used as a Production entitlement and no Production setting is changed. The internal Production pilot list stays separately gated by approval.
