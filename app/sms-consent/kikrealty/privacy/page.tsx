import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/legal/legal-page-shell";
import { OWNER_SMS } from "@/lib/messaging/owner-sms/program";
export const metadata: Metadata = {
  title: "KIKZENY CARTAGENA LLC — SMS Privacy Policy",
  alternates: { canonical: `${OWNER_SMS.path}/privacy` },
};
export default function Page() {
  return (
    <LegalPageShell
      brandLabel={OWNER_SMS.legalName}
      brandHref={OWNER_SMS.website}
      hideSignup
      title="Real estate SMS privacy"
      lastUpdated="December 2, 2026"
      subtitle={OWNER_SMS.legalName}
      related={[
        { href: OWNER_SMS.path, label: "Communication preferences" },
        { href: `${OWNER_SMS.path}/terms`, label: "SMS Terms" },
      ]}
    >
      <section className="mt-8 space-y-5 text-base leading-relaxed">
        <h2 className="font-serif text-2xl">Who this policy covers</h2>
        <p>
          This policy covers the real estate SMS program identified as{" "}
          {OWNER_SMS.legalName}, with Kikzeny Cartagena as the business contact.
          KikRealty.com is the linked real estate website. MyARI is the hosting
          and CRM technology provider.
        </p>
        <h2 className="font-serif text-2xl">Information and choices</h2>
        <p>
          We collect the phone number and communication choices you submit, the
          exact disclosures and their version, source URL, server timestamp,
          receipt identifier, and any later documented verification or
          withdrawal evidence. We use this information to honor your choices,
          respond to real estate inquiries, support the selected program and
          document consent. We do not treat CRM membership, imported contacts or
          an unchecked box as SMS permission.
        </p>
        <h2 className="font-serif text-2xl">
          Mobile information and service providers
        </h2>
        <p>
          Mobile opt-in information and SMS consent are not sold or shared with
          third parties or affiliates for their own marketing or promotional
          purposes. We may provide necessary information to service providers
          such as MyARI, its hosting/database processors, Twilio and carriers to
          maintain consent records and deliver authorized messages. This
          processing does not grant those providers independent marketing
          permission.
        </p>
        <h2 className="font-serif text-2xl">
          Control, retention and protection
        </h2>
        <p>
          SMS choices are optional. Reply STOP to opt out, HELP for assistance,
          or contact the business below. A request to stop takes priority over
          previous permission. We retain consent, withdrawal and review records
          as needed to honor preferences, maintain suppression, resolve disputes
          and meet applicable obligations. No automatic deletion period is
          promised. Access is restricted to authorized business/platform
          operations; no system can guarantee absolute security.
        </p>
        <p>
          Contact us to request access, correction or deletion where applicable,
          or to exercise applicable privacy rights. We may need to verify your
          identity and retain limited suppression or compliance evidence even
          where other information is deleted. Your SMS choices are not a
          condition of purchase.
        </p>
        <p>
          Where recurring messages are authorized, frequency varies and message
          and data rates may apply. See the{" "}
          <Link className="underline" href={`${OWNER_SMS.path}/terms`}>
            SMS Terms
          </Link>
          .
        </p>
        <p>
          Business contact:{" "}
          <a href={`mailto:${OWNER_SMS.email}`} className="underline">
            {OWNER_SMS.email}
          </a>{" "}
          ·{" "}
          <a href={`tel:${OWNER_SMS.phone}`} className="underline">
            {OWNER_SMS.phoneDisplay}
          </a>{" "}
          · {OWNER_SMS.location}. Website:{" "}
          <a className="underline" href={OWNER_SMS.website}>
            KikRealty.com
          </a>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
