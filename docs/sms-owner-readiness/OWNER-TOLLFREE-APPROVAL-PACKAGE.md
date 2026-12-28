# Internal $100 budgets and disabled owner SMS release — consolidated approval package

11 December 2026. Supersedes the prior $50 proposals. Both independent $100 monthly operating
budgets are approved in principle; no Production SQL/deployment/entitlement mutation or provider
activation is performed or inferred. This is not a Stripe subscription or an invoice to either user.

## Exact internal identities and policy

- Personal founder: `user_3K3RSKGuUrGj35waMWovWke7S9K`.
- Separate hello tenant: `user_3LbCsPoH76YvWJhXwzhHPzltnoR`.
- Permanent complimentary premium and highest existing Pro AI product access; no trial expiry or
  subscription requirement. No email/domain matching, inherited staff role or cross-tenant data access.
- Per account, per UTC day: 10,000 SMS segments, email recipients, voicemail drops and chargeable AI
  provider interactions. A multi-call AI turn funds each paid request; CRM-only operations are not charged.
- No monthly numerical quotas. Separate $100 variable-provider ceilings, $200 combined at current
  settings, no pool, no automatic overages. Numerical maxima are not promises that $100 buys them.
- In-app75/90% warnings ($75/$90), daily warnings, used/held/opening/remaining visibility. Visible usage
  page refreshes every15seconds. Amounts are conservative authorized ceiling allocations, NOT fabricated
  provider invoice totals; actual invoice verification/reconciliation is still required.
- Founder-only runtime editor changes either exact policy with expected-version checks and append-only
  history. hello cannot adjust policies. Every edit invalidates rate/spending approval. No deployment
  needed to adjust allowances; no rate install, Stripe mutation or provider activation through this editor.
- Existing ordinary subscriber rules, all stored billing/usage history and contact limits are unchanged.

Contract: [founder-policy.PROPOSED.json](founder-policy.PROPOSED.json), SHA-256
`c73b04e334a2f23e0258b5894edd3444f1e557fc97bd3e275075e649d8e057db`.

## Actual execution boundary and cost accounting

`lib/billing/internal/execution.ts` reserves BEFORE the actual HTTP submission. SQL serializes the
shared monthly budget per owner and checks money before daily quantity. Pending and unknown outcomes
consume capacity. Operation keys/fingerprints prevent replay; timeouts and5xx poison automatic retries.
All provider responses conservatively retain the full verified maximum allocation, including rejected
requests. No automatic refunds based on an HTTP error or absent delivery callback. Unknown holds carry
across months; audit history cannot be updated/deleted. A failed accounting completion blocks repeat work.

Reviewed code covers Twilio SMS, Resend single-recipient email, Slybroadcast single-drop voicemail,
Anthropic/OpenAI text-model requests, Dashboard briefing, bounded WAV transcription and bounded TTS.
Input contracts enforce exact endpoints, one recipient/drop, actual SMS segmentation/no MMS,
64KiB JSON/4096 output-token maxima and explicit provider/model identities; hosted paid AI tools are
rejected. WAV transcription requires verified duration<=600s; TTS<=5000 characters. Unknown model,
price, payload, legacy exposure or quote validity means no provider call. Voice cloning remains blocked
for internal accounts pending verification of its setup/recurring fee terms; existing recordings survive.

Each supported cost contract needs actual account-specific, all-variable-fee ceiling evidence in USD,
reference, expiry, scope allowlist and reviewed historical opening allocation. No synthetic rates are
installed as real rates. The private writer/API cannot accept client-supplied approval/rate fields.
Daily/monthly buckets reset automatically after an explicitly verified continuous accounting cutover;
legacy unknown exposure and unresolved reservations remain held. Without that attestation, stale
opening evidence fails closed instead of pretending that all prior costs are zero.

`INTERNAL_ACCOUNT_PAID_EXECUTION_ENABLED` defaults false. Even if true, unapproved pricing/baselines
still deny execution. Existing provider, outbound, consent, DNC, quiet-hour, sender, STOP and tenant
checks remain required. No flag alone authorizes charges or SMS. Old internal trial/monthly AI limits
are replaced by the exact-owner budget boundary; ordinary subscriber guards remain unchanged.

## Staging evidence and exact SQL

Staging project `jojgdfpmaxvbhobjrsbm` is separate from Production `qlochlyyimulyzzrzyac`.
- Base staging migration `20261210215325_internal_account_entitlements_staging` installed previously.
- Supplemental staging migration `20261211135945_internal_provider_boundary_staging` installed today.
- Actual hosted service-role scoped-price/$100/independent-owner/cutoff/duplicate/unknown-hold checks PASS.
  Synthetic grants, rate evidence and usage were rolled back; zero internal test rows remain.
- Boundary function is SECURITY INVOKER; anon/authenticated cannot execute; service_role can.
- Local tests:45 database assertions,24 API/authorization assertions,15 actual HTTP-boundary assertions,
  all external HTTP mocked. Full suite/typecheck/lint/security and exact final-head CI recorded in receipt.
  Real PostgreSQL multi-backend CI covers scoped boundary reservations and policy CAS.
- Synthetic API authentication and hosted SQL tests are NOT signed-in Clerk browser acceptance.

Exact files (no Production execution authorized):
1. [internal_account_entitlements.sql](proposed/internal_account_entitlements.sql)
   SHA `15a4a82d7a5f22870e53e16dddba61e3dc31d60ae9649a2c20335a471daf7b16`.
   Existing audit infrastructure only; four RPCs, index and narrow history guard. No seed grants.
2. [internal_provider_boundary.sql](proposed/internal_provider_boundary.sql)
   SHA `0d801c5c7b0f780229962b92cb2b589c09dae371d917f2f523b7109b1bccd9c8`.
   Depends on1. Replaces only the new internal status/reserve functions for rollover/held exposure;
   adds scoped price-bound reservation RPC. No new table, existing records or general privilege changes.
3. [internal_account_grants.PRODUCTION-APPROVAL-ONLY.sql](proposed/internal_account_grants.PRODUCTION-APPROVAL-ONLY.sql)
   SHA `fd5910ea17a9d9362aa3ac0d2117fdd195b258e2789474427cf8057d5d2da02d`.
   Depends on1/2. Two exact-ID policy events, daily10000,$100each,no expiry/monthly numerical quota,
   spendingApproved=false. Atomic expected-version0; abort rather than overwrite existing grants.

## Independent release scopes — no carrier dependency for free product access

A. Permanent product access: approve the exact internal SQL1/2/3 and reviewed code after recovery,
repository and acceptance gates. Set `INTERNAL_ACCOUNT_ACCESS_ENABLED=true`; keep
`INTERNAL_ACCOUNT_PAID_EXECUTION_ENABLED=false` and `INTERNAL_ACCOUNT_SYNTHETIC_ENABLED=false`.
Core product access is permanent; paid AI/communications require later verified funding/activation.
No Twilio approval is required to approve/deploy these free access semantics.

B. Disabled owner SMS compatibility remains in the same authoritative PR87 and can be released
without enabling SMS. Its existing code/schema dependencies must be retained for a combined PR87
release; run these exact additive files before combined code if absent:
- [owner_tollfree_compatibility.sql](proposed/owner_tollfree_compatibility.sql)
  `a0385d14906d7853ef6352d7541656cc89fb49352868f8b30c981fbc8e88dd05`.
- [owner_sms_purpose_claim.sql](proposed/owner_sms_purpose_claim.sql)
  `9844f39f4780b2f54a175b05a50c2709f6f5c20e2ca76733c5594d89aef8aab2`.
No carrier approval, sender assignment, credential installation or Twilio resource change is part of
this disabled schema release. Do not rerun the four original already-applied SMS migrations.
No blind database push. Reconcile checksums/current schema and stop on any partial install.

For combined PR87: HH compatibility -> purpose claim -> internal base -> boundary -> approved grants
-> exact reviewed code -> access flag only. Required repository protections still apply. No PR86 reopen.
Current Production/main remains `ac3a386f7ead319c7ac6953810e4d75c15a4daad` including Campaign Studio;
its unrelated features are preserved. Production deployment remains `dpl_3RhEBic4PMBkYpKWCyfQrAndzWNA`.

Production disabled settings (checked metadata; new keys absent/defaultfalse):
```
INTERNAL_ACCOUNT_PAID_EXECUTION_ENABLED=false
INTERNAL_ACCOUNT_SYNTHETIC_ENABLED=false
OWNER_TOLLFREE_RECOVERY_ENABLED=false
OWNER_SMS_SERVICE_ENABLED=false
MANAGED_MESSAGING_SETUP_ENABLED=false
MANAGED_SMS_REGISTRATION_ENABLED=false
MANAGED_SMS_PILOT_ENABLED=false
MANAGED_SMS_WEBHOOKS_ENABLED=false
```
Preserve ALLOW_LIVE_OUTBOUND exactly, and existing unrelated email/voicemail/provider configuration.
No costs, grants, rates or synthetic records are copied from staging to Production.

## Remaining verifications requiring actual external evidence

1. Backup/recovery: current successful Supabase Production backup timestamp/status, retention and
   actual recovery method/window, from Database > Backups in the already authenticated browser.
   Do not press Restore. Earlier December9 evidence is not current recovery verification. Capture a
   pre-change schema/ACL baseline before approved migration. Rehearse schema transactions on isolated
   staging; an actual provider restore has NOT been tested or claimed by this work.
2. Stripe: current LIVE account identity, exact customer mapping and ALL CRM/AI subscriptions for
   both IDs (status/product/price/quantity/trial and period/cancellation dates), latest/next invoice
   status/amount and duplicate active subscriptions. Personal known mapping `cus_VU0xjnvCvvXos6`;
   verify metadata.ownerId. Search hello separately, verify its exact ownerId; no domain inheritance.
   No card, bank, tax data or credentials required. Current app canceled/trial records are not proof
   of current Stripe status. An internal grant does not silently cancel any existing Stripe charge.
3. Actual account-specific rates/remaining provider credits, all variable fees and opening allocations
   for Twilio, Resend, Slybroadcast and AI models. Public list prices are not verified account pricing.
   Before any paid enablement, record the exact approved scoped cost ceilings and review cutover
   coverage. Current provider invoice totals are not available from this environment.
4. Signed-in hosted acceptance of the TWO immutable identities. No email/Dev-ID substitution or
   impersonation. No interactive browser/control tool is offered in this chat, and no secure Stripe
   execution context is available. Use existing owner sessions; no credentials in chat. Validate
   permanent access, no checkout/trial prompts, separate policies, counters/warnings and inability for
   hello to adjust grants. Any staged test must remain isolated and zero-provider-call.
5. Separate explicit Production SQL/deployment/grant authorization. The $100 policy is already
   approved in principle; no repeat budget decision is needed. Actual paid/provider activation and
   any existing Stripe billing change require separate exact authorization.

These are external evidence/execution gates, not requests for another design/development project.

## Toll-free and carrier scope retained independently

Accepted evidence:833+18339977884,HH778d7e5e2b869c6212035c6ac543808c Approved Customer Care.
Actual AC/PN/current legal-use-case match and effective PN/MG inbound/delivery/STOP/HELP/START evidence
remain required before binding. Never use HH as BN/QE approval or borrow760 approval.
760 campaign CMcb29f926cf89ed9bf83f2c95df4a3cdd stays in review, untouched.
Recurring opt-in confirmation timing/ownership/review policy and real confirmation transport remain
separate SMS blockers; delayed JOIN is not assumed to meet immediate-confirmation requirements.
No resubmission, purchases, sender/callback changes or live tests are authorized.

## Recovery and owner-controlled acceptance

Rollback access: turn off new access/paid/synthetic flags, retain additive schema and immutable
history, restore only approved main-compatible code. Revoke a grant through an audited expected-
version disabled event if separately authorized; never delete/reset usage or restore insecure consent
permissions. Keep all six SMS flagsfalse. Preserve global outbound and existing unrelated delivery.

Later owner SMS test requires exact approved recipient/body/cost, verified Customer Care scope,
reviewed sender-specific service consent plus real owned context, carrier/provider readiness,
signed inbound/delivery callbacks, STOP/shared-number checks and separate live authorization.
No marketing, automatic campaign resumption or blind retry. Verify delivery/reply/owner-only visibility.

hello preservation: no Production mutations. Last read-only baseline10448contacts,8campaigns,
11sequence steps,6enrollments,6runs,1draft/1version;30000enabled override. All remain outside
mutation scope except the separately proposed exact internal grant events. Existing records, raw
Stripe state, usage, consent/suppression and audit history are preserved, not migrated to new systems.
