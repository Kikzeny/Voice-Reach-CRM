import "server-only";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { OWNER_SMS_OWNER_ID } from "../owner-sms/store";
import { managedSetupAllowed } from "../setup-access";
import { readMessagingSetup } from "../setup-store";
import {
  assignmentForOwner,
  installCredential,
  resolveCredential,
} from "./service";
import { refreshSenderVerification } from "./verify-assignment";

// Private provisioning boundary. Only an allocated subscriber subaccount and
// dedicated service may be bound. Never purchase a number or overwrite a route.
type Allocation = {
  owner: string;
  business: string;
  version: string;
  account: string;
  phone: string;
  number: string;
  service: string;
  brand: string;
  campaign: string;
  token?: string;
};
export async function bindAllocatedSender(input: Allocation) {
  const {
    owner,
    business,
    version,
    account,
    phone,
    number,
    service,
    brand,
    campaign,
  } = input;
  const base = process.env.APP_BASE_URL?.replace(/\/$/, "");
  if (
    !managedSetupAllowed(owner) ||
    owner === OWNER_SMS_OWNER_ID ||
    process.env.MANAGED_SMS_REGISTRATION_ENABLED !== "true" ||
    process.env.MANAGED_SMS_WEBHOOKS_ENABLED !== "true" ||
    !base ||
    !/^https:\/\/[a-z0-9.-]+$/i.test(base) ||
    !/^\+1\d{10}$/.test(number) ||
    ![
      ["AC", account],
      ["PN", phone],
      ["MG", service],
      ["BN", brand],
      ["QE", campaign],
    ].every(([p, v]) => new RegExp("^" + p + "[0-9a-f]{32}$", "i").test(v))
  )
    throw Error("Invalid subscriber allocation.");
  const b = await db
    .from("isv_sending_businesses")
    .select("verified_at,customer_profile_sid")
    .eq("id", business)
    .eq("owner_id", owner)
    .eq("setup_version", version)
    .maybeSingle();
  const saved = await readMessagingSetup(owner);
  if (
    b.error ||
    !b.data?.verified_at ||
    !b.data.customer_profile_sid ||
    !saved?.setup.channels.includes("sms") ||
    saved.version !== version
  )
    throw Error("Registration details changed or are unverified.");
  const existing = await assignmentForOwner(owner);
  if (
    existing &&
    (existing.messaging_enabled ||
      existing.business_id !== business ||
      existing.account_sid !== account ||
      existing.phone_sid !== phone ||
      existing.from_number !== number ||
      existing.messaging_service_sid !== service ||
      existing.brand_sid !== brand ||
      existing.campaign_sid !== campaign ||
      existing.approved_purpose !== "service" ||
      existing.registration_kind !== "a2p_10dlc" ||
      ["suspended", "rejected"].includes(existing.registration_status))
  )
    throw Error("Existing sender cannot be replaced.");
  const binding = await db
    .from("isv_provider_credentials")
    .select("owner_id")
    .eq("account_sid", account)
    .maybeSingle();
  if (binding.error || (binding.data && binding.data.owner_id !== owner))
    throw Error("Account binding unavailable.");
  const token = binding.data
    ? await resolveCredential(owner, account)
    : input.token;
  if (!token) throw Error("Private provider binding required.");
  const provider = async (path: string, form?: URLSearchParams) => {
    const r = await fetch("https://messaging.twilio.com/v1/" + path, {
      method: form ? "POST" : "GET",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization:
          "Basic " + Buffer.from(account + ":" + token).toString("base64"),
      },
      body: form,
    });
    if (!r.ok) throw Error("Provider allocation could not be verified.");
    return r.json();
  };
  const path = "Services/" + service;
  const [resource, pool, profile, registration] = await Promise.all([
    provider(path),
    provider(path + "/PhoneNumbers?PageSize=2"),
    provider("a2p/BrandRegistrations/" + brand),
    provider(path + "/Compliance/Usa2p/" + campaign),
  ]);
  const sender = pool.phone_numbers?.[0];
  if (
    resource.account_sid !== account ||
    resource.sid !== service ||
    pool.phone_numbers?.length !== 1 ||
    pool.meta?.next_page_url ||
    sender?.account_sid !== account ||
    sender.service_sid !== service ||
    sender.sid !== phone ||
    sender.phone_number !== number ||
    profile.account_sid !== account ||
    profile.sid !== brand ||
    profile.customer_profile_bundle_sid !== b.data.customer_profile_sid ||
    profile.mock === true ||
    profile.status !== "APPROVED" ||
    registration.account_sid !== account ||
    registration.sid !== campaign ||
    registration.messaging_service_sid !== service ||
    registration.brand_registration_sid !== brand ||
    registration.us_app_to_person_usecase !== "CUSTOMER_CARE" ||
    !["VERIFIED", "IN_PROGRESS", "PENDING"].includes(
      registration.campaign_status,
    )
  )
    throw Error("Dedicated customer care resources do not match.");
  const inbound = base + "/api/webhooks/twilio/sms",
    delivery = base + "/api/messaging/isv/delivery";
  if (
    resource.use_inbound_webhook_on_number !== false ||
    (resource.inbound_request_url &&
      resource.inbound_request_url !== inbound) ||
    (resource.status_callback && resource.status_callback !== delivery) ||
    (resource.inbound_request_url && resource.inbound_method !== "POST")
  )
    throw Error("Existing provider routing is protected.");
  if (!binding.data) await installCredential(owner, account, token);
  if (!existing) {
    const inserted = await db
      .from("isv_sms_assignments")
      .insert({
        owner_id: owner,
        business_id: business,
        account_sid: account,
        phone_sid: phone,
        from_number: number,
        messaging_service_sid: service,
        brand_sid: brand,
        campaign_sid: campaign,
        approved_purpose: "service",
        registration_kind: "a2p_10dlc",
        registration_status: "pending",
        active: true,
        messaging_enabled: false,
      });
    if (inserted.error)
      throw Error("Sender is already allocated or unavailable.");
  }
  if (!resource.inbound_request_url || !resource.status_callback) {
    await provider(
      path,
      new URLSearchParams({
        InboundRequestUrl: inbound,
        InboundMethod: "POST",
        StatusCallback: delivery,
      }),
    );
    const check = await provider(path);
    if (
      check.account_sid !== account ||
      check.sid !== service ||
      check.inbound_request_url !== inbound ||
      check.inbound_method !== "POST" ||
      check.status_callback !== delivery ||
      check.use_inbound_webhook_on_number !== false
    )
      throw Error("Webhook readback failed. Sending remains off.");
  }
  const bound = await assignmentForOwner(owner);
  if (!bound || bound.account_sid !== account || bound.phone_sid !== phone)
    throw Error("Binding changed.");
  return refreshSenderVerification(owner, bound.id);
}

// Poll only matching, disabled subscriber assignments. Never refresh the 833
// account, auto-resume a suspension or change a live sender from this UI.
export async function syncPendingSender(owner: string) {
  if (
    owner === OWNER_SMS_OWNER_ID ||
    !managedSetupAllowed(owner) ||
    process.env.MANAGED_SMS_REGISTRATION_ENABLED !== "true"
  )
    return;
  const a = await assignmentForOwner(owner);
  if (
    !a ||
    a.messaging_enabled ||
    a.registration_kind !== "a2p_10dlc" ||
    a.approved_purpose !== "service" ||
    !["pending", "submitted", "approved"].includes(a.registration_status) ||
    (a.registration_status === "approved" &&
      a.verified_at &&
      Date.parse(a.verified_at) > Date.now() - 86400000)
  )
    return;
  await refreshSenderVerification(owner, a.id);
}
