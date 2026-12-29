/** Immutable, owner-approved customer disclosure. Do not edit the v1 text after release.
 * Future changes require a new version and a new acceptance receipt.
 */
export const CUSTOMER_DISCLOSURE_V1 = {
  version: "1.0",
  issued: "December 29, 2026",
  route: "/data-recovery-disclosure/v1",
  intro: "This disclosure supplements the MyARI customer Terms of Service. It describes shared responsibilities for protecting customer information, service availability and the limits of data recovery. It applies prospectively when presented to and accepted by the customer through MyARI’s electronic onboarding process.",
  sections: [
    { title: "1. Customer ownership and recordkeeping", text: "You retain ownership of your customer data. You are responsible for maintaining complete and current independent copies of business-critical records, original documents, attachments, recordings and applicable consent records. Use available exports and downloads regularly, and confirm they contain the information you need. MyARI is a CRM and communication platform, not a substitute for your legally required transaction, brokerage, lending or other recordkeeping systems." },
    { title: "2. Data protection and recovery limitations", text: "MyARI will use reasonable technical and organizational measures appropriate to the risks to protect customer data and support recovery. No electronic service is immune to accidental deletion, corruption, malicious activity, outages or other failures. Backup coverage, retention and recoverability may vary by data type, configuration and service provider. Database backups and stored files may require separate recovery processes. MyARI does not promise that every record, file or recent change can be recovered. This does not limit any security or recovery obligations imposed by applicable law or agreement." },
    { title: "3. Third-party platforms and integrations", text: "The Service depends on certain external infrastructure and communication providers. Outages, changes, loss of access or failures outside MyARI may affect availability, synchronization or recovery. Keep separate copies of information held in connected services and verify important transfers. MyARI remains responsible for obligations applicable to its own processing and use of service providers." },
    { title: "4. Service interruption and loss of data", text: "If you suspect a loss, unauthorized access or interruption, contact MyARI promptly at hello@myari.io. Preserve relevant evidence and avoid unnecessary changes that might complicate recovery. MyARI will investigate and communicate material developments as appropriate, and will comply with applicable notification, assistance and remediation duties under law and its agreements." },
    { title: "5. Liability and applicable rights", text: "To the extent permitted by law, the limitations and exclusions of damages in the applicable MyARI Terms of Service govern claims arising from service interruption, loss or corruption of data, and associated business disruption. Nothing in this disclosure excludes or restricts liability that cannot lawfully be limited, waives nonwaivable rights, or overrides applicable privacy, security, notification or data-return duties. The applicable Data Processing Agreement governs conflicts concerning processing of personal data." },
    { title: "6. Retention, termination and privacy", text: "When closing an account or deleting records, maintain any copies you are legally required to retain and request any available export or data return in accordance with the applicable agreements. Data retained for lawful backup or compliance purposes remains subject to applicable privacy and access controls. If recovered information is restored, applicable deletion instructions, access restrictions and consent withdrawals must be honored." },
    { title: "7. Electronic customer acknowledgment", text: "Before starting a free trial or initiating a paid subscription, customers must affirmatively select the acknowledgment checkbox presented in MyARI. The checkbox must be unchecked by default. Customers may review the linked policies before accepting. Acceptance is recorded electronically; no handwritten signature is required." },
  ],
  separation: "The acknowledgment is separate from any consent to receive marketing communications, SMS or email. Trial or subscription terms, including pricing, renewal and cancellation information, must be separately displayed as applicable. MyARI will retain the applicable policy versions and evidence of electronic acceptance.",
} as const;

// These segments are shared by the versioned disclosure page and the actual
// controlled checkbox so the acceptance text cannot drift between surfaces.
export const ACKNOWLEDGMENT_SEGMENTS = [
  { text: "I confirm that I have read and agree to the " },
  { text: "Terms of Service", href: "/terms" },
  { text: ", acknowledge the " },
  { text: "Privacy Policy", href: "/privacy" },
  { text: ", and agree to the " },
  { text: "Data Protection and Recovery Disclosure", href: CUSTOMER_DISCLOSURE_V1.route },
  { text: " and applicable " },
  { text: "Data Processing Agreement", href: "/dpa" },
  { text: ". I understand my responsibility to maintain independent copies of critical records and the limitations on data recovery. I am authorized to accept on behalf of myself or my organization." },
] as const;

export const ACKNOWLEDGMENT_TEXT = ACKNOWLEDGMENT_SEGMENTS.map((p) => p.text).join("");
