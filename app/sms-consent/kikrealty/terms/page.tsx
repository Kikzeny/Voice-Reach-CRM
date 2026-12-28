import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/legal/legal-page-shell";
import { OWNER_SMS } from "@/lib/messaging/owner-sms/program";
export const metadata: Metadata = {
  title: "KIKZENY CARTAGENA LLC — SMS Terms",
  alternates: { canonical: `${OWNER_SMS.path}/terms` },
};
export default function Page() {
  return (
    <LegalPageShell
      brandLabel={OWNER_SMS.legalName}
      brandHref={OWNER_SMS.website}
      hideSignup
      title="Real estate SMS terms"
      lastUpdated="December 2, 2026"
      subtitle={OWNER_SMS.legalName}
      related={[
        { href: OWNER_SMS.path, label: "Communication preferences" },
        { href: `${OWNER_SMS.path}/privacy`, label: "Sender Privacy Policy" },
      ]}
    >
      <section className="mt-8 space-y-5 text-base leading-relaxed">
        <p>
          Program: {OWNER_SMS.legalName} Real Estate Communications. The sender
          is {OWNER_SMS.legalName}, not MyARI. MyARI provides the technology.
        </p>
        <h2 className="font-serif text-2xl">Separate optional categories</h2>
        <p>
          Service messages concern appointments, showing arrangements and
          follow-ups to real estate inquiries. Marketing messages concern
          property listings, home-search alerts and real estate offers, and
          require separate affirmative marketing consent. Selecting one category
          does not select the other. Messages may use automated technology.
          Consent is not a condition of purchasing goods or services.
        </p>
        <p>
          Messages are recurring where selected; message frequency varies.
          Message and data rates may apply. Carriers are not liable for delayed
          or undelivered messages. Availability depends on your carrier and
          device.
        </p>
        <h2 className="font-serif text-2xl">STOP and HELP</h2>
        <p>
          Reply STOP to unsubscribe from this sender’s SMS program. An opt-out
          confirmation may be sent when authorized messaging is operational; it
          is not a marketing message. Reply HELP for help, or contact{" "}
          <a className="underline" href={`mailto:${OWNER_SMS.email}`}>
            {OWNER_SMS.email}
          </a>{" "}
          or{" "}
          <a className="underline" href={`tel:${OWNER_SMS.phone}`}>
            {OWNER_SMS.phoneDisplay}
          </a>
          . You can withdraw permission directly through these contacts. Do not
          submit a number you do not use; tell us if your number changes.
        </p>
        <h2 className="font-serif text-2xl">Records and authorization</h2>
        <p>
          Preferences are recorded with their disclosures and timestamp. A saved
          submission alone is not verified phone ownership and does not activate
          sending, register you for a campaign or authorize unrelated businesses
          to contact you. Existing opt-outs and safety restrictions remain in
          force.
        </p>
        <p>
          Your information is handled under the{" "}
          <Link className="underline" href={`${OWNER_SMS.path}/privacy`}>
            sender Privacy Policy
          </Link>
          . Visit{" "}
          <a className="underline" href={OWNER_SMS.website}>
            KikRealty.com
          </a>{" "}
          for the real estate website or{" "}
          <Link className="underline" href={OWNER_SMS.path}>
            manage communication preferences
          </Link>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
