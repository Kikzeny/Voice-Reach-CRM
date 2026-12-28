# Customizable Pipeline — isolated review

Core Contacts List/Pipeline remains independent and deployed. This increment is off by default (`PIPELINE_CUSTOMIZATION_ENABLED=false`). No contact quota, billing, provider, messaging or Production change is part of this PR.

## Reuse and dependencies

Reuses Contacts and the existing Cold/Active/Past lifecycle, existing Settings compare-and-swap persistence, Brand Kit palette/contrast infrastructure and Growth integer commission engine. Stacked on Growth PR74/76 and Brand Kit PR75; reconcile these dependencies before merging. No AI purchase or AI permission is needed for the core Pipeline. Existing authenticated Contacts access is preserved.

## Implemented

- Tenant-scoped stages: create, rename, color, reorder, archive. Three immutable system mappings retained; custom stages can map to any existing lifecycle.
- Removing a custom stage never deletes/updates contacts. Its placements fall back to the matching lifecycle. Legacy type edits also invalidate stale custom placement safely.
- Atomic, idempotent stage movement, expected type/position version, audit receipt. No enrollment, sending or financial creation. Keyboard/mobile select and drag/drop; optimistic card placement rolls back on rejection.
- Divide By: relationship (actual Buyer/Seller/Rental/Commercial data), category, source, tags or none. Overlapping tag counts are explained; case/whitespace variants yield one card per group.
- Saved group collapse state and five group summaries per page; lazy visible columns; at most 50 requested cards (25 default); stable page ordering. Advanced board does not mount the legacy full-snapshot parent feed.
- Saved views reuse server Settings and CAS across sessions. Compact/expanded cards, supported fields, column/group collapse. Reset presentation preserves contacts/custom stages. Existing Brand Kit is the authoritative workspace branding editor.
- Potential/pending/earned/received net commissions use actual owned Growth ledger records and the same validated calculator. Received overlaps earned, never summed as a fifth income category. Closed stage movement does not confirm income/payment. Card financial DTO limited to requested IDs (max50); summary totals are bounded separately.
- Contact details/notes/tasks and commission record links reuse existing workspaces. The existing authorization-aware Growth link is reused; an extraneous query brace is corrected so Record Transaction opens correctly. Unapproved SMS and unsupported contact priority/assigned-agent fields are not presented as operational.

## Evidence

- `test:pipeline-customization`: 29 route/model assertions and 33 exact PostgreSQL-WASM migration/owner/permissions/read assertions, including 30,000 isolated synthetic contacts, stable 25-card pages, no cross-owner reads and duplicate tag variants.
- `test:pipeline-customization-browser`: actual React, API handlers and isolated PostgreSQL with synthetic Clerk. 25 browser assertions cover saved views/reload, grouping, native drag-and-drop plus keyboard/mobile movement, failed writes, modal Escape, default/custom contrast, desktop/tablet/mobile overflow and private-record absence.
- Screenshots in `screenshots/` are actual implemented components with synthetic test data. Palette screenshots pass illustrative Emerald Luxury, Modern Navy and Rose & Champagne colors through the real Brand Kit theme generator; they are not claims of hosted account preference acceptance. Pale custom colors and default primary-button contrast have browser regression coverage. They are not hosted authenticated subscriber acceptance.
- Full unit suite, security and regression checks executed; final commit CI/build status remains authoritative. Earlier parallel local builds hit memory/disk limits; the subsequent isolated build completed successfully with local disk caching disabled and the original build configuration restored. Final-head hosted CI remains required.
- Local 30k count/read fixture took approximately 2.1–3.3 seconds under PGlite on the shared runner. This is DATABASE work, not hosted HTTP/browser latency. Hosted concurrent 30k acceptance remains required. Text search scans the owned filtered set; consider evidence-led indexing only after hosted measurement.

## Migrations and permissions

Order: `20261205233246_customizable_contact_pipeline.sql`, then `20261205235627_pipeline_group_identity.sql`, then `20261207004332_pipeline_view_summary.sql`. The third migration replaces only the existing owner-scoped read function to return an accurate active-opportunity count in the same bounded summary request; no contact or financial rows are modified. It has not been applied to staging or Production. First migration applied to staging only; additive follow-up preserves the applied migration and deduplicates normalized group identities. Both applied only to project `jojgdfpmaxvbhobjrsbm`. No Production migration.

New stage/position/receipt tables have RLS and no public/anon/authenticated table access or function execution. Service role gets stages/positions SELECT/INSERT/UPDATE, receipts SELECT/INSERT. No DELETE/TRUNCATE. Every server RPC binds the authenticated owner; all contact, consent and financial reads constrain owner. All mutations require same origin; stale requests fail409. The transport has no provider methods.

Review SHA256SUMS before approval. Preconditions: existing Contacts/consent/audit tables, service role and existing Settings CAS function. Growth financial read is optional and fails unavailable when its ledger is absent. Do not apply just because the core Pipeline is live.

## Hosted acceptance / release gates

Use the existing isolated QA project only, Development Clerk/staging Supabase and its build-time isolation guard. No Production credentials. Sign in as an authorized Development subscriber; create stages, move a synthetic contact, save a view, reload/re-login and verify another account cannot retrieve it. Test rapid/concurrent moves, stale versions, expired sessions and 30k hosted latency separately. Real subscriber/trial/paid acceptance is not claimed by synthetic tests.

Remaining refinements: assigned-agent/contact-priority support if the actual schema supports it, saved-view deletion and multi-palette hosted visual acceptance. Existing task/appointment/campaign metadata now uses a bounded owner-filtered card-context endpoint (50 contacts, 1,000 related rows; truncated lookups remain unavailable). Transaction-value totals use actual Growth records, not contact budgets. Unsupported contact tags are detected by a HEAD query and hidden rather than invented. They do not block the already-live core Pipeline. Do not label this full advanced specification Production-ready yet.

Before Production: final-head CI/security/review, authenticated acceptance, current recoverable backup, explicit migration approval and flag rollout approval. Do not bypass branch protection.

## Rollback

Disable `PIPELINE_CUSTOMIZATION_ENABLED` and redeploy the last compatible release. The original Pipeline displays existing lifecycle values; preserve all new tables, receipts, Settings preferences and audits. No contact restoration/deletion is required. Do not drop history tables or reverse legitimate saved stage moves. Use a forward fix for schema issues. Existing older Settings binaries may discard unfamiliar preference fields on save; retain the compatible Settings preservation change or keep settings writes on the newer version.

## Premium visual refinement and owner-observed evidence

The existing implementation now uses the compact “Relationships in motion.” editorial header, cohesive toolbar, full-height colored columns, crisp contact cards, temporary save notifications and a native disclosure menu for keyboard/mobile stage movement. All palette variables come from Brand Kit; per-column colors remain independent. The browser fixture generates the actual stylesheet and checks HTTP 200 before collecting screenshots. Synthetic populated contacts and linked Growth estimates are local fixtures, not customer data or authenticated hosted acceptance.

The owner supplied an authenticated `/api/growth` response from the existing isolated QA deployment identifying Development owner `user_3DtieiME67vmIjG2ydql23Q1PiK`, `canEdit=true`, `aiAvailable=false`. Staging audits independently matched goal/revenue persistence, stage creation, contact movement and branding saves. The existing synthetic revenue has an expected date in January 2027; a 2026 filter correctly excludes it. Preserve these user-entered records. The saved-view count was zero, so the reported broad PASS must not be represented as independent saved-view persistence verification. Logout/relogin, authenticated cross-owner denial and final-head hosted visual acceptance remain separate checks. No Production configuration, allowance, billing or provider resources changed.

## Final luxury visual increment

The 148px editorial hero now integrates an optimized, existing architectural image with an ivory transition; no Dashboard hero is duplicated. Columns preserve each saved color and use restrained tinted surfaces and stronger financial hierarchy. Compact, Detailed (the existing `expanded` saved value) and Signature layouts reuse the same contact cards. Existing saved values remain valid. Signature does not substitute stock photos for a client property: no verified contact/property photography association was found, so photos are not part of this increment.

The slide-out relationship panel uses the existing owner-checked `useContact` hook and `EditContactModal`, not another contact editor or data store. Modified clicks still open the full contact workspace. The existing Brand Kit context now supplies its same scoped variables to modal portals. Collection display names are Signature, Kensington, Botanical, Rosé and Noir; stable palette IDs/colors and legacy palettes remain intact. No public website theme changes.

Temporary financial privacy is the shared owner-scoped session boolean used by supported Growth/Dashboard views; it changes presentation only, not exports, billing, entitlements or financial records. Focus mode expands the board, hides the nonessential hero, preserves state, traps keyboard focus and exits with Escape or the visible control. Contact/settings overlays keep their own keyboard behavior. Reduced motion is honored. Existing card visibility preferences remain authoritative; suggested fields are an explicit user action.

Actual component screenshots include desktop/mobile Signature, Rosé, Kensington and an illustrative custom palette, populated synthetic records, all three card densities, focus mode and the contact drawer. WCAG AA checks cover default, Botanical, Kensington and Rosé palettes; exact scan outputs are alongside screenshots. These are synthetic browser fixtures, not assertions that authenticated hosted acceptance is complete.

The only existing new Pipeline SQL dependency remains the read-summary migration already reviewed above. It was applied to staging as connector version `20261207010457`; source version/checksum is unchanged. These final visual changes require no additional migration, no quota work and no provider changes. Keep the advanced flag off for rollback; retain stages, receipts, legitimate stage moves and preferences. An older advanced client may not parse Signature density, so disable advanced customization rather than deleting saved preferences.
