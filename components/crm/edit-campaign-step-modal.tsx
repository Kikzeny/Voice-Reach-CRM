"use client";

import {
  Modal,
  ModalField,
  ModalFooterActions,
  modalInputClass,
} from "@/components/crm/modal";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import {
  EMAIL_ATTACHMENT_MIME_TYPES,
  EMAIL_MAX_ATTACHMENTS,
  SMS_MAX_ATTACHMENTS,
  SMS_MMS_MIME_TYPES,
} from "@/lib/campaigns/attachments";
import { uploadCampaignAttachment } from "@/lib/campaigns/upload-attachment";
import {
  CAMPAIGN_STEP_TYPES,
  getStepTypeOption,
  parseDayNumber,
} from "@/lib/crm/campaign-steps";
import type {
  CampaignStep,
  CampaignStepAttachment,
  CampaignStepType,
} from "@/lib/crm/types";
import { useEffect, useRef, useState } from "react";
import { splitEmailSubjectBody } from "@/lib/campaigns/merge-fields";

type EditCampaignStepModalProps = {
  open: boolean;
  inline?: boolean;
  step: CampaignStep | null;
  onClose: () => void;
  onDraftChange?: (step: CampaignStep) => void;
  draftStatus?: string;
  draftError?: string;
  onSave: (step: CampaignStep) => void;
};

function formatFileSize(bytes?: number) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function EditCampaignStepModal({
  open,
  inline = false,
  step,
  onClose,
  onSave,
  onDraftChange,
  draftStatus,
  draftError,
}: EditCampaignStepModalProps) {
  const [type, setType] = useState<CampaignStepType>(step?.type ?? "email");
  const [title, setTitle] = useState(step?.title ?? "");
  const [description, setDescription] = useState(() => {
    const copy = step?.description ?? "";
    const split = inline && step?.type === "email" ? splitEmailSubjectBody(copy) : null;
    return split?.subject != null ? split.body : copy;
  });
  const [subject, setSubject] = useState(() =>
    inline && step?.type === "email" ? splitEmailSubjectBody(step.description).subject ?? "" : "",
  );
  const [day, setDay] = useState(() => parseDayNumber(step?.dayLabel ?? "Day 1"));
  const [timeLabel, setTimeLabel] = useState(step?.timeLabel || "9:00 AM");
  const [attachments, setAttachments] = useState<CampaignStepAttachment[]>(step?.attachments ?? []);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const latestDraft = useRef<CampaignStep | null>(null);

  useEffect(() => {
    if (!open || !step) return;
    setType(step.type);
    setTitle(step.title);
    const email = inline && step.type === "email" ? splitEmailSubjectBody(step.description) : null;
    setSubject(email?.subject ?? "");
    setDescription(email?.subject != null ? email.body : step.description);
    setDay(parseDayNumber(step.dayLabel));
    setTimeLabel(step.timeLabel || "9:00 AM");
    setAttachments(step.attachments ?? []);
    setUploadError(null);
  }, [inline, open, step]);

  if (!step) return null;

  const supportsAttachments = type === "sms" || type === "email";
  const maxAttachments =
    type === "sms" ? SMS_MAX_ATTACHMENTS : EMAIL_MAX_ATTACHMENTS;
  const accept =
    type === "sms"
      ? SMS_MMS_MIME_TYPES.join(",")
      : EMAIL_ATTACHMENT_MIME_TYPES.join(",");

  latestDraft.current = {
    ...step,
    type,
    title,
    description,
    dayLabel: `Day ${Math.max(1, day)}`,
    delayMinutes:
      `Day ${Math.max(1, day)}` === step.dayLabel
        ? step.delayMinutes
        : undefined,
    timeLabel,
    attachments,
  };
  const emitDraft = (patch: Partial<CampaignStep>) => {
    const next = { ...latestDraft.current!, ...patch };
    latestDraft.current = next;
    onDraftChange?.(next);
  };
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inline && uploading) return;
    if (onDraftChange) {
      emitDraft({});
      onClose();
      return;
    }
    if (!title.trim()) return;
    onSave({
      ...step,
      type,
      title: title.trim(),
      description:
        inline
          ? type === "email" && subject.trim() ? `Subject: ${subject.trim()}\n\n${description}` : description
          : description.trim() || getStepTypeOption(type).defaultDescription,
      dayLabel: `Day ${Math.max(1, day)}`,
      delayMinutes:
        `Day ${Math.max(1, day)}` === step.dayLabel
          ? step.delayMinutes
          : undefined,
      timeLabel: timeLabel.trim() || "9:00 AM",
      attachments:
        supportsAttachments && attachments.length ? attachments : undefined,
    });
    onClose();
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !supportsAttachments) return;

    if (attachments.length >= maxAttachments) {
      setUploadError(
        type === "sms"
          ? "SMS supports one image attachment (MMS)."
          : `Email supports up to ${EMAIL_MAX_ATTACHMENTS} attachments.`,
      );
      return;
    }

    setUploading(true);
    setUploadError(null);
    try {
      const uploaded = await uploadCampaignAttachment(
        file,
        type === "sms" ? "sms" : "email",
      );
      if (
        latestDraft.current?.id !== step.id ||
        latestDraft.current.type !== type
      ) {
        setUploadError(
          "The step changed during upload. Review it before attaching that file.",
        );
        return;
      }
      const next =
        type === "sms"
          ? [uploaded]
          : [...(latestDraft.current.attachments ?? []), uploaded].slice(
              0,
              EMAIL_MAX_ATTACHMENTS,
            );
      setAttachments(next);
      emitDraft({ attachments: next });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const form = (
    <form
        id="edit-campaign-step-form"
        onSubmit={handleSubmit}
        className="space-y-6"
      >
        {draftStatus ? (
          <p role="status" aria-live="polite">
            {draftStatus}
          </p>
        ) : null}
        {draftError ? <p role="alert">{draftError}</p> : null}
        <div>
          <p className={cn("mb-3 text-[13px] font-medium text-taupe")}>
            Touchpoint type
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {CAMPAIGN_STEP_TYPES.map((option) => (
              <button
                key={option.type}
                type="button"
                onClick={() => {
                  setType(option.type);
                  emitDraft({ type: option.type });
                }}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-xl border px-3 py-3 text-center transition-all",
                  type === option.type
                    ? "border-rose-gold bg-rose-gold/10 text-ink"
                    : "border-outline-variant/25 bg-cream/40 text-taupe hover:border-rose-gold/30",
                )}
              >
                <Icon
                  name={option.icon}
                  className="text-[24px] text-rose-gold-deep"
                />
                <span className="text-[12px] font-medium leading-tight">
                  {option.label}
                </span>
              </button>
            ))}
          </div>
        </div>

        <ModalField label="Step title" required>
          <input
            className={modalInputClass}
            aria-label="Step title"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              emitDraft({ title: e.target.value });
            }}
            required
          />
        </ModalField>

        {inline && type === "email" && (
          <ModalField label="Email subject"><input aria-label="Email subject" className={modalInputClass} value={subject} onChange={event => setSubject(event.target.value)} /></ModalField>
        )}
        <ModalField
          label={
            type === "email"
              ? inline ? "Email body" : "Email copy (optional first line: Subject: …)"
              : type === "sms"
                ? "SMS text"
                : "Script / description"
          }
        >
          <textarea
            aria-label={type === "email" ? "Email body" : type === "sms" ? "SMS text" : "Script or description"}
            className={`${modalInputClass} min-h-[140px] resize-y py-3`}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              emitDraft({ description: e.target.value });
            }}
            rows={6}
            placeholder={
              type === "sms"
                ? "Hi {{first_name}}, this is {{agent_name}}…"
                : "Subject: …\n\nHi {{first_name}},…"
            }
          />
        </ModalField>

        {inline && type === "sms" && <p>{description.length} characters</p>}
        {supportsAttachments ? (
          <div className="rounded-xl border border-outline-variant/15 bg-cream/40 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[13px] font-semibold text-ink">
                  {type === "sms" ? "MMS image" : "Email attachments"}
                </p>
                <p className="mt-1 text-[12px] text-taupe">
                  {type === "sms"
                    ? "Optional JPEG, PNG, or GIF (max 5 MB)."
                    : "Optional PDF, images, or text files (max 10 MB each, up to 5 files)."}
                </p>
              </div>
              <button
                type="button"
                disabled={uploading || attachments.length >= maxAttachments}
                onClick={() => fileInputRef.current?.click()}
                className="shrink-0 rounded-full border border-rose-gold px-4 py-2 text-[12px] font-semibold text-rose-gold-deep transition-colors hover:bg-rose-gold/5 disabled:opacity-50"
              >
                {uploading ? "Uploading…" : "Add file"}
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept={accept}
              className="hidden"
              onChange={(e) => void handleFileSelect(e)}
            />
            {attachments.length ? (
              <ul className="mt-3 space-y-2">
                {attachments.map((file) => (
                  <li
                    key={file.id}
                    className="flex items-center justify-between gap-3 rounded-lg bg-ivory px-3 py-2 text-[13px]"
                  >
                    <span className="flex min-w-0 items-center gap-2 text-ink">
                      <Icon
                        name="attach_file"
                        className="shrink-0 text-[18px] text-rose-gold-deep"
                      />
                      <span className="truncate">{file.fileName}</span>
                      {file.sizeBytes ? (
                        <span className="shrink-0 text-taupe">
                          ({formatFileSize(file.sizeBytes)})
                        </span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = attachments.filter(
                          (a) => a.id !== file.id,
                        );
                        setAttachments(next);
                        emitDraft({ attachments: next });
                      }}
                      className="shrink-0 text-[12px] font-medium text-taupe hover:text-error"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {uploadError ? (
              <p className="mt-2 text-[12px] text-error">{uploadError}</p>
            ) : null}
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-4">
          <ModalField label="Day in sequence" required>
            <input
              className={modalInputClass}
              type="number"
              min={1}
              max={90}
              value={day}
              onChange={(e) => {
                const next = Number.parseInt(e.target.value, 10) || 1;
                setDay(next);
                emitDraft({ dayLabel: `Day ${next}`, delayMinutes: undefined });
              }}
            />
          </ModalField>
          <ModalField label="Send time">
            <input
              className={modalInputClass}
              value={timeLabel}
              onChange={(e) => {
                setTimeLabel(e.target.value);
                emitDraft({ timeLabel: e.target.value });
              }}
            />
          </ModalField>
        </div>

        <p className="rounded-xl bg-champagne/50 px-4 py-3 text-[13px] text-taupe">
          Use{" "}
          <code className="rounded bg-ivory px-1 text-[12px]">
            {"{{first_name}}"}
          </code>
          ,{" "}
          <code className="rounded bg-ivory px-1 text-[12px]">
            {"{{property_address}}"}
          </code>
          ,{" "}
          <code className="rounded bg-ivory px-1 text-[12px]">
            {"{{area}}"}
          </code>
          ,{" "}
          <code className="rounded bg-ivory px-1 text-[12px]">
            {"{{agent_name}}"}
          </code>{" "}
          - they autofill when the campaign runs.
        </p>
        {inline && (
          <div className="campaign-studio-actions">
            <button type="button" onClick={onClose}>Cancel</button>
            <button type="submit" className="campaign-studio-primary" disabled={uploading}>Save Changes</button>
          </div>
        )}
      </form>
  );
  if (inline) return form;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit sequence step"
      description={
        onDraftChange
          ? "Edits autosave to your campaign draft. Activation remains a separate confirmed action."
          : "Update the message copy, channel, and timing. Save the campaign afterward to keep changes."
      }
      icon="edit"
      size="lg"
      footer={
        <ModalFooterActions
          onCancel={onClose}
          cancelLabel={onDraftChange ? "Close" : "Cancel"}
          primaryLabel={onDraftChange ? "Done" : "Save step"}
          primaryType="submit"
          formId="edit-campaign-step-form"
        />
      }
    >
      {form}
    </Modal>
  );
}
