import { SenderSelector } from "@/components/messaging/sender-selector";
import { INTERNAL_IDS } from "@/lib/billing/internal/policy";
import { customerCareSender, customerCareStorageAllowed } from "@/lib/messaging/isv/customer-care";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { SmsPractice } from "@/components/messaging/sms-practice";
import { ManagedMessagingSetup } from "@/components/messaging/managed-setup";
import { managedSetupAllowed } from "@/lib/messaging/setup-access";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
export default async function MessagingSetupPage() {
  const {userId}=await auth();
  if(!userId)redirect("/sign-in");
  const selector=<SenderSelector activeBrand={userId===customerCareSender.ownerId?"KikRealty Customer Care · 833":
    userId===INTERNAL_IDS[1]?"MyARI business communications":"Current workspace"}/>;
  let testLink = null;
  if (process.env.CUSTOMER_CARE_833_SEND_ENABLED === "test_only" && process.env.VERCEL_ENV === "production" &&
      userId === customerCareSender.ownerId && customerCareStorageAllowed()) {
    const { data } = await supabaseAdmin.from("customer_care_sms_policy")
      .select("test_contact_id,expires_at").eq("owner_id",userId).eq("enabled",true).eq("test_only",true).maybeSingle();
    if (data?.test_contact_id && Date.parse(data.expires_at)>Date.now())
      testLink=<a className="block underline" href={`/dashboard/contacts/${encodeURIComponent(data.test_contact_id)}`}>Open authorized live SMS test</a>;
  }
  if(!managedSetupAllowed(userId)) return (
    <main className="mx-auto max-w-2xl space-y-4 p-5">
      {selector}
      <h1 className="text-2xl font-semibold">SMS practice</h1>
      <p>Live sender setup is unavailable for this workspace. You can still try a sample conversation.</p>
      <SmsPractice />
      {testLink}
    </main>
  );
  return <>{selector}{testLink}<ManagedMessagingSetup key={userId} /></>;
}

