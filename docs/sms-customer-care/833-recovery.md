# 833 Customer Care recovery — current state

PR90's existing reviewed Customer Care send/history and signed receive/delivery handlers are retained.
Work's authenticated Console evidence is accepted; it is recorded in `verified-work-evidence.json`.
The verified phone has NO Messaging Service. Direct From/PN routing is used, no MG is invented or assigned.
Console-review evidence is narrowly restricted to this owner/AC/PN/HH; ordinary A2P requirements remain.

The operational Contact Detail evidence panel records unverified service evidence, then requires an
explicit owner review of actual number-specific permission and applicable confirmation proof. Review/
revocation reuses the existing consent/suppression/audit ledgers. No public preference is promoted,
marketing is never granted, and no opt-in confirmation or other SMS is automatically sent.

**Authoritative release/configuration/rollback/test/owner-evidence package:**
[ROUTING-AND-APPROVAL.md](ROUTING-AND-APPROVAL.md).

Production rows/configuration/routing have NOT been changed. No merge or live test is authorized.
NO-GO for live sending/routing until the documented technical, consent, cost and owner approval gates pass.
