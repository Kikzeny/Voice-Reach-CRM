"use client";

import { OperatingAssistant } from "@/components/assistant/operating-assistant";
import { Modal, ModalFooterActions } from "@/components/crm/modal";
import { safeFetch } from "@/lib/api-response";
import { cn } from "@/lib/cn";
import { useEffect, useRef, useState } from "react";
import { useUser } from "@clerk/nextjs";
import { outputToPlainText } from "@/lib/ai/parse-output";
import { AiResultPanel } from "./ai-result-panel";
import { useAiAssistant, type AiTaskType } from "./ai-assistant-context";

const TASKS: { id: AiTaskType; label: string; description: string }[] = [
  {
    id: "daily_briefing",
    label: "Daily briefing",
    description: "Verified CRM priorities",
  },
  {
    id: "follow_up",
    label: "Next best action",
    description: "Best next touchpoint",
  },
  {
    id: "email_writer",
    label: "Email writer",
    description: "On-brand email draft",
  },
  { id: "sms_writer", label: "SMS writer", description: "Short warm message" },
  {
    id: "voicemail_script",
    label: "Voicemail script",
    description: "25-second script",
  },
  {
    id: "note_summary",
    label: "Note summary",
    description: "3-bullet summary",
  },
  {
    id: "campaign_idea",
    label: "Campaign idea",
    description: "Multi-touch sequence",
  },
  {
    id: "next_best_action",
    label: "Smart suggestion",
    description: "Channel + reason",
  },
];

const TONES: {
  id: "warm" | "professional" | "concise" | "luxury";
  label: string;
}[] = [
  { id: "luxury", label: "Luxury" },
  { id: "warm", label: "Warm" },
  { id: "professional", label: "Professional" },
  { id: "concise", label: "Concise" },
];

function LegacyAiAssistantSidebar({
  embedded = false,
  onReturn,
}: {
  embedded?: boolean;
  onReturn?: () => void;
}) {
  const { state, closeAssistant, setBrief, setTask } = useAiAssistant();
  const { user } = useUser();
  const ownerRef = useRef(user?.id);
  const pending = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tone, setTone] = useState<(typeof TONES)[number]["id"]>(
    state.context.tone ?? "luxury",
  );
  const [copied, setCopied] = useState(false);
  const [resultProvider, setResultProvider] = useState("");

  useEffect(() => {
    ownerRef.current = user?.id;
    pending.current?.abort();
    setLoading(false);
    setResult(null);
    setError(null);
    setTone(state.context.tone ?? "luxury");
    return () => {
      pending.current?.abort();
    };
  }, [state.task, state.context.tone, user?.id]);

  const run = async () => {
    const owner = user?.id;
    if (!owner) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError(null);
    setResult(null);
    const envelope = await safeFetch<{
      task: AiTaskType;
      output: Record<string, unknown>;
      provider: string;
    }>(
      state.task === "daily_briefing"
        ? "/api/dashboard/briefing"
        : "/api/ai/generate",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-MyARI-Owner": owner },
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(30000),
        ]),
        body: JSON.stringify(
          state.task === "daily_briefing"
            ? { action: "generate" }
            : {
                task: state.task,
                brief: state.brief,
                context: { ...state.context, tone },
              },
        ),
      },
    );
    if (controller.signal.aborted || ownerRef.current !== owner) return;
    setLoading(false);
    if (!envelope.success) {
      setError(
        state.task === "daily_briefing"
          ? "Your verified briefing could not be prepared. Please try again."
          : envelope.error,
      );
      return;
    }
    const out = envelope.data?.output;
    if (
      !out ||
      typeof out !== "object" ||
      (state.task === "daily_briefing" &&
        (!Array.isArray(out.bullets) ||
          !out.bullets.length ||
          out.bullets.some((b) => typeof b !== "string")))
    ) {
      setError("We couldn't generate a suggestion. Please try again.");
      return;
    }
    setResultProvider(envelope.data?.provider ?? "Provider not confirmed");
    setResult(out);
  };

  const copyOutput = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(
        outputToPlainText(state.task, result),
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  const content = (
    <div className="space-y-5">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-taupe">
          Choose a task
        </p>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {TASKS.map((t) => {
            const active = t.id === state.task;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTask(t.id)}
                className={cn(
                  "rounded-xl border px-3 py-3 text-left transition-all",
                  active
                    ? "border-rose-gold/60 bg-champagne shadow-sm"
                    : "border-outline-variant/15 hover:border-rose-gold/30",
                )}
              >
                <p className="text-[13px] font-medium text-ink">{t.label}</p>
                <p className="mt-0.5 text-[11px] text-taupe">{t.description}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-taupe">
          Tone
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {TONES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTone(t.id)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors",
                tone === t.id
                  ? "border-rose-gold bg-rose-gold/15 text-rose-gold-deep"
                  : "border-outline-variant/30 text-taupe hover:bg-cream",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {state.context.contactName ? (
        <p className="rounded-xl bg-champagne/40 px-3 py-2 text-[12px] text-taupe">
          Context:{" "}
          <span className="font-medium text-ink">
            {state.context.contactName}
          </span>
        </p>
      ) : null}

      <div>
        <label className="text-[11px] font-semibold uppercase tracking-[0.18em] text-taupe">
          Brief (optional)
        </label>
        <textarea
          value={state.brief ?? ""}
          onChange={(e) => setBrief(e.target.value)}
          rows={3}
          placeholder="E.g. The client just toured a new listing - follow up gently."
          className="mt-2 w-full rounded-xl border border-outline-variant/30 bg-ivory px-3 py-2 text-[14px] outline-none focus:border-rose-gold"
        />
      </div>

      {error ? (
        <p className="rounded-xl border border-error/30 bg-error/5 px-3 py-2 text-[13px] text-error">
          {error}
        </p>
      ) : null}

      {result ? (
        <div className="rounded-2xl border border-outline-variant/15 bg-cream p-4">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[12px] font-semibold uppercase tracking-wider text-taupe">
              Draft · {resultProvider}
            </p>
            <button
              type="button"
              onClick={() => void copyOutput()}
              className="text-[12px] font-medium text-rose-gold-deep hover:underline"
            >
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>
          <AiResultPanel
            task={state.task}
            output={result}
            contactId={state.context.contactId}
          />
        </div>
      ) : null}
    </div>
  );
  if (embedded)
    return (
      <section
        className="assistant-legacy-content"
        aria-label="Claude draft tools"
      >
        <header>
          <h2>Claude draft tools</h2>
          <p>
            Standalone draft generation. These tools do not share chat messages
            or approve CRM actions.
          </p>
          <button className="assistant-primary" onClick={onReturn}>
            ← Return to Assistant
          </button>
        </header>
        {content}
        <ModalFooterActions
          onCancel={onReturn ?? closeAssistant}
          cancelLabel="Return to Assistant"
          primaryLabel={loading ? "Generating…" : "Generate draft"}
          onPrimary={() => void run()}
          primaryDisabled={loading}
          primaryLoading={loading}
        />
      </section>
    );
  return (
    <Modal
      open={state.open}
      onClose={closeAssistant}
      title="MyARI AI"
      description="Relationship copilot — prepare a draft."
      size="lg"
      footer={
        <ModalFooterActions
          onCancel={closeAssistant}
          cancelLabel="Close"
          primaryLabel={loading ? "Generating…" : "Generate"}
          onPrimary={() => void run()}
          primaryDisabled={loading}
          primaryLoading={loading}
        />
      }
    >
      {content}
    </Modal>
  );
}

export function AiAssistantSidebar() {
  const { user } = useUser();
  return (
    <AssistantVersion
      key={user?.id ?? "signed-out"}
      owner={user?.id}
      firstName={user?.firstName ?? undefined}
    />
  );
}
function AssistantVersion({
  owner,
  firstName,
}: {
  owner?: string;
  firstName?: string;
}) {
  const { openAssistant, state } = useAiAssistant(),
    [enabled, setEnabled] = useState(false),
    [legacy, setLegacy] = useState(false);
  useEffect(() => {
    let live = true;
    if (owner)
      fetch("/api/assistant/config")
        .then(async (r) => {
          const d = await r.json();
          if (live && r.ok) setEnabled(d.enabled === true);
        })
        .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [owner]);
  useEffect(() => {
    const open = () =>
      openAssistant({ open: true, context: { tone: "luxury" } });
    window.addEventListener("myari-assistant-open", open);
    return () => window.removeEventListener("myari-assistant-open", open);
  }, [openAssistant]);
  const recordKey = JSON.stringify([state.context.contactId, state.context.campaignName]);
  return enabled && owner ? (
    <OperatingAssistant
      owner={owner}
      firstName={firstName}
      onLegacy={() => setLegacy(true)}
      legacyOpen={legacy}
      onReturn={() => setLegacy(false)}
      legacyContent={
        <LegacyAiAssistantSidebar key={recordKey} embedded onReturn={() => setLegacy(false)} />
      }
    />
  ) : (
    <LegacyAiAssistantSidebar key={recordKey} />
  );
}
