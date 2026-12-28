# Controlled ISV release packet — December 5, 2026

Pipeline PRs #70/#71 are already live at Production 92c8bbbd2c09de77d4b6a1044da12ed3ca14b24d. This ISV reconciliation preserves them and PR #69's owner-specific consent store, Settings review, strict service/marketing scopes, immutable rejection/revocation and suppression. It does not include the dropped 30,000-contact performance increment, change the active allowance, or enable sending.

## Verified / blocked

- Owner consent/privacy/terms return signed-out HTTP 200. Signed-out review API returns 401. Existing records were not exported. Read-only Production audit aggregate found zero owner consent submissions/reviews; live persistence is NOT marked PASS. HTTPS proxy blocks the public POST test, and no connected authenticated browser is available.
- No authorized Twilio credential binding is present in the runner and no Twilio connector/browser session is available. No current Brand/Campaign/Service/number status for The Real Agent Jenn Consulting Inc is claimed. The reported November 24 Business Profile approval is not A2P approval. The existing sanitized inventory script is included, GET-only, with tests; it must run only in a secure authorized Twilio environment. No credentials requested in chat.
- Production read-only catalog confirms all ISV tables absent, and inbound_communications / communication_suppressions absent. Contacts, audit_logs, engagement_events, campaign recipients/runs and delivery-evidence tables exist. Actual customer data was not retrieved.
- The existing Registration Center remains owner-scoped and subscription/trial-checked behind its pilot flags. It saves business identity and consent/setup details, distinguishes provider review/readiness, never accepts user-entered approval as authoritative, and discloses that paid registration/number/carrier costs require a quote and approval. No subscriber needs to supply Twilio credentials. Initial operation is manually assisted by the authorized platform operator, not automatic paid provisioning.

## Exact SQL / order — approval required, nothing applied

1. Verify a current completed Production backup or recoverable PITR point, and rerun the catalog preflight: both prerequisite tables and every isv_* table must still be absent. STOP for changed definitions; do not rerun existing migrations wholesale.
2. Apply `00_inbound_prerequisites.sql`: the two missing service-only tables used by ISV ingestion/suppression. No legacy number ownership or historical consent is invented.
3. Apply `01_isv_sms_infrastructure.sql`, an exact copy of `supabase/migrations/20261113201305_isv_sms_infrastructure.sql`. See SHA256SUMS for both exact files. No global grants are restored; ISV RLS remains enabled, clients have no policies/grants, and RPC execution is service-role only.
4. Verify all objects, ownership constraints, RLS, grants and RPC operations using synthetic staging first. The isolated PostgreSQL/PGlite suite is also run with the exact prerequisite SQL and verifies transactional rollback, client denial, owner boundaries, STOP, replay and rotation CAS.

No Production SQL was executed. The original older inbound migration is not rerun; only the exact minimum dependency SQL is proposed. Do not apply to a staging database where these objects already exist without a reviewed forward diff.

## Configuration / rollback

Keep MANAGED_SMS_PILOT_ENABLED=false and ALLOW_LIVE_OUTBOUND=false. Keep setup and registration flags off until the schema/access prerequisites are independently verified. Provision a new staging-only TWILIO_ISV_TOKEN_KEYRING and matching TWILIO_ISV_TOKEN_ACTIVE_KEY_ID via private Secret binding; Production uses a separate key. No generated or existing key values belong in chat/logs/artifacts. APP_BASE_URL must match the actual protected deployment for signatures. Do not replace existing provider credentials.

Code may be evaluated for an inactive-infrastructure release only after exact-head CI, repository approvals, effective flag verification and backward-compatibility checks. Missing Production SQL is a hard activation blocker. Authenticated staging, signed provider callbacks and carrier acceptance remain separate and are not replaced by mocks. No merge/deployment is performed by this packet.

Rollback: pause managed sending and provisioning; retain inbound STOP processing once a legitimate sender is activated. Restore the prior verified code deployment if needed, retain the new tables, consent/suppression history and decryption keys. Never drop populated tables, clear opt-outs, restore unsafe grants or retry an uncertain provider submission automatically. If the second SQL transaction fails, its changes roll back; the empty prerequisite tables may remain safely restricted. Prefer a reviewed forward fix.

## Smallest owner actions

Owner consent: open the live public form, save a controlled preference submission (both boxes may remain unchecked), and confirm it appears in Settings → SMS consent. Return only the receipt ID/status. Do not approve synthetic/fabricated evidence. A real approval requires actual written/recorded evidence and the correct service/marketing scope.

Jenn pilot, first Console step only: select the account/subaccount containing THE REAL AGENT JENN CONSULTING INC, open Trust Hub → Customer Profiles, open the approved business profile, and return its BU SID, displayed status and account SID (no credentials/tax IDs). Next verify that exact profile's Brand and campaign instead of creating duplicates. Also identify the verified MyARI owner/workspace namespace before installing any customer mapping. No other subscriber may use these resources. Preserve +17602497947 and all existing resources.

Only after those records are reconciled: confirm approved Brand/Campaign, assigned service/number, actual sender-specific public business/consent/policy URLs, consent evidence, STOP/HELP and one explicitly approved recipient delivery test. Obtain fee approval before any paid registration/number purchase. No shared Kikzeny registration is used for Jenn or another independent subscriber.
