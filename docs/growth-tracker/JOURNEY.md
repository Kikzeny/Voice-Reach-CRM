# Premium Growth Journey refinement

Builds on merged PR #73 and the separately reviewed PR #74 permissions/pilot repair. No replacement ledger, duplicate transaction store or extra database migration.

## Implemented

- Compact seamless editorial hero using an existing approved botanical interior; existing Dashboard snapshot stays compact.
- Guided first-goal invitation, skip/revisit and goal modal with annual income/closing goals, optional average value, negotiated rate, brokerage share, expenses and preferred reporting period.
- Live planning uses the existing integer-cent commission engine. Rates start blank, zero/negative payouts do not produce fabricated closing targets. Assumptions save with the existing goal record/version and restore across sessions. Skip stores only an owner/year-scoped presentation preference, never financial data.
- Annual progress ring, actual earned vs annual goal, remaining amount and estimated additional closings, recognized 25/50/75/100% milestones. Closing estimates disclose whether they use saved assumptions or the actual recorded annual average.
- Selected-period pace is an explicitly even-allocation planning estimate, not guaranteed income or an assertion about seasonal production. Contact-filtered views do not present contact-only pace as workspace pace.
- Monthly actual gross/net chart with useful empty state; expected pending/potential/weighted amounts by expected closing month remain separate from earned and received income.
- Bounded upcoming closing timeline, in-app overdue-date review prompts, actual last-seven-day closing summary, highest recorded month and previous matching recorded period comparisons. No fabricated baseline when historical records are absent, no messages/jobs/notifications are enabled.
- Prominent Record Transaction, optional advanced reference (stable auto-reference if left blank), progressive disclosure for task linking, expenses and adjustments. Existing contact selection, explicit closing/payment confirmation, retries and duplicate checks remain.
- Existing Contacts/Pipeline commission links explicitly open the same ledger editor for the selected contact. New flag-gated Goals & Performance sidebar entry. No AI purchase needed for core tools or deterministic insights. Authorized AI only prepares a prompt with actual recorded facts for review.

## Persistence and compatibility

Optional `planning` is an additive field in the existing goal JSON payload. Existing goals remain valid; existing financial rows, IDs and monetary rules are unchanged. Receipts and versions capture assumptions together with goal edits. Timeline responses include at most eight additional owned records for direct review, alongside 20 paginated records; no full contact snapshot is loaded into the browser.

Rollback must first disable Growth and retain all financial/history rows. An application older than this refinement uses strict goal parsing and may reject the new optional planning payload; keep Growth off until a compatible forward fix is deployed. Do not strip user planning fields or delete history to make an old build accept it.

## Evidence and release gates

39 deterministic planning/journey assertions plus the existing model/API/database/release-package/Preview-guard tests. Actual React/HTTP browser fixture adds guide skip/revisit, assumption calculations and persistence, preferred-period restoration, contact-initiated editor, responsive photography and save retry. Screenshots contain labeled synthetic records. Hosted acceptance must not be represented as passed merely because component fixtures pass.

The broad Development-only editor switch is configured on the isolated QA project. It requires VERCEL_ENV=preview, staging Supabase and test Clerk bindings. This refinement has not been released to Production. The base PR73 implementation and enabled Growth flag were already observed in Production; its original tables/functions were installed manually. Do not reapply the fresh-install SQL package. The outstanding narrow PR74 service-grant repair needs its own explicit Production approval, alongside the existing release checks. These visual refinements add no migration. Production internal pilots are exact-ID controls separate from ordinary active/trialing subscribers. No Stripe change or AI entitlement grant is part of this work.

Previous-period comparisons now use actual ledger history; this is not a configurable brokerage cap ledger. Brokerage cap accounting remains a separately identified gap.


Sales-volume refinement: optional annual sales-volume goals reuse the existing goal JSON and version history. Confirmed buyer/seller/commercial-sale values count; rentals, pending/potential records, other years and unrecorded sale values do not inflate actual volume. Missing values are disclosed. Volume closing estimates use only the entered average transaction value, separately from commission-income planning. No migration, brokerage-cap inference, default rate or ledger replacement.

## Final luxury refinement

Reuses the existing goal records, immutable ledger/history, integer-cent calculator, contact picker and transaction editor. The annual goal is the centerpiece; the compact toolbar makes Record Transaction primary. The existing transaction editor opens in a right-side drawer with its original validation, stale-version, save-failure and unsaved-edit protections. The ledger uses 20-row server pagination, literal reference/property search, status/type/date filters and stable date/net sorting. Net sort keys are computed once per owned row, not on every comparison. CSV uses the same filter helper and existing authoritative period helper. Ledger filters do not alter the period-wide summary or annual goal; this distinction is visible beside the controls.

Financial privacy stores only a temporary boolean in owner-scoped session storage and synchronizes supported Growth, Dashboard and Pipeline views. Structured amounts, chart labels/tooltips/tables, form fields and recorded financial facts are masked; exports and server authorization are unchanged. Free-text references/addresses are not an automatic redaction service. AI remains separately authorized; no call occurs until the existing explicit prompt/send workflow is used.

Charts use Brand Kit variables, readable dollar axes, gridlines, an explicitly labeled monthly goal guide where applicable, legends tied to the actual series, keyboard/tap details and exact data tables. Gross bars are hatched so series remain distinguishable if a subscriber selects similar colors. Received payments are never added a second time to earned income; probability-weighted estimates remain separate. Month/quarter filters affect displayed chart months. The mobile chart keeps the latest recorded activity visible and can be scrolled to other months.

Financial regression evidence: 56 model assertions, 45 API assertions, 30 exact database assertions, 14 release-package assertions, 12 isolated Preview binding checks and 39 planning/journey assertions pass locally. The synthetic React/API browser suite verifies saving, failed-save recovery, persistence, filters, CSV, shared privacy, responsive layouts and zero unauthorized AI/outbound actions. Desktop WCAG AA scanning found legacy taupe contrast failures; these were repaired within Growth, without changing global semantic colors. Authenticated hosted acceptance is separate from these synthetic tests and remains necessary on the final release candidate.

Synthetic staging fixtures are isolated to the previously verified Development account: nine marked contacts and linked sample transactions. Three fixture closings now span January, May and September with paid, partial and unpaid states; all updates used the existing CAS/version/receipt function. The user-created goal and January 2027 transaction were not changed. No actual subscriber financial or contact records were used.

Rollback: disable the relevant feature flag and redeploy a compatible prior build while retaining all ledger rows, versions and receipts. New optional goal fields and saved preferences must not be stripped to satisfy an older strict parser. No rollback SQL or data deletion is needed for this visual increment. Brokerage-cap accounting is still a separate, unimplemented ledger capability; historical comparisons use only actual prior records.
