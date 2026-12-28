import { readDelivery } from "@/lib/delivery/store";
import { summarizeDelivery } from "@/lib/delivery/metrics";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import {
  sequenceSummary,
  type LibraryCampaign,
  type LibraryStep,
  type LibraryRecipient,
  type LibraryRun,
  type LibraryEvent,
} from "./library-data";
import { ownedRows } from "@/lib/delivery/owned-rows";
export { ownedRows } from "@/lib/delivery/owned-rows";
type SavedMetadata = {
  entity_id: string;
  created_at: string;
  metadata?: {
    blueprint?: { id?: string; description?: string; audience?: string; goals?: string[] };
  };
};
async function savedMetadata(ownerId: string) {
  const rows = await ownedRows<SavedMetadata>(
    "audit_logs",
    "id, entity_id, created_at, metadata",
    ownerId,
    undefined,
    { entity_type: "campaign" },
  ).catch(() => []);
  const map = new Map<
    string,
    { editorKind?: "newsletter"; description?: string; audience?: string; goals?: string[] }
  >();
  for (const row of rows.sort((a, b) =>
    (b.created_at ?? "").localeCompare(a.created_at ?? ""),
  )) {
    const bp = row.metadata?.blueprint;
    if (bp && !map.has(row.entity_id))
      map.set(row.entity_id, {
        ...(bp.id?.startsWith("newsletter-") ? { editorKind: "newsletter" as const } : {}),
        description:
          typeof bp.description === "string" ? bp.description : undefined,
        audience: typeof bp.audience === "string" ? bp.audience : undefined,
        goals: Array.isArray(bp.goals)
          ? bp.goals.filter((g): g is string => typeof g === "string")
          : undefined,
      });
  }
  return map;
}
export async function readLibrary(ownerId: string) {
  const [campaigns, steps, recipients, metadata, removed] = await Promise.all([
    ownedRows<
      Omit<
        LibraryCampaign,
        "enrollmentCount" | "stepCount" | "durationMinutes" | "channels"
      >
    >("campaigns", "*", ownerId),
    ownedRows<LibraryStep>(
      "campaign_steps",
      "id, campaign_id, step_order, type, delay_minutes",
      ownerId,
    ),
    ownedRows<LibraryRecipient>(
      "campaign_recipients",
      "id, campaign_id, contact_id",
      ownerId,
    ),
    savedMetadata(ownerId),
    ownedRows<{ campaign_id: string }>("campaign_editor_drafts", "campaign_id", ownerId, undefined, { state: "removed" }, "campaign_id"),
  ]);
  const removedIds = new Set(removed.map(row => row.campaign_id));
  return campaigns.filter(campaign => !removedIds.has(campaign.id)).map((c) => ({
    ...c,
    ...metadata.get(c.id),
    ...sequenceSummary(steps.filter((s) => s.campaign_id === c.id)),
    enrollmentCount: new Set(
      recipients.filter((r) => r.campaign_id === c.id).map((r) => r.contact_id),
    ).size,
  }));
}
export async function isRemovedCampaignDraft(ownerId: string, campaignId: string) {
  const { data, error } = await supabaseAdmin.from("campaign_editor_drafts")
    .select("campaign_id")
    .eq("owner_id", ownerId).eq("campaign_id", campaignId).eq("state", "removed").maybeSingle();
  if (error) throw new Error("Campaign information is temporarily unavailable.");
  return Boolean(data);
}
export async function readPreview(ownerId: string, campaignId: string) {
  const { data: campaign, error } = await supabaseAdmin
    .from("campaigns")
    .select("*")
    .eq("id", campaignId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error)
    throw new Error(
      "Campaign information is temporarily unavailable. Please try again.",
    );
  if (!campaign || await isRemovedCampaignDraft(ownerId, campaignId)) return null;
  const [steps, recipients, runs, events, contacts, metadata] =
    await Promise.all([
      ownedRows<LibraryStep>("campaign_steps", "*", ownerId, campaignId),
      ownedRows<LibraryRecipient>(
        "campaign_recipients",
        "id, campaign_id, contact_id, eligibility_status, delivery_status, updated_at",
        ownerId,
        campaignId,
      ),
      ownedRows<LibraryRun>(
        "campaign_step_runs",
        "id, step_id, recipient_id, status, scheduled_at, executed_at",
        ownerId,
        campaignId,
      ),
      ownedRows<LibraryEvent>(
        "engagement_events",
        "id, event_type, contact_id, occurred_at",
        ownerId,
        campaignId,
      )
        .then((data) => ({ data, available: true }))
        .catch(() => ({ data: [] as LibraryEvent[], available: false })),
      ownedRows<NonNullable<LibraryRecipient["contact"]>>(
        "contacts",
        "id, first_name, last_name, email, phone",
        ownerId,
      ),
      savedMetadata(ownerId),
    ]);
  const evidence = await readDelivery(ownerId)
    .then((d) =>
      summarizeDelivery(d.records.filter((r) => r.campaign_id === campaignId)),
    )
    .catch(() => null);
  const byId = new Map(contacts.map((c) => [c.id, c]));
  return {
    campaign: {
      ...campaign,
      ...metadata.get(campaign.id),
      ...sequenceSummary(steps),
      enrollmentCount: new Set(recipients.map((r) => r.contact_id)).size,
    },
    steps: steps.sort((a, b) => a.step_order - b.step_order),
    recipients: recipients.map((r) => ({
      ...r,
      contact: byId.get(r.contact_id) ?? null,
    })),
    runs,
    engagement: events.data,
    performanceAvailable: !!evidence,
    deliveryMetrics: evidence
      ? {
          sent: evidence.sent,
          delivered: evidence.delivered,
          opened: evidence.opened,
          replied: evidence.replied,
        }
      : undefined,
  };
}
