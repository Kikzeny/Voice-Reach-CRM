# Goals & Performance — engineering and release review

## Implemented experience

Dashboard → **Your Growth Journey** → **Goals & Performance** (`/dashboard/goals`). The compact card has a period selector and an expandable financial summary/monthly chart. Full view has annual goals, selected monthly/quarterly/annual totals, actual monthly gross/net chart with accessible table, transaction records, a planning calculator and CSV export. Contact profiles and Pipeline cards link to the same view filtered to that contact. Existing Contacts and Tasks transaction records are reused through optional owner-validated references; no second contact or pipeline system is created.

Core access requires no AI subscription. Trial/active persisted subscription status authorizes editing. Former subscribers retain read/export access to their own saved records. Paid entitlement information comes from the existing server-owned billing snapshot, never a browser field. Authorized AI opens a proposed prompt in the existing Assistant for review; no AI request, task, campaign or message is automatically executed.

## Accounting contract

- USD only for this increment. Integer cents, integer basis points and BigInt half-up rounding; no standard rate or probability assumed.
- Gross = agreed flat amount or sale/transaction value × negotiated rate. Brokerage share is the percentage **retained by the brokerage**, then fixed referral, transaction and additional fees are deducted. Net is before income taxes.
- Manual gross/net adjustments require a reason; net cannot exceed gross or be negative. Versions and audit events preserve changes.
- Only a user-confirmed **closed** record with actual date counts as earned. Unpaid, partially received and fully paid are separate; received cannot exceed net.
- Pending = under contract estimate; potential = prospect estimate. Weighted projection uses only subscriber-entered probabilities. Blank probabilities are explicitly excluded. Pipeline stage moves never confirm income, payment or closing.
- Annual goal and monthly chart are workspace-wide, independent of selected period/contact. Selected-period commission totals may be contact-filtered. Undated open records remain visible for correction and are excluded from dated totals.
- Received is cumulative for the selected **closing cohort**, not a cash-flow ledger. The most recent receipt date is recorded; this does not implement itemized installments or cash-basis accounting.
- Sales volume excludes rentals and commercial leases. Unvalued completed sales are disclosed.
- Planning calculator uses explicitly supplied averages/rate/split/fees. Its net target is independent of a gross-basis annual goal. No income guarantee.

## Data and privacy

`business_growth_records` holds generic goal/revenue payloads, owner, immutable identity and CAS version. `business_growth_versions` is append-only history; `business_growth_receipts` holds idempotent operation receipts. All three are service-only with RLS enabled and client grants revoked. The sole mutation RPC uses SECURITY INVOKER and fixed search path. It requires the authenticated owner supplied only by the application server.

Unique owner/year goals, owner/reference, owner/task transaction and normalized property/contact/type/date constraints prevent duplicate records. Database triggers verify contact and Tasks ownership and prevent identity transfer. Contact deletion is restricted while a financial record references it: detach its contact association first to preserve financial history. Financial record deletion is intentionally not exposed.

Writes are atomic: operation lock → record lock → expected version check → record + immutable version + receipt + audit event in one transaction. Stale writers receive 409 without losing their browser input. Repeated operation IDs replay the original result and do not overwrite subsequent edits. Changed payloads cannot reuse a receipt.

All reads use owner filters; responses are private/no-store. Financial data is never placed in local storage or analytics events. Dashboard marketing scripts are disabled; financial route CSP, no-referrer and hard navigation protect against a previously loaded public tracking document. Existing public website tracking is unchanged. Screenshots and tests contain synthetic data only.

The current financial ledger reads bounded server-side pages of 500, verifies complete counts and refuses to show partial totals. Capacity is 10,000 **financial records**, separate from contact allowances. The browser receives only 20 commission records plus aggregates. This is not a new 30,000-contact project; existing contact quotas and billing are unchanged. Before large financial ledgers exceed this bound, replace server aggregation with reviewed SQL aggregates.

## Extensibility

Generic revenue/goal kinds and versioned payloads allow later non-real-estate business adapters. Contact references are optional, task references use existing transactions. This release deliberately has no financial-provider integration, invoicing, tax filing or payment processing.

## Actual evidence and remaining acceptance

See `TEST-EVIDENCE.md`. Screenshots in `screenshots/` render the actual React components and actual API handlers with explicitly synthetic auth/billing/database boundaries. They are not Production screenshots or a signed-in Clerk acceptance claim.

Real staging acceptance must use Development Clerk and staging Supabase only. The available private runner's inherited Development Clerk + Production database binding must not be used. No shared Preview is published by this branch automatically (`vercel.json` branch-specific deployment disabled). A securely isolated protected Preview requires verified bindings and the reviewed migration in staging first. Do not copy Production keys to Preview.

## Production approval gates

1. Review exact migration/checksum and this accounting contract; confirm backup/PITR before approving Production SQL separately.
2. Complete isolated hosted migration, authenticated trial/paid acceptance and cross-account checks. Test the genuine contact picker and Tasks linkage, not just synthetic component boundaries.
3. Require final-head CI including multi-session PostgreSQL and browser checks. Obtain required repository approvals; do not bypass protection.
4. With release approval, deploy compatible code with `GROWTH_TRACKER_ENABLED=false`; apply only the separately approved migration through the established process. Code remains unavailable without the flag/schema.
5. Enable `GROWTH_TRACKER_ENABLED=true` only under the approved rollout. This flag authorizes authenticated owners to their own ledger; editing separately requires active/trialing billing. No staff privilege or AI entitlement is granted.
6. Authenticated smoke: save a real user-approved goal/transaction, verify after refresh/relogin, correct calculations, CSV, no other owner's data, Dashboard and Pipeline navigation. Never alter customer records for a test without authorization.

No Production SQL, deployment, billing, messaging or provider changes are included in this engineering increment.
