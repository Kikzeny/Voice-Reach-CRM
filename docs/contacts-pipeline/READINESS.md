# Customer-reported pipeline issue

## Verified Production baseline

Production www.myari.io resolves to READY deployment dpl_JAACdP2tBvNcCs4m1b9bv42wgj3A, commit 1f6bfe1e8999e8a6f44d355b3aa3c8adc8afd7a1. Repository inspected at that exact commit. No customer contacts were read or modified.

There is no Kanban component or Pipeline view in the deployed Contacts page. Dashboard Opportunities links to `/dashboard/contacts?segment=active-lead`, a list filtered to Active Leads. `CreateContactSchema` defaults new contacts to `Cold Lead`; null, empty, imported and unrecognized types also classify as Cold Leads. They are excluded from this active-only view, not lost. Filters such as search, category, explicit type, consent or last activity can further hide contacts. These filters are URL-backed and remembered per account for the session.

This is a missing feature plus navigation/expectation mismatch. Contacts and its read/update APIs use authenticated Clerk owner identity, with no founder-only or paid-pipeline feature gate. Trial sending limits are separate and are not a pipeline restriction. A specific customer's subscription or data was not inspected and no authenticated customer-session result is claimed. Desktop and mobile currently expose the same filtered list, not a hidden mobile Kanban.

## Subscriber instructions before release

Open Contacts in the sidebar (mobile: open the navigation menu, then Contacts). Choose All stages, click Clear all, and clear the Dashboard/header search if populated. Newly created records should be listed under Cold Leads. You can edit an existing contact's type to Active Lead to include it in Opportunities. There is no Kanban view in current Production, so do not instruct the subscriber to look for an existing toggle.

## Focused implementation

- List/Pipeline controls immediately below the existing Contacts hero; owner-scoped session view preference.
- Existing three lifecycle columns: Cold leads, Active leads, Past clients. No duplicate records, opportunity entities or schema.
- Existing search, filters and sorting passed into per-column pages. At most 20 cards per visible stage per response; full filtered counts, explicit page navigation and empty/error/retry states.
- Contact detail links, name, recorded email/phone, market/type, category and preferred area. No fabricated information.
- HTML drag/drop plus labelled Stage selectors for touch/keyboard users. Mobile columns swipe within the board without horizontal page overflow; bounded-height columns scroll internally so users do not traverse thousands of pixels to reach another stage.
- Server-authorized stage endpoint only updates the authenticated owner's contact type and updated_at, preserving residential/commercial classification. Atomic expected-type comparison rejects concurrent stale moves (409). No optimistic success; uncertain/network saves advise refresh.
- Audit through existing writeAuditLog. Public cannot authorize stage writes; foreign UUID cannot update another owner's contact. No consent, STOP, enrollment, campaigns or outbound changes.
- Opportunities opens `?view=pipeline&segment=active-lead`, with explicit instructions to choose All stages to include new contacts. Active Lead Budgets uses the same active view.

## After release

Contacts → Pipeline → All stages. Or Dashboard → Opportunities for Active Leads only. Search/filter normally; drag a card to a column header, or select its Stage on desktop/mobile. Changes persist only after backend confirmation.

## Release boundaries / rollback

No migration, RLS grant, billing/provider change, contact allowance change or live customer test is required by this code. Keep messaging disabled. Standard final-head CI and authenticated isolated staging acceptance required before Production release approval. This PR is not authorization to deploy it. Roll back by reverting the merge/deployment; previously saved stage/type values are ordinary contact data and must not be bulk reset.

The pre-existing page handler still reads the owner's complete snapshot server-side before returning bounded pages. This change does not load 30,000 records into the browser, but server-side scan cost remains an existing scalability limitation. No 30,000-contact hosted latency result is claimed.

## Executed verification

- TypeScript: PASS. Full ESLint: 0 errors, 7 existing warnings outside changed code; focused final lint: PASS.
- Production build: PASS with database, Clerk and provider credentials removed. Outbound explicitly false.
- Security suite, full unit suite and regression checks: PASS. Existing contact workspace/page/import/export/allowance suites are included in the full unit run.
- New actual route/service suite: 66 assertions PASS, including null/default stage, residential/commercial preservation, authentication, wrong origin, invalid stage, wrong owner, compare-and-set concurrent moves, stale updates, database failure and no enrollment/sending.
- New Chromium actual pipeline/hook/route suite: 13 assertions PASS. Only Clerk and DB are synthetic, Next Link is a plain-anchor test adapter. Covers bounded pages, accurate counts, failed save preservation, selector update, drag/drop, refresh persistence, search, stage filter, foreign-record exclusion and mobile page overflow.
- Existing integrated Contacts browser suite: PASS at 1440, 1920, 768 and 390 pixels with added actual List/Pipeline toggle, count and URL assertions. Existing filters, selection, details and per-account remembered-view regressions remain covered. Screenshots `contacts-pipeline-*` show the actual Contacts interface with synthetic data; `pipeline-*` show the focused actual board fixture.
- No actual trial subscriber session, hosted Preview, live database write, carrier call, customer record read or Production feature activation was performed. No live acceptance or deployment is claimed.

Recommended decision: ready for PR review and isolated authenticated staging acceptance; NOT yet a Production GO. Require final-head hosted CI and release approval before merge/deployment. Test a Development trial and paid identity with synthetic records, confirm direct stage requests cannot touch another owner, and repeat move/refresh/filter flows on a correctly isolated protected Preview.
