import "server-only";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { managedSetupAllowed } from "../setup-access";
import { readMessagingSetup } from "../setup-store";
import { assignmentForOwner, type Assignment } from "./service";
import { OWNER_SMS_OWNER_ID } from "../owner-sms/store";

// Never display another workspace's negotiated rates or the founder's carrier cost.
export function smsQuote(
  owner: string,
  version: string,
  raw = process.env.MANAGED_SMS_QUOTES,
) {
  try {
    const item = JSON.parse(raw || "{}")[owner];
    if (
      !version ||
      item?.version !== version ||
      !(Date.parse(item.expires) > Date.now())
    )
      return null;
    const { registration, monthly, inbound, outbound, carrier, limit } = item;
    if (
      ![registration, monthly, inbound, outbound, carrier, limit].every(
        (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000_000,
      )
    )
      return null;
    return {
      registration,
      monthly,
      inbound,
      outbound,
      carrier,
      limit,
      expires: String(item.expires),
    };
  } catch {
    return null;
  }
}

export function shareable(a: Assignment | null) {
  return (
    !!a &&
    a.owner_id !== OWNER_SMS_OWNER_ID &&
    a.registration_kind === "a2p_10dlc" &&
    a.approved_purpose === "service" &&
    !!a.campaign_sid &&
    !!a.messaging_service_sid &&
    a.registration_status === "approved" &&
    a.number_associated &&
    a.verification_source === "twilio_api" &&
    !!a.provider_evidence_reference &&
    !!a.verified_at &&
    Date.parse(a.verified_at) <= Date.now() &&
    Date.parse(a.verified_at) > Date.now() - 86400000
  );
}

export async function publicProgram(id: string, review = false) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) return null;
  const { data, error } = await db
    .from("isv_sending_businesses")
    .select("owner_id,setup_version,verified_at,legal_name")
    .eq("id", id)
    .maybeSingle();
  if (
    error ||
    !data?.verified_at ||
    !managedSetupAllowed(data.owner_id) ||
    !/^[a-f0-9]{64}$/.test(data.setup_version || "")
  )
    return null;
  const [saved, a] = await Promise.all([
    readMessagingSetup(data.owner_id),
    assignmentForOwner(data.owner_id),
  ]);
  if (
    !saved ||
    !a ||
    a.business_id !== id ||
    (!shareable(a) &&
      !(
        review &&
        a.owner_id !== OWNER_SMS_OWNER_ID &&
        a.registration_kind === "a2p_10dlc" &&
        a.approved_purpose === "service" &&
        !a.messaging_enabled &&
        ["submitted", "pending"].includes(a.registration_status)
      )) ||
    saved.version !== data.setup_version ||
    !saved.setup.channels.includes("sms") ||
    saved.setup.businessName !== data.legal_name
  )
    return null;
  return {
    pending: !shareable(a),
    name: saved.setup.businessName,
    number: a.from_number,
    privacy: saved.setup.privacyUrl,
    terms: saved.setup.termsUrl,
    keyword: "JOIN " + saved.version.slice(0, 12).toUpperCase(),
  };
}

export async function serviceUsage(owner: string) {
  const r = await db.rpc("isv_service_usage", { p_owner: owner });
  return !r.error && Number.isSafeInteger(r.data) && r.data >= 0
    ? Number(r.data)
    : null;
}
