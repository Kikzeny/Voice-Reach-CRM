# Recurring opt-in confirmation — isolated prototype, NOT live

Current consolidated implementation: [CONSOLIDATED-OWNER-SMS.md](CONSOLIDATED-OWNER-SMS.md). PR87 now includes the service simulation and related PR86 signed-STOP correction. This file retains the earlier prototype rationale.

## Policy evidence and limit

Owner supplied https://help.twilio.com/articles/11847054539547 and reports that recurring web opt-ins require immediate confirmation. Direct retrieval failed CONNECT403 under this environment's published network policy. The article has NOT been independently read. Relevant text was requested asynchronously. No statement that Twilio permits confirmation before MyARI manual review, or accepts this exact alternative timing, is established by this work. Do not claim a policy exception or register an unimplemented confirmation flow.

## Conservative candidate workflow

Keep independent optional service/marketing preferences. A web submission alone triggers NO SMS. Retain the existing documented evidence review. After review, invite the same consumer to complete a final double opt-in by originating JOIN <their existing receipt UUID> from the claimed phone to the verified sender. The invitation must be presented truthfully; no automatic email/SMS invitation is implemented. Only a signature-validated inbound event with matching account, receiver, sender phone and receipt can prove control in this protocol. No OTP is sent to an arbitrary typed number. Receipt UUID uses existing cryptographic random receipt generation; existing submission and review records are reused, not promoted or overwritten.

The proposed immediate-confirmation boundary is the FINAL recipient-originated opt-in, after review and phone control checks. This candidate still requires verification against Twilio's actual article/support. It must not be used to retroactively describe a web checkbox opt-in as compliant while silently delaying its required confirmation. Current public page/registration flow remains unchanged until supported wording and integration are approved.

Quiet hours, suppression, missing provider approval or subscription/usage restrictions prevent completion; no silent queue for an eventual late confirmation. Actual Production enrollment completion and confirmation delivery must be connected atomically to existing authorized dispatch/receipt handling before any live release. No such live adapter/gate or enrollment mutation was added in this simulation increment. Do not mistake the prototype for a complete registration-ready live workflow.

## What the code actually does

lib/messaging/owner-sms/confirmation-staging.ts is an INTERNAL simulation entry point, with no public route and no fetch/Twilio send adapter. It runs only with VERCEL_ENV=preview, staging Supabase host jojgdfpmaxvbhobjrsbm.supabase.co, OWNER_SMS_CONFIRMATION_MODE=synthetic and ALLOW_LIVE_OUTBOUND=false; otherwise it fails before reads/writes. Existing server-scoped receipt/review reader, owner sender assignment, encrypted-credential resolver, signature validator, contact ownership, both suppression stores, shared hold, usage checks, workspace quiet hours and audit storage are reused.

It requires exact JOIN/receipt matching, fresh manual review (within24 hours), current disclosure/version/source, selected/reviewed scope agreement, same phone, eligible owned contact, verified sender/business and provider evidence. START/STOP/HELP cannot masquerade as a JOIN confirmation. It generates only a fixed scope-specific confirmation body; caller-supplied copy is impossible. It creates no consent, enrollment, activation, suppression release or general service-message authorization. The existing marketing-only general sending policy is unchanged; service-only confirmation simulation never unlocks marketing.

Existing audit_logs primary-key uniqueness reserves once per receipt and once per owner/sender/phone/UTC day. Unknown/rejected synthetic outcomes remain reserved and cannot auto-retry. New web receipts cannot bypass that daily reservation. No full contact scan, new database, paid verification service, new encryption key or external API call is introduced. Claims/outcomes are explicitly marked synthetic and sendingAuthorized=false/enrollmentActivated=false. Do not count them as real provider delivery.

## Exact proposed confirmation wording

SERVICE ONLY:
KIKZENY CARTAGENA LLC: You are subscribed to requested real estate service messages. Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for help.

MARKETING ONLY:
KIKZENY CARTAGENA LLC: You are subscribed to real estate marketing messages. Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for help.

BOTH:
KIKZENY CARTAGENA LLC: You are subscribed to requested real estate service messages and real estate marketing messages. Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for help.

No sample is currently transmitted. Wording may span multiple SMS segments; do not assume one-segment pricing. No fee was incurred or additional paid service installed.

## Proposed updated registration message flow — DO NOT SUBMIT AS CURRENTLY IMPLEMENTED

Visitors to KikRealty.com follow its SMS Communication Preferences link to https://www.myari.io/sms-consent/kikrealty. Service and marketing choices are optional, separate and initially unchecked. Disclosures identify KIKZENY CARTAGENA LLC, state message frequency varies and message/data rates may apply, provide STOP/HELP instructions, state consent is not a condition of purchase and link the public privacy policy and SMS terms. MyARI records the preferences, disclosure version/source, receipt and timestamp. No message is sent merely because a number is entered.

The business reviews supporting consent evidence. The consumer then completes a final double opt-in by sending JOIN followed by their receipt identifier from the same phone to the verified business sender. The system verifies the signed inbound event, sender/account/phone binding, reviewed scope, opt-out status and eligibility. When this final opt-in can be completed, a scope-specific confirmation immediately identifies the sender and subscribed category, frequency/rates and STOP/HELP instructions. A blocked or incomplete request does not activate enrollment. A confirmation does not add marketing permission or clear prior opt-outs. General unclassified SMS remains subject to reviewed marketing-consent requirements. No unrelated business sends under this registration.

Privacy: https://www.myari.io/sms-consent/kikrealty/privacy
Terms: https://www.myari.io/sms-consent/kikrealty/terms

This paragraph is proposed future behavior. The current Production page does not issue this final invitation or send a confirmation. Only after policy verification, approved integration, carrier approval and separate sending authorization can it be represented as operational. Earlier registration text stating no automatic confirmation must not be silently replaced with an untrue implemented-flow claim.

## Test evidence

42 actual-module synthetic checks passed, with real existing consent submission/review code and signature algorithm. Cases include scope combinations, unreviewed/wrong-phone/wrong-sender/invalid-signature/foreign-owner refusal, DNC, both suppressions, shared hold, quiet hours, quotas, review expiry, carrier rejection, Production-mode/live-enabled refusal, same receipt replay, concurrent identical requests, daily limit across receipts, rejected/unknown outcomes and no automatic retry. Existing34 owner consent and27 manager checks passed. TypeScript passed; lint has no errors (existing warnings only).

Actual hosted staging SQL rollback test verified existing audit reservation insertion, duplicate receipt/day primary-key rejection, synthetic outcome readback and owner-filter separation. All fixture rows rolled back. This validates the storage primitive, NOT an authenticated end-to-end HTTP/phone proof or actual deployed protocol. No provider call, real consent record change or real credential installation occurred. Actual live verification is expressly outside scope.

## Configuration, migration and release boundary

No migration required or applied for this prototype; existing audit storage is reused. No staging/Production environment variables were changed. A reviewed staging deployment could set OWNER_SMS_CONFIRMATION_MODE=synthetic while retaining ALLOW_LIVE_OUTBOUND=false and all managed SMS flags off. Automatic feature-branch deployments are disabled. There is no supported live mode in this code.

Before a real implementation: verify official guidance and accepted final-opt-in semantics; choose exact user journey; integrate proof and enrollment state with the existing sender-scoped dispatch/idempotency/suppression locks; add a confirmation-completion gate before first recurring message; reconcile service-only confirmation capability without loosening marketing authorization; obtain any precise migration/config approvals. Do not improvise a public pre-review send exception or bypass the existing adapter's marketing gate. PR86's signed-STOP correction remains separate and can be reviewed independently; PR84 is untouched. Production, Twilio, billing and subscriber settings remain unchanged.
