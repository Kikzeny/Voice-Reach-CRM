import type { Metadata } from "next";
import { LegalPageShell } from "@/components/legal/legal-page-shell";
import { TermsOfServiceContent } from "@/components/legal/terms-of-service-content";
import { LEGAL_ENTITY_DBA } from "@/lib/legal/company";
const TERMS_REVISION = "December 29, 2026";
import { LEGAL_RELATED } from "@/lib/legal/links";

export const metadata: Metadata = {
  title: "Terms of Service | MyARI",
  description: `Terms of Service for MyARI, operated by ${LEGAL_ENTITY_DBA}.`,
  alternates: { canonical: "/terms" },
  robots: { index: true, follow: true },
};

export default function TermsPage() {
  return (
    <LegalPageShell
      title="Terms of Service"
      lastUpdated={TERMS_REVISION}
      subtitle={`Version dated ${TERMS_REVISION}; applies prospectively upon acceptance · ${LEGAL_ENTITY_DBA}`}
      related={[...LEGAL_RELATED.terms]}
    >
      <TermsOfServiceContent />
    </LegalPageShell>
  );
}
