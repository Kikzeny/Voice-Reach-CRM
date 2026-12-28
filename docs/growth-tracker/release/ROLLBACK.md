# Non-destructive rollback

1. Set `GROWTH_TRACKER_ENABLED=false` using the authorized environment process and deploy that configuration. Verify GET/POST Growth endpoints fail closed and new links/card disappear.
2. Revert the application release if necessary. Existing CRM tables/contacts/plans/Stripe were not modified by this feature.
3. **Keep all three new financial tables, versions and receipts.** Do not drop them after any subscriber saves data. Preserve the append-only audit trail and financial records; use a separately reviewed forward fix.
4. The migration uses an explicit transaction; a pre-commit error rolls it back. The isolated database test exercises a transactional rollback. If SQL committed successfully but application rollout is canceled, leave service-only tables in place with the feature off.
5. Any later decommission/export/retention policy needs explicit approval. Never restore broad client permissions or remove tenant checks as a recovery shortcut.

Exact migration: `supabase/migrations/20261205163824_business_growth_tracker.sql`; verify `SHA256SUMS` from repository root. No Production execution is authorized by this document.
