import { notFound } from "next/navigation";
import { requireUserId } from "@/lib/auth";
import { OWNER_SMS_OWNER_ID } from "@/lib/messaging/owner-sms/store";
import { OwnerSmsConsentManager } from "@/components/settings/owner-sms-consent-manager";
export default async function Page() {
  const actor = await requireUserId();
  if (actor !== OWNER_SMS_OWNER_ID) notFound();
  return (
    <main className="space-y-6 p-4 md:p-8">
      <header>
        <a href="/dashboard/settings" className="text-rose-gold-deep underline">
          Back to Settings
        </a>
        <h1 className="mt-4 font-serif text-3xl">SMS consent</h1>
        <p className="mt-2">
          KIKZENY CARTAGENA LLC · Private business-owner review
        </p>
      </header>
      <OwnerSmsConsentManager ownerId={actor} />
    </main>
  );
}
