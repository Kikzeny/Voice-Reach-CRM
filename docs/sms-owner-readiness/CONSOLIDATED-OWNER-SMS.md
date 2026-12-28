# Consolidated owner SMS — staging only

## Integrated staging gateway

POST /api/owner/sms-consent/staging connects the confirmation and service engines. It requires the existing authorized owner session, same-origin JSON, strict action/context schemas, bounded body and synthetic staging mode. Production, live-enabled, foreign owner, cross-origin, arbitrary copy and unsupported classifications fail. Confirmation action still validates a provider-signed proof; browser identity alone is not phone-control proof. Every successful response is marked simulated with sendingAuthorized=false. It has no real provider adapter and creates no enrollment. No staging/Production flag has been installed or changed.

17 additional actual-route checks passed under synthetic authentication/database, including a complete confirmation action followed by the service gateway, repeat refusal, CSRF/auth/unknown-field checks and Production/live-enabled denial. This is not authenticated hosted browser acceptance. The source route is disabled by default; no public signup behavior has changed.

Authoritative review path: PR87 now includes PR86's signed-STOP fix. Accepted owner/Work findings: existing use case LOW_VOLUME; approved Brand and primary profile list MyARI.io; Support ticket30658834 awaits correction guidance; seven campaign fields restored; four consent paths published; service/marketing preferences independent. Do not change LOW_VOLUME to LOW_VOLUME_MIXED or overwrite restored fields without review.

## Implemented sequence

Existing optional, independent service/marketing preference receipts and evidence review are reused. Entering a number causes no message. Rejected, revoked, superseded or unreviewed receipts cannot proceed. Candidate final double-opt-in requires a recipient-originated JOIN with their receipt UUID, signed by the provider, from the same phone to the verified account/sender after review. No SMS OTP is sent to a third-party number. A fresh review, current disclosures, exact selected/reviewed scopes, verified sender/business/provider evidence, owned contact, no DNC/opt-out/suppression/shared hold, quiet hours and usage checks are required.

Confirmation simulation constructs fixed scope-specific wording immediately after this final event. Existing audit PKs reserve once per receipt and once per owner/sender/phone/UTC day. Rejected/unknown outcomes stay reserved; no auto-retry or recurring authorization. Result binds owner, receipt, phone-control event, assignment/account/number/Brand/campaign/Messaging Service and disclosure version. No consent promotion, suppression release, campaign enrollment or actual send occurs.

The shared safety helper now supports a distinct service-message simulation, requiring a matching accepted confirmation result and current reviewed service scope. Strict schema accepts ONLY appointment_reminder, inquiry_follow_up or transaction_update plus owned contact/context IDs. Arbitrary copy, marketing and unclassified purpose labels are rejected. Server-rendered messages use only a future scheduled appointment, recent received inquiry or pending/confirmed-closed transaction. Potential opportunities cannot become service traffic. Client titles, descriptions and message bodies are never copied. Owner/contact, sender, scope, suppression, DNC, quota and quiet hours are rechecked per operation. Context/server version and payload hashes prevent duplicate or changed-operation reuse. General manual/campaign sending keeps its reviewed marketing gate; no live service bypass was added.

STOP metadata is honored after signature/account validation in legacy mode, including localized bodies. Managed STOP preserves both suppression stores. START remains a reply and cannot clear consent, DNC or shared-number holds. HELP does not cause an application-authored SMS; actual provider responses remain unverified and unchanged. The legacy ingestion RPC is still absent in staging/Production and the managed route switch is global; selected routing must be reviewed before live testing. Do not blindly reapply an old migration or switch routing to work around the gap.

## Confirmation wording

Service only: KIKZENY CARTAGENA LLC: You are subscribed to requested real estate service messages. Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for help.

Marketing only: KIKZENY CARTAGENA LLC: You are subscribed to real estate marketing messages. Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for help.

Both: KIKZENY CARTAGENA LLC: You are subscribed to requested real estate service messages and real estate marketing messages. Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for help.

## Proposed registration description

KIKZENY CARTAGENA LLC uses its existing LOW_VOLUME campaign for requested real estate service communications and separately consented real estate marketing. Service messages are limited to verified appointment, inquiry or transaction contexts. Marketing requires independent marketing permission. Sender-specific consent, phone control, suppression and usage restrictions are checked before communication. MyARI provides the messaging technology; unrelated businesses, purchased leads and third-party lead generation are excluded. Recipients may reply STOP to opt out or HELP for assistance.

## Proposed message flow — future behavior, NOT currently live

People visit https://www.myari.io/sms-consent/kikrealty through KikRealty's published links. Service and marketing preferences are separate, optional and initially unchecked. Disclosures identify KIKZENY CARTAGENA LLC, describe each category, state frequency varies and message/data rates may apply, provide STOP/HELP instructions, state consent is not a condition of purchase and link privacy/terms. The system records choices, disclosure version/source, receipt and timestamp; a web submission alone causes no text. Supporting evidence is reviewed without expanding selected scopes. The consumer completes a final double-opt-in by originating JOIN with their receipt identifier from that same phone to the verified sender. Signed event, permission and safety checks are validated. A scope-specific confirmation is generated immediately when that final opt-in can complete. A blocked or uncertain confirmation does not authorize later recurring messages. Service-only permission cannot authorize promotional/unclassified traffic; START cannot silently reinstate consent or clear suppression.

Privacy: https://www.myari.io/sms-consent/kikrealty/privacy
Terms: https://www.myari.io/sms-consent/kikrealty/terms

## Policy verification remains open

Official article: https://help.twilio.com/articles/11847054539547 . Owner reports immediate recurring confirmation including web opt-ins. The article itself is blocked by proxy403; relevant text was requested but not received. No permission for pre-review confirmation or acceptance of this final-double-opt-in timing is claimed. Keep manual review and phone control; do not invent an exception or relabel a completed web opt-in to evade immediate-confirmation requirements. Verify final enrollment boundary and exact public copy against official guidance/support before calling it compliant or submitting it as implemented. The public Production form is unchanged.

## Verification and limits

42 confirmation checks;26 classified-service checks;34 existing consent checks;27 manager checks;12 communications cases;57 ISV service checks;17 disabled-route checks, plus crypto/readiness/inventory tests. All use synthetic providers. TypeScript passed; final-head CI is required after consolidation. Hosted staging rollback tests proved owned appointment/transaction reads, wrong-owner query exclusion, duplicate audit reservations and no consent promotion/enrollment. One initial fixture failed the USD constraint; constraints were inspected and the synthetic fixture corrected before PASS. All fixtures rolled back. Previous hosted STOP/START checks remain valid. These are not deployed HTTP/real phone/carrier acceptance.

## Production requirements and approvals

This is an executable isolated staging engine/test harness, not an enabled public route or live provider adapter. Production, wrong DB and live-enabled contexts fail before operations. No migration/config change or new paid service was applied. Existing audit storage is reused. OWNER_SMS_CONFIRMATION_MODE=synthetic is staging-only and has not been installed; outbound stays false in tests.

Before Production: verify official timing and ticket30658834's identity correction; approve public proof/enrollment integration and bounded confirmation transport; atomically gate first recurring messages on completed confirmation through existing dispatch/outbox locks; review live purpose authorization/database claim semantics for independent service traffic; verify sender/credentials/callbacks/STOP/HELP and selected inbound route; obtain carrier approval and explicit migration/config/sending/test authorization as applicable. No exact new Production SQL is proposed until those semantics are settled. Actual SMS uses existing provider usage charges, not a new subscription. PR84, billing, entitlements, contact overrides and unrelated features are unchanged.
