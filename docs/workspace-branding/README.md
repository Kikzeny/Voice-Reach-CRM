# Personalized workspace branding

Extends the existing Brand Kit. No new database table, migration, provider credential or AI entitlement is required. Existing server-owned, owner-scoped Settings CAS persistence and private image upload/signing are reused.

Settings → Brand Kit → Personalized workspace provides three colors (primary/secondary/accent), HEX/picker entry, eight curated choices (MyARI Signature, Emerald Luxury, Modern Navy, Rose & Champagne, Classic Monochrome, Coastal Ink, Atelier Plum and Modern Slate), an illustrative preview and an explicit workspace-color toggle. Existing sticky Save all changes is the single apply action; preview never changes the saved workspace. Restore MyARI only disables workspace custom styling; it does not delete the logo or alter marketing colors/content. Color edits invalidate existing Brand Kit approval, preserving marketing review requirements. Workspace-only toggle does not change that approval.

Default opt-in is false, including existing accounts with saved marketing colors. The original ivory/champagne/bronze appearance and platform logo remain the default. Custom branding is scoped to the Dashboard shell, never document/body or public website. Signed business logos appear as an additional workspace identity without replacing MyARI's platform identity. On account change, only that owner's verified response may render. Owner-scoped GET response contains palette/name/logo only, not full profile or billing, and is private/no-store. Settings refresh on confirmed save, focus and private logo expiry interval. Failed/stale saves keep form edits but never apply optimistic colors.

Supported hooks: active navigation, existing bronze primary buttons/links, Dashboard KPI icons, performance chart delivered bars, channel progress bars, Pipeline header/count accents. Existing Growth progress/chart hooks are compatible when its separate release is activated. Financial/semantic status colors and labels are preserved. Primary foreground is chosen to guarantee WCAG AA normal-text contrast; text accents are darkened to at least 4.5:1 against light surfaces, chart accents to 3:1. Neutral surfaces, typography and layouts stay controlled. No arbitrary CSS/fonts/code injection is accepted.

Approved saved Brand Kit colors inform existing flyer artwork and existing design previews. Text-only newsletter campaign steps do not become branded HTML delivery; no sending adapter, campaign content, enrollment, approval or provider gate changes. Validated Mortgage PDF templates retain their existing styling/calculations. Broader HTML newsletter templates are a separate gap, not falsely advertised as complete.

## Evidence

93 actual schema/color/API/Settings persistence/CSP assertions passed with synthetic auth/billing/DB/signing. 27 actual Brand Kit/provider/API browser assertions passed with synthetic Clerk/session/storage/page-controller boundaries: four palettes, private logo upload/reuse, failed-save retry, invalid HEX rejection, confirmed apply, refresh, reset, account switch, responsive layout and no sends. Default plus the requested premium palette previews and tablet/mobile screenshots are in screenshots/. Illustrative preview content is labeled and not represented as live subscriber metrics.

TypeScript, lint (zero errors; seven existing warnings), security, full unit, regression and credential-stripped Production build were executed on the implementation. Real signed-in hosted trial/paid acceptance remains required before release. No Production settings/data, provider resources or financial records were changed.

## Existing Growth Tracker verification

PR #73 was separately merged at cdc9adf and is deployed at dpl_CSZSy9LQij9k1bSKie1gtnyKeumA. It remains inactive: Production tables/save RPC are absent and owner-observed API returned growth_disabled. PR #74 prepares the independently controlled migration/default-grant repair and complimentary pilot access. Branding neither duplicates Growth nor merges that unapproved release. Core Growth does not require AI; ordinary editing uses active/trialing billing. Year selection exists, but year-over-year comparison UI and brokerage cap tracking do not. Existing negotiated fixed split/manual adjustments are not a cap ledger.

## Release

Keep separate from Growth activation and messaging. Require final-head CI, normal reviews, real authenticated trial/paid save/relogin/reset/isolation and desktop/mobile acceptance. No migration or paid service changes. No automatic Preview on the inherited mixed project; branch deployment disabled. Any protected hosted Preview must reuse verified Development Clerk and staging Supabase bindings.

Rollback by reverting the branding application commit; existing additive JSON fields may remain safely stored and are ignored by prior code. Alternatively each subscriber can restore MyARI and save through the existing Settings interface. Never delete brand assets or edit other owners' settings as rollback.
