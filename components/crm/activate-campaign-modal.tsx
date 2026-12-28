"use client";
import {useRecipientPage} from "@/lib/hooks/use-recipient-page";
import {ContactPageControls} from "@/components/crm/contact-page-controls";

import { CompleteConsentInline } from "@/components/crm/complete-consent-inline";
import {
  Modal,
  ModalFooterActions,
} from "@/components/crm/modal";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import type { ActivateCampaignOptions, CampaignDefinition } from "@/lib/crm/types";
import Link from "next/link";
import { useEffect, useState } from "react";

type ContactRow = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  email: string | null;
  category?: string | null;
  type?: string | null;
  dnc?: boolean;
  eligibility: { eligible: boolean; issues: string[] };
  consent_records?: Array<{
    status: string;
    consent_date?: string | null;
    source?: string | null;
    proof_reference?: string | null;
    created_at?: string | null;
  }>;
};

type ActivateCampaignModalProps = {
  open: boolean;
  onClose: () => void;
  campaign: CampaignDefinition;
  durationDays: number;
  onConfirm: (options: ActivateCampaignOptions) => void;
  loading?: boolean;
  selectionOnly?: boolean;
  initialAudience?: ActivateCampaignOptions | null;
};

export function ActivateCampaignModal({
  open,
  onClose,
  campaign,
  durationDays,
  onConfirm,
  loading,
  selectionOnly = false,
  initialAudience,
}: ActivateCampaignModalProps) {
  const [enrollMode, setEnrollMode] = useState<"all" | "category" | "selected">("category");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (!open) return;
    setEnrollMode(initialAudience?.enrollAllEligible ? "all" : initialAudience?.contactIds?.length ? "selected" : "category");
    setSelectedCategory(initialAudience?.category ?? null);
    setSelectedIds(new Set(initialAudience?.contactIds ?? []));
    setSearch("");

  }, [open, initialAudience]);

  const recipientPage=useRecipientPage(open,search,[]);
  const contacts=recipientPage.data?.contacts??[];
  const categories=recipientPage.data?.categories??[];
  const loadingContacts=recipientPage.loading,contactError=recipientPage.error;
  const eligibleCount=recipientPage.data?.eligibleCount??0;
  const totalContacts=recipientPage.data?.total??0;
  const eligibleByCategory=new Map(Object.entries(recipientPage.data?.eligibleByCategory??{}).filter(([,count])=>count>0));
  const filteredContacts=contacts;
  const selectedEligibleCount=selectedIds.size;
  const categoryEligibleCount = selectedCategory
    ? (eligibleByCategory.get(selectedCategory) ?? 0)
    : 0;

  const draftSteps = campaign.steps.filter((s) => s.status === "draft").length;

  const toggleContact = (id: string, eligible: boolean) => {
    if (!eligible) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleContactUpdated = (updated: ContactRow) => {
    recipientPage.refresh();
    if (updated.eligibility.eligible) {
      setSelectedIds((prev) => new Set(prev).add(updated.id));
      setEnrollMode("selected");
    }
  };

  const handleConfirm = () => {
    if (enrollMode === "all") {
      onConfirm({ enrollAllEligible: true });
      return;
    }
    if (enrollMode === "category" && selectedCategory) {
      onConfirm({ enrollAllEligible: false, category: selectedCategory });
      return;
    }
    if (selectedEligibleCount === 0) return;
    onConfirm({
      enrollAllEligible: false,
      contactIds: [...selectedIds],
    });
  };

  const primaryDisabled =
    loading ||
    Boolean(contactError) ||
    (!selectionOnly && campaign.steps.length === 0) ||
    loadingContacts ||
    (enrollMode === "all" && eligibleCount === 0) ||
    (enrollMode === "category" && categoryEligibleCount === 0) ||
    (enrollMode === "selected" && selectedEligibleCount === 0);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={selectionOnly ? "Choose an audience" : "Activate campaign"}
      description={selectionOnly ? "Choose eligible contacts for review. This step saves a selection without enrolling anyone." : "Choose who receives this sequence. Only contacts with documented consent are enrolled."}
      icon="rocket_launch"
      size="lg"
      footer={
        <ModalFooterActions
          onCancel={onClose}
          primaryLabel={selectionOnly ? "Use this audience" : loading ? "Activating…" : "Activate now"}
          onPrimary={handleConfirm}
          primaryDisabled={primaryDisabled}
          primaryLoading={loading}
        />
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-outline-variant/15 bg-cream/60 p-4">
          <p className="font-medium text-ink">{campaign.name}</p>
          <p className="mt-1 text-[13px] text-taupe">Audience: {campaign.audience}</p>
        </div>

        <ul className="space-y-2">
          {[
            {
              icon: "linear_scale",
              text: `${campaign.steps.length} automation steps over ${durationDays} days`,
            },
            {
              icon: "verified_user",
              text: "Compliance check runs for each enrolled contact",
            },
            {
              icon: "send",
              text: "Live delivery via Slybroadcast, Twilio SMS, and Resend email when configured",
            },
          ].map((row) => (
            <li
              key={row.text}
              className="flex items-start gap-3 rounded-xl bg-ivory px-4 py-3 text-[14px] text-slate-text"
            >
              <Icon name={row.icon} className="mt-0.5 shrink-0 text-[20px] text-rose-gold-deep" />
              {row.text}
            </li>
          ))}
        </ul>

        {draftSteps > 0 ? (
          <p className="rounded-xl border border-rose-gold/20 bg-rose-gold/5 px-4 py-3 text-[13px] text-taupe">
            {draftSteps} step{draftSteps === 1 ? "" : "s"} still in <strong>Draft</strong> - they are
            included in this sequence.
          </p>
        ) : null}

        <div className="rounded-xl border border-outline-variant/15 bg-ivory p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-taupe">
            Recipients
          </p>

          {loadingContacts ? (
            <p className="mt-3 text-[13px] text-taupe">Loading contacts…</p>
          ) : contactError ? (
            <p className="mt-3 text-[13px] text-error">{contactError}</p>
          ) : (
            <>
              <p className="mt-2 text-[13px] text-slate-text">
                <strong>{eligibleCount}</strong> eligible of{" "}
                <strong>{totalContacts}</strong> total contacts. Contacts marked Consent = Yes also
                need date, source, and proof.
              </p>

              <div className="mt-4 grid gap-2 sm:grid-cols-3">
                <label
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-[14px]",
                    enrollMode === "category"
                      ? "border-rose-gold/40 bg-rose-gold/10"
                      : "border-outline-variant/15",
                  )}
                >
                  <input
                    type="radio"
                    name="enrollMode"
                    checked={enrollMode === "category"}
                    onChange={() => setEnrollMode("category")}
                    className="accent-rose-gold-deep"
                  />
                  By category
                </label>
                <label
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-[14px]",
                    enrollMode === "all"
                      ? "border-rose-gold/40 bg-rose-gold/10"
                      : "border-outline-variant/15",
                  )}
                >
                  <input
                    type="radio"
                    name="enrollMode"
                    checked={enrollMode === "all"}
                    onChange={() => setEnrollMode("all")}
                    className="accent-rose-gold-deep"
                  />
                  All eligible ({eligibleCount})
                </label>
                <label
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-[14px]",
                    enrollMode === "selected"
                      ? "border-rose-gold/40 bg-rose-gold/10"
                      : "border-outline-variant/15",
                  )}
                >
                  <input
                    type="radio"
                    name="enrollMode"
                    checked={enrollMode === "selected"}
                    onChange={() => setEnrollMode("selected")}
                    className="accent-rose-gold-deep"
                  />
                  Pick individually
                </label>
              </div>

              {enrollMode === "category" ? (
                <div className="mt-4 rounded-xl border border-outline-variant/15 bg-cream/40 p-4">
                  <p className="text-[13px] text-slate-text">
                    Enroll all eligible contacts in a category (Residential, Commercial, etc.).
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {categories.map((name) => {
                      const count = eligibleByCategory.get(name) ?? 0;
                      const active = selectedCategory === name;
                      return (
                        <button
                          key={name}
                          type="button"
                          disabled={count === 0}
                          onClick={() => setSelectedCategory(name)}
                          className={cn(
                            "rounded-full px-4 py-2 text-[13px] font-medium disabled:opacity-40",
                            active
                              ? "bg-ink text-ivory"
                              : "border border-outline-variant/20 bg-ivory text-ink hover:bg-champagne",
                          )}
                        >
                          {name} ({count})
                        </button>
                      );
                    })}
                  </div>
                  {selectedCategory && categoryEligibleCount > 0 ? (
                    <p className="mt-3 text-[12px] text-emerald-muted">
                      {categoryEligibleCount} {selectedCategory} contact
                      {categoryEligibleCount === 1 ? "" : "s"} will be enrolled.
                    </p>
                  ) : null}
                </div>
              ) : null}

              {enrollMode === "selected" ? (
                <div className="mt-4">
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by name, phone, or email"
                    className="w-full rounded-xl border border-outline-variant/20 bg-cream/60 px-4 py-2.5 text-[14px] text-ink outline-none focus:border-rose-gold/50"
                  />
                  <ContactPageControls page={recipientPage.page} pages={recipientPage.pages} onPage={recipientPage.setPage} loading={loadingContacts}/>
                  <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto">
                    {filteredContacts.length === 0 ? (
                      <li className="py-4 text-center text-[13px] text-taupe">No contacts found</li>
                    ) : (
                      filteredContacts.map((c) => {
                        const name =
                          `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim() || "Contact";
                        const eligible = c.eligibility.eligible;
                        const checked = selectedIds.has(c.id);
                        return (
                          <li key={c.id}>
                            <div
                              className={cn(
                                "rounded-lg px-3 py-2 text-[13px] transition-colors",
                                eligible ? "hover:bg-cream/80" : "bg-cream/40",
                                checked && eligible && "bg-rose-gold/10",
                              )}
                            >
                              <label
                                className={cn(
                                  "flex items-start gap-3",
                                  eligible ? "cursor-pointer" : "cursor-default",
                                )}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={!eligible}
                                  onChange={() => toggleContact(c.id, eligible)}
                                  className="mt-0.5 accent-rose-gold-deep"
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="font-medium text-ink">{name}</span>
                                  <span className="block text-taupe">{c.phone ?? "No phone"}</span>
                                  {!eligible && c.eligibility.issues.length > 0 ? (
                                    <span className="mt-0.5 block text-[12px] text-error/90">
                                      {c.eligibility.issues.join(" · ")}
                                    </span>
                                  ) : null}
                                </span>
                              </label>
                              {!selectionOnly && <CompleteConsentInline contact={c} onUpdated={handleContactUpdated} />}
                            </div>
                          </li>
                        );
                      })
                    )}
                  </ul>
                  {selectedEligibleCount > 0 ? (
                    <p className="mt-2 text-[12px] text-taupe">
                      {selectedEligibleCount} contact
                      {selectedEligibleCount === 1 ? "" : "s"} will be enrolled.
                    </p>
                  ) : null}
                </div>
              ) : null}

              {totalContacts === 0 ? (
                <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-950">
                  <p className="font-medium">No contacts yet</p>
                  <p className="mt-1 leading-relaxed">
                    Import your list or add a test contact before activating a campaign.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-3">
                    <Link
                      href="/dashboard/contacts"
                      className="inline-flex items-center gap-1 font-medium text-rose-gold-deep hover:underline"
                    >
                      Go to Contacts
                      <Icon name="arrow_forward" className="text-[16px]" />
                    </Link>
                    <span className="text-taupe">→ Import CSV or + Add contact</span>
                  </div>
                </div>
              ) : eligibleCount === 0 ? (
                <div className="mt-3 rounded-lg border border-error/20 bg-error/5 px-4 py-3 text-[13px] text-error">
                  <p className="font-medium text-ink">Contacts need full consent before sending</p>
                  <p className="mt-1 leading-relaxed text-slate-text">
                    Choose specific contacts below and tap <strong>Complete consent to enroll</strong>,
                    or use <strong>Mark consent valid</strong> on Contacts (date, source, and proof
                    required).
                  </p>
                  <button
                    type="button"
                    onClick={() => setEnrollMode("selected")}
                    className="mt-3 inline-flex items-center gap-1 font-medium text-rose-gold-deep hover:underline"
                  >
                    Choose contacts &amp; complete consent
                    <Icon name="arrow_forward" className="text-[16px]" />
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
