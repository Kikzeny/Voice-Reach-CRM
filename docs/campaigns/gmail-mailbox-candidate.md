# Existing-mailbox sending — review-only candidate

The direct Gmail transport foundation uses the Gmail API's `messages.send` endpoint and only the `gmail.send` scope. It composes bilingual plain text/HTML as a single-recipient RFC MIME message from the verified connected mailbox. It does not read the inbox or request mailbox modification. A provider ID is acceptance, not delivery.

Official references:
- https://developers.google.com/workspace/gmail/api/auth/scopes
- https://developers.google.com/workspace/gmail/api/guides/sending
- https://developers.google.com/identity/protocols/oauth2/policies

The send scope is sensitive and production OAuth verification applies. Avoid restricted inbox access, which may necessitate a separate security assessment. Existing calendar authorization is calendar-only; do not repurpose it or add Gmail scopes silently. Keep recipient-bound explicit interest forms and opt-out as the initial CRM response path. Direct mailbox reply synchronization is a separate permission and verification decision.

## Before routing any real message

1. Reuse existing integration and authenticated settings workflows for an explicitly authorized Google account; separate secure, owner-scoped Gmail tokens, verified exact account identity, local disconnect/reconnect with explicit Google-side revocation implications, no arbitrary From override; verify external OAuth app approval. No password collection.
2. Register transport in existing campaign dispatch only after checking owner-specific sender capability (global Resend environment flags are not evidence of a connected mailbox). Keep verified branded sender optional; fail closed without approved sender.
3. Existing authorization/evidence must reserve usage, deduplicate, apply address-level suppression and validate consent immediately before send. Render trusted templates and plain-text variants, use verified reply identity, and issue opaque signed goal links. Immediately before submission, recheck the exact stored credential snapshot; a disconnected/replaced credential blocks the send. A provider request already submitted cannot be recalled. Actual provider limit/denial stops the queue, no bypass and no automatic retry after uncertain submission. The MIME foundation supports bounded, validated server-reviewed CID raster assets inside the HTML-related part, with a plain-text alternative; the current self-only pilot still blocks attachments and does not yet bind approved template assets to a dispatch. Complete that binding and exact hosted rendering before changing that gate.
4. Controlled isolated non-founder acceptance: authorize/revoke, compose/preview, actual owned inbox delivery, signed/explicit interest submission and deduplicated correct tenant task, suppression, staged sends, quota errors, plain-language statuses, desktop/mobile. No real campaigns until production release checks. Aim for a three-minute repeat campaign flow.

This module is a transport foundation used by the separately gated self-only Gmail pilot, not production-ready campaign capability or inbox access. It cannot be claimed as subscriber-ready. Tests use only synthetic mailboxes and an injected fake fetch; no Google API call or charge.
