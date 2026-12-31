import { reviewCampaignGate } from "@/lib/reviews/campaign-gate";
import { writeAuditLog } from "@/lib/audit";
import {
  isLiveCampaignProvider,
  isLiveOutboundAllowed,
  liveOutboundBlockedMessage,
} from "@/lib/billing/live-outbound";
import { syncCallbackStepToCalendar } from "@/lib/calendar/sync";
import { renderMessage } from "@/lib/campaigns/render-message";
import { ownedConsentRecords } from "@/lib/contacts/owned-consent";
import { evaluateEligibility } from "@/lib/compliance";
import {
  isInQuietHours,
  nextQuietHoursEnd,
} from "@/lib/compliance/quiet-hours";
import { sendToContact } from "@/lib/providers/dispatch-message";
import { loadWorkspaceSettings } from "@/lib/settings/load-workspace";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import {
  attachmentsFromConditions,
  validateAttachmentUpload,
  SMS_MAX_ATTACHMENTS,
  EMAIL_MAX_ATTACHMENTS,
  emailAttachmentsForSend,
  signAttachmentsForSend,
} from "@/lib/campaigns/attachments";
import {
  claimStepRunForExecution,
  releaseStepRunToScheduled,
} from "@/lib/campaigns/step-run-claim";
import { signVoiceAssetUrl, voiceAssetReady } from "@/lib/voice/signed-audio";

export type CampaignStepType =
  | "voicemail"
  | "sms"
  | "email"
  | "avatar_video"
  | "task"
  | "callback"
  | "wait"
  | "retargeting";

export type CampaignBlueprintStep = {
  id: string;
  order: number;
  type: CampaignStepType;
  title: string;
  description?: string;
  delayMinutes?: number;
  dayLabel?: string;
  timeLabel?: string;
  conditions?: Record<string, unknown>;
  payload?: Record<string, unknown>;
};

export async function persistSteps(
  ownerId: string,
  campaignId: string,
  steps: CampaignBlueprintStep[],
) {
  const { data: existingSteps } = await supabaseAdmin
    .from("campaign_steps")
    .select("step_order, type, voice_asset_id, conditions")
    .eq("campaign_id", campaignId)
    .eq("owner_id", ownerId);

  const metaBySlot = new Map<
    string,
    { voiceAssetId?: string | null; conditions: Record<string, unknown> }
  >();
  for (const row of existingSteps ?? []) {
    const voiceAssetId =
      (row as { voice_asset_id?: string | null }).voice_asset_id ||
      ((row as { conditions?: { voiceAssetId?: string } }).conditions
        ?.voiceAssetId ??
        null);
    const existingConditions = ((
      row as { conditions?: Record<string, unknown> }
    ).conditions ?? {}) as Record<string, unknown>;
    const attachments = attachmentsFromConditions(existingConditions);
    if (!voiceAssetId && !attachments.length && !Object.keys(existingConditions).length) continue;
    const key = `${row.type}:${row.step_order}`;
    metaBySlot.set(key, {
      voiceAssetId,
      conditions: {
        ...existingConditions,
        ...(voiceAssetId ? { voiceAssetId } : {}),
        ...(attachments.length ? { attachments } : {}),
      },
    });
  }

  await supabaseAdmin
    .from("campaign_steps")
    .delete()
    .eq("campaign_id", campaignId)
    .eq("owner_id", ownerId);
  if (!steps.length) return [];

  const rows = steps.map((step) => {
    const explicitVoice =
      (step.conditions as { voiceAssetId?: string } | undefined)
        ?.voiceAssetId ?? null;
    const explicitAttachments = attachmentsFromConditions(step.conditions);
    const preserved = metaBySlot.get(`${step.type}:${step.order}`);
    const voiceAssetId = explicitVoice ?? preserved?.voiceAssetId ?? null;
    const attachments =
      explicitAttachments.length > 0
        ? explicitAttachments
        : attachmentsFromConditions(preserved?.conditions);
    const conditions: Record<string, unknown> = {
      ...(step.conditions ?? preserved?.conditions ?? {}),
    };
    if (voiceAssetId) conditions.voiceAssetId = voiceAssetId;
    if (attachments.length) conditions.attachments = attachments;
    else delete conditions.attachments;

    return {
      owner_id: ownerId,
      campaign_id: campaignId,
      step_order: step.order,
      type: step.type,
      title: step.title,
      description: step.description ?? "",
      delay_minutes: step.delayMinutes ?? 0,
      day_label: step.dayLabel ?? null,
      time_label: step.timeLabel ?? null,
      conditions,
      voice_asset_id: voiceAssetId,
      status: "active",
    };
  });

  const { data, error } = await supabaseAdmin
    .from("campaign_steps")
    .insert(rows)
    .select("*");
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function scheduleStepRunsForCampaign(
  ownerId: string,
  campaignId: string,
) {
  const { ensureStepRunsForCampaign } = await import("@/lib/campaigns/enroll");
  return ensureStepRunsForCampaign(ownerId, campaignId);
}

/**
 * Worker: executes step runs whose scheduled_at has passed.
 * In production this is called from a cron (Vercel Cron / Supabase Edge / external scheduler).
 */
type CampaignRunContext = {
  id: string;
  provider?: string | null;
  voice_asset_id?: string | null;
  live_launched?: boolean | null;
  status?: string | null;
  voice_assets?: unknown;
};

async function campaignIdsEligibleForAutoSend(
  ownerId?: string,
): Promise<string[] | null> {
  let query = supabaseAdmin
    .from("campaigns")
    .select("id, provider, live_launched");
  if (ownerId) query = query.eq("owner_id", ownerId);
  const { data, error } = await query;
  if (error?.message?.toLowerCase().includes("live_launched")) {
    return null;
  }
  if (error) throw new Error(error.message);
  return (data ?? [])
    .filter(
      (row) =>
        (row.provider ?? "").trim().toLowerCase() === "mock" ||
        Boolean((row as { live_launched?: boolean }).live_launched),
    )
    .map((row) => row.id as string);
}

export async function runDueStepRuns(
  options: {
    ownerId?: string;
    campaignId?: string;
    recipientIds?: string[];
    limit?: number;
    bypassLaunchGate?: boolean;
  } = {},
) {
  const limit = options.limit ?? 25;
  const selectWithLaunch =
    "*, campaign_steps(*), campaign_recipients(*, contacts(*, consent_records(*)), campaigns(id, provider, voice_asset_id, live_launched, status, voice_assets(*)))";
  const selectWithoutLaunch =
    "*, campaign_steps(*), campaign_recipients(*, contacts(*, consent_records(*)), campaigns(id, provider, voice_asset_id, status, voice_assets(*)))";

  let query = supabaseAdmin
    .from("campaign_step_runs")
    .select(selectWithLaunch)
    .eq("status", "scheduled")
    .lte("scheduled_at", new Date().toISOString())
    .order("scheduled_at", { ascending: true })
    .limit(limit);

  if (options.recipientIds)
    query = query.in("recipient_id", options.recipientIds);
  if (options.ownerId) query = query.eq("owner_id", options.ownerId);
  if (options.campaignId) query = query.eq("campaign_id", options.campaignId);
  else if (!options.bypassLaunchGate) {
    const eligibleCampaignIds = await campaignIdsEligibleForAutoSend(
      options.ownerId,
    );
    if (eligibleCampaignIds && eligibleCampaignIds.length > 0) {
      query = query.in("campaign_id", eligibleCampaignIds);
    } else if (eligibleCampaignIds && eligibleCampaignIds.length === 0) {
      return {
        processed: 0,
        executed: [] as { runId: string; status: string }[],
        summary: {
          sent: 0,
          failed: 0,
          skipped: 0,
          blocked: 0,
          deferredNotLaunched: 0,
          deferredQuietHours: 0,
        },
      };
    }
  }

  let { data: runs, error } = await query;
  // Older DBs without live_launched: fall back and treat every live campaign as not launched.
  if (error?.message?.toLowerCase().includes("live_launched")) {
    let fallback = supabaseAdmin
      .from("campaign_step_runs")
      .select(selectWithoutLaunch)
      .eq("status", "scheduled")
      .lte("scheduled_at", new Date().toISOString())
      .order("scheduled_at", { ascending: true })
      .limit(limit);
    if (options.recipientIds)
      fallback = fallback.in("recipient_id", options.recipientIds);
    if (options.ownerId) fallback = fallback.eq("owner_id", options.ownerId);
    if (options.campaignId)
      fallback = fallback.eq("campaign_id", options.campaignId);
    else if (!options.bypassLaunchGate) {
      const eligibleCampaignIds = await campaignIdsEligibleForAutoSend(
        options.ownerId,
      );
      if (eligibleCampaignIds?.length) {
        fallback = fallback.in("campaign_id", eligibleCampaignIds);
      }
    }
    const retry = await fallback;
    runs = retry.data;
    error = retry.error;
  }
  if (error) throw new Error(error.message);

  const campaignCache = new Map<string, CampaignRunContext | null>();

  async function resolveCampaign(run: {
    campaign_id: string;
    owner_id: string;
    campaign_recipients?: {
      campaigns?: CampaignRunContext | CampaignRunContext[] | null;
    } | null;
  }): Promise<CampaignRunContext | null> {
    if (!campaignCache.has(run.campaign_id)) {
      const { data, error: campError } = await supabaseAdmin
        .from("campaigns")
        .select(
          "id, provider, voice_asset_id, live_launched, status, voice_assets(*)",
        )
        .eq("id", run.campaign_id)
        .eq("owner_id", run.owner_id)
        .maybeSingle();

      if (campError?.message?.toLowerCase().includes("live_launched")) {
        const { data: fallbackRow } = await supabaseAdmin
          .from("campaigns")
          .select("id, provider, voice_asset_id, status, voice_assets(*)")
          .eq("id", run.campaign_id)
          .eq("owner_id", run.owner_id)
          .maybeSingle();
        campaignCache.set(
          run.campaign_id,
          (fallbackRow as CampaignRunContext) ?? null,
        );
      } else {
        campaignCache.set(
          run.campaign_id,
          (data as CampaignRunContext) ?? null,
        );
      }
    }

    return campaignCache.get(run.campaign_id) ?? null;
  }

  const executed: { runId: string; status: string }[] = [];
  const summary = {
    sent: 0,
    failed: 0,
    skipped: 0,
    blocked: 0,
    deferredNotLaunched: 0,
    deferredQuietHours: 0,
  };
  const settingsCache = new Map<
    string,
    Awaited<ReturnType<typeof loadWorkspaceSettings>>
  >();

  async function workspaceFor(ownerId: string) {
    if (!settingsCache.has(ownerId)) {
      settingsCache.set(
        ownerId,
        await loadWorkspaceSettings(ownerId, { outbound: true }),
      );
    }
    return settingsCache.get(ownerId)!;
  }

  for (const run of runs ?? []) {
    const markOwnedRun = (
      id: string,
      status: Parameters<typeof markRun>[1],
      result: Record<string, unknown>,
    ) => markRun(id, status, result, run.owner_id);
    const claimed = await claimStepRunForExecution(run.id, run.owner_id);
    if (!claimed) {
      executed.push({ runId: run.id, status: "skipped_concurrent" });
      summary.skipped += 1;
      continue;
    }

    const step = run.campaign_steps;
    const recipient = run.campaign_recipients;
    const contactRaw = recipient?.contacts;
    const contact = Array.isArray(contactRaw) ? contactRaw[0] : contactRaw;
    const campaign = await resolveCampaign(run);
    if (
      !step ||
      !recipient ||
      !contact ||
      !campaign ||
      step.owner_id !== run.owner_id ||
      recipient.owner_id !== run.owner_id ||
      contact.owner_id !== run.owner_id ||
      recipient.campaign_id !== run.campaign_id ||
      step.campaign_id !== run.campaign_id ||
      !["queued", "sending"].includes(campaign.status ?? "") ||
      recipient.eligibility_status === "blocked" ||
      recipient.delivery_status === "removed"
    ) {
      await markOwnedRun(run.id, "skipped", { reason: "missing entity" });
      executed.push({ runId: run.id, status: "skipped" });
      summary.skipped += 1;
      continue;
    }

    if (
      ![
        "sms",
        "email",
        "voicemail",
        "wait",
        "callback",
        "task",
        "avatar_video",
        "retargeting",
      ].includes(step.type)
    ) {
      await markOwnedRun(run.id, "blocked", { code: "unsupported_channel" });
      executed.push({ runId: run.id, status: "blocked" });
      continue;
    }
    if(['sms','email','voicemail'].includes(step.type)){
      const prior=await supabaseAdmin.from('campaign_steps').select('id').eq('owner_id',run.owner_id).eq('campaign_id',run.campaign_id).lt('step_order',step.step_order);
      const ids=(prior.data??[]).map(s=>s.id);
      const previous=ids.length?await supabaseAdmin.from('campaign_step_runs').select('step_id,status').eq('owner_id',run.owner_id).eq('campaign_id',run.campaign_id).eq('recipient_id',recipient.id).in('step_id',ids):{data:[],error:null};
      if(prior.error||previous.error||ids.some(id=>!(previous.data??[]).some(r=>r.step_id===id))||(previous.data??[]).some(r=>['scheduled','running'].includes(r.status))){await releaseStepRunToScheduled(run.id,run.owner_id,{scheduled_at:new Date(Date.now()+60000).toISOString()});executed.push({runId:run.id,status:'deferred_dependency'});continue;}
      if((previous.data??[]).some(r=>['failed','blocked'].includes(r.status))){await markOwnedRun(run.id,'blocked',{reason:'A previous sequence step requires review.'});executed.push({runId:run.id,status:'blocked'});continue;}
    }

    // Hard gate: live campaigns stay idle until the user clicks "Launch campaign".
    // Cron + automations cannot fire real phones without that explicit launch.
    const launched = Boolean(
      (campaign as { live_launched?: boolean | null } | null)?.live_launched,
    );
    if (
      isLiveCampaignProvider(campaign?.provider) &&
      !launched &&
      !options.bypassLaunchGate
    ) {
      await releaseStepRunToScheduled(run.id, run.owner_id);
      executed.push({ runId: run.id, status: "deferred_not_launched" });
      summary.deferredNotLaunched += 1;
      continue;
    }

    if (!["wait", "task", "callback"].includes(step.type)) {
      const { data: replies, error: replyError } = await supabaseAdmin
        .from("engagement_events")
        .select("id")
        .eq("owner_id", run.owner_id)
        .eq("contact_id", contact.id)
        .in("event_type", ["replied", "callback", "opt_out"])
        .gte(
          "occurred_at",
          recipient.created_at ?? run.created_at ?? run.scheduled_at,
        )
        .limit(1);
      if (replyError) {
        await releaseStepRunToScheduled(run.id, run.owner_id);
        executed.push({ runId: run.id, status: "deferred_reply_check" });
        continue;
      }
      if (replies?.length) {
        await markOwnedRun(run.id, "skipped", {
          reason:
            "Contact responded or opted out after enrollment; review before further outreach.",
        });
        executed.push({ runId: run.id, status: "skipped" });
        summary.skipped++;
        continue;
      }
    }

    const { workspace, profile, brandKit } = await workspaceFor(run.owner_id);

    if (
      isInQuietHours({
        quietHoursStart: workspace.quietHoursStart,
        quietHoursEnd: workspace.quietHoursEnd,
        timeZone: profile.timezone,
      })
    ) {
      const resumeAt = nextQuietHoursEnd({
        quietHoursStart: workspace.quietHoursStart,
        quietHoursEnd: workspace.quietHoursEnd,
        timeZone: profile.timezone,
      });
      await releaseStepRunToScheduled(run.id, run.owner_id, {
        scheduled_at: resumeAt.toISOString(),
      });
      executed.push({ runId: run.id, status: "deferred_quiet_hours" });
      summary.deferredQuietHours += 1;
      continue;
    }

    const eligibility = evaluateEligibility({
      phone: contact.phone,
      dnc: contact.dnc,
      opt_out_requested: contact.opt_out_requested,
      consent_records: ownedConsentRecords(
        (contact.consent_records ?? []) as Array<{
          status: string;
          owner_id?: string;
          contact_id?: string;
          consent_date?: string;
          source?: string;
          proof_reference?: string;
          created_at?: string;
        }>,
        run.owner_id,
        contact.id,
      ),
    });
    const issues = workspace.requireConsentProof
      ? eligibility.issues
      : eligibility.issues.filter(
          (i) => i !== "Missing consent proof/reference",
        );
    if (issues.length) {
      await markOwnedRun(run.id, "blocked", { issues });
      await supabaseAdmin
        .from("campaign_recipients")
        .update({ eligibility_status: "blocked", eligibility_issues: issues })
        .eq("id", recipient.id)
        .eq("owner_id", run.owner_id);
      executed.push({ runId: run.id, status: "blocked" });
      summary.blocked += 1;
      continue;
    }

    if (step.type === "wait") {
      await markOwnedRun(run.id, "sent", { channel: step.type });
      executed.push({ runId: run.id, status: "sent" });
      continue;
    }

    if (step.type === "task" || step.type === "callback") {
      const calendarSync = await syncCallbackStepToCalendar({
        ownerId: run.owner_id,
        contact,
        campaignId: campaign?.id,
        stepRunId: run.id,
        stepTitle: step.title,
        stepDescription: step.description,
        scheduledAt: run.scheduled_at,
        timeLabel: step.time_label,
        stepType: step.type,
      });

      await markOwnedRun(run.id, calendarSync.synced ? "sent" : "blocked", {
        channel: step.type,
        calendarSync: calendarSync.synced ? "created" : calendarSync.reason,
      });
      executed.push({
        runId: run.id,
        status: calendarSync.synced ? "sent" : "blocked",
      });
      continue;
    }

    if (step.type === "avatar_video" || step.type === "retargeting") {
      await markOwnedRun(run.id, "blocked", {
        code: "unsupported_channel",
        error: "This channel has no configured delivery integration.",
      });
      executed.push({ runId: run.id, status: "blocked" });
      summary.blocked++;
      continue;
    }

    const channel: "voicemail" | "sms" | "email" =
      step.type === "voicemail"
        ? "voicemail"
        : step.type === "sms"
          ? "sms"
          : "email";

    // Preserve explicit Gmail selection for email; never replace it with Resend.
    const preferredProvider =
      campaign?.provider === "mock"
        ? "mock"
        : channel === "voicemail"
          ? campaign?.provider || undefined
          : channel === "email" && campaign?.provider === "gmail" ? "gmail" : undefined;

    // Demo / pre-launch kill-switch: never auto-deliver live SMS / RVM / email.
    if (
      isLiveCampaignProvider(campaign?.provider) &&
      !isLiveOutboundAllowed() &&
      (channel === "voicemail" || channel === "sms" || channel === "email")
    ) {
      await markOwnedRun(run.id, "skipped", {
        error: liveOutboundBlockedMessage(),
        code: "live_outbound_paused",
      });
      executed.push({ runId: run.id, status: "skipped" });
      continue;
    }

    // Live campaigns must not silently mock SMS/email when credentials are missing.
    if (campaign?.provider !== "mock") {
      const liveProviders = (
        await import("@/lib/providers/registry")
      ).isLiveProvidersConfigured();
      if (channel === "sms" && !liveProviders.sms) {
        await markOwnedRun(run.id, "failed", {
          error:
            "Twilio SMS is not configured. Add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER.",
        });
        executed.push({ runId: run.id, status: "failed" });
        continue;
      }
      if (channel === "email" && preferredProvider !== "gmail" && !liveProviders.email) {
        await markOwnedRun(run.id, "failed", {
          error:
            "No email sender is available. Connect or select an authorized email sender.",
        });
        executed.push({ runId: run.id, status: "failed" });
        continue;
      }
      if (channel === "voicemail" && !liveProviders.voicemail) {
        await markOwnedRun(run.id, "failed", {
          error: "Slybroadcast is not configured for ringless voicemail.",
        });
        executed.push({ runId: run.id, status: "failed" });
        continue;
      }

      const { assertCanSendChannel } = await import(
        "@/lib/billing/plan-limits"
      );
      const quota = await assertCanSendChannel(run.owner_id, channel);
      if (!quota.ok) {
        await markOwnedRun(run.id, "failed", {
          error: quota.error,
          code: quota.code,
          planId: quota.usage.planId,
        });
        executed.push({ runId: run.id, status: "failed" });
        continue;
      }
    }

    let audioUrl: string | undefined;
    if (channel === "voicemail") {
      const stepVoiceId =
        (step as { voice_asset_id?: string | null }).voice_asset_id ||
        (step.conditions as { voiceAssetId?: string } | null)?.voiceAssetId ||
        null;

      let voiceAsset: {
        id: string;
        approved?: boolean;
        storage_path?: string;
        audio_url?: string | null;
      } | null = null;

      if (stepVoiceId) {
        const { data: stepVoice } = await supabaseAdmin
          .from("voice_assets")
          .select("id, approved, storage_path, audio_url")
          .eq("id", stepVoiceId)
          .eq("owner_id", run.owner_id)
          .maybeSingle();
        voiceAsset = stepVoice;
      }

      if (!voiceAsset) {
        if (campaign?.voice_asset_id) {
          const { data: ownedVoice } = await supabaseAdmin
            .from("voice_assets")
            .select("id, approved, storage_path, audio_url")
            .eq("id", campaign.voice_asset_id)
            .eq("owner_id", run.owner_id)
            .maybeSingle();
          voiceAsset = ownedVoice;
        }
      }

      if (!voiceAssetReady(voiceAsset)) {
        await markOwnedRun(run.id, "failed", {
          error:
            "This voicemail step needs an approved voice recording. Link one in Voice Scripts (Use for campaign) - each voicemail step can have its own recording.",
        });
        executed.push({ runId: run.id, status: "failed" });
        continue;
      }
      audioUrl = (await signVoiceAssetUrl(voiceAsset)) ?? undefined;
      if (!audioUrl) {
        await markOwnedRun(run.id, "failed", {
          error: "Unable to sign voice recording URL.",
        });
        executed.push({ runId: run.id, status: "failed" });
        continue;
      }
    }

    // A review status can only add a restriction after the normal compliance gates above.
    const reviewKind=(step.conditions as Record<string,unknown>|null)?.reviewRequest;
    if (reviewKind) {
      try {
        const freshCampaign=await resolveCampaign(run);
        const decision=await reviewCampaignGate(run.owner_id,contact.id,run.id,reviewKind,{
          enabled:brandKit?.reviewRequestsEnabled ?? true,
          consented:issues.length === 0,
          optedOut:Boolean(contact.dnc || contact.opt_out_requested),
          campaignRunning:Boolean(freshCampaign && ["queued","sending"].includes(freshCampaign.status ?? "")),
        });
        if(!decision.send){await markOwnedRun(run.id,"skipped",{reason:decision.reason});executed.push({runId:run.id,status:"skipped"});summary.skipped++;continue;}
      } catch {await releaseStepRunToScheduled(run.id,run.owner_id);executed.push({runId:run.id,status:"deferred_review_check"});continue;}
    }
    const mergeCtx = {
      contact: {
        first_name: contact.first_name,
        last_name: contact.last_name,
        phone: contact.phone,
        email: contact.email,
        notes: contact.notes,
        source: contact.source,
        type: contact.type,
        preferred_area: contact.preferred_area,
        property_address: contact.property_address,
        budget: contact.budget,
      },
      agentName: workspace.defaultSenderName || profile.fullName,
      agentPhone: profile.phone,
      agentEmail: brandKit?.email,
      zillowReviewUrl: brandKit?.zillowReviewUrl,
      businessAddress: brandKit?.address,
      brokerage: workspace.name,
      // Prefer contact area - never use industry label ("Real Estate") as a place name
      marketArea: contact.preferred_area || undefined,
      city: contact.preferred_area || undefined,
    };

    const rendered = renderMessage(
      channel,
      step.description ?? "",
      step.title ?? "",
      mergeCtx,
    );
    if (!rendered.ok) {
      await markOwnedRun(run.id, "failed", {
        code: "invalid_message",
        error: "Review the personalized message preview.",
        issues: rendered.issues,
      });
      executed.push({ runId: run.id, status: "failed" });
      summary.failed++;
      continue;
    }
    const outboundBody = rendered.body;
    const outboundSubject = rendered.subject ?? undefined;

    const stepAttachments = attachmentsFromConditions(
      (step.conditions as Record<string, unknown> | null) ?? undefined,
    );
    let mediaUrls: string[] | undefined;
    let emailAttachments:
      | Array<{ filename: string; content: string }>
      | undefined;

    const attachmentIssues=stepAttachments.map(file=>validateAttachmentUpload({mimeType:file.mimeType,sizeBytes:file.sizeBytes??0,channel:channel === "sms"?"sms":"email"})).filter(Boolean);
    if (stepAttachments.length > (channel === "sms" ? SMS_MAX_ATTACHMENTS : EMAIL_MAX_ATTACHMENTS)) attachmentIssues.push("Too many attachments for the selected channel.");
    if(attachmentIssues.length){await markOwnedRun(run.id,"blocked",{issues:attachmentIssues});executed.push({runId:run.id,status:"blocked"});summary.blocked++;continue;}
    if((step.conditions as Record<string,unknown>|null)?.resourceKey && (!stepAttachments.length || channel !== "email")) {await markOwnedRun(run.id,"blocked",{reason:"Review, brand and attach the required planning PDF before using this resource step."});executed.push({runId:run.id,status:"blocked"});summary.blocked++;continue;}
    try {
    if (channel === "sms" && stepAttachments.length) {
      mediaUrls = await signAttachmentsForSend(run.owner_id, stepAttachments);
      if (!mediaUrls.length) {
        await markOwnedRun(run.id, "failed", {
          error:
            "Could not sign MMS attachment URL. Re-upload the image on this step.",
        });
        executed.push({ runId: run.id, status: "failed" });
        continue;
      }
    }

    if (channel === "email" && stepAttachments.length) {
      emailAttachments = await emailAttachmentsForSend(
        run.owner_id,
        stepAttachments,
      );
      if (!emailAttachments.length) {
        await markOwnedRun(run.id, "failed", {
          error:
            "Could not load email attachment. Re-upload the file on this step.",
        });
        executed.push({ runId: run.id, status: "failed" });
        continue;
      }
    }

    } catch {await markOwnedRun(run.id,"failed",{reason:"A selected attachment could not be verified or loaded. Nothing was sent."});executed.push({runId:run.id,status:"failed"});summary.failed++;continue;}
    const sendResult = await sendToContact({
      ownerId: run.owner_id,
      contact: {
        id: contact.id,
        phone: contact.phone,
        email: contact.email,
      },
      channel,
      campaignId: campaign?.id ?? recipient.campaign_id,
      recipientId: recipient.id,
      stepId: step.id,
      idempotencyKey: `campaign-step-${run.id}`,
      body: outboundBody,
      subject: outboundSubject,
      audioUrl,
      mediaUrls,
      emailAttachments,
      providerId: preferredProvider,
      recordEngagement: true,
    });

    if (sendResult.skipped) {
      await markOwnedRun(run.id, "skipped", { reason: sendResult.skipReason });
      executed.push({ runId: run.id, status: "skipped" });
      continue;
    }

    if (sendResult.ok) {
      await markOwnedRun(run.id, "sent", {
        providerMessageId: sendResult.providerMessageId,
        status: sendResult.status,
        simulated: sendResult.status === "mock_sent",
      });
      await supabaseAdmin
        .from("campaign_recipients")
        .update({
          delivery_status:
            sendResult.status === "mock_sent"
              ? "mock_sent"
              : sendResult.status === "queued"
                ? "queued"
                : "sent",
          provider_message_id: sendResult.providerMessageId ?? null,
        })
        .eq("id", recipient.id)
        .eq("owner_id", run.owner_id);

      if (
        (channel === "sms" || channel === "voicemail") &&
        sendResult.status !== "mock_sent" &&
        campaign?.provider !== "mock"
      ) {
        const { billPaygUsage } = await import("@/lib/billing/payg-usage");
        await billPaygUsage({
          ownerId: run.owner_id,
          channel,
          idempotencyKey: `payg-${channel}-${run.id}-${sendResult.providerMessageId ?? "ok"}`,
          simulated: false,
          metadata: {
            campaignId: String(campaign?.id ?? ""),
            runId: String(run.id),
          },
        }).catch(() => undefined);
      }
    } else {
      await markOwnedRun(run.id, "failed", { error: sendResult.error });
    }
    const finalStatus = sendResult.ok ? "sent" : "failed";
    executed.push({ runId: run.id, status: finalStatus });
    if (sendResult.ok) summary.sent += 1;
    else summary.failed += 1;
  }

  await writeAuditLog({
    ownerId: options.ownerId ?? "system",
    action: "CAMPAIGN_RUNNER_TICK",
    entityType: "campaign_step_run",
    entityId: null,
    metadata: { processed: executed.length, summary },
  }).catch(() => undefined);

  return { processed: executed.length, executed, summary };
}

async function markRun(
  id: string,
  status: "running" | "sent" | "skipped" | "failed" | "blocked",
  result: Record<string, unknown>,
  ownerId: string,
) {
  await supabaseAdmin
    .from("campaign_step_runs")
    .update({ status, executed_at: new Date().toISOString(), result })
    .eq("id", id)
    .eq("owner_id", ownerId);
}
