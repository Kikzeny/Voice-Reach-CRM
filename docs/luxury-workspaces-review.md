# Luxury workspace acceptance — existing PRs 76 and 77

This increment refines the existing Growth Tracker, Brand Kit and advanced Pipeline. It does not replace their records, ledger, quota infrastructure, lifecycle mappings, authorizations or settings persistence.

## Review surfaces

- Growth: [desktop](growth-tracker/screenshots/desktop.png), [mobile](growth-tracker/screenshots/mobile.png), [transaction drawer](growth-tracker/screenshots/transaction-editor.png).
- Pipeline: [Signature default](pipeline-customization/screenshots/default-desktop.png), [Signature mobile](pipeline-customization/screenshots/pipeline-390.png), [Detailed](pipeline-customization/screenshots/cards-expanded-desktop.png), [Signature cards](pipeline-customization/screenshots/cards-signature-desktop.png), [contact drawer](pipeline-customization/screenshots/contact-drawer-desktop.png), [focus mode](pipeline-customization/screenshots/focus-desktop.png).
- Collections: [Rosé desktop](pipeline-customization/screenshots/palette-rose-champagne.png), [Rosé mobile](pipeline-customization/screenshots/palette-rose-champagne-mobile.png), [Kensington desktop](pipeline-customization/screenshots/palette-modern-navy.png), [Kensington mobile](pipeline-customization/screenshots/palette-modern-navy-mobile.png), [illustrative custom desktop](pipeline-customization/screenshots/palette-custom.png), [illustrative custom mobile](pipeline-customization/screenshots/palette-custom-mobile.png).
- Brand Kit: [existing editor](workspace-branding/screenshots/brand-kit-default.png). All collection IDs and existing colors remain stable; only collection labels change.

Screenshots are actual implemented React components and API handlers using synthetic authentication and isolated fixture data. They are not evidence that a real subscriber's authenticated hosted acceptance has passed. The protected QA application is built separately from the same integrated commit using the existing Development Clerk/staging Supabase isolation guard.

## Executed local checks

- TypeScript: PASS.
- Lint: no errors; seven pre-existing warnings (fonts, legacy auth images and campaign memoization).
- Security check: PASS.
- Growth model: 56; API/eligibility/isolation: 45; exact database: 30; atomic release package: 14; Preview guards: 12; deterministic Journey/planning: 39 — PASS.
- Growth browser: 32 — PASS, including failed-save preservation/retry, saving, refresh persistence, filters, export, period selection, privacy shared with Dashboard, responsive layouts and tenant exclusion.
- Pipeline API/model: 29; exact migration: 33; browser: 25 — PASS. Browser checks include all three card modes, saved views, grouping, stage movement, failed-write preservation, focus mode, contact-editor reuse and palette contrast.
- Brand Kit: 93 model/API and 27 browser checks — PASS, including trial/no-AI paths, preview, invalid HEX, retries, reset, saved palette persistence, owner switch and private logo reuse.
- WCAG AA scans: zero violations in tested Growth desktop/mobile and Pipeline default/Botanical/Kensington/Rosé views. Scan JSON files are beside screenshots. This is an automated result, not a claim of complete manual screen-reader or Safari acceptance.

GitHub final-head CI/build results remain authoritative and must complete before release. Local fixtures and PostgreSQL-WASM durations must not be reported as authenticated hosted latency measurements.

## Safeguards and remaining acceptance

No Production migration, merge, configuration change, contact allowance change, Stripe operation, provider resource change, sending or enrollment is part of this increment. Existing trial/active-plan authorization remains independent of AI; Development pilot access is guarded by the exact staging environment. Hosted testing under a Development pilot does not prove a real paid subscription lifecycle.

Financial privacy is a temporary owner-scoped presentation boolean. It masks structured amounts and financial facts across supported views; it does not redact arbitrary free-text labels, change exports, revoke authorization or alter financial records. Confirmed earnings, received payments and estimates remain distinct. Stage movement never confirms financial income.

Signature cards do not include property photography because no verified contact/property-image association is exposed by the existing contact model. No stock property image is substituted. This optional enhancement does not block the core Pipeline.

The existing staging fixture account contains nine clearly marked sample contacts and linked transactions across multiple months. Only synthetic fixture records were updated through the versioned save function; the owner's original test goal and January 2027 transaction remain intact. No actual subscriber data is used.

Before Production: complete final-head checks and authenticated final-candidate acceptance, reconcile the existing PR dependency order, and obtain explicit approval for the already identified Production SQL/configuration requirements. These visual refinements introduce no further database migration. Keep the core Pipeline independent of optional advanced customization.

Rollback is flag-off plus a compatible prior deployment, preserving ledger history, stages, receipts, preferences and legitimate stage moves. Older strict readers may reject newly saved optional goal fields or Signature density; do not delete subscriber settings or financial history to accommodate an old binary.

Final board-only polish: stage colors now fill the headers and adjoining financial summaries, with Brand Kit's existing readable-text calculation. Columns have coordinated tints, larger commission figures, circular monograms and elevated white cards. Scrolling cards no longer shrink; eligible Add Contact controls remain outside the scrolling region. Existing stage colors, card density, financial privacy and movement are preserved. No migrations or quota changes.

Verification: Pipeline API 29 / isolated database 33 / synthetic browser 26 checks passed; WCAG scans returned zero violations for default, Botanical, Kensington and Rosé. TypeScript, targeted ESLint and security checks passed. Screenshots above are actual React UI with synthetic authentication and isolated PostgreSQL, not authenticated hosted acceptance.

## Modern Estate candidate

The selectable Modern Estate palette uses #405744 / #E8EBE2 / #72836C in the existing Brand Kit. Signature remains the unchanged default. The board now uses soft full-height surfaces, narrow stage accents, DM Serif Display editorial headings and Plus Jakarta Sans supporting text. Fonts are locally hosted, subsetted OFL files (licenses included); no global font change. Independently customized stage colors remain their own tint/accent source. Recorded follow-ups/appointments use a Next Milestone inset; unavailable activity placeholders are omitted.

Actual React UI synthetic browser evidence: [Modern Estate desktop](pipeline-customization/screenshots/palette-modern-estate.png), [mobile](pipeline-customization/screenshots/palette-modern-estate-mobile.png), [Signature desktop](pipeline-customization/screenshots/palette-myari.png), [Signature mobile](pipeline-customization/screenshots/palette-myari-mobile.png), [Rosé desktop](pipeline-customization/screenshots/palette-rose-champagne.png), [Rosé mobile](pipeline-customization/screenshots/palette-rose-champagne-mobile.png). 28 browser checks passed, including fonts loaded, tinted column surfaces, movement/persistence and zero WCAG violations for five collections. These remain isolated synthetic-auth captures, not authenticated hosted screenshots. The referenced approved concept image was not attached to the request, so direct reference-image comparison is pending.

Only the authorized Development owner user_3DtieiME67vmIjG2ydql23Q1PiK was switched to Modern Estate using the existing owner-scoped Settings CAS/audit function. Production and other owners were untouched. The previous Settings audit retains the prior palette for rollback. No migrations, billing, entitlements, quotas or provider changes.

## Current candidate — Parisian typography and working density

The Parisian Collection is now selectable in the existing Brand Kit: #905568 / #F9F5F4 / #B87985, with pearl/blush/lavender Pipeline surfaces and plum financial typography. Signature remains the global default. Bodoni Moda regular/medium and DM Sans regular/medium replace the previous Pipeline font files; local OFL subsets total about 80KB. No global font changes.

The desktop hero is 114px. Four financial metrics remain visible in compact cards. Count, privacy, focus, board collapse and help share one secondary row; ungrouped views no longer duplicate a large All Relationships heading. Focus Mode hides hero and summary cards. Compact cards reflow client type and recorded activities without shrinking their text. Custom stage colors, grouping, saved views and all card fields remain supported.

[Parisian 1440×900](pipeline-customization/screenshots/density-parisian-1440x900.png), [1536×864](pipeline-customization/screenshots/density-parisian-1536x864.png), [1920×1080](pipeline-customization/screenshots/density-parisian-1920x1080.png), [Parisian mobile](pipeline-customization/screenshots/palette-parisian-mobile.png). Matching Signature captures use density-myari filenames. [Density measurements](pipeline-customization/screenshots/density-measurements.json): board top 388px; two complete compact cards at both laptop sizes, three at 1920×1080, in both palettes. These are isolated React UI/synthetic-auth measurements, not the hosted authenticated dashboard including its navigation shell.

Validation: 103 Brand Kit checks, 29 Pipeline API, 33 isolated database, 37 browser checks; six-palette WCAG scans have zero violations. The new checks verify focus hides nonessential content and board position/card visibility at all three requested sizes.

Only the previously verified Development owner's palette was changed through the existing Settings CAS/audit. All unrelated settings and Brand Kit fields were independently verified unchanged. No Production writes, migrations, quotas, billing, entitlements or provider changes.

Acceptance holds: the referenced approved image is still absent from the conversation. The existing approved architectural hero photo is retained temporarily, not claimed to be a matching Parisian photograph. Exact hero/reference comparison and actual signed-in hosted visual captures remain pending; do not mark the design fully accepted from these synthetic-auth screenshots.
