"use client";
import { campaignReadiness } from "@/lib/campaigns/readiness";
import { newsletterCampaign } from "@/lib/marketing/editorial/newsletter";
import { draftFingerprint } from "@/lib/campaigns/draft-fingerprint";
import { useAuth } from "@clerk/nextjs";
import { useCampaignDraft } from "@/lib/hooks/use-campaign-draft";
import { PREMIUM_CAMPAIGN_DRAFTS } from "@/lib/campaigns/premium-drafts";

import { WorkspaceBusinessLogo } from "@/components/branding/workspace-brand-provider";
import { PersonalizedPreviewModal } from "@/components/campaigns/personalized-preview-modal";
import { AddCampaignStepModal } from "@/components/crm/add-campaign-step-modal";
import { ChangeStepVoiceModal } from "@/components/crm/change-step-voice-modal";
import { EditCampaignStepModal } from "@/components/crm/edit-campaign-step-modal";
import { ActivateCampaignModal } from "@/components/crm/activate-campaign-modal";
import "@/components/campaigns/campaign-studio.css";
import { LuxuryCard } from "@/components/crm/luxury-card";
import { Icon } from "@/components/ui/icon";
import { AppToast } from "@/components/ui/app-toast";
import { safeFetch } from "@/lib/api-response";
import { cn } from "@/lib/cn";
import { DASHBOARD_PAGE_BODY } from "@/lib/dashboard/layout";
import {
  campaignFromApi,
  createBlankCampaign,
  dbStepsToCampaignSteps,
} from "@/lib/crm/campaign-blueprint";
import { useVoiceAssets } from "@/lib/hooks/use-voice-assets";
import { saveCampaignBuilder } from "@/lib/crm/campaign-storage";
import {
  campaignDurationFromSteps,
  reorderSteps,
} from "@/lib/crm/campaign-steps";
import {
  instantiateTemplate,
  PRODUCT_CAMPAIGN_TEMPLATES,
} from "@/lib/crm/campaign-templates";
import type {
  ActivateCampaignOptions,
  CampaignDefinition,
  CampaignStep,
} from "@/lib/crm/types";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Toast = { message: string; tone: "success" | "error" };

const inputClass =
  "w-full rounded-xl border border-outline-variant/20 bg-ivory/80 px-4 py-2 text-ink outline-none transition-colors focus:border-rose-gold/50";

export function CampaignBuilderPage({ newsletterMode = false }: { newsletterMode?: boolean }) {
  const editorHref = newsletterMode ? "/dashboard/newsletters?editor=1#campaign-builder" : "/dashboard/campaigns?editor=1#campaign-builder";
  const searchParams = useSearchParams();
  const router = useRouter();
  const editId = searchParams.get("edit");

  const [wizard, setWizard] = useState<number | null>(() => searchParams.get("new") === "1" && !newsletterMode && !editId ? 0 : null);
  const [wizardAudience, setWizardAudience] = useState<ActivateCampaignOptions | null>(null);
  const [audiencePicker, setAudiencePicker] = useState(false);
  const [campaign, setCampaign] = useState<CampaignDefinition>(() =>
    createBlankCampaign(),
  );
  const { userId } = useAuth();
  const [boundOwner, setBoundOwner] = useState<string | null | undefined>(
    userId,
  );
  const [newDraftId, setNewDraftId] = useState(() => crypto.randomUUID());
  const [baseUpdatedAt, setBaseUpdatedAt] = useState<string | null>(null);
  const [baseReady, setBaseReady] = useState(!editId);
  const [activationKey, setActivationKey] = useState(() => crypto.randomUUID());
  const [historyOpen, setHistoryOpen] = useState(false);
  const [dbCampaignId, setDbCampaignId] = useState<string | null>(null);
  const [campaignStatus, setCampaignStatus] = useState<
    "editing" | "draft" | "queued"
  >("editing");
  const [addStepOpen, setAddStepOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [editorialPreview, setEditorialPreview] = useState(false);
  const [editorialWidth, setEditorialWidth] = useState<"desktop" | "mobile">("desktop");
  const [editingStep, setEditingStep] = useState<CampaignStep | null>(null);
  const [activateOpen, setActivateOpen] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [activating, setActivating] = useState(false);
  const [loadingCampaign, setLoadingCampaign] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [voiceStep, setVoiceStep] = useState<CampaignStep | null>(null);
  const { assets: voiceAssets, loading: voiceAssetsLoading } = useVoiceAssets();

  const draft = useCampaignDraft(
    userId ?? undefined,
    dbCampaignId ?? newDraftId,
    baseReady && boundOwner === userId,
    campaign,
    setCampaign,
    baseUpdatedAt,
  );
  useEffect(() => {
    if (boundOwner === userId) return;
    setCampaign(createBlankCampaign());
    setDbCampaignId(null);
    setNewDraftId(crypto.randomUUID());
    setBaseReady(!editId);
    setEditingStep(null);
    setActivateOpen(false);
    setAudiencePicker(false);
    setWizardAudience(null);
    setBoundOwner(userId);
  }, [userId, boundOwner, editId]);
  const recoveryOwner = useRef<string | null>(null);
  useEffect(() => {
    if (!userId || recoveryOwner.current === userId) return;
    recoveryOwner.current = userId;
    if (editId || searchParams.get("new") || searchParams.get("premium") || searchParams.get("newsletter"))
      return;
    try {
      const pending = localStorage.getItem(
        `myari:last-campaign-editor:${userId}`,
      );
      if (pending && /^[0-9a-f-]{36}$/i.test(pending)) setNewDraftId(pending);
    } catch {
      /* No storage is modified during recovery discovery. */
    }
  }, [userId, editId, searchParams]);
  const loadedEditorRef = useRef({ id: newDraftId, ready: baseReady });
  loadedEditorRef.current = { id: newDraftId, ready: baseReady };
  const draftDirtyRef = useRef(false);
  draftDirtyRef.current = draft.dirty;
  const currentVoiceLookup = useRef(
    new Map<string, { title: string; playbackUrl?: string | null }>(),
  );
  const voiceLookup = useMemo(() => {
    const map = new Map<
      string,
      { title: string; playbackUrl?: string | null }
    >();
    for (const asset of voiceAssets) {
      map.set(asset.id, { title: asset.title, playbackUrl: asset.playbackUrl });
    }
    return map;
  }, [voiceAssets]);

  const displayedSteps = useMemo(
    () =>
      campaign.steps.map((step) => {
        const asset = step.voiceAssetId
          ? voiceLookup.get(step.voiceAssetId)
          : null;
        return asset
          ? {
              ...step,
              voiceAssetTitle: asset.title,
              voicePlaybackUrl: asset.playbackUrl ?? null,
            }
          : step;
      }),
    [campaign.steps, voiceLookup],
  );
  currentVoiceLookup.current = voiceLookup;

  const durationDays = useMemo(
    () => campaignDurationFromSteps(campaign.steps),
    [campaign.steps],
  );

  const showToast = (message: string, tone: Toast["tone"] = "success") => {
    setToast({ message, tone });
    window.setTimeout(() => setToast(null), 4500);
  };

  const resetToNewCampaign = useCallback(() => {
    if (
      draftDirtyRef.current &&
      !window.confirm(
        "Discard unsaved editor changes? A local recovery copy is retained.",
      )
    )
      return;
    setNewDraftId(crypto.randomUUID());
    setBaseReady(true);
    setActivationKey(crypto.randomUUID());
    setCampaign(createBlankCampaign());
    setDbCampaignId(null);
    router.replace(editorHref, { scroll: false });
    setCampaignStatus("editing");
  }, [router, editorHref]);

  const loadSampleTemplate = useCallback(
    (templateKey = "cold-lead-reengage") => {
      if (
        draftDirtyRef.current &&
        !window.confirm(
          "Replace this draft with a template? A local recovery copy is retained.",
        )
      )
        return;
      setNewDraftId(crypto.randomUUID());
      setBaseReady(true);
      setActivationKey(crypto.randomUUID());
      const next = instantiateTemplate(templateKey);
      if (!next) return;
      setCampaign(next);
      setDbCampaignId(null);
      router.replace(editorHref, {
        scroll: false,
      });
      setCampaignStatus("editing");
      showToast(
        `“${next.name}” template loaded - edit steps, then save or activate.`,
      );
    },
    [router, editorHref],
  );

  useEffect(() => {
    const newsletterId = searchParams.get("newsletter");
    if (newsletterId && !editId) {
      const next = newsletterCampaign(newsletterId, () => crypto.randomUUID());
      if (!next) { showToast("That newsletter template is unavailable.", "error"); return; }
      if (draftDirtyRef.current && !window.confirm("Replace unsaved edits with this newsletter? A local recovery copy is retained.")) return;
      setNewDraftId(crypto.randomUUID());
      setActivationKey(crypto.randomUUID());
      setBaseReady(true);
      setCampaign(next);
      setDbCampaignId(null);
      setCampaignStatus("editing");
      router.replace(editorHref, { scroll: false });
      showToast("Newsletter draft ready. Review sender details and recipients before activation.");
      return;
    }
    const premium = searchParams.get("premium");
    const draft = premium
      ? PREMIUM_CAMPAIGN_DRAFTS.find((d) => d.revisionKey === premium)
      : null;
    if (draft && !editId) {
      setCampaign({
        ...structuredClone(draft),
        id: `review-${crypto.randomUUID()}`,
        steps: draft.steps.map((s) => ({ ...s, id: crypto.randomUUID() })),
      });
      setDbCampaignId(null);
      setCampaignStatus("editing");
      router.replace(editorHref, {
        scroll: false,
      });
      return;
    }
    if (searchParams.get("new") === "1") {
      resetToNewCampaign();
      router.replace(editorHref, {
        scroll: false,
      });
      return;
    }

    if (
      !editId ||
      (editId === loadedEditorRef.current.id && loadedEditorRef.current.ready)
    )
      return;

    let cancelled = false;
    setBaseReady(false);
    (async () => {
      setLoadingCampaign(true);
      const envelope = await safeFetch<{
        campaign: {
          id: string;
          name: string;
          status: string;
          updated_at?: string;
          script_id?: string;
          description?: string;
          audience?: string;
          goals?: string[];
        };
        runs?: unknown[];
        steps: Array<{
          id: string;
          delay_minutes?: number;
          step_order: number;
          type: string;
          title: string;
          description?: string;
          day_label?: string;
          time_label?: string;
          status?: string;
          voice_asset_id?: string | null;
          conditions?: { voiceAssetId?: string } | null;
        }>;
      }>(`/api/campaigns/library/${editId}`);

      if (cancelled) return;
      setLoadingCampaign(false);

      if (!envelope.success) {
        showToast(envelope.error, "error");
        return;
      }

      const loaded = campaignFromApi(
        envelope.data.campaign,
        envelope.data.steps,
        {
          description: envelope.data.campaign.description ?? "",
          audience: envelope.data.campaign.audience ?? "Selected contacts",
          goals: envelope.data.campaign.goals ?? [],
        },
      );
      loaded.steps = reorderSteps(dbStepsToCampaignSteps(
        envelope.data.steps,
        currentVoiceLookup.current,
      ));
      if (
        envelope.data.campaign.status !== "draft" ||
        !!envelope.data.runs?.length
      ) {
        loaded.id = `revision-${crypto.randomUUID()}`;
        loaded.steps = loaded.steps.map((step) => ({
          ...step,
          id: crypto.randomUUID(),
        }));
        loaded.name += " (revision)";
        showToast(
          "Opened a separate draft revision. Saving creates a new draft; the original campaign stays unchanged.",
        );
      }
      setBaseUpdatedAt(envelope.data.campaign.updated_at ?? null);
      setCampaign(loaded);
      setDbCampaignId(
        envelope.data.campaign.status === "draft" && !envelope.data.runs?.length
          ? envelope.data.campaign.id
          : null,
      );
      setCampaignStatus("draft");
      setBaseReady(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [editId, resetToNewCampaign, router, searchParams, userId, editorHref]);

  const handleAddStep = useCallback(
    (step: CampaignStep) => {
      setCampaign((prev) => {
        const steps = reorderSteps([...prev.steps, step]);
        return {
          ...prev,
          steps,
          durationDays: campaignDurationFromSteps(steps),
        };
      });
      if (campaignStatus === "queued") setCampaignStatus("editing");
      showToast("Step added to your sequence");
    },
    [campaignStatus],
  );

  const handleRemoveStep = useCallback(
    (stepId: string) => {
      setCampaign((prev) => {
        const steps = reorderSteps(prev.steps.filter((s) => s.id !== stepId));
        return {
          ...prev,
          steps,
          durationDays: campaignDurationFromSteps(steps),
        };
      });
      if (campaignStatus === "queued") setCampaignStatus("editing");
      showToast("Step removed");
    },
    [campaignStatus],
  );

  const handleUpdateStep = useCallback(
    (updated: CampaignStep) => {
      setCampaign((prev) => {
        const steps = reorderSteps(
          prev.steps.map((s) =>
            s.id === updated.id ? { ...updated, order: s.order } : s,
          ),
        );
        return {
          ...prev,
          steps,
          durationDays: campaignDurationFromSteps(steps),
        };
      });
      if (campaignStatus === "queued") setCampaignStatus("editing");
      showToast("Step updated. Select Save Draft to keep your changes.");
    },
    [campaignStatus],
  );

  const moveDraftStep = (id: string, offset: -1 | 1) => {
    setCampaign(previous => {
      const index = previous.steps.findIndex(step => step.id === id);
      const target = index + offset;
      if (index < 0 || target < 0 || target >= previous.steps.length) return previous;
      const steps = [...previous.steps];
      [steps[index], steps[target]] = [steps[target], steps[index]];
      return { ...previous, steps: reorderSteps(steps) };
    });
  };

  const scrollToSequence = () => {
    document
      .getElementById("automation-sequence")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleSaveTemplate = async () => {
    if (editingStep) {
      showToast("Apply or cancel the open message edit before saving the draft.", "error");
      return;
    }
    setSavingTemplate(true);
    try {
      await draft.save();
      setCampaignStatus("draft");
      window.dispatchEvent(new Event("myari:campaigns-changed"));
      showToast("Draft saved to your workspace.");
    } catch (error) {
      showToast(
        error instanceof Error
          ? error.message
          : "Draft save failed. Your edits are retained.",
        "error",
      );
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleActivate = async (options: ActivateCampaignOptions) => {
    if (campaign.steps.length === 0) {
      showToast("Add at least one automation step to activate.", "error");
      setActivateOpen(false);
      return;
    }

    if (activating) return;
    setActivating(true);
    try {
      const saved = await draft.save();
      if (draftFingerprint(saved.snapshot) !== draftFingerprint(campaign))
        throw Error(
          "The draft changed while saving. Review it and confirm activation again.",
        );
      const result = await saveCampaignBuilder(
        "activate",
        campaign,
        dbCampaignId ?? newDraftId,
        options,
        { revision: saved.revision, key: activationKey },
      );
      setDbCampaignId(result.campaignId);
      window.dispatchEvent(new Event("myari:campaigns-changed"));
      setCampaignStatus("queued");
      setActivateOpen(false);
      showToast(result.message || "Campaign activated and queued.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not activate campaign",
        "error",
      );
    } finally {
      setActivating(false);
    }
  };

  const review = wizard === 3
    ? campaignReadiness(campaign.steps, null, voiceAssets.filter(asset => asset.approved).map(asset => asset.id))
    : null;
  const missingMessage = campaign.steps.some(step =>
    (step.type === "email" || step.type === "sms" || step.type === "voicemail") && !step.description.trim(),
  );
  const reviewBlocked = missingMessage || review?.status === "Blocked";

  const statusBadge =
    campaignStatus === "queued"
      ? { label: "Queued", className: "bg-sage-light text-emerald-muted" }
      : campaignStatus === "draft" && !draft.dirty && draft.state === "Saved"
        ? { label: "Draft saved", className: "bg-champagne text-taupe" }
        : null;

  const liveCampaignHref = campaignStatus === "queued" || draft.versions.length > 0
    ? `/dashboard/campaigns/${dbCampaignId ?? newDraftId}`
    : null;

  const handleVoiceSaved = (
    stepId: string,
    asset: { id: string; title: string; playbackUrl?: string | null },
    message: string,
  ) => {
    setCampaign((prev) => ({
      ...prev,
      steps: prev.steps.map((s) =>
        s.id === stepId
          ? {
              ...s,
              voiceAssetId: asset.id,
              voiceAssetTitle: asset.title,
              voicePlaybackUrl: asset.playbackUrl ?? null,
            }
          : s,
      ),
    }));
    showToast(message);
  };

  if (!userId || boundOwner !== userId)
    return <p role="status">Sign in to your campaign workspace.</p>;

  const draftStatusPanel = (<section
        className="rounded-2xl border border-outline-variant/30 bg-ivory p-4"
        aria-label="Draft persistence"
      >
        <p role="status" aria-live="polite">
          {draft.state}
        </p>
        {draft.error ? (
          <p role="alert">
            {draft.error}{" "}
            <button type="button" onClick={() => void handleSaveTemplate()}>
              Retry Save Draft
            </button>{" "}
            <button type="button" onClick={draft.reload}>
              Reload server draft
            </button>
          </p>
        ) : null}
        {draft.recovery ? (
          <button type="button" onClick={draft.restoreLocal}>
            Restore local edits into this draft
          </button>
        ) : null}
        <button type="button" onClick={() => setHistoryOpen((v) => !v)}>
          Version history ({draft.versions.length})
        </button>
        {historyOpen ? (
          <ul>
            {draft.versions.map((v) => (
              <li key={v.revision}>
                <button
                  type="button"
                  onClick={() => void draft.viewVersion(v.revision)}
                >
                  Version {v.revision} · {new Date(v.saved_at).toLocaleString()}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {historyOpen &&
        draft.versions.length >= 100 &&
        Math.min(...draft.versions.map((v) => v.revision)) > 0 ? (
          <button type="button" onClick={() => void draft.loadOlder()}>
            Load older versions
          </button>
        ) : null}
        {draft.comparison ? (
          <div>
            <h2>Compare saved version with current draft</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <pre className="max-h-96 overflow-auto whitespace-pre-wrap">
                {JSON.stringify(campaign, null, 2)}
              </pre>
              <pre className="max-h-96 overflow-auto whitespace-pre-wrap">
                {JSON.stringify(draft.comparison, null, 2)}
              </pre>
            </div>
            <button type="button" onClick={draft.restoreVersion}>
              Restore as new revision
            </button>
            <button type="button" onClick={draft.dismissComparison}>
              Cancel comparison
            </button>
          </div>
        ) : null}
      </section>);
  if (newsletterMode) {
    const emailStep = campaign.steps.length === 1 && campaign.steps[0].type === "email" ? campaign.steps[0] : null;
    const updateEmail = (patch: Partial<CampaignStep>) => setCampaign(previous => ({...previous,steps:previous.steps.map((step,index)=> index===0 ? {...step,...patch} : step)}));
    return <div className="newsletter-editor">
      {toast && <AppToast message={toast.message} tone={toast.tone} />}
      {draftStatusPanel}
      {!emailStep ? <p role="status">This draft contains a full campaign sequence. <Link href={`/dashboard/campaigns?edit=${dbCampaignId ?? newDraftId}#campaign-builder`}>Continue in Campaign Builder</Link> to preserve and edit every step.</p> : <fieldset disabled={activating} className="newsletter-editor-fields">
        <div className="newsletter-editor-toolbar"><label>Newsletter name<input aria-label="Newsletter name" value={campaign.name} onChange={e=>setCampaign(previous=>({...previous,name:e.target.value}))}/></label><button className="newsletter-primary" disabled={savingTemplate} onClick={()=>void handleSaveTemplate()}>{savingTemplate ? "Saving…" : "Save Draft"}</button><button onClick={()=>setEditorialPreview(value=>!value)}>{editorialPreview ? "Back to editing" : "Preview newsletter"}</button><button onClick={()=>setPreviewOpen(true)}>Check personalized message</button></div>
        {editorialPreview ? <div>
          <div className="newsletter-actions" role="group" aria-label="Newsletter preview width">
            <button type="button" aria-pressed={editorialWidth === "desktop"} onClick={() => setEditorialWidth("desktop")}>Desktop</button>
            <button type="button" aria-pressed={editorialWidth === "mobile"} onClick={() => setEditorialWidth("mobile")}>Mobile</button>
          </div>
          <article className="newsletter-editor-preview" data-width={editorialWidth}>
            <WorkspaceBusinessLogo/><h2>{emailStep.title}</h2><p className="newsletter-editor-copy">{emailStep.description}</p>
            <small>Preview using your saved Brand Kit. Outgoing emails use plain text.</small>
          </article>
        </div> : <><label>Subject line<input aria-label="Subject line" value={emailStep.title} onChange={e=>updateEmail({title:e.target.value})}/></label><label>Newsletter content<textarea aria-label="Newsletter content" value={emailStep.description} onChange={e=>updateEmail({description:e.target.value})}/></label><p>Your professional merge fields use your saved sender settings. <Link href="/dashboard/settings">Review professional information &amp; Brand Kit</Link>. Check the personalized message before choosing an audience.</p></>}
        {liveCampaignHref && <Link className="newsletter-continue" href={liveCampaignHref}>Continue to campaign review →</Link>}
        <p>Saved as a draft only. No audience is selected, campaign launched or email sent.</p>
      </fieldset>}
      {previewOpen && <PersonalizedPreviewModal open onClose={()=>setPreviewOpen(false)} steps={campaign.steps}/>}
    </div>;
  }

  return (
    <div className={cn(DASHBOARD_PAGE_BODY, "space-y-8")}>
      {toast ? <AppToast message={toast.message} tone={toast.tone} /> : null}

      {draftStatusPanel}
      <fieldset
        disabled={!draft.hydrated || activating}
        className="min-w-0 space-y-8 border-0 p-0"
      >
        <button
          type="button"
          className="cl-button"
          disabled={!campaign.steps.length}
          onClick={() => setPreviewOpen(true)}
        >
          Preview personalized messages
        </button>
        {wizard !== null && (
          <section className="campaign-creation-guide" aria-label="Creation progress">
            <ol>{["Details", "Audience", "Sequence", "Review"].map((label, index) =>
              <li key={label} aria-current={wizard === index ? "step" : undefined}>{index + 1}. {label}</li>
            )}</ol>
            <div className="cl-studio-entry">
              {wizard > 0 && <button type="button" className="cl-button" disabled={Boolean(editingStep)} onClick={() => setWizard(wizard - 1)}>Back</button>}
              <button type="button" className="cl-button" onClick={() => void handleSaveTemplate()} disabled={savingTemplate || Boolean(editingStep)}>Save Draft</button>
              {wizard < 3 && <button type="button" className="cl-button cl-primary" disabled={Boolean(editingStep) || (wizard === 0 ? !campaign.name.trim() : wizard === 2 && campaign.steps.length === 0)} onClick={() => setWizard(wizard + 1)}>Continue</button>}
            </div>
          </section>
        )}
        {(wizard === null || wizard === 0) &&
        <header className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-taupe">
                Campaign builder
              </p>
              {statusBadge ? (
                <span
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                    statusBadge.className,
                  )}
                >
                  {statusBadge.label}
                </span>
              ) : null}
              {loadingCampaign ? (
                <span className="text-[12px] text-taupe">
                  Loading campaign…
                </span>
              ) : null}
            </div>

            <div className="mt-3 space-y-3">
              <input
                type="text"
                value={campaign.name}
                onChange={(e) =>
                  setCampaign((prev) => ({ ...prev, name: e.target.value }))
                }
                className={cn(
                  inputClass,
                  "font-serif text-[28px] font-semibold md:text-[32px]",
                )}
                aria-label="Campaign name"
              />
              <textarea
                value={campaign.description}
                onChange={(e) =>
                  setCampaign((prev) => ({
                    ...prev,
                    description: e.target.value,
                  }))
                }
                rows={2}
                className={cn(
                  inputClass,
                  "resize-none text-[15px] text-slate-text",
                )}
                aria-label="Campaign description"
              />
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={resetToNewCampaign}
                className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant/30 px-4 py-1.5 text-[13px] font-medium text-ink hover:bg-champagne"
              >
                <Icon name="add" className="text-[18px]" />
                New campaign
              </button>
              <details className="rounded-lg border border-outline-variant/20 px-3 py-2">
                <summary className="cursor-pointer text-[13px] font-medium text-ink">Use a template</summary>
                <div className="mt-2 grid gap-1">
                  {PRODUCT_CAMPAIGN_TEMPLATES.map(template => (
                    <button key={template.templateKey} type="button" className="cl-button justify-start"
                      onClick={() => loadSampleTemplate(template.templateKey)}>
                      {template.name}
                    </button>
                  ))}
                </div>
              </details>
            </div>

            <div className="mt-4 flex flex-wrap items-end gap-4">
              <label className="text-[13px] text-taupe">
                <span className="mb-1 block font-medium text-ink">
                  Audience label
                </span>
                <input
                  type="text"
                  value={campaign.audience}
                  onChange={(e) =>
                    setCampaign((prev) => ({
                      ...prev,
                      audience: e.target.value,
                    }))
                  }
                  className={cn(inputClass, "max-w-xs text-[14px]")}
                />
              </label>
              <span className="flex items-center gap-2 pb-2 text-[14px] text-taupe">
                <Icon name="schedule" className="text-[18px]" />~{durationDays}{" "}
                days · {campaign.steps.length} steps
              </span>
            </div>
          </div>

          {wizard === null && <div className="flex flex-wrap items-start gap-4">
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <button
                type="button"
                onClick={handleSaveTemplate}
                disabled={
                  savingTemplate ||
                  activating ||
                  loadingCampaign ||
                  !draft.hydrated
                }
                className="inline-flex items-center justify-center gap-2 rounded-full border border-outline-variant/40 bg-ivory px-6 py-2.5 text-[14px] font-medium text-ink transition-colors hover:bg-champagne disabled:opacity-50"
              >
                <Icon name="bookmark" className="text-[18px]" />
                {savingTemplate ? "Saving…" : "Save Draft"}
              </button>
              <button
                type="button"
                onClick={() => setActivateOpen(true)}
                disabled={
                  savingTemplate ||
                  activating ||
                  campaignStatus === "queued" ||
                  loadingCampaign ||
                  !draft.hydrated
                }
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#173d2b] px-6 py-2.5 text-[14px] font-medium text-white shadow-card transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <Icon name="rocket_launch" className="text-[18px]" />
                {campaignStatus === "queued"
                  ? "Campaign queued"
                  : "Review & activate"}
              </button>
              {liveCampaignHref ? (
                <Link
                  href={liveCampaignHref}
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-rose-gold/40 bg-rose-gold/10 px-6 py-2.5 text-[14px] font-medium text-rose-gold-deep transition-colors hover:bg-rose-gold/20"
                >
                  {campaignStatus === "queued" ? "Open campaign to launch" : "Open campaign"}
                  <Icon name="arrow_forward" className="text-[18px]" />
                </Link>
              ) : null}
            </div>
          </div>}
        </header>}
        {wizard === 1 && (
          <section className="campaign-creation-guide">
            <h2>Audience</h2>
            <p>{wizardAudience?.enrollAllEligible ? "All eligible contacts" : wizardAudience?.category ? `Eligible contacts in ${wizardAudience.category}` : wizardAudience?.contactIds?.length ? `${wizardAudience.contactIds.length} selected contacts` : "Choose contacts now or save your draft and decide later."}</p>
            <button type="button" className="cl-button" onClick={() => setAudiencePicker(true)}>Choose audience</button>
          </section>
        )}
        {wizard === 3 && (
          <section className="campaign-creation-guide">
            <h2>Review campaign</h2><p>{campaign.name}</p>
            <p>{campaign.steps.length} touchpoints · {durationDays} days · {[...new Set(campaign.steps.map(step => step.type.replaceAll("_", " ")))].join(", ")}</p>
            <p>{wizardAudience?.enrollAllEligible ? "All eligible contacts" : wizardAudience?.category ? `Eligible contacts in ${wizardAudience.category}` : wizardAudience?.contactIds?.length ? `${wizardAudience.contactIds.length} selected contacts` : "Choose an audience before activation."}</p>
            <h3 className="campaign-review-heading">Readiness checklist</h3>
            {missingMessage && <p role="status">Add message copy to each outreach touchpoint before activating.</p>}
            <ul className="campaign-review-list">
              {review?.checks.map((check, index) => (
                <li key={`${check.label}-${index}`} data-status={check.status}>
                  <div><strong>{check.label}</strong><span>{check.status}</span></div>
                  <p>{check.action}</p>
                </li>
              ))}
            </ul>
            <button type="button" className="cl-button" onClick={() => setPreviewOpen(true)}>Preview personalized messages</button>
            {campaignStatus === "queued" && liveCampaignHref ? (
              <Link className="cl-button cl-primary" href={liveCampaignHref}>Open campaign to launch</Link>
            ) : (
              <button type="button" className="cl-button cl-primary" onClick={() => setActivateOpen(true)} disabled={!campaign.steps.length || activating || reviewBlocked}>Review &amp; activate</button>
            )}
          </section>
        )}
        {(wizard === null || wizard === 2) &&


        <section id="automation-sequence" className="campaign-builder-journey">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-serif text-[22px] font-semibold text-ink">
                The relationship journey
              </h2>
              <p className="text-[14px] text-slate-text">
                {campaign.steps.length} {campaign.steps.length === 1 ? "touchpoint" : "touchpoints"} · {durationDays} {durationDays === 1 ? "day" : "days"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAddStepOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-rose-gold px-5 py-2.5 text-[14px] font-medium text-ivory shadow-sm transition-opacity hover:opacity-90"
            >
              <Icon name="add" className="text-[20px]" />
              Add step
            </button>
          </div>
          {campaign.steps.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-outline-variant/30 bg-cream/40 px-6 py-12 text-center">
              <Icon
                name="linear_scale"
                className="mx-auto text-[36px] text-rose-gold-deep"
              />
              <p className="mt-3 font-medium text-ink">No steps yet</p>
              <p className="mt-1 text-[14px] text-slate-text">
                Add ringless voicemail, email, or SMS - skip AI video until you
                need it.
              </p>
            </div>
          ) : (
            <ol className="campaign-journey">
              {displayedSteps.map((step, index) => (
                <li key={step.id}>
                  <details>
                    <summary>
                      <span className="campaign-timing">{step.dayLabel}</span>
                      <span className="campaign-step-title"><strong>{step.title}</strong><small>{step.type === "sms" ? "SMS" : step.type.replaceAll("_", " ")} · {step.timeLabel}</small></span>
                      <Icon name="expand_more" />
                    </summary>
                    <div className="campaign-step-preview">
                      {editingStep?.id === step.id ? (
                        <EditCampaignStepModal inline open step={editingStep}
                          onClose={() => setEditingStep(null)} onSave={handleUpdateStep} />
                      ) : (
                        <>
                          <p className="campaign-step-copy">{step.description}</p>
                          <div className="campaign-studio-actions">
                            <button type="button" disabled={Boolean(editingStep)} onClick={() => setEditingStep(step)}>Edit message</button>
                            {step.type === "voicemail" && <button type="button" onClick={() => setVoiceStep(step)}>{step.voiceAssetId ? "Change recording" : "Assign recording"}</button>}
                            <button type="button" onClick={() => handleAddStep({ ...step, id: crypto.randomUUID(), status: "draft" })}>Duplicate</button>
                            <button type="button" disabled={index === 0} onClick={() => moveDraftStep(step.id, -1)}>Move earlier in list</button>
                            <button type="button" disabled={index === displayedSteps.length - 1} onClick={() => moveDraftStep(step.id, 1)}>Move later in list</button>
                            <button type="button" onClick={() => { if (window.confirm(`Remove “${step.title}” from this draft?`)) handleRemoveStep(step.id); }}>Remove</button>
                          </div>
                        </>
                      )}
                    </div>
                  </details>
                </li>
              ))}
            </ol>
          )}
        </section>}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <LuxuryCard padding="lg" className="lg:col-span-1">
            <div className="mb-4 flex items-center gap-2">
              <Icon name="track_changes" className="text-rose-gold-deep" />
              <h3 className="font-serif text-[20px] font-semibold text-ink">
                Campaign goals
              </h3>
            </div>
            <p className="mb-3 text-sm text-slate-text">What should this campaign accomplish? Goals stay in your draft and are never sent as message copy.</p>
            <ol className="space-y-3">
              {campaign.goals.map((goal, index) => (
                <li key={index} className="flex min-w-0 items-start gap-2">
                  <textarea
                    aria-label={`Campaign goal ${index + 1}`}
                    className={cn(inputClass, "min-w-0 flex-1")}
                    placeholder="Book a first consultation"
                    rows={2}
                    maxLength={2000}
                    value={goal}
                    onChange={event => {
                      const value = event.currentTarget.value;
                      setCampaign(prev => ({ ...prev, goals: prev.goals.map((g, i) => i === index ? value : g) }));
                    }}
                  />
                  <button type="button" className="p-2 text-sm underline"
                    aria-label={`Remove goal ${index + 1}`}
                    onClick={() => setCampaign(prev => ({ ...prev, goals: prev.goals.filter((_, i) => i !== index) }))}>
                    Remove
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" className="cl-button mt-3"
              disabled={campaign.goals.length >= 100 || campaign.goals.some(g => !g.trim())}
              onClick={() => setCampaign(prev => ({ ...prev, goals: [...prev.goals, ""] }))}>
              Add goal
            </button>
          </LuxuryCard>

        </div>

        {previewOpen ? (
          <PersonalizedPreviewModal
            open
            onClose={() => setPreviewOpen(false)}
            steps={campaign.steps}
          />
        ) : null}
        <AddCampaignStepModal
          open={addStepOpen}
          onClose={() => setAddStepOpen(false)}
          existingSteps={campaign.steps}
          onAdd={(step) => {
            handleAddStep(step);
            window.setTimeout(scrollToSequence, 150);
          }}
        />

      </fieldset>
      <ActivateCampaignModal
        open={activateOpen}
        onClose={() => setActivateOpen(false)}
        campaign={campaign}
        durationDays={durationDays}
        onConfirm={handleActivate}
        initialAudience={wizardAudience}
        loading={activating}
      />

      <ActivateCampaignModal
        open={audiencePicker}
        onClose={() => setAudiencePicker(false)}
        campaign={campaign}
        durationDays={durationDays}
        selectionOnly
        initialAudience={wizardAudience}
        onConfirm={selection => { setWizardAudience(selection); setAudiencePicker(false); }}
      />
      <ChangeStepVoiceModal
        open={Boolean(voiceStep)}
        step={voiceStep}
        campaignId={dbCampaignId ?? newDraftId}
        draftOnly
        assets={voiceAssets}
        assetsLoading={voiceAssetsLoading}
        onClose={() => setVoiceStep(null)}
        onSaved={handleVoiceSaved}
      />
    </div>
  );
}
