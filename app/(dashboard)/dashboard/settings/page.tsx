import Link from "next/link";
import { managedSetupAllowed } from "@/lib/messaging/setup-access";
import { requireUserId } from "@/lib/auth";
import { OWNER_SMS_OWNER_ID } from "@/lib/messaging/owner-sms/store";
import { SettingsWorkspacePage } from "@/components/pages/stitch/SettingsWorkspacePage";
import { Suspense } from "react";

export default async function SettingsPage() {
  const actor = await requireUserId();
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-taupe">Loading settings…</div>
      }
    >
      {actor === OWNER_SMS_OWNER_ID && (
        <aside className="mx-4 mt-4 rounded-xl border border-outline-variant/25 bg-ivory p-4 md:mx-8">
          <a
            href="/dashboard/settings/sms-consent"
            className="font-medium text-rose-gold-deep underline"
          >
            SMS consent · Review submissions, evidence and withdrawals
          </a>
        </aside>
      )}
      {managedSetupAllowed(actor) && <div className="px-6 pt-4"><Link href="/dashboard/settings/messaging" className="inline-flex min-h-11 items-center rounded-full border border-outline-variant/30 bg-white px-5 text-sm text-rose-gold-deep">Messaging setup →</Link></div>}
      <div className="px-6 pt-4"><Link href="/dashboard/settings/realtor-leads" className="inline-flex min-h-11 items-center rounded-full border border-outline-variant/30 bg-white px-5 text-sm text-rose-gold-deep">Realtor.com lead practice →</Link></div>
      <SettingsWorkspacePage />
    </Suspense>
  );
}
