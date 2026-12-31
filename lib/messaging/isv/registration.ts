import "server-only";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { managedSetupAllowed } from "../setup-access";
import { readMessagingSetup } from "../setup-store";
import { OWNER_SMS_OWNER_ID } from "../owner-sms/store";
import { assignmentForOwner, digest, resolveCredential } from "./service";
import { bindAllocatedSender } from "./provision";
import { smsQuote } from "./subscriber";

// No account IDs, destinations, rate overrides or credentials from the client.
// An allocated, disabled account must already have an approved verified brand.
export async function registrationOffer(owner: string) {
  if (
    !managedSetupAllowed(owner) ||
    owner === OWNER_SMS_OWNER_ID ||
    process.env.MANAGED_SMS_REGISTRATION_ENABLED !== "true" ||
    process.env.MANAGED_SMS_WEBHOOKS_ENABLED !== "true" ||
    process.env.MANAGED_SMS_CAMPAIGN_SUBMISSION_ENABLED !== "true"
  )
    return null;
  const [a, saved] = await Promise.all([
    assignmentForOwner(owner),
    readMessagingSetup(owner),
  ]);
  if (
    !a ||
    !saved ||
    a.registration_kind !== "a2p_10dlc" ||
    a.approved_purpose !== "service" ||
    !saved.setup.channels.includes("sms") ||
    a.messaging_enabled ||
    a.campaign_sid ||
    a.registration_status !== "required" ||
    !/^AC[a-f0-9]{32}$/i.test(a.account_sid) ||
    !/^MG[a-f0-9]{32}$/i.test(a.messaging_service_sid || "") ||
    !/^PN[a-f0-9]{32}$/i.test(a.phone_sid || "") ||
    !/^BN[a-f0-9]{32}$/i.test(a.brand_sid || "")
  )
    return null;
  const business = await db
    .from("isv_sending_businesses")
    .select("customer_profile_sid,verified_at,legal_name")
    .eq("owner_id", owner)
    .eq("id", a.business_id)
    .eq("setup_version", saved.version)
    .maybeSingle();
  const quote = smsQuote(owner, saved.version);
  if (
    !quote ||
    business.error ||
    !business.data?.verified_at ||
    !business.data.customer_profile_sid ||
    business.data.legal_name !== saved.setup.businessName
  )
    return null;
  const fingerprint = digest(
    JSON.stringify([
      owner,
      a.id,
      a.business_id,
      a.account_sid,
      a.brand_sid,
      a.messaging_service_sid,
      a.phone_sid,
      a.from_number,
      saved.version,
      quote,
    ]),
  );
  return {
    a,
    saved,
    quote,
    fingerprint,
    profile: business.data.customer_profile_sid,
  };
}
export async function registerService(owner: string, confirmation: string) {
  const offer = await registrationOffer(owner);
  if (!offer || confirmation !== offer.fingerprint)
    throw Error("Registration offer changed.");
  const { a, saved, quote, profile } = offer;
  const base = process.env.APP_BASE_URL?.replace(/\/$/, "");
  if (!base || !/^https:\/\/[a-z0-9.-]+$/i.test(base))
    throw Error("Public site unavailable.");
  const account = a.account_sid,
    service = a.messaging_service_sid!,
    phone = a.phone_sid!,
    brand = a.brand_sid!;
  const token = await resolveCredential(owner, account);
  const provider = async (path: string, body?: URLSearchParams) => {
    const response = await fetch("https://messaging.twilio.com/v1/" + path, {
      method: body ? "POST" : "GET",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization:
          "Basic " + Buffer.from(account + ":" + token).toString("base64"),
      },
      body,
    });
    if (!response.ok) throw Error("Could not verify submission.");
    return response.json();
  };
  const path = "Services/" + service;
  const [identity, pool, resource] = await Promise.all([
    provider("a2p/BrandRegistrations/" + brand),
    provider(path + "/PhoneNumbers?PageSize=2"),
    provider(path),
  ]);
  const sender = pool.phone_numbers?.[0];
  if (
    identity.account_sid !== account ||
    identity.sid !== brand ||
    identity.status !== "APPROVED" ||
    identity.mock === true ||
    identity.customer_profile_bundle_sid !== profile ||
    pool.phone_numbers?.length !== 1 ||
    pool.meta?.next_page_url ||
    sender?.sid !== phone ||
    sender.account_sid !== account ||
    sender.service_sid !== service ||
    sender.phone_number !== a.from_number ||
    sender.country_code !== "US" ||
    !Array.isArray(sender.capabilities) ||
    !sender.capabilities.includes("SMS") ||
    (resource.inbound_request_url && resource.inbound_method !== "POST") ||
    resource.account_sid !== account ||
    resource.sid !== service ||
    resource.use_inbound_webhook_on_number !== false ||
    (resource.inbound_request_url &&
      resource.inbound_request_url !== base + "/api/webhooks/twilio/sms") ||
    (resource.status_callback &&
      resource.status_callback !== base + "/api/messaging/isv/delivery")
  )
    throw Error("Provider allocation mismatch.");
  const { businessName: name, privacyUrl, termsUrl, useCase } = saved.setup;
  if (
    useCase.length > 4096 ||
    useCase.length < 40 ||
    /[\r\n]|https?:|www\.|(?:\d[ ().+-]*){7}/i.test(name)
  )
    throw Error(
      "Check the service description and sender name before registration.",
    );
  const form = new URLSearchParams({
    BrandRegistrationSid: brand,
    UsAppToPersonUsecase: "CUSTOMER_CARE",
    Description: useCase,
    MessageFlow:
      "Existing customers visit " +
      base +
      "/b/sms/" +
      a.business_id +
      ", review the service-only disclosure, check the optional consent box, then send JOIN " +
      saved.version.slice(0, 12).toUpperCase() +
      " from their registered phone. STOP opts out. HELP requests help. Frequency varies. Message and data rates may apply. Consent is optional.",
    HasEmbeddedLinks: "false",
    HasEmbeddedPhone: "false",
    SubscriberOptIn: "true",
    PrivacyPolicyUrl: privacyUrl,
    TermsAndConditionsUrl: termsUrl,
  });
  form.append(
    "MessageSamples",
    name +
      ": How can we help you today? Reply STOP to opt out or HELP for help.",
  );
  form.append(
    "MessageSamples",
    name +
      ": Thanks for your reply. How else can we help? Reply STOP to opt out or HELP for help.",
  );
  // Atomic claim before the sole billable call. Reconcile an ambiguous response
  // against this service; never issue an automatic second creation request.
  const select = () => db.from("isv_sms_assignments");
  const claim = await select()
    .update({ registration_status: "submitted" })
    .eq("owner_id", owner)
    .eq("id", a.id)
    .eq("active", true)
    .eq("messaging_enabled", false)
    .eq("registration_status", "required")
    .eq("account_sid", account)
    .eq("phone_sid", phone)
    .eq("brand_sid", brand)
    .eq("messaging_service_sid", service)
    .is("campaign_sid", null)
    .select("id");
  if (claim.error || claim.data?.length !== 1)
    throw Error("Submission already claimed.");
  const proof = await db.from("audit_logs").insert({
    owner_id: owner,
    entity_type: "managed_messaging_setup",
    entity_id: a.id,
    action: "SMS_REGISTRATION_QUOTE_ACCEPTED",
    metadata: { confirmation, version: saved.version, quote },
  });
  if (
    proof.error ||
    Date.parse(quote.expires) <= Date.now() ||
    (await readMessagingSetup(owner))?.version !== saved.version
  )
    throw Error("Registration changed.");
  const campaign = await provider(path + "/Compliance/Usa2p", form);
  if (
    !/^QE[a-f0-9]{32}$/i.test(campaign.sid) ||
    campaign.account_sid !== account ||
    campaign.messaging_service_sid !== service ||
    campaign.brand_registration_sid !== brand
  )
    throw Error("Campaign verification required.");
  const result = await select()
    .update({ campaign_sid: campaign.sid, registration_status: "pending" })
    .eq("id", a.id)
    .eq("owner_id", owner)
    .eq("registration_status", "submitted")
    .is("campaign_sid", null)
    .select("id");
  if (result.error || result.data?.length !== 1)
    throw Error("Campaign reconciliation required.");
  return bindAllocatedSender({
    owner,
    business: a.business_id,
    account,
    phone,
    number: a.from_number,
    service,
    brand,
    campaign: campaign.sid,
    version: saved.version,
  });
}
