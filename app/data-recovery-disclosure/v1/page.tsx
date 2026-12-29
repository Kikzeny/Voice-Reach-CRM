import type { Metadata } from "next";
import { LegalPageShell, LegalSection } from "@/components/legal/legal-page-shell";
import { CustomerAcknowledgmentText } from "@/components/legal/customer-terms-checkbox";
import { CUSTOMER_DISCLOSURE_V1 } from "@/lib/legal/customer-disclosure-v1";
import { LEGAL_ENTITY_DBA } from "@/lib/legal/company";
import { LEGAL_ROUTES } from "@/lib/legal/links";

export const metadata: Metadata = {
  title: "Data Protection and Recovery Disclosure | MyARI",
  description: "MyARI customer data protection, recovery limitations and electronic acknowledgment.",
  alternates: { canonical: CUSTOMER_DISCLOSURE_V1.route },
  robots: { index: true, follow: true },
};

export default function CustomerDisclosureV1Page() {
  const { issued, version, intro, sections, separation } = CUSTOMER_DISCLOSURE_V1;
  return (
    <LegalPageShell
      title="Data Protection and Recovery Disclosure"
      lastUpdated={issued}
      subtitle={`Version ${version} · ${LEGAL_ENTITY_DBA}`}
      related={[
        { href: LEGAL_ROUTES.terms, label: "Terms of Service" },
        { href: LEGAL_ROUTES.privacy, label: "Privacy Policy" },
        { href: LEGAL_ROUTES.dpa, label: "Data Processing Agreement" },
      ]}
    >
      <p className="mt-6 text-[15px] leading-relaxed text-slate-text">{intro}</p>
      {sections.map((section) => (
        <LegalSection key={section.title} title={section.title}><p>{section.text}</p></LegalSection>
      ))}
      <div className="mt-4 rounded-xl border border-outline-variant/30 bg-ivory p-4 text-[15px] leading-relaxed">
        <p><strong>Customer acknowledgment:</strong></p>
        <p className="mt-2"><CustomerAcknowledgmentText /></p>
      </div>
      <p className="mt-4 text-[15px] leading-relaxed text-slate-text">{separation}</p>
      <p className="mt-4 text-[15px]">Questions: <a href="mailto:hello@myari.io" className="underline">hello@myari.io</a>.</p>
    </LegalPageShell>
  );
}
