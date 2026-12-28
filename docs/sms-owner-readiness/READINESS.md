# Targeted owner SMS consent and routing readiness

## Immediate scope decision

Retain reviewed sender-specific MARKETING consent for the initial KIKZENY CARTAGENA LLC pilot. Do not add a service-message classification or client-controlled scope switch in this correction. Actual ownerSmsConsentIssue and review tests show reviewed service-only evidence cannot authorize unclassified/manual/campaign SMS or promote itself to marketing. All existing DNC, consent, quiet-hour, suppression, tenant/provider/registration/quota and global sending gates remain. A service-only sender path would require server-resolved inquiry/transaction context and an approved bounded message workflow, rather than a caller-supplied label or keyword/body classifier. It is not needed to resubmit the carrier registration.

## Narrow code correction

Legacy SMS previously classified only Body. It now honors provider OptOutType=STOP after the existing signature/account checks, even when Body is localized or not an English STOP keyword. No START auto-resubscribe logic was added. Shared-number quarantine and hold logic remains before contact lookup, and signed STOP/START cannot release that hold or alter arbitrary subscriber contacts. No change to call handling, sender mapping, managed implementation, financial/campaign architecture, consent storage or subscriber settings.

## Audited routing and genuine gaps

POST /api/webhooks/twilio/sms chooses managed handler globally if MANAGED_SMS_PILOT_ENABLED or MANAGED_SMS_WEBHOOKS_ENABLED is true; otherwise legacy. This is not automatic per-number coexistence. Enabling it before all affected account/receiver mappings and credentials are ready can reject existing inbound traffic. Actual Twilio MG/PN URLs, use_inbound_webhook_on_number/TwiML App precedence and Advanced Opt-Out responses remain unverified through provider access. Do not claim Production end-to-end routing verified.

Legacy: validates signature/account, shared global TWILIO_FROM_NUMBER is quarantined with an immutable sender/recipient hold, dedicated mapping requires verified subscriber_phone_numbers and owner-only unique contact match. Dedicated ingestion calls ingest_inbound_communication. Actual read-only catalog inspection found that function ABSENT in BOTH staging and Production. Thus dedicated legacy inbound cannot be declared operational and returns retryable storage failure. Do not blindly reapply old 20261026020000 migration against existing hardened tables. If legacy dedicated routing is retained, prepare/review a function-only compatible correction separately. Otherwise use the existing managed handler only after approved routing/mapping migration that preserves affected legacy receivers. Do not enable a global switch to work around missing legacy storage.

Managed: validates unique payload fields, account+receiving-number active assignment, owner-bound decryption and Twilio signature before isv_receive_sms. STOP metadata/body becomes stop, HELP becomes help, START remains reply. Receipt RPC deduplicates, scopes to assignment owner/business, stores STOP in sender-specific and common suppressions, cancels reserved sends, and stops relevant scheduled outreach. No START consent creation, suppression deletion, DNC reset or shared-hold release exists. It returns empty TwiML, not automatic replies. Provider STOP/HELP/START behavior remains a separate configuration verification. Provider START can remove provider-level blocking; MyARI's existing suppressions and reviewed-permission gates must still block app sends.

Actual Twilio adapter has no shared-sender outbound fallback: SMS requires prepareSms with encrypted owner assignment and approved provider/consent evidence. Caller-supplied from cannot replace assignment; mismatch fails. Last-live authorization checks shared hold and common suppression. Managed send stays disabled unless explicitly authorized flags and prerequisites pass. No real provider calls or settings changes made here.

## Tests completed

Local actual-code synthetic suites:12 communications cases;34 owner consent checks;27 owner manager/revocation checks;57 ISV service/credential/webhook checks;17 disabled-route checks (zero database/provider operations);44 local PostgreSQL ISV checks in each normal/release-prerequisite mode. Additional crypto/readiness and GET-only inventory tests passed. TypeScript passed. Tests use synthetic credentials/providers only, not live carrier acceptance.

Hosted staging jojgdfpmaxvbhobjrsbm: synthetic rollback transaction exercised actual isv_receive_sms for STOP, duplicate replay and subsequent START; both suppressions stayed present, no consent rows created, cross-owner assignment rejected and disabled claim refused. All fixture rows rolled back. First two fixture attempts failed schema constraints (responsible_party and required encryption-envelope keys); no schema changes or real data were altered. Corrected fixture used existing allowed values and a deliberately invalid, non-credential envelope; no decryption/provider operation. This validates hosted SQL behavior, not signed browser/HTTP delivery or concurrent backend races.

No Production SQL or data/consent changes, Twilio settings/credentials, sending flags, billing, entitlement/contact-allowance changes or #84 changes. Production callback acceptance and live STOP/START remain unverified until separately authorized.

## A — Carrier resubmission

Use owner-verified published legal identity/links and truthful consent, samples, intended program scope and actual keyword/confirmation declarations. Preserve approved Brand/CM/MG/number. Do not claim service-only sending or automatic START reauthorization is operational. Review actual existing campaign fields and fee before explicit resubmission approval. This technical patch and missing legacy RPC need not delay carrier submission.

## B — Remain disabled until approval

All service-only sending, outbound pilot, provider/sender provisioning, managed webhook flags, callback edits, keyword auto-responses and live tests. Existing global outbound/email/voicemail configuration unchanged. Do not replace production restrictions based on synthetic PASS.

## C — Before owner-controlled live test

Review/merge/deploy the narrow signed-STOP code correction through normal CI/approval. Select verified inbound routing and either resolve the missing legacy ingestion dependency with separately reviewed SQL or approve safe use of existing mapped managed routing. Confirm actual account/QE/PN/MG associations, signature canonical URL, callbacks, provider STOP/HELP behavior and owner-only credential/sender/consent bindings. Verify preexisting shared holds remain enforced during transition. Obtain carrier approval, then explicit bounded live-test authorization with a consenting recipient. Marketing-only gate remains; no new service classification is necessary for that initial pilot. No code or test bypass can substitute for provider routing and carrier evidence.
