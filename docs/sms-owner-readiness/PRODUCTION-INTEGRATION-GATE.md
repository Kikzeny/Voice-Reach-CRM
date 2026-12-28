# PR #87 production integration gate — 10 December 2026

Historical phase report. Its proposed purpose-wrapper checksum is superseded by OWNER-TOLLFREE-APPROVAL-PACKAGE.md; use the current consolidated package for SQL dependencies.

**NO-GO for activation. This document does not declare PR #87 production-capable.**
PR #87 remains the single implementation; PR #86 stays closed. No Production deployment,
provider calls, credentials, flags, assignments, consent records or billing were changed.

## Implemented in this increment

- Extracted the existing fixed service renderer so staging and the actual delivery boundary
  share the same owned appointment, inquiry and confirmed-transaction checks.
- Added strict service context validation at `authorizeLiveOutbound` and again at `prepareSms`.
  Only fixed server-rendered content, the owner program, an owned contact and a deterministic
  context/version operation key qualify. Free text, promotional or unclassified traffic keeps
  the reviewed marketing gate. No scope is inferred from a client label.
- Reused the existing reviewed consent evidence; service permission is checked independently.
  Generic CRM consent, DNC, opt-out, common suppression, shared-number holds, subscription,
  quiet hours and existing provider/dispatch checks still apply.
- `OWNER_SMS_SERVICE_ENABLED` defaults off. Synthetic confirmation results never authorize
  this service path. A live result must match the current receipt/digest, scope, sender,
  account, campaign, Messaging Service, phone and disclosure version.
- Purpose must also match the sender assignment. The existing single-purpose assignment
  remains restrictive: this increment does NOT silently convert it into a mixed-scope sender.

## Database dependency, not applied

`proposed/owner_sms_purpose_claim.sql`
SHA-256: `77747a64517f32075ae17e3a6669d4d62b358fb5a375f3d9588f612ed93177b7`.

Adds one SECURITY INVOKER wrapper around the existing claim. The assignment row is locked
while checking purpose and delegating to the existing atomic claim. No table, permission
on existing objects, existing record, consent or suppression changes during installation.
New function is executable only by service_role. No PUBLIC/anon/authenticated execution.
Owner dispatch now requires this dependency; missing function fails closed. Other tenants
retain the existing RPC. This is proposed SQL, not a complete Production activation packet.

Hosted staging rehearsal created the function inside a transaction and rolled it back:
invalid classification and unmapped owner returned false; anon/authenticated EXECUTE false,
service_role EXECUTE true. Post-rollback function absent and all 11 SMS tables still RLS-enabled.
This is hosted database rehearsal, not signed-in browser or end-to-end transport acceptance.

## Policy decision required BEFORE finalizing the confirmation flow

The owner-supplied Twilio guidance requires immediate recurring opt-in confirmation,
including web opt-ins. Delayed manual review plus recipient JOIN has NOT been established
as an exception. Reading the official article from this runtime failed with network-policy
CONNECT 403. No alternative source or exception is asserted.

Exact question for Twilio Support #30658834:

> For our existing LOW_VOLUME campaign, a public page separately records optional service
> and marketing preferences. We require phone ownership verification and reviewed,
> sender-specific evidence before recurring traffic. Does Twilio permit us to collect a
> non-enrolling preference request, complete that verification/review, and then treat a
> recipient-originated, receipt-bound JOIN as the final opt-in with an immediate confirmation?
> If not, what supported verification-before-web-opt-in workflow and confirmation timing
> are required? May a strictly bounded confirmation acknowledge selected scopes while
> review remains pending, without activating either scope? Please distinguish the required
> subscription confirmation from phone-verification and preference-receipt messages.

Until answered or supported by authoritative guidance, do not label a web submission as
an active subscription, claim immediate web confirmation, or enable a pending-review SMS.
Do not send verification/confirmation to arbitrary web-entered third-party numbers.

## Confirmation wording — candidate only, NOT enabled

KIKZENY CARTAGENA LLC: You are subscribed to [requested real estate service messages / real
estate marketing messages / both selected and reviewed categories]. Message frequency varies.
Message and data rates may apply. Reply STOP to opt out or HELP for help.

The rendered wording already exists in the synthetic flow. “You are subscribed” is truthful
only after the supported final opt-in and successful confirmation submission are implemented.
No recurring scope is promoted by a confirmation, JOIN, START or provider acceptance alone.

## Registration truthfulness today

Can state: the public MyARI page records separate optional service and marketing preference
requests; evidence is stored for review; no MyARI SMS is triggered by submitting this page.
Cannot state: immediate confirmation is operational, recurring enrollment is completed,
service-only production delivery works, or callback/HELP provider behavior is live-verified.
Do not replace restored campaign fields or resubmit automatically.

## Remaining code and activation gates

1. Resolve the timing question above; connect the public page and signed proof event to that
   supported flow, retaining separate selected/reviewed scopes and monotonic revocation.
2. Implement the bounded real confirmation transport using the existing encrypted ISV
   credentials, Twilio adapter and durable receipt/dispatch records; default-off confirmation
   flag; receipt + phone/sender rate limits; unknown outcomes remain reserved, never retried
   automatically. This transport is NOT implemented by the current increment.
3. Prove full synthetic end-to-end confirmation, callback outcome, retry and STOP races;
   prove a service-only contact can use the service path without marketing authorization.
   Current tests deliberately provide synthetic fixture evidence, not live proof.
4. Resolve legacy `ingest_inbound_communication` RPC absence if legacy mode is retained.
   The existing route switches managed/legacy globally; verify all affected numbers before
   any webhook flag change. Signed STOP ingestion stays independent of sending; START must
   not clear common/ISV suppression or shared holds. HELP auto-response remains an unverified
   provider configuration dependency; current managed handler emits empty TwiML.
5. Complete final-head CI, hosted integration acceptance, exact additive migration review,
   backup/recovery preflight and explicit Production/deployment approval. Carrier approval,
   external profile correction and verified actual provider callback mappings are separate.

## Safe deployment and rollback (not authorized or executed)

- Keep all managed SMS flags false and new service/confirmation flags absent or false.
  Preserve the current global ALLOW_LIVE_OUTBOUND value for existing email/voicemail.
- Before any approved code deployment, install the approved purpose wrapper and verify
  restricted execution, purpose mismatch denial, duplicate claims and STOP behavior.
- Deploy only a completed/reviewed PR #87 head. Do not install credentials or map senders
  as an incidental deployment task. Never copy Production credentials into staging.
- Rollback: disable owner service/confirmation flags; retain all consent, suppression,
  dispatch and audit records. Revert code only to an approved safe head. Leave the additive
  wrapper installed; do not restore older unsafe consent permissions or delete evidence.
- No current activation authorization: no live tests, sending, Twilio changes or resubmission.
