"use client";

import { useWorkspaceBrandStyle } from "@/components/branding/workspace-brand-provider";
import { AddCampaignPeopleModal } from "@/components/campaigns/add-campaign-people-modal";
import { useAuth } from "@clerk/nextjs";
import { EditCampaignStepModal } from "@/components/crm/edit-campaign-step-modal";
import { campaignFromApi, createBlankCampaign } from "@/lib/crm/campaign-blueprint";
import { campaignDurationFromSteps } from "@/lib/crm/campaign-steps";
import { useCampaignDraft } from "@/lib/hooks/use-campaign-draft";
import type { CampaignDefinition } from "@/lib/crm/types";
import { campaignCollection } from "./campaign-collections";
import { PersonalizedPreviewModal } from "./personalized-preview-modal";
import { TestCampaignRunModal } from "@/components/campaigns/test-campaign-run-modal";
import Image from "next/image";
import "./campaign-studio.css";
import { LuxuryCard } from "@/components/crm/luxury-card";
import { EngagementTimeline } from "@/components/engagement/engagement-timeline";
import { Icon as SharedIcon } from "@/components/ui/icon";
import { safeFetch } from "@/lib/api-response";
import { cn } from "@/lib/cn";
import {
  categoriesUsedOnContacts,
  contactMatchesCategory,
} from "@/lib/contacts/categories";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Campaign = {
  id: string;
  name: string;
  description?: string | null;
  audience?: string | null;
  goals?: string[] | null;
  category?: string | null;
  status: "draft" | "queued" | "sending" | "sent" | "partial" | "failed";
  provider: string;
  script_id: string;
  voice_asset_id?: string | null;
  /** Cron will not deliver LIVE campaigns until this is true */
  live_launched?: boolean | null;
  created_at: string;
  updated_at: string;
  voice_assets?: {
    id: string;
    title: string;
    approved: boolean;
    storage_path: string;
    audio_url: string | null;
  } | null;
};

type Step = {
  id: string;
  step_order: number;
  type:
    | "voicemail"
    | "sms"
    | "email"
    | "retargeting"
    | "avatar_video"
    | "task"
    | "callback"
    | "wait";
  title: string;
  description: string;
  delay_minutes: number;
  day_label: string | null;
  time_label: string | null;
  status: string;
  voice_asset_id?: string | null;
  conditions?: { voiceAssetId?: string; attachments?: { id: string; fileName: string }[] } | null;
};

type BlockedRecipient = {
  id: string;
  contactId: string | null;
  name: string;
  phone: string;
  email: string;
  dnc: boolean;
  issues: string[];
  deliveryStatus: string;
  eligibilityStatus: string;
  updatedAt: string;
};

type StepRun = {
  id: string;
  step_id: string;
  recipient_id: string;
  status: "scheduled" | "running" | "sent" | "skipped" | "failed" | "blocked";
  scheduled_at: string;
  executed_at: string | null;
  result: Record<string, unknown>;
};

type Recipient = {
  id: string;
  eligibility_status: string;
  eligibility_issues: string[] | null;
  delivery_status: string;
  updated_at: string;
  contacts?:
    | {
        id: string;
        first_name: string | null;
        last_name: string | null;
        phone: string | null;
        email: string | null;
        dnc: boolean;
        category?: string | null;
        type?: string | null;
      }
    | {
        id: string;
        first_name: string | null;
        last_name: string | null;
        phone: string | null;
        email: string | null;
        dnc: boolean;
        category?: string | null;
        type?: string | null;
      }[]
    | null;
};

type ApiData = {
  campaign: Campaign;
  steps: Step[];
  recipients: Recipient[];
  runs: StepRun[];
  blockedReport: BlockedRecipient[];
  engagement?: { event_type: string; channel: string | null }[];
  deliveryMetrics?: {
    messages: number;
    queued?: number;
    submitted?: number;
    accepted?: number;
    sent?: number;
    replied?: number;
    opened?: number;
    clicked?: number;
    delivered: number;
    failed: number;
    deliveryRate: number | null;
  } | null;
  counts: {
    total: number;
    eligible: number;
    blocked: number;
    sent: number | null;
    failed: number;
    notSent: number;
  };
  runCounts: {
    total: number;
    scheduled: number;
    sent: number;
    failed: number;
    blocked: number;
    skipped: number;
  };
  diagnostics?: {
    liveOutboundAllowed: boolean;
    cronConfigured: boolean;
    campaignProvider: string;
    liveLaunched: boolean;
    status: string;
    scheduledDueNow: number;
    scheduledWaiting: number;
    nextScheduledAt: string | null;
    hint: string | null;
  };
};

function Icon(props: React.ComponentProps<typeof SharedIcon>) {
  return <span aria-hidden="true" className="campaign-icon"><SharedIcon {...props} /></span>;
}

type Toast = { message: string; tone: "success" | "error" };

const STEP_ICONS: Record<Step["type"], string> = {
  voicemail: "voicemail",
  sms: "sms",
  email: "mail",
  avatar_video: "smart_display",
  retargeting: "ads_click",
  task: "task_alt",
  callback: "phone_callback",
  wait: "schedule",
};

const STATUS_STYLES: Record<Campaign["status"], string> = {
  draft: "bg-champagne text-taupe",
  queued: "bg-bronze-light text-bronze",
  sending: "bg-rose-gold/15 text-rose-gold-deep animate-pulse-soft",
  sent: "bg-sage-light text-emerald-muted",
  partial: "bg-bronze-light text-bronze",
  failed: "bg-error/10 text-error",
};

export function CampaignDetailPage({ campaignId }: { campaignId: string }) {
  const brandStyle = useWorkspaceBrandStyle(true);
  const { userId } = useAuth();
  const [inlineStepId, setInlineStepId] = useState<string | null>(null);
  const [inlineScope, setInlineScope] = useState<{ owner: string; id: string; baseUpdatedAt: string } | null>(null);
  const [inlineDraft, setInlineDraft] = useState<CampaignDefinition>(createBlankCampaign);
  const [data, setData] = useState<ApiData | null>(null);
  const inlineEnabled = !!userId && inlineScope?.owner === userId && inlineScope?.id === campaignId &&
    data?.campaign.status === "draft" && !data.campaign.live_launched && data.runs.length === 0;
  const journeyDraft = useCampaignDraft(
    userId ?? undefined,
    campaignId,
    inlineEnabled,
    inlineDraft,
    setInlineDraft,
    inlineScope?.baseUpdatedAt,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [launchSaving, setLaunchSaving] = useState(false);
  const [tab, setTab] = useState<"Sequence"|"Audience"|"Performance"|"Settings">("Sequence");
  const journeyDialog = useRef<HTMLDialogElement>(null);
  const [personalizedOpen, setPersonalizedOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [tickingRunner, setTickingRunner] = useState(false);
  const [modeSaving, setModeSaving] = useState(false);
  const [testRunOpen, setTestRunOpen] = useState(false);
  const [liveOutboundAllowed, setLiveOutboundAllowed] = useState(false);
  const [gmailAvailable, setGmailAvailable] = useState(false);
  const [platformEmailAvailable, setPlatformEmailAvailable] = useState(false);
  const [addPeopleOpen, setAddPeopleOpen] = useState(false);
  const [selectedRecipientIds, setSelectedRecipientIds] = useState<Set<string>>(
    new Set(),
  );
  const [removingRecipients, setRemovingRecipients] = useState(false);

  const showToast = (message: string, tone: Toast["tone"] = "success") => {
    setToast({ message, tone });
    window.setTimeout(() => setToast(null), 4500);
  };

  const refresh = useCallback(async () => {
    setLoading(true);
    const envelope = await safeFetch<ApiData>(`/api/campaigns/${campaignId}`);
    setLoading(false);
    if (envelope.success) {
      setData(envelope.data);
      setError(null);
    } else {
      setError("Campaign details could not be loaded. Please retry or contact MyARI support.");
    }
  }, [campaignId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    void (async () => {
      const envelope = await safeFetch<{
        liveOutboundAllowed?: boolean;
        canSendLive?: boolean;
        configured?: {gmail?:boolean;email?:boolean};
      }>("/api/providers/status");
      if (envelope.success) {
        setLiveOutboundAllowed(Boolean(envelope.data.liveOutboundAllowed));
        setGmailAvailable(Boolean(envelope.data.configured?.gmail));
        setPlatformEmailAvailable(Boolean(envelope.data.configured?.email));
      }
    })();
  }, []);

  const setCampaignMode = async (next: "mock" | "live" | "gmail") => {
    if (next !== "mock") {
      if (!liveOutboundAllowed) {
        showToast(
          "Live outbound is paused for demo safety. Set ALLOW_LIVE_OUTBOUND=true in Vercel when ready.",
          "error",
        );
        return;
      }
      if(next==="gmail"&&!gmailAvailable){showToast("Connect and verify your Gmail in Settings first.","error");return;}
      const ok = window.confirm(next==="gmail" ? "Use your connected Gmail sender?\n\nNothing is sent until you explicitly launch this campaign." : "Switch this campaign to LIVE?\n\nNothing is sent until you click Launch campaign.");
      if (!ok) return;
    } else {
      const ok = window.confirm(
        "Switch this campaign to Simulation?\n\nNo real voicemails, SMS, or emails will be delivered from this campaign.",
      );
      if (!ok) return;
    }

    setModeSaving(true);
    const envelope = await safeFetch<{ campaign: Campaign }>(
      `/api/campaigns/${campaignId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: next === "mock" ? "mock" : next === "gmail" ? "gmail" : "slybroadcast",
        }),
      },
    );
    setModeSaving(false);
    if (envelope.success) {
      showToast(
        next === "mock"
          ? "Campaign is in Simulation - nothing will hit real phones."
          : "Campaign is LIVE - click Launch campaign when you are ready for the scheduler to send.",
      );
      void refresh();
    } else {
      showToast(envelope.error, "error");
    }
  };

  const setLiveLaunched = async (liveLaunched: boolean) => {
    if (liveLaunched) {
      if (!liveOutboundAllowed) {
        showToast(
          "Live outbound is paused for demo safety. Set ALLOW_LIVE_OUTBOUND=true in Vercel when ready.",
          "error",
        );
        return;
      }
      if (data?.campaign.provider === "mock") {
        showToast("Switch to Live before launching.", "error");
        return;
      }
      const count = data?.counts.eligible ?? 0;
      const ok = window.confirm(
        `Launch this live campaign?\n\n${count} eligible recipient${count === 1 ? "" : "s"} currently selected. MyARI will send each eligible step when it is due. Pause the campaign to stop future sends.`,
      );
      if (!ok) return;
    } else {
      const ok = window.confirm(
        "Pause this campaign?\n\nDue LIVE steps will stay scheduled but will not send until you Launch again.",
      );
      if (!ok) return;
    }

    setLaunchSaving(true);
    const envelope = await safeFetch<{ campaign: Campaign }>(
      `/api/campaigns/${campaignId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ liveLaunched }),
      },
    );
    setLaunchSaving(false);
    if (envelope.success) {
      showToast(
        liveLaunched
          ? "Campaign launched - scheduler can deliver LIVE steps."
          : "Campaign paused - LIVE steps will not send until you Launch again.",
      );
      void refresh();
    } else {
      showToast(envelope.error, "error");
    }
  };

  const triggerSend = async () => {
    if (!data?.campaign.voice_asset_id) {
      showToast("Attach an approved voice asset before sending.", "error");
      return;
    }
    const isLive = data.campaign.provider !== "mock";
    if (isLive) {
      const count = data.counts.eligible || data.counts.total || 0;
      const ok = window.confirm(
        `Send LIVE ringless voicemails to up to ${count} recipient${count === 1 ? "" : "s"}?\n\nThis uses Slybroadcast and cannot be undone.`,
      );
      if (!ok) return;
    }
    setSending(true);
    const envelope = await safeFetch<{
      sentCount: number;
      blockedCount: number;
      failedCount: number;
    }>(`/api/campaigns/${campaignId}/send`, { method: "POST" });
    setSending(false);
    if (envelope.success) {
      showToast(
        `Sent ${envelope.data.sentCount} · blocked ${envelope.data.blockedCount} · failed ${envelope.data.failedCount}`,
      );
      void refresh();
    } else {
      showToast(envelope.error, "error");
    }
  };

  const tickRunner = async () => {
    const isLive = data?.campaign.provider !== "mock";
    const launched = Boolean(data?.campaign.live_launched);
    if (isLive && !launched) {
      const ok = window.confirm(
        "This campaign is LIVE but not launched.\n\nThe scheduler will skip its real deliveries until you click Launch campaign. Run anyway?",
      );
      if (!ok) return;
    } else if (isLive) {
      const ok = window.confirm(
        "Run the scheduler for this account?\n\nThis LIVE campaign is launched - due steps may send real SMS / voicemails / emails.",
      );
      if (!ok) return;
    }
    setTickingRunner(true);
    const envelope = await safeFetch<{
      processed?: number;
      executed?: unknown[];
      summary?: {
        sent?: number;
        failed?: number;
        skipped?: number;
        blocked?: number;
        deferredNotLaunched?: number;
        deferredQuietHours?: number;
      };
      inactive?: { scanned: number; triggered: number };
    }>(`/api/campaigns/${campaignId}/run-due`, {
      method: "POST",
    });
    setTickingRunner(false);
    if (envelope.success) {
      const processed =
        envelope.data.processed ?? envelope.data.executed?.length ?? 0;
      const inactive = envelope.data.inactive;
      const summary = envelope.data.summary;
      let detail = `Processed ${processed} step run${processed === 1 ? "" : "s"}`;
      if (summary?.sent) detail += ` · ${summary.sent} sent`;
      if (summary?.failed) detail += ` · ${summary.failed} failed`;
      if (summary?.skipped) detail += ` · ${summary.skipped} skipped`;
      if (summary?.blocked) detail += ` · ${summary.blocked} blocked`;
      if (summary?.deferredNotLaunched) {
        detail += " · waiting on Launch campaign";
      } else if (summary?.deferredQuietHours) {
        detail += " · paused for quiet hours";
      } else if (
        processed > 0 &&
        !summary?.sent &&
        !summary?.failed &&
        !summary?.skipped &&
        !summary?.blocked &&
        !summary?.deferredNotLaunched &&
        !summary?.deferredQuietHours
      ) {
        detail +=
          " · no status change (check other campaigns’ old scheduled runs)";
      } else if (
        processed === 0 &&
        scheduleInsight.waiting > 0 &&
        scheduleInsight.dueNow === 0
      ) {
        detail += " · next steps are scheduled for later (see Step runs)";
      }
      if (inactive) {
        detail += ` · inactive scanned ${inactive.scanned}, enrolled ${inactive.triggered}`;
      }
      showToast(detail);
      void refresh();
    } else {
      showToast(envelope.error, "error");
    }
  };

  const recipients = useMemo(() => data?.recipients ?? [], [data?.recipients]);

  const existingContactIds = useMemo(
    () =>
      recipients
        .map((r) => {
          const contact = Array.isArray(r.contacts)
            ? r.contacts[0]
            : r.contacts;
          return contact?.id;
        })
        .filter((id): id is string => Boolean(id)),
    [recipients],
  );

  const peopleRows = useMemo(
    () =>
      recipients.map((r) => {
        const contact = Array.isArray(r.contacts) ? r.contacts[0] : r.contacts;
        const name = contact
          ? `${contact.first_name ?? ""} ${contact.last_name ?? ""}`.trim() ||
            "Contact"
          : "Contact";
        const category =
          contact?.category?.trim() ||
          (contact?.type?.toLowerCase().includes("commercial")
            ? "Commercial"
            : contact?.type?.toLowerCase().includes("residential")
              ? "Residential"
              : "");
        return {
          id: r.id,
          contactId: contact?.id ?? null,
          name,
          phone: contact?.phone ?? "",
          email: contact?.email ?? "",
          category,
          eligibility: r.eligibility_status,
          delivery: r.delivery_status,
        };
      }),
    [recipients],
  );

  const recipientCategories = useMemo(
    () =>
      categoriesUsedOnContacts(
        recipients.map((r) => {
          const contact = Array.isArray(r.contacts)
            ? r.contacts[0]
            : r.contacts;
          return { category: contact?.category, type: contact?.type };
        }),
      ),
    [recipients],
  );

  const allRecipientsSelected =
    peopleRows.length > 0 && selectedRecipientIds.size === peopleRows.length;

  const toggleRecipient = (recipientId: string) => {
    setSelectedRecipientIds((prev) => {
      const next = new Set(prev);
      if (next.has(recipientId)) next.delete(recipientId);
      else next.add(recipientId);
      return next;
    });
  };

  const toggleAllRecipients = () => {
    if (allRecipientsSelected) {
      setSelectedRecipientIds(new Set());
    } else {
      setSelectedRecipientIds(new Set(peopleRows.map((r) => r.id)));
    }
  };

  const removeRecipients = async (
    body: Record<string, unknown>,
    confirmMessage: string,
  ) => {
    if (!window.confirm(confirmMessage)) return;
    setRemovingRecipients(true);
    const envelope = await safeFetch<{ removed: number; message: string }>(
      `/api/campaigns/${campaignId}/recipients`,
      {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    setRemovingRecipients(false);
    if (envelope.success) {
      setSelectedRecipientIds(new Set());
      showToast(envelope.data.message);
      void refresh();
    } else {
      showToast(envelope.error, "error");
    }
  };

  const removeSelectedRecipients = () => {
    const count = selectedRecipientIds.size;
    if (!count) return;
    void removeRecipients(
      { recipientIds: [...selectedRecipientIds] },
      `Remove ${count} selected contact${count === 1 ? "" : "s"} from this campaign?\n\nThey stay in your CRM — only this campaign enrollment is removed. Pending steps are cancelled.`,
    );
  };

  const removeByCategory = (category: string) => {
    const count = recipients.filter((r) => {
      const contact = Array.isArray(r.contacts) ? r.contacts[0] : r.contacts;
      return contact && contactMatchesCategory(contact, category);
    }).length;
    void removeRecipients(
      { category },
      `Remove all ${category} contacts from this campaign${count ? ` (${count})` : ""}?\n\nThey stay in your CRM. Pending steps are cancelled.`,
    );
  };

  const removeAllRecipients = () => {
    if (!peopleRows.length) return;
    void removeRecipients(
      { removeAll: true },
      `Remove all ${peopleRows.length} contacts from this campaign?\n\nThey stay in your CRM. Pending steps are cancelled.`,
    );
  };

  const scheduleInsight = useMemo(() => {
    const runRows = data?.runs ?? [];
    const now = Date.now();
    const scheduled = runRows.filter((r) => r.status === "scheduled");
    const dueNow = scheduled.filter(
      (r) => new Date(r.scheduled_at).getTime() <= now,
    );
    const future = scheduled.filter(
      (r) => new Date(r.scheduled_at).getTime() > now,
    );
    const nextMs =
      future.length > 0
        ? Math.min(...future.map((r) => new Date(r.scheduled_at).getTime()))
        : null;
    return { dueNow: dueNow.length, waiting: future.length, nextMs };
  }, [data?.runs]);

  if (loading) {
    return (
      <div className="luxury-page flex min-h-[60vh] items-center justify-center p-8">
        <p className="text-taupe">Loading campaign…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="luxury-page p-8">
        <Link
          href="/dashboard/campaigns"
          className="inline-flex items-center gap-1 text-[14px] text-taupe hover:text-rose-gold-deep"
        >
          <Icon name="arrow_back" className="text-[18px]" />
          Back to campaigns
        </Link>
        <LuxuryCard padding="lg" className="mt-6">
          <p className="text-error">{error ?? "Campaign not found"}</p>
        </LuxuryCard>
      </div>
    );
  }

  const { campaign, steps, blockedReport, counts, runCounts } = data;
  const canEditInline = !!userId && campaign.status === "draft" && !campaign.live_launched && data.runs.length === 0;
  const editTouchpoint = (stepId: string) => {
    if (!canEditInline || !userId) return;
    if (!inlineEnabled) {
      setInlineDraft(campaignFromApi(campaign, steps, {
        description: campaign.description ?? "",
        audience: campaign.audience ?? "Selected contacts",
        goals: campaign.goals ?? [],
      }));
      setInlineScope({ owner: userId, id: campaignId, baseUpdatedAt: campaign.updated_at });
    }
    setInlineStepId(stepId);
  };
  const deliveryRate = data.deliveryMetrics?.deliveryRate;

  const active = campaign.provider !== "mock" && !!campaign.live_launched;
  const paused = campaign.provider !== "mock" && !campaign.live_launched && campaign.status !== "draft";
  const duration = Math.max(1, ...steps.map(step => Math.floor(step.delay_minutes / 1440) + 1));
  const collection = campaignCollection(campaign.category, campaign.name);
  const statusLabel = active ? "Active" : paused ? "Paused" : campaign.status === "draft" ? "Draft" : "Not launched";
  const editorHref = `/dashboard/campaigns?edit=${campaignId}#campaign-builder`;
  const delivered = campaign.provider !== "mock" ? data.deliveryMetrics?.delivered ?? "—" : "—";
  const hasDeliveryEvidence = campaign.provider !== "mock" && Boolean(data.deliveryMetrics?.messages);
  const deliveryFacts = [
    { label: "Provider queued", value: data.deliveryMetrics?.queued },
    { label: "Submitted", value: data.deliveryMetrics?.submitted },
    { label: "Provider accepted", value: data.deliveryMetrics?.accepted },
    { label: "Provider-confirmed sent", value: data.deliveryMetrics?.sent },
    { label: "Delivered", value: data.deliveryMetrics?.delivered },
    { label: "Failed", value: data.deliveryMetrics?.failed },
    { label: "Replied", value: data.deliveryMetrics?.replied },
    { label: "Opened", value: data.deliveryMetrics?.opened },
    { label: "Clicked", value: data.deliveryMetrics?.clicked },
  ];
  const recentOptOuts = data.engagement?.filter(event => event.event_type === "opt_out") ?? [];
  const missingCopy = steps.some(step => ["email", "sms", "voicemail", "avatar_video"].includes(step.type) && !step.description?.trim());
  const readiness = [
    { label: "Campaign sequence", detail: steps.length ? `${steps.length} ${steps.length === 1 ? "step" : "steps"}` : "Add a step", ready: steps.length > 0 },
    { label: "Messaging content", detail: !steps.length || missingCopy ? "Review message content" : "Review personalization and recordings", ready: false },
    { label: "Audience", detail: !counts.total ? "Add contacts" : counts.eligible === counts.total ? `${counts.eligible} eligible` : `${counts.eligible} eligible · Review restrictions`, ready: counts.total > 0 && counts.eligible === counts.total },
    { label: "Delivery readiness", detail: liveOutboundAllowed ? "Review channels and schedule" : "Live messaging is currently unavailable", ready: false },
  ];
  const timing = (step: Step) => step.day_label ?? `Day ${Math.floor(step.delay_minutes / 1440) + 1}`;
  const channelLabel = (step: Step) => step.type === "sms" ? "SMS" : step.type.replace("_", " ");
  const tabIcons = { Sequence: "route", Audience: "group", Performance: "insights", Settings: "tune" };
  return <div className="campaign-studio" style={brandStyle}>
    {toast && <p className="campaign-studio-toast" role="status">{toast.message}</p>}
    <Link className="campaign-back" href="/dashboard/campaigns"><Icon name="arrow_back" /> All campaigns</Link>
    <header className="campaign-studio-hero">
      <div className="campaign-hero-art"><Image src={collection.hero} alt="" fill style={{ objectPosition: collection.focus }} sizes="(max-width: 650px) 75vw, 62vw" /></div>
      <div className="campaign-hero-copy">
        <p className="campaign-eyebrow">The Campaign Studio</p>
        <h1>{campaign.name}</h1>
        <p className="campaign-description">{campaign.description?.trim() || collection.description}</p>
        <div className="campaign-meta"><span>{statusLabel}</span><span>{collection.label}</span></div>
      </div>
    </header>
    <div className="campaign-layout">
    <div className="campaign-main">
    <nav className="campaign-studio-actions" aria-label="Campaign actions">
      {!active && <Link href={editorHref}><Icon name="edit" /> Edit Campaign</Link>}
      {active && <button disabled={launchSaving} onClick={() => void setLiveLaunched(false)}><Icon name="pause" /> Pause Campaign</button>}
      <button onClick={() => setAddPeopleOpen(true)}><Icon name="person_add" /> Add Contacts</button>
      {active
        ? <button className="campaign-studio-primary" onClick={() => setTab("Performance")}><Icon name="insights" /> View Performance</button>
        : campaign.provider !== "mock" && (
          <button className="campaign-studio-primary" disabled={launchSaving || !liveOutboundAllowed} onClick={() => void setLiveLaunched(true)}>
            <Icon name="arrow_forward" /> {launchSaving ? "Launching…" : paused ? "Resume Campaign" : "Launch Campaign"}
          </button>
        )}
    </nav>
    <dl className="campaign-studio-metrics">
      {[
        { label: "Sequence Steps", value: steps.length, icon: "route" },
        { label: "Contacts Enrolled", value: counts.total, icon: "group" },
        { label: "Messages Delivered", value: delivered, icon: "mark_email_read" },
        { label: "Response Rate", value: "—", icon: "forum" },
      ].map(metric => (
        <div key={metric.label}>
          <Icon name={metric.icon} />
          <div><dt>{metric.label}</dt><dd>{metric.value}</dd></div>
        </div>
      ))}
    </dl>
    <div role="tablist" aria-label="Campaign workspace" className="campaign-studio-tabs">{(["Sequence","Audience","Performance","Settings"] as const).map(t => <button key={t} id={`campaign-tab-${t}`} role="tab" aria-selected={tab===t} aria-controls={`campaign-panel-${t}`} tabIndex={tab === t ? 0 : -1} onKeyDown={e => { const tabs = ["Sequence","Audience","Performance","Settings"] as const; const i = tabs.indexOf(t); const next = e.key === "ArrowRight" ? tabs[(i+1)%4] : e.key === "ArrowLeft" ? tabs[(i+3)%4] : e.key === "Home" ? tabs[0] : e.key === "End" ? tabs[3] : null; if(next){e.preventDefault();setTab(next);requestAnimationFrame(() => document.getElementById(`campaign-tab-${next}`)?.focus());} }} onClick={() => setTab(t)}><Icon name={tabIcons[t]} /><span>{t}</span></button>)}</div>
    <section role="tabpanel" id={`campaign-panel-${tab}`} aria-labelledby={`campaign-tab-${tab}`}>
    {tab === "Sequence" && (
      <section className="campaign-sequence">
        <div className="campaign-section-heading">
          <div>
            <h2>The relationship journey</h2>
            <p>{steps.length ? `${steps.length} ${steps.length === 1 ? "touchpoint" : "touchpoints"} · ${duration === 1 ? "Same day" : `Through day ${duration}`}` : "Add your first step in Edit Campaign."}</p>
          </div>
          {!!steps.length && <button className="campaign-button campaign-preview-button" onClick={() => journeyDialog.current?.showModal()}><Icon name="visibility" /> Preview Journey</button>}
        </div>
        {inlineEnabled && <div className="campaign-step-preview">
          <p role="status">{journeyDraft.state} · Changes apply to the draft revision.</p>
          {journeyDraft.error && <p role="alert">{journeyDraft.error}</p>}
          {(journeyDraft.dirty || journeyDraft.error) && <button className="campaign-button" disabled={!journeyDraft.hydrated} onClick={() => void journeyDraft.save().catch(() => {})}>Retry draft save</button>}
          {journeyDraft.recovery && <button className="campaign-button" onClick={journeyDraft.restoreLocal}>Restore unsaved draft edits</button>}
        </div>}
        {!!steps.length && (
          <ol className="campaign-journey">
            {steps.map(step => (
              <li key={step.id}>
                <details open={step.id === steps[0]?.id || undefined}>
                  <summary>
                    <span className="campaign-timing">
                      {/^Day \d+$/i.test(timing(step)) ? <><small>Day</small><strong>{timing(step).slice(4).padStart(2, "0")}</strong></> : timing(step)}
                    </span>
                    <span className="campaign-channel" data-channel={step.type}><Icon name={STEP_ICONS[step.type] ?? "circle"} /></span>
                    <span className="campaign-step-title"><strong>{step.title}</strong><small>{channelLabel(step)}{step.time_label ? ` · ${step.time_label}` : ""}</small></span>
                    <Icon name="expand_more" className="campaign-chevron" />
                  </summary>
                  <div className="campaign-step-preview">
                    <p className="campaign-step-copy">{(inlineEnabled && journeyDraft.hydrated ? inlineDraft.steps.find(item => item.id === step.id)?.description : step.description) || "No message content for this step."}</p>
                    {step.type === "voicemail" && <p>{step.voice_asset_id || step.conditions?.voiceAssetId || campaign.voice_asset_id ? "Recording linked. Approval is checked before launch." : "Voicemail recording required."}</p>}
                    {Array.isArray(step.conditions?.attachments) && step.conditions.attachments.length > 0 && (
                      <ul aria-label="Attachments">
                        {step.conditions.attachments.map((attachment, index) => (
                          <li key={attachment.id || index}><Icon name="attach_file" /> {attachment.fileName}</li>
                        ))}
                      </ul>
                    )}
                    {canEditInline ? (
                      inlineStepId === step.id && inlineEnabled ? (
                        !journeyDraft.hydrated ? <p role="status">{journeyDraft.error || "Loading your saved draft…"}</p> :
                        inlineDraft.steps.some(item => item.id === step.id) ? (
                          <EditCampaignStepModal
                            inline
                            open
                            step={inlineDraft.steps.find(item => item.id === step.id) ?? null}
                            onClose={() => setInlineStepId(null)}
                            onSave={updated => setInlineDraft(previous => {
                              const updatedSteps = previous.steps.map(item => item.id === updated.id ? updated : item);
                              return { ...previous, steps: updatedSteps, durationDays: campaignDurationFromSteps(updatedSteps) };
                            })}
                          />
                        ) : <p>This step is no longer in the saved draft. <Link href={editorHref}>Open the current draft</Link></p>
                      ) : <button className="campaign-button" onClick={() => editTouchpoint(step.id)}>Edit Message</button>
                    ) : <Link href={editorHref}>Open a separate draft revision</Link>}
                  </div>
                </details>
              </li>
            ))}
          </ol>
        )}
      </section>
    )}
    {tab === "Audience" && <>
      <LuxuryCard padding="lg">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-[22px] font-semibold text-ink">
              Campaign audience
            </h2>
            <p className="mt-1 text-[13px] text-taupe">
              {counts.total === 0
                ? "Your next connection starts here. Add contacts when you are ready."
                : `${counts.total} recipient${counts.total === 1 ? "" : "s"} enrolled`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAddPeopleOpen(true)}
              className="inline-flex items-center gap-2 rounded-full border border-rose-gold/40 bg-rose-gold/10 px-4 py-2 text-[13px] font-medium text-rose-gold-deep hover:bg-rose-gold/20"
            >
              <Icon name="person_add" className="text-[18px]" />
              Add Contacts
            </button>
          </div>
        </div>

        {peopleRows.length > 0 ? (
          <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-outline-variant/10 bg-cream/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={toggleAllRecipients}
                disabled={removingRecipients}
                className="inline-flex items-center gap-2 rounded-full border border-outline-variant/20 bg-ivory px-4 py-2 text-[13px] font-medium text-ink hover:bg-champagne disabled:opacity-50"
              >
                <Icon
                  name={
                    allRecipientsSelected
                      ? "check_box"
                      : "check_box_outline_blank"
                  }
                  className="text-[18px]"
                />
                {allRecipientsSelected ? "Unselect all" : "Select all"}
              </button>
              <span className="text-[13px] text-taupe">
                Selected:{" "}
                <span className="font-medium text-ink">
                  {selectedRecipientIds.size}
                </span>
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={selectedRecipientIds.size === 0 || removingRecipients}
                onClick={removeSelectedRecipients}
                className="inline-flex items-center gap-2 rounded-full bg-error/10 px-4 py-2 text-[13px] font-medium text-error disabled:opacity-50"
              >
                <Icon name="person_remove" className="text-[18px]" />
                Remove selected
              </button>
              {recipientCategories.map((category) => (
                <button
                  key={category}
                  type="button"
                  disabled={removingRecipients}
                  onClick={() => removeByCategory(category)}
                  className="inline-flex items-center gap-2 rounded-full border border-outline-variant/20 bg-ivory px-4 py-2 text-[13px] font-medium text-ink hover:bg-champagne disabled:opacity-50"
                >
                  <Icon name="filter_alt" className="text-[18px]" />
                  Remove {category}
                </button>
              ))}
              <button
                type="button"
                disabled={removingRecipients}
                onClick={removeAllRecipients}
                className="inline-flex items-center gap-2 rounded-full border border-error/25 px-4 py-2 text-[13px] font-medium text-error hover:bg-error/5 disabled:opacity-50"
              >
                <Icon name="group_remove" className="text-[18px]" />
                Remove all
              </button>
            </div>
          </div>
        ) : null}

        {peopleRows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-outline-variant/30 bg-cream/50 px-6 py-10 text-center">
            <p className="font-serif text-[20px] font-semibold text-ink">
              No people yet
            </p>
            <p className="mx-auto mt-2 max-w-md text-[14px] text-slate-text">
              This saved campaign has no recipients. Add contacts here - they
              must have valid consent to be eligible.
            </p>
            <button
              type="button"
              onClick={() => setAddPeopleOpen(true)}
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-rose-gold px-5 py-2.5 text-[14px] font-medium text-ivory"
            >
              <Icon name="person_add" className="text-[18px]" />
              Add Contacts
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-outline-variant/15 text-[11px] uppercase tracking-wider text-taupe">
                  <th
                    className="w-10 py-2 pr-2 font-medium"
                    aria-label="Select"
                  />
                  <th className="py-2 pr-3 font-medium">Name</th>
                  <th className="py-2 pr-3 font-medium">Category</th>
                  <th className="py-2 pr-3 font-medium">Phone / Email</th>
                  <th className="py-2 pr-3 font-medium">Eligibility</th>
                  <th className="py-2 font-medium">Delivery</th>
                </tr>
              </thead>
              <tbody>
                {peopleRows.map((row) => (
                  <tr
                    key={row.id}
                    className={cn(
                      "border-b border-outline-variant/10 last:border-b-0",
                      selectedRecipientIds.has(row.id) && "bg-rose-gold/5",
                    )}
                  >
                    <td className="py-3 pr-2">
                      <button
                        type="button"
                        onClick={() => toggleRecipient(row.id)}
                        className="inline-flex text-taupe hover:text-ink"
                        aria-label={`Select ${row.name}`}
                      >
                        <Icon
                          name={
                            selectedRecipientIds.has(row.id)
                              ? "check_box"
                              : "check_box_outline_blank"
                          }
                          className="text-[20px]"
                        />
                      </button>
                    </td>
                    <td className="py-3 pr-3">
                      {row.contactId ? (
                        <Link
                          href={`/dashboard/contacts/${row.contactId}`}
                          className="font-medium text-ink hover:text-rose-gold-deep"
                        >
                          {row.name}
                        </Link>
                      ) : (
                        <span className="font-medium text-ink">{row.name}</span>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-slate-text">
                      {row.category || " - "}
                    </td>
                    <td className="py-3 pr-3 text-taupe">
                      {row.phone || row.email || " - "}
                    </td>
                    <td className="py-3 pr-3 capitalize text-slate-text">
                      {row.eligibility}
                    </td>
                    <td className="py-3 capitalize text-slate-text">
                      {row.delivery.replace(/_/g, " ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </LuxuryCard>

        <LuxuryCard padding="lg" className="lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-serif text-[22px] font-semibold text-ink">
              Contacts needing attention
            </h2>
            <span className="rounded-full bg-cream px-2.5 py-0.5 text-[11px] font-medium text-taupe">
              {blockedReport.length}{" "}
              {blockedReport.length === 1 ? "recipient" : "recipients"}
            </span>
          </div>
          {blockedReport.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-emerald-muted/30 bg-sage-light/40 p-6 text-center">
              <Icon
                name="verified_user"
                className="text-[32px] text-emerald-muted"
              />
              <p className="mt-2 text-[14px] font-medium text-ink">
                No blocked recipients
              </p>
              <p className="mt-1 text-[13px] text-slate-text">
                All enrolled contacts passed compliance checks. Audit logs
                capture every eligibility decision.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="border-b border-outline-variant/15 text-[11px] uppercase tracking-wider text-taupe">
                    <th className="py-2 pr-3 font-medium">Contact</th>
                    <th className="py-2 pr-3 font-medium">Reason(s)</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 font-medium">Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {blockedReport.map((r) => (
                    <tr
                      key={r.id}
                      className="border-b border-outline-variant/10 last:border-b-0"
                    >
                      <td className="py-3 pr-3">
                        {r.contactId ? (
                          <Link
                            href={`/dashboard/contacts/${r.contactId}`}
                            className="font-medium text-ink hover:text-rose-gold-deep"
                          >
                            {r.name || "Unknown contact"}
                          </Link>
                        ) : (
                          <span className="font-medium text-ink">{r.name}</span>
                        )}
                        <p className="text-[11px] text-taupe">
                          {r.phone || r.email}
                        </p>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex flex-wrap gap-1">
                          {r.dnc ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-error/10 px-2 py-0.5 text-[11px] font-medium text-error">
                              <Icon name="block" className="text-[12px]" /> DNC
                            </span>
                          ) : null}
                          {r.issues.length === 0 && !r.dnc ? (
                            <span className="rounded-full bg-champagne px-2 py-0.5 text-[11px] text-taupe">
                              No detail
                            </span>
                          ) : (
                            r.issues.map((issue) => (
                              <span
                                key={issue}
                                className="rounded-full bg-error/10 px-2 py-0.5 text-[11px] text-error"
                              >
                                {humanizeIssue(issue)}
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-[12px] capitalize text-slate-text">
                        {r.deliveryStatus === "blocked" ||
                        r.eligibilityStatus === "blocked"
                          ? "Blocked"
                          : r.deliveryStatus.replace("_", " ")}
                      </td>
                      <td className="py-3 text-[12px] text-taupe">
                        {new Date(r.updatedAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </LuxuryCard>


    </>}
    {tab === "Performance" && <>
      <section className="campaign-performance">
        <h2>Delivery and engagement</h2>
        {hasDeliveryEvidence ? (
          <>
            {deliveryRate != null && <p>{Number(deliveryRate.toFixed(1))}% delivered</p>}
            <dl className="campaign-delivery-facts">
              {deliveryFacts.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value ?? "—"}</dd></div>)}
            </dl>
            <p>Delivery is counted when the provider confirms it.</p>
          </>
        ) : <p>Verified delivery and replies will appear here as your campaign runs.</p>}
        {campaign.provider !== "mock" && recentOptOuts.length > 0 && (
          <p>{recentOptOuts.length} {recentOptOuts.length === 1 ? "opt-out" : "opt-outs"} in recent campaign activity. See the timeline for channels and dates.</p>
        )}
      </section>
        <LuxuryCard padding="lg">
          <h2 className="mb-4 font-serif text-[20px] font-semibold text-ink">
            Campaign activity
          </h2>
          <ul className="space-y-2 text-[13px]">
            {[
              {
                label: "Scheduled",
                value: runCounts.scheduled,
                tone: "bronze",
              },
              {
                label: "Worker processed",
                value: runCounts.sent,
                tone: "emerald",
              },
              { label: "Failed", value: runCounts.failed, tone: "error" },
              { label: "Blocked", value: runCounts.blocked, tone: "error" },
              { label: "Skipped", value: runCounts.skipped, tone: "taupe" },
            ].map((row) => (
              <li
                key={row.label}
                className="flex items-center justify-between rounded-xl bg-cream/50 px-3 py-2"
              >
                <span className="text-taupe">{row.label}</span>
                <span
                  className={cn(
                    "font-serif text-[18px] font-semibold",
                    row.tone === "emerald" && "text-emerald-muted",
                    row.tone === "error" && "text-error",
                    row.tone === "bronze" && "text-bronze",
                    row.tone === "taupe" && "text-taupe",
                  )}
                >
                  {row.value}
                </span>
              </li>
            ))}
          </ul>
          {scheduleInsight.dueNow > 0 ? (
            <p className="mt-3 text-[13px] text-emerald-muted">
              {scheduleInsight.dueNow} scheduled activity
              {scheduleInsight.dueNow === 1 ? "" : "s"} due now. Authorized activity is processed automatically.
            </p>
          ) : scheduleInsight.waiting > 0 && scheduleInsight.nextMs ? (
            <p className="mt-3 text-[13px] text-amber-950">
              Next send window:{" "}
              <span className="font-medium">
                {new Date(scheduleInsight.nextMs).toLocaleString()}
              </span>
              {scheduleInsight.waiting > 1
                ? ` (${scheduleInsight.waiting} steps queued after that)`
                : ""}
            </p>
          ) : null}

        </LuxuryCard>
      <LuxuryCard padding="lg">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-serif text-[22px] font-semibold text-ink">
            Engagement timeline
          </h2>
          <span className="rounded-full bg-emerald-muted/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-muted">
            Recorded activity
          </span>
        </div>
        <EngagementTimeline campaignId={campaignId} showScore={false} />
      </LuxuryCard>


    </>}
    {tab === "Settings" && (
      <section className="campaign-settings">
        <h2>Campaign settings</h2>
        <p>Your saved schedule uses your workspace time zone and quiet hours. Submitted messages cannot be recalled.</p>
        <p>Current delivery mode: {campaign.provider === "mock" ? "Simulation" : campaign.provider === "gmail" ? "Live · Connected Gmail" : "Live"}</p>
        <div className="campaign-studio-actions">
          {campaign.provider === "mock" ? (
            <>
              {gmailAvailable && steps.length===1 && steps[0].type==="email" && <button disabled={modeSaving||!liveOutboundAllowed} onClick={()=>void setCampaignMode("gmail")}>Use connected Gmail</button>}
              {(!steps.some(step=>step.type==="email")||platformEmailAvailable) && <button disabled={modeSaving} onClick={() => void setCampaignMode("live")}>{steps.some(step=>step.type==="email")?"Use platform sender":"Switch to Live"}</button>}
            </>
          ) : (
            <button disabled={modeSaving} onClick={() => void setCampaignMode("mock")}>Use Simulation</button>
          )}
          <button onClick={() => void refresh()}>Refresh</button>
        </div>
        <p><Link href={editorHref}>Edit sequence</Link> · <Link href="/dashboard/settings">Workspace preferences</Link></p>
        <details>
          <summary>Manual campaign operations</summary>
          <div className="campaign-studio-actions mt-2">
            <button onClick={() => setTestRunOpen(true)}>Run sequence</button>
            <button disabled={tickingRunner} onClick={() => void tickRunner()}>{tickingRunner ? "Running…" : "Run scheduler"}</button>
            {campaign.voice_asset_id && (
              <button disabled={sending} onClick={() => void triggerSend()}>{sending ? "Sending…" : "Send voicemail batch"}</button>
            )}
          </div>
        </details>
      </section>
    )}
    </section>
    </div>
    <aside className="campaign-support" aria-label="Campaign context">
      <section className="campaign-status">
        <div className="campaign-status-heading"><h2>Campaign Status</h2><span>{statusLabel}</span></div>
        <ul>
          {readiness.map(row => (
            <li key={row.label}>
              <Icon name={row.ready ? "check_circle" : "radio_button_unchecked"} />
              <div><strong>{row.label}</strong><small>{row.detail}</small></div>
            </li>
          ))}
        </ul>
        <button className="campaign-button" onClick={() => setTab("Settings")}>Review setup <Icon name="arrow_forward" /></button>
      </section>
      <figure className="campaign-editorial">
        <div><Image src={collection.editorial} alt="" fill sizes="(max-width: 900px) 100vw, 320px" /></div>
        <figcaption>{collection.statement}</figcaption>
      </figure>
    </aside>
    </div>
    <dialog className="campaign-preview-dialog" ref={journeyDialog} aria-labelledby="campaign-preview-title">
      <div className="campaign-section-heading">
        <h2 id="campaign-preview-title">Preview Journey</h2>
        <form method="dialog"><button className="campaign-button" aria-label="Close journey preview"><Icon name="close" /></button></form>
      </div>
      <p>{steps.length} steps · {duration === 1 ? "Same day" : `Through day ${duration}`}</p>
      <p>{readiness[3].detail}. Personalization fields appear as saved.</p>
      <button className="campaign-button" onClick={() => { journeyDialog.current?.close(); setPersonalizedOpen(true); }}>Preview for a contact</button>
      <ol>
        {steps.map(step => (
          <li key={step.id}>
            <strong>{timing(step)} · {channelLabel(step)}{step.time_label ? ` · ${step.time_label}` : ""}</strong>
            <h3>{step.title}</h3>
            <p className="campaign-step-copy">{step.description || "No message content for this step."}</p>
          </li>
        ))}
      </ol>
    </dialog>
    {personalizedOpen && <PersonalizedPreviewModal
      open
      onClose={() => setPersonalizedOpen(false)}
      useSelectedBrandKit
      steps={steps.map(step => ({
        id: step.id,
        order: step.step_order,
        type: step.type,
        title: step.title,
        description: step.description ?? "",
        dayLabel: timing(step),
        timeLabel: step.time_label ?? "",
        delayMinutes: step.delay_minutes,
        status: "draft",
      }))}
    />}
      <AddCampaignPeopleModal
        open={addPeopleOpen}
        onClose={() => setAddPeopleOpen(false)}
        campaignId={campaignId}
        campaignName={campaign.name}
        existingContactIds={existingContactIds}
        onAdded={(message) => {
          showToast(message);
          void refresh();
        }}
      />

      <TestCampaignRunModal
        open={testRunOpen}
        onClose={() => setTestRunOpen(false)}
        campaignId={campaignId}
        campaignName={campaign.name}
        enrolledContactIds={existingContactIds}
        onDone={(message) => {
          showToast(message);
          void refresh();
        }}
      />
  </div>;

}

function humanizeIssue(issue: string): string {
  if (/ALLOW_LIVE|VOICE_PROVIDER|TWILIO_|RESEND_|SLYBROADCAST_|Vercel|API[_ ]KEY/i.test(issue)) return "Messaging setup needs attention from MyARI support.";
  return issue
    .replace(/_/g, " ")
    .replace(/^(.)/, (c) => c.toUpperCase())
    .replace(/dnc/i, "DNC")
    .replace(/tcpa/i, "TCPA");
}
