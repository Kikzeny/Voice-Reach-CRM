import { isRemovedCampaignDraft } from "@/lib/campaigns/library-server";
import { readDelivery } from "@/lib/delivery/store";
import { summarizeDelivery } from "@/lib/delivery/metrics";
import { apiError, apiOk, withApiHandler } from "@/lib/api-response";
import { requireUserId } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { rebuildScheduledStepRuns } from "@/lib/campaigns/enroll";
import {
  isLiveCampaignProvider,
  isLiveOutboundAllowed,
  liveOutboundBlockedMessage,
} from "@/lib/billing/live-outbound";
import { linkVoiceAssetToCampaign } from "@/lib/campaigns/link-voice";
import { isUuid } from "@/lib/contacts/is-uuid";
import { assertCanSendChannel } from "@/lib/billing/plan-limits";
import { gmailPilotCampaignReadiness } from "@/lib/providers/gmail-campaign-readiness";
import { campaignSmsReadiness } from "@/lib/messaging/isv/service";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { z } from "zod";

type RouteContext = { params: Promise<{ campaignId: string }> };

function requireCampaignUuid(campaignId: string) {
  if (!isUuid(campaignId)) {
    return apiError(
      "Invalid campaign id. Create a campaign in Campaigns, then link your voice.",
      {
        status: 400,
        code: "invalid_campaign_id",
      },
    );
  }
  return null;
}

export const GET = withApiHandler<RouteContext>(async (_request, context) => {
  const ownerId = await requireUserId();
  const { campaignId } = await context.params;
  const invalid = requireCampaignUuid(campaignId);
  if (invalid) return invalid;

  if (await isRemovedCampaignDraft(ownerId, campaignId)) return apiError("Campaign not found.", { status: 404 });
  const [campaignRes, stepsRes, recipientsRes, runsRes, engagementRes] =
    await Promise.all([
      supabaseAdmin
        .from("campaigns")
        .select(
          "*, voice_assets(id, owner_id, title, approved, storage_path, audio_url)",
        )
        .eq("id", campaignId)
        .eq("owner_id", ownerId)
        .maybeSingle(),
      supabaseAdmin
        .from("campaign_steps")
        .select("*")
        .eq("campaign_id", campaignId)
        .eq("owner_id", ownerId)
        .order("step_order", { ascending: true }),
      supabaseAdmin
        .from("campaign_recipients")
        .select(
          "id, eligibility_status, eligibility_issues, delivery_status, provider_message_id, updated_at, contacts(id, owner_id, first_name, last_name, phone, email, dnc, category, type)",
        )
        .eq("campaign_id", campaignId)
        .eq("owner_id", ownerId)
        .order("updated_at", { ascending: false }),
      supabaseAdmin
        .from("campaign_step_runs")
        .select(
          "id, step_id, recipient_id, status, scheduled_at, executed_at, result",
        )
        .eq("campaign_id", campaignId)
        .eq("owner_id", ownerId)
        .order("scheduled_at", { ascending: true }),
      supabaseAdmin
        .from("engagement_events")
        .select("id, event_type, channel, contact_id, occurred_at, score")
        .eq("campaign_id", campaignId)
        .eq("owner_id", ownerId)
        .order("occurred_at", { ascending: false })
        .limit(200),
    ]);

  if (campaignRes.error)
    return apiError(campaignRes.error.message, { status: 500 });
  if (!campaignRes.data)
    return apiError("Campaign not found", { status: 404, code: "not_found" });

  if ([stepsRes, recipientsRes, runsRes, engagementRes].some((r) => r.error))
    return apiError("Campaign evidence is temporarily unavailable.", {
      status: 503,
    });
  const deliveryMetrics = await readDelivery(ownerId)
    .then((d) =>
      summarizeDelivery(d.records.filter((r) => r.campaign_id === campaignId)),
    )
    .catch(() => null);
  const recipients = (recipientsRes.data ?? []).map((r) => {
    const contact = Array.isArray(r.contacts) ? r.contacts[0] : r.contacts;
    return { ...r, contacts: contact?.owner_id === ownerId ? contact : null };
  });
  const runs = runsRes.data ?? [];

  const counts = {
    total: recipients.length,
    eligible: recipients.filter((r) => r.eligibility_status === "eligible")
      .length,
    blocked: recipients.filter(
      (r) =>
        r.eligibility_status === "blocked" || r.delivery_status === "blocked",
    ).length,
    sent: deliveryMetrics?.sent ?? null,
    failed: recipients.filter((r) => r.delivery_status === "failed").length,
    notSent: recipients.filter((r) => r.delivery_status === "not_sent").length,
  };

  const blockedReport = recipients
    .filter(
      (r) =>
        r.eligibility_status === "blocked" ||
        r.delivery_status === "blocked" ||
        (Array.isArray(r.eligibility_issues) &&
          r.eligibility_issues.length > 0),
    )
    .map((r) => {
      const contact = Array.isArray(r.contacts) ? r.contacts[0] : r.contacts;
      return {
        id: r.id,
        contactId: contact?.id ?? null,
        name: contact
          ? `${contact.first_name ?? ""} ${contact.last_name ?? ""}`.trim()
          : "Contact",
        phone: contact?.phone ?? "",
        email: contact?.email ?? "",
        dnc: contact?.dnc ?? false,
        issues: Array.isArray(r.eligibility_issues) ? r.eligibility_issues : [],
        deliveryStatus: r.delivery_status,
        eligibilityStatus: r.eligibility_status,
        updatedAt: r.updated_at,
      };
    });

  const runCounts = {
    total: runs.length,
    scheduled: runs.filter((r) => r.status === "scheduled").length,
    sent: runs.filter((r) => r.status === "sent").length,
    failed: runs.filter((r) => r.status === "failed").length,
    blocked: runs.filter((r) => r.status === "blocked").length,
    skipped: runs.filter((r) => r.status === "skipped").length,
  };

  const nowMs = Date.now();
  const scheduledRuns = runs.filter((r) => r.status === "scheduled");
  const dueNow = scheduledRuns.filter(
    (r) => new Date(r.scheduled_at).getTime() <= nowMs,
  );
  const nextScheduledMs =
    scheduledRuns.length > 0
      ? Math.min(
          ...scheduledRuns.map((r) => new Date(r.scheduled_at).getTime()),
        )
      : null;

  const liveOutboundAllowed = isLiveOutboundAllowed();
  const campaignRow = campaignRes.data;
  const diagnostics = {
    liveOutboundAllowed,
    cronConfigured: Boolean(process.env.CRON_SECRET?.trim()),
    campaignProvider: campaignRow.provider,
    liveLaunched: Boolean(
      (campaignRow as { live_launched?: boolean }).live_launched,
    ),
    status: campaignRow.status,
    scheduledDueNow: dueNow.length,
    scheduledWaiting: scheduledRuns.length - dueNow.length,
    nextScheduledAt: nextScheduledMs
      ? new Date(nextScheduledMs).toISOString()
      : null,
    hint: !liveOutboundAllowed
      ? "Set ALLOW_LIVE_OUTBOUND=true in Vercel and redeploy."
      : campaignRow.provider === "mock"
        ? "Simulation mode — switch to Live and Launch for real delivery, or use Run sequence (Live) to test."
        : !Boolean((campaignRow as { live_launched?: boolean }).live_launched)
          ? "Live but not launched — cron and Run scheduler will not deliver until you click Launch campaign. Run sequence (Live) can still send an immediate test."
          : !Boolean(process.env.CRON_SECRET?.trim()) && dueNow.length > 0
            ? "Steps are due now but Vercel cron is not authenticated — set CRON_SECRET in Vercel, or click Run scheduler."
            : scheduledRuns.length > 0 && dueNow.length === 0
              ? "No steps are due yet — use Run sequence (Live) for an immediate test, or wait for Next send."
              : dueNow.length > 0
                ? `${dueNow.length} step(s) due — cron runs every minute when CRON_SECRET is set, or click Run scheduler.`
                : null,
  };

  return apiOk({
    campaign: {
      ...campaignRes.data,
      voice_assets:
        campaignRes.data.voice_assets?.owner_id === ownerId
          ? campaignRes.data.voice_assets
          : null,
    },
    steps: stepsRes.data ?? [],
    recipients,
    runs,
    engagement: engagementRes.data ?? [],
    counts,
    deliveryMetrics,
    runCounts,
    blockedReport,
    diagnostics,
  });
});

const PatchSchema = z.object({
  voiceAssetId: z.string().uuid().nullable().optional(),
  /** When set with voiceAssetId, link that recording to this voicemail step */
  stepId: z.string().uuid().optional().nullable(),
  assignmentConfirmed: z.boolean().optional(),
  name: z.string().min(1).optional(),
  /** mock = simulation; any other id (e.g. slybroadcast) = live when ALLOW_LIVE_OUTBOUND=true */
  provider: z.string().min(1).optional(),
  /**
   * Explicit launch gate. Cron will not auto-deliver LIVE campaigns until this is true.
   * Pause by setting false - scheduled runs stay queued but will not fire.
   */
  liveLaunched: z.boolean().optional(),
});

export const PATCH = withApiHandler<RouteContext>(async (request, context) => {
  const ownerId = await requireUserId();
  const { campaignId } = await context.params;
  const invalid = requireCampaignUuid(campaignId);
  if (invalid) return invalid;
  const body = PatchSchema.parse(await request.json());

  if (body.provider !== undefined) {
    // Changing sender must never silently leave an already launched campaign active.
    const current=await supabaseAdmin.from("campaigns").select("provider,live_launched").eq("id",campaignId).eq("owner_id",ownerId).maybeSingle();
    if(current.error||!current.data)return apiError("Campaign could not be verified.",{status:404});
    if(current.data.live_launched&&current.data.provider!==body.provider&&(body.provider==="gmail"||current.data.provider==="gmail")&&body.provider!=="mock")return apiError("Pause this campaign before changing its sender.",{status:409});
    if(body.provider==="gmail"){
      const ready=await gmailPilotCampaignReadiness(ownerId,campaignId,false);
      if(ready.issue)return apiError(ready.issue,{status:409,code:"gmail_not_ready"});
    }
  }

  if (body.liveLaunched) {
    if (!isLiveOutboundAllowed()) {
      return apiError(liveOutboundBlockedMessage(), {
        status: 403,
        code: "live_outbound_paused",
      });
    }

    const { data: current, error: campaignError } = await supabaseAdmin
      .from("campaigns")
      .select("provider")
      .eq("id", campaignId)
      .eq("owner_id", ownerId)
      .maybeSingle();
    if (campaignError) return apiError("Campaign could not be verified.", { status: 503 });
    if (!current) return apiError("Campaign not found.", { status: 404 });

    if (!isLiveCampaignProvider(body.provider ?? current.provider ?? "mock")) {
      return apiError(
        "Switch this campaign to Live before launching. Simulation campaigns do not need Launch.",
        { status: 400, code: "not_live_campaign" },
      );
    }

    if((body.provider??current.provider)==="gmail"){
      const quota=await assertCanSendChannel(ownerId,"email");
      if(!quota.ok)return apiError(quota.error??"Email sending allowance could not be verified.",{status:403,code:"gmail_plan_required"});
      const ready=await gmailPilotCampaignReadiness(ownerId,campaignId,true);
      if(ready.issue)return apiError(ready.issue,{status:409,code:"gmail_not_ready"});
    }

    const { data: smsStep, error: stepsError } = await supabaseAdmin
      .from("campaign_steps")
      .select("id")
      .eq("owner_id", ownerId)
      .eq("campaign_id", campaignId)
      .eq("type", "sms")
      .limit(1)
      .maybeSingle();
    if (stepsError) return apiError("Campaign steps could not be verified.", { status: 503 });
    if (smsStep) {
      const readiness = await campaignSmsReadiness(ownerId).catch(() => null);
      if (readiness === null) {
        return apiError("Your SMS sender could not be verified. Try again before launching.", {
          status: 503,
          code: "campaign_sms_check_unavailable",
        });
      }
      if (readiness === "disabled") {
        return apiError("Campaign texting is paused. You can keep editing this draft.", {
          status: 409,
          code: "campaign_sms_disabled",
        });
      }
      if (readiness === "setup_required") {
        return apiError("This campaign has a text step. Check your marketing sender in Settings → Messaging, or remove the text step to launch without SMS.", {
          status: 409,
          code: "campaign_sms_sender_required",
        });
      }
    }
  }

  let linkResult: Awaited<ReturnType<typeof linkVoiceAssetToCampaign>> | null =
    null;

  if (body.voiceAssetId) {
    const assignedCampaign = await supabaseAdmin
      .from("campaigns")
      .select("live_launched,provider,voice_asset_id")
      .eq("owner_id", ownerId)
      .eq("id", campaignId)
      .maybeSingle();
    if (assignedCampaign.error)
      return apiError("Campaign could not be verified.", { status: 503 });
    if (!assignedCampaign.data)
      return apiError("Campaign not found.", { status: 404 });
    if (assignedCampaign.data.live_launched && !body.assignmentConfirmed)
      return apiError("Confirm the recording change for this live campaign.", {
        status: 409,
      });
    if(body.stepId){
      const existingStep=await supabaseAdmin.from("campaign_steps").select("id,type,voice_asset_id,conditions").eq("owner_id",ownerId).eq("campaign_id",campaignId).eq("id",body.stepId).maybeSingle();
      if(existingStep.error)return apiError("The campaign step could not be verified.",{status:503});
      if(!existingStep.data || existingStep.data.type!=="voicemail")return apiError("Select a voicemail step on this campaign.",{status:400});
      const previous=existingStep.data.voice_asset_id || existingStep.data.conditions?.voiceAssetId;
      if(previous && previous!==body.voiceAssetId && !body.assignmentConfirmed)return apiError("Confirm replacing the recording on this campaign step.",{status:409});
    }else if(assignedCampaign.data.voice_asset_id && assignedCampaign.data.voice_asset_id!==body.voiceAssetId && !body.assignmentConfirmed)return apiError("Confirm replacing this campaign recording.",{status:409});
    const { data: asset, error: assetError } = await supabaseAdmin
      .from("voice_assets")
      .select("id, approved, storage_path")
      .eq("id", body.voiceAssetId)
      .eq("owner_id", ownerId)
      .maybeSingle();

    if (assetError) return apiError("Recording could not be verified.", { status: 503 });
    if (!asset) return apiError("Voice asset not found", { status: 404 });
    if (!asset.storage_path?.startsWith(`${ownerId}/`))
      return apiError("Recording storage could not be verified.", {
        status: 400,
      });
    if(assignedCampaign.data.provider==="slybroadcast" && !/\.(mp3|wav|m4a)$/i.test(asset.storage_path))return apiError("This provider requires MP3, WAV or M4A audio. Keep this version and upload a compatible recording before assigning it.",{status:400});
    if (!asset.approved) {
      return apiError(
        "Approve the voice recording before linking it to a campaign.",
        {
          status: 400,
          code: "voice_asset_not_approved",
        },
      );
    }

    try {
      linkResult = await linkVoiceAssetToCampaign({
        ownerId,
        campaignId,
        voiceAssetId: body.voiceAssetId,
        stepId: body.stepId,
      });
    } catch (e) {
      return apiError(e instanceof Error ? e.message : "Could not link voice", {
        status: 400,
      });
    }
  } else if (body.voiceAssetId === null) {
    // Explicit unlink of campaign default only
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (body.voiceAssetId === null) updates.voice_asset_id = null;
  if (body.name) updates.name = body.name;
  if (body.provider !== undefined) {
    if (isLiveCampaignProvider(body.provider) && !isLiveOutboundAllowed()) {
      return apiError(liveOutboundBlockedMessage(), {
        status: 403,
        code: "live_outbound_paused",
      });
    }
    updates.provider = body.provider;
    if(body.provider==="gmail"&&!body.liveLaunched)updates.live_launched=false;
    // Switching to Simulation always clears the launch gate
    if (!isLiveCampaignProvider(body.provider)) {
      updates.live_launched = false;
    }
  }
  if (body.liveLaunched !== undefined) {
    if (body.liveLaunched) {
      updates.live_launched = true;
      updates.status = "sending";
      await rebuildScheduledStepRuns(ownerId, campaignId);
    } else {
      updates.live_launched = false;
    }
  }

  const { data, error } = await supabaseAdmin
    .from("campaigns")
    .update(updates)
    .eq("id", campaignId)
    .eq("owner_id", ownerId)
    .select("*, voice_assets(id, owner_id, title, approved, storage_path)")
    .single();

  // Older DBs may not have live_launched yet
  if (error?.message?.toLowerCase().includes("live_launched")) {
    const fallbackUpdates = { ...updates };
    delete fallbackUpdates.live_launched;
    if (body.liveLaunched === true) {
      return apiError(
        "Run supabase/schema-campaign-launch.sql in Supabase first (adds live_launched column), then Launch again.",
        { status: 400, code: "migration_required" },
      );
    }
    const retry = await supabaseAdmin
      .from("campaigns")
      .update(fallbackUpdates)
      .eq("id", campaignId)
      .eq("owner_id", ownerId)
      .select("*, voice_assets(id, owner_id, title, approved, storage_path)")
      .single();
    if (retry.error) return apiError(retry.error.message, { status: 500 });
    if (!retry.data) return apiError("Campaign not found", { status: 404 });
    await writeAuditLog({
      ownerId,
      action: "CAMPAIGN_UPDATED",
      entityType: "campaign",
      entityId: campaignId,
      metadata: { ...body, linkResult },
    });
    return apiOk({ campaign: retry.data, link: linkResult });
  }

  if (error) return apiError(error.message, { status: 500 });
  if (!data) return apiError("Campaign not found", { status: 404 });

  await writeAuditLog({
    ownerId,
    action:
      body.liveLaunched === true
        ? "CAMPAIGN_LAUNCHED"
        : body.liveLaunched === false
          ? "CAMPAIGN_PAUSED"
          : "CAMPAIGN_UPDATED",
    entityType: "campaign",
    entityId: campaignId,
    metadata: {
      ...body,
      linkResult,
      actionKind:
        body.liveLaunched === true
          ? "launched"
          : body.liveLaunched === false
            ? "paused"
            : "updated",
    },
  });

  return apiOk({ campaign: data, link: linkResult });
});
