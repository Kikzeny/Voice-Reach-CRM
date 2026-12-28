# Owner and hello account relationship — read-only evidence, 10 December 2026

No account, usage, contacts, campaigns, billing, entitlement or contact-override changes.

## Identities and retained timeline

Personal owner: user_3K3RSKGuUrGj35waMWovWke7S9K.
hello@myari.io: user_3LbCsPoH76YvWJhXwzhHPzltnoR.

The two identities have different STRIPE_CUSTOMER mappings. The personal mapping was recorded
21 October 2026 at 1:03 p.m. ET. hello's mapping was recorded 3 November 2026 at
8:46:30.755 a.m. ET, its earliest retained audit event. Its first SETTINGS_SAVED at
8:46:32.213 a.m. that day says Growth/trialing. Latest retained hello settings, 17 November
at 8:46 a.m. ET, say Growth/canceled. This does NOT prove its Clerk creation date, current
Stripe state, paid history or exact trial deadline. Those require authorized provider metadata;
this runtime has no Production Clerk/Stripe execution binding. Do not infer creation from a
Clerk ID, first contact, trial duration or earliest audit record.

Personal account: earliest retained audit 28 May 2026, 6:54 p.m. ET. All 297 trial_sms_limit
failures belong to THIS personal owner ID, 9 October 4:12:48.221 p.m. through 17 October
1:42:30.503 p.m. ET. No matching trial_sms_limit rows were found under hello's owner ID.
These failures precede hello's earliest retained application record by over two weeks.

Personal saved settings: Growth/trialing on 23 October at 9:37 p.m. ET, 24 October,
26 October, 4 November and 6 November. First retained canceled status is 6 November at
8:37 p.m. ET; latest remains canceled on 10 November. This is saved application evidence,
not a fresh Stripe subscription lookup. No record links this transition to hello creation.

## Historical account architecture

At historical Production candidate 048ac849a200f6018cf4c44eb0a241eeab7db82d:
- requireUserId returned Clerk userId directly. It did not resolve a team, workspace or organization.
- Settings, plan, campaign execution and usage queries filtered owner_id = that userId.
- SMS/email/voicemail usage counted that owner's engagement_events since start of month, with
  event types sent/queued/delivered. It was not pooled by Stripe customer, shared sender or team.
  Multiple lifecycle events could represent one message; these counts are not a deduplicated
  carrier-billed segment ledger. No counters were reset or recomputed during this audit.
- isTrialUsagePeriod treated saved trialing OR none as trial/unpaid. Missing saved settings could
  therefore receive the 25 SMS cap. The quota error matches the code policy. The retained data
  cannot establish whether the account was commercially entitled to an owner exemption then.
- Settings exposed a team array (owner/admin/billing/user labels), but those labels were not a
  server-side organization membership or shared billing authorization mechanism. The examined
  latest settings contain no cross-listing of these two identities.
- The Twilio adapter used global TWILIO_ACCOUNT_SID/AUTH_TOKEN and request.from or global From.
  This permitted a common transport number across user-scoped accounts; it did not establish a
  compliant shared sender registration for unrelated businesses. No team-creation hook changed From.
- Team plans advertised included users; advertising/settings metadata are not proof of implemented
  seat membership, shared tenant access or pooled usage. No such cross-account resolver was found
  in the relevant authentication, usage, billing and SMS paths.

## Current architecture and possible restrictions

Current Production 6e8df7f23434b31260b2e27052e0d66b05d7fe6d retains per-Clerk-owner application
ownership. Billing verifies Stripe customer metadata ownerId. A checkout session is bound to one
owner and cannot be reclaimed by another user. hello is therefore a separate application tenant
in these paths, rather than automatically a seat inside the personal workspace.

Managed SMS adds owner-bound business, encrypted credential and dedicated active sender assignment;
replies resolve by verified account plus receiving number. Shared-number ambiguity is quarantined,
not attributed by a global contact match. Independent subscriber businesses require independent
registration/assignment. Sharing within a real multi-user organization would require a verified
membership/tenant resolver; do not merge these two identities or pool allowances implicitly.

Global sender metadata was edited 9 November; ALLOW_LIVE_OUTBOUND metadata 5 November. Old/new
values and historical provider callback settings are unavailable. No recorded provider selection
change can be attributed to hello creation. The October quota failure predates both edits.

Owner entitlement findings:
- Saved plan Growth, latest saved subscription canceled; authoritative Stripe status/trial deadline
  unknown. One customer mapping exists. No universal founder or owner paid-provider exemption found.
- Growth configured limits: 750 SMS, 250 voicemail drops and 1,000 emails/month; trial caps 25/5/50.
  These are configured ceilings, not proof of current sending eligibility or actual carrier costs.
- December owner engagement usage recorded by the current meter: SMS 0, email 0, voicemail 0.
- Saved voiceMinutesLimit 250/voiceMinutesUsed 0 is another display record; do not equate it to
  verified voicemail drops or provider-billed voice minutes.
- AI usage tables have zero owner accounts/operations/adjustments. This does not establish AI
  entitlement. AI Plus requires verified authorized pricing; its limits include 200 requests,
  100 message drafts, 5 campaign drafts, 75 tasks, 25 calendar events, 5 documents, 1,800 transcription
  seconds, 300 Sapphire seconds and 10 workflows per verified period. Production internal-beta
  bypass is not supported by the Development-only beta rule. Effective AI flags/allowlists and
  active pricing need in-place verification; no unlimited AI or owner bypass is assumed.
- Existing Growth pilot configuration explicitly includes personal owner and hello, independent
  of AI and Stripe. It grants Growth editing, NOT SMS, AI, email or voicemail sending.
- Pipeline APIs use authentication/tenant ownership and customization flag; no shared 25-SMS gate.
  Workspace branding reads are owner-scoped. These do not pool the two accounts' usage.

## Recommendation and exact outstanding read-only action

Preserve raw Stripe billing truth. Do not mark canceled accounts paid, create subscriptions,
merge tenants, reset usage or alter the existing hello contact override. If complimentary founder
CRM access is desired, make that an explicit audited internal feature grant, independent of AI
and paid-provider delivery. Existing Growth pilot already covers Growth editing.

Before approving a provider entitlement correction, an authorized administrator should execute
existing readSubscriptionStatus(owner), aiEntitlement(owner) and the Clerk account metadata read
for ONLY these two IDs in an existing secure Production execution/Console session. Return current
status, owner-binding match, plan items, trial start/end, billing period, AI tier, and Clerk createdAt/
organization membership; no secret values, private contact data or billing changes. This runtime
cannot perform these provider reads with its staging-only bindings. No debug endpoint or new
credential installation is proposed.

Proposed OWNER-ONLY initial Customer Care pilot budget for approval, NOT configured: 10 segments/day,
100 segments/month, manual one-contact test first; no automatic overages, no old campaign resumption.
Use actual deduplicated segment/submission evidence and an approved provider spend ceiling before
activation. Existing event counts alone are insufficient to promise a hard spend cap. Keep email,
voicemail and AI entitlements unchanged pending authoritative status and separate explicit budgets.

Conclusion: retained evidence supports separate accounts and per-user quotas. It does not support
hello creation consuming or canceling the personal owner's allowance. Exact Clerk creation dates
and provider subscription history remain unverified; do not present that causal conclusion as proved.
