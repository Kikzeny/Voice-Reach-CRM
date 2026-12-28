import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/legal/legal-page-shell";
import { OwnerSmsForm } from "@/components/legal/owner-sms-form";
import { OWNER_SMS } from "@/lib/messaging/owner-sms/program";
export const metadata: Metadata = {
  title: "KIKZENY CARTAGENA LLC — Real Estate SMS Preferences",
  description:
    "Optional real estate SMS preferences for KIKZENY CARTAGENA LLC. Hosted by MyARI as technology provider.",
  alternates: { canonical: OWNER_SMS.path },
};
export default function Page() {
  return (
    <LegalPageShell
      brandLabel={OWNER_SMS.legalName}
      brandHref={OWNER_SMS.website}
      hideSignup
      title="Real estate, with your preferences respected."
      lastUpdated="December 2, 2026"
      subtitle={OWNER_SMS.legalName}
      related={[
        { href: `${OWNER_SMS.path}/privacy`, label: "Sender Privacy Policy" },
        { href: `${OWNER_SMS.path}/terms`, label: "Sender SMS Terms" },
      ]}
    >
      <section className="mt-8 space-y-5 text-base leading-relaxed">
        <h2 className="font-serif text-2xl">
          Real estate communication from Kikzeny Cartagena
        </h2>
        <p>
          <strong>{OWNER_SMS.legalName}</strong> is the identified sender for
          this real estate SMS program. It concerns appointments, showing
          arrangements and follow-ups to your inquiries. Separately selected
          marketing preferences cover property listings, home-search alerts and
          real estate offers.
        </p>
        <p>
          Explore Kikzeny’s real estate services at{" "}
          <a href={OWNER_SMS.website} className="underline">
            KikRealty.com
          </a>
          . MyARI hosts these pages and provides CRM technology; it is not the
          sender of these real estate messages.
        </p>
        <address className="not-italic">
          Kikzeny Cartagena · {OWNER_SMS.location}
          <br />
          <a className="underline" href={`tel:${OWNER_SMS.phone}`}>
            {OWNER_SMS.phoneDisplay}
          </a>
          <br />
          <a className="underline" href={`mailto:${OWNER_SMS.email}`}>
            {OWNER_SMS.email}
          </a>
        </address>
        <OwnerSmsForm />
        <h2 className="font-serif text-2xl">What happens next</h2>
        <p>
          Your choices are recorded with the sender, phone number, disclosure
          version and server timestamp. A public form submission does not prove
          control of a phone number. The business must review supporting consent
          evidence before any SMS is authorized. Saving here does not send a
          confirmation text, enroll a campaign or enable messaging.
        </p>
        <p>
          Messages are recurring where selected; frequency varies. Message and
          data rates may apply. Reply STOP to unsubscribe or HELP for assistance
          when messaging is available. You can also contact the business above
          to withdraw permission. No SMS consent is required to purchase
          services.
        </p>
        <p>
          Read the{" "}
          <Link className="underline" href={`${OWNER_SMS.path}/privacy`}>
            sender-specific Privacy Policy
          </Link>{" "}
          and{" "}
          <Link className="underline" href={`${OWNER_SMS.path}/terms`}>
            SMS Terms
          </Link>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
