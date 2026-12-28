# Verified 833 Customer Care — release approval package

11 December 2026. Work's AC/PN/HH/business/US1/None-MG/POST-demo findings are accepted as owner-observed
verified facts. They were not re-investigated or relabeled as API evidence. The current branch has
existing Customer Care outbound functionality; this increment completes its evidence workflow and
corrects its None-MG incompatibility. No merge, Production SQL, provider setting or send is authorized.

## Exact proposed routing (not applied)

Incoming Phone Numbers -> +1 833 997 7884 -> Messaging configuration:
- Resource PN38f7779bb9d566b26a53380074699028 under <approved owner AC from private release packet>, US1.
- Incoming message webhook: **POST https://www.myari.io/api/webhooks/twilio/customer-care**.
- Messaging Service remains None. Do not add the number to MYARI Production or the760 sender pool.
- Incoming backup remains blank; do not point it at another tenant or an untested fallback.
- Delivery: **POST https://www.myari.io/api/webhooks/twilio/customer-care/delivery** assigned by the
  existing Customer Care sender on EACH Messages API request's `StatusCallback` parameter.
  There is no MG delivery-default to configure. Do NOT put this SMS URL in the phone number's
  voice `StatusCallback`, and do not change voice settings or760 Messaging Service callbacks.
- Outbound request uses From=+18339977884, no MessagingServiceSid, no MMS, only server-rendered service
  templates with owned appointment/inquiry/transaction context and explicit five-minute review token.

Do not redirect live inbound traffic until the exact endpoints are deployed on www.myari.io,
canonical HTTPS base is correct, owner/account credential mapping exists, flags are approved and
signed isolated callback tests pass. Check unsigned POST rejects403 (no auth redirect/no mutation)
when receive-only is configured. Disabled endpoints intentionally return503; that is NOT routing readiness.
No synthetic event is to be inserted in Production without its own authorized acceptance scope.

## Completed integration and consent workflow

- Owner, 833, AC, PN, HH and no-MG routing are pinned. Wrong account/number/PN/MG fails closed.
- The existing three server service templates, HMAC review, provider submission, dispatch records,
  budget reservation, unread conversation and delivery history are retained. No marketing/campaign path.
- Contact Detail -> Customer Care SMS -> Consent evidence records documented web/CRM checkbox,
  verbal or written opt-in references and actual capture time. Optional service checkbox starts off.
  It never grants marketing or sends a confirmation. Public service/marketing preferences are unchanged.
- Evidence initially remains unverified. The pinned owner separately reviews the number-specific permission
  and applicable confirmation proof and records an evidence reference/attestation.
  Only then does the existing service-consent ledger receive a sender/HH/contact/phone-bound grant.
  Human review is not represented as automated verification of an arbitrary document reference.
- Reject/revoke append history and suppress SMS. Old evidence cannot undo withdrawal/STOP. Approval
  cannot clear DNC, suppression or shared-number holds. Evidence/decisions reject UPDATE/DELETE.
- Actual reviewed opt-in/confirmation evidence is still required before any live test. If a new
  opt-in confirmation is required rather than documented existing proof, its workflow, timing and
  additional message cost must be settled/approved first; no delayed JOIN or fabricated proof assumed.
- STOP is atomically processed with existing ingestion/suppression locks, canceling eligible future
  work. START remains a reply and cannot release reviewed permission, DNC or shared-number holds.
- HELP is recorded for owner attention. App responses are empty TwiML: no app-generated automatic SMS.
  Provider STOP/HELP/START acknowledgment behavior with no MG remains UNVERIFIED. If the provider
  does not supply the registered HELP behavior, a separately approved response is required before live use.

## Schema and owner binding — exact order, approval only

1. `00_tollfree_compatibility.sql`: same shared compatibility proposal already prepared in PR87.
   Apply only if absent after schema/history/checksum reconciliation. Do not run competing copies.
2. `833-schema.proposed.sql`: existing PR90 tables/read tracking/spending RPC plus owner-only Console
   evidence support, None-MG policy, reviewed service evidence/revocation and narrowly scoped test funding.
   A2P still requires API evidence and BN/QE/MG. No other subscriber can inherit Console approval.
3. `02-business.approval.sql`: local verified legal business, no external registration/billing operation.
4. Private credential installation using EXISTING `installCredential(owner,accountSid,authToken)`:
   verify the existing authorized server token belongs to AC29...; never paste it into chat or copy it
   to staging. Install owner/account-bound encrypted envelope through the existing operator path.
   Reuse existing token; no Twilio credential creation/rotation is proposed. New application encryption
   keyring/review signing secret installation needs explicit approval, stored only in secure server config.
5. `03-assignment.approval.sql`: owner-specific active mapping, messaging_enabled=false, source Console
   review, null BN/QE/MG. It refuses a preexisting active sender and stale day-level evidence.
   The day-level anchor is conservative; if approval occurs later, refresh only necessary status/freshness
   evidence and provide a re-checksummed binding before execution. No owner-supplied facts are repeated now.
6. Deploy reviewed PR90 with all sending disabled. After positive endpoint/security acceptance, obtain
   explicit receive-only routing approval before changing the PN webhook. Keep unrelated managed flagsfalse.

Current read-only Production: no owner business, sender assignment or encrypted AC mapping. Global
TWILIO_ACCOUNT_SID/AuthToken exist but were not decrypted; correctness for this AC is not asserted.
TWILIO_ISV_TOKEN_KEYRING, TWILIO_ISV_TOKEN_ACTIVE_KEY_ID, dedicated Customer Care controls and review
secret are absent in current metadata. No credentials, app keys or rows were installed by this work.
Existing original SMS tables must not be recreated; partial schema installs stop execution.
Fresh recoverable backup/recovery and repository gates remain required before any approved migration.

## Exact configuration proposal

```
APP_BASE_URL=https://www.myari.io
CUSTOMER_CARE_833_ACCOUNT_SID=<approved owner AC from private release packet>
CUSTOMER_CARE_833_WEBHOOKS_ENABLED=false
CUSTOMER_CARE_833_SEND_ENABLED=false
CUSTOMER_CARE_833_REVIEW_SECRET=<secure generated application HMAC secret, never in chat>
TWILIO_ISV_TOKEN_KEYRING=<secure existing-format AES-256 keyring; no plaintext provider token>
TWILIO_ISV_TOKEN_ACTIVE_KEY_ID=<approved app key ID>
```
Preserve ALLOW_LIVE_OUTBOUND and all unrelated email/voicemail flags. Do not globally enable it to
work around a disabled gate. Four general managed SMS flags remainfalse. Dedicated receive-only
activation is a separate approved change to WEBHOOKS_ENABLED=true; SEND staysfalse and assignment
messaging_enabled staysfalse. Its credential and signature validation do not depend on general pilot flags.

## Spending policy / candidate bounded acceptance

$0.0472 (~$0.05) is an UNAPPROVED public-rate estimate, not installed pricing or a spending ceiling.
The actual fixed appointment template renders160 GSM-7 characters/one segment with the current legal
name and UTC ISO timestamp. Confirm the final real body/context/version before approval. Never shorten
or change a template silently just to fit a cost assumption. An inbound reply can have different encoding.

The existing outbound policy is not another$100 allowance and does not cap carrier-charged unsolicited
inbound traffic. The candidate test must fit the personal account's remaining approved$100 variable
budget, including other providers, pending/unknown exposure and opening charges. No usage reset.
A test-only policy binds contact + operation + reviewed payload hash, short expiry and a single-use
operation. `test_total_micros` reserves the FULL approved test bundle before the first outbound,
covering the confirmed outbound/reply/STOP/provider-ack fees. Failed/unknown attempts retain it.
It must be at least the outbound segment ceiling and below the separately approved remaining limit.
No activation SQL with invented cost/recipient/hash is supplied. Obtain those actual values first.
Unexpected unsolicited incoming traffic is outside app dispatch control; verify existing provider
balance/auto-recharge/limit behavior and agree the emergency response, without changing billing here.

Use Settings → Messaging → Try SMS without sending for routine testing. It runs locally and
requires no provider, recipient, appointment, inquiry or transaction. Never create a placeholder record.
For a separately authorized live test, use one registered message with matching consent and
a bounded spending policy. Record the provider SID and distinguish submitted from carrier-delivered. Verify
signed receipt, owner-only conversation, metrics, durable STOP and read-only blocked eligibility.
Do NOT send again after STOP, auto-resume campaigns, retry an uncertain submission or add HELP/START
live messages to this test without another explicit scope/cost approval. Synthetic tests are not live acceptance.

## Only missing Work/owner evidence (do not repeat verified resources)

- Account-specific outbound/inbound/all-carrier rates, currency, current balance and opening spend
  (including pending/uncertain events and other owner-provider usage); existing auto-recharge/limit terms.
- Designated controlled recipient, applicable destination pricing and the exact in-scope message.
  Do not run a paid Lookup request just to identify the carrier. Use owner information or existing logs.
- Actual no-MG STOP/HELP/START response behavior/text, number of acknowledgments and which are billable.
  Exact submitted confirmation text and actual recipient consent and confirmation evidence.
- Effective historical SMS delivery callback if exposed in existing 833 Message Details/Request Inspector.
  This is not the phone number's voice StatusCallback. If the original field is unavailable, report that;
  future Customer Care callbacks are explicit per-message and do not alter existing760/voice routing.
- Fresh backup/recovery evidence and owner approvals for exact schema/code, secure binding/config,
  then receive-only PN routing, then the fully costed one-recipient live test. No repeat Brand/HH audit.

## Rollback / emergency controls

Disable CUSTOMER_CARE_833_SEND_ENABLED first and set exact owner assignment messaging_enabled=false.
Keep the verified receive-only webhook working so STOP/replies continue to be recorded. Never remove
consent/suppression/audit history or reset spending. Roll back only to a compatible known-good dedicated
handler/code deployment. Do not blindly restore the demo webhook: it may auto-reply and incur charges.
The old URL/method/blank backup are recorded only as the historical prior configuration, not approved
safe rollback. Any provider routing rollback needs its exact target/behavior approved separately.
If routing is unsafe, pause sending, quarantine/reconcile events and provider opt-outs before reactivation.
Retain schema and restrictive grants; do not restore consent-history vulnerabilities. No live send on rollback.

760 CMcb29f926cf89ed9bf83f2c95df4a3cdd / MYARI Production / support30658834 remain untouched.
Existing one-active-sender-per-owner constraint is retained; future760 application activation requires
routing reconciliation rather than silently replacing833. PR87's internal entitlement release stays independent.

**Recommendation: NO-GO for live sending or routing now.** The provider approval is accepted; missing
technical deployment/binding, real consent/acknowledgment/cost evidence and explicit owner approvals
are the remaining gates. No new brand, campaign, number, provider service or billing change is needed.

MyARI does not require carrier-account screenshots, phone bills or uploads for any subscriber, consent review or internal test. Use sender-specific permission tied to the number and applicable confirmation history. If a provider independently requires verification, use its least intrusive accepted process. Never use the local simulation as proof of live delivery or consent.
