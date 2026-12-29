"use client";
import { GrowthContactLink } from "@/components/growth/access";
import { CustomerCareHistory } from "@/components/crm/customer-care-history";
import { ContactReviewsPanel } from "@/components/reviews/contact-reviews-panel";

import { AiLauncherButton } from "@/components/ai/ai-launcher-button";
import Link from "next/link";
import { useUser } from "@clerk/nextjs";
import { contactConsentStatus } from "@/lib/contacts/workspace";
import { AiSuggestionPanel } from "@/components/crm/ai-suggestion-panel";
import { ComplianceBadge } from "@/components/crm/compliance-badge";
import { ContactAvatar } from "@/components/crm/contact-avatar";
import { ContactInfoLinks, ContactQuickActions } from "@/components/crm/contact-quick-actions";
import { ContactNotesPanel } from "@/components/crm/contact-notes-panel";
import { ContactTasksPanel } from "@/components/crm/contact-tasks-panel";
import { AssignContactToCampaignModal } from "@/components/crm/assign-contact-to-campaign-modal";
import { EditContactModal } from "@/components/crm/edit-contact-modal";
import { LuxuryCard } from "@/components/crm/luxury-card";
import { RelationshipTag } from "@/components/crm/relationship-tag";
import { Timeline } from "@/components/crm/timeline";
import { ContactActivityTimeline } from "@/components/activity/contact-activity-timeline";
import { Icon } from "@/components/ui/icon";
import { isUuid } from "@/lib/contacts/is-uuid";
import { contactProfileFromApi } from "@/lib/crm/mock-data";
import { useContact } from "@/lib/hooks/use-contacts";
import { DASHBOARD_PAGE_BODY } from "@/lib/dashboard/layout";
import { cn } from "@/lib/cn";
import { useEffect, useRef, useState } from "react";

type RelationshipProfilePageProps = {
  contactId: string;
};

export function RelationshipProfilePage({ contactId }: RelationshipProfilePageProps) {
  const { user } = useUser();
  return <OwnedRelationshipProfile key={`${user?.id}:${contactId}`} contactId={contactId} />;
}

function OwnedRelationshipProfile({ contactId }: RelationshipProfilePageProps) {
  const { contact: apiContact, loading, error, refresh } = useContact(contactId);
  const [editOpen, setEditOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [assignCampaignOpen, setAssignCampaignOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [menuOpen]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(t);
  }, [toast]);

  if (loading) {
    return (
      <div className="luxury-page flex min-h-[50vh] items-center justify-center p-8">
        <p className="text-taupe">Loading relationship…</p>
      </div>
    );
  }

  if (error || !apiContact) return <div className={DASHBOARD_PAGE_BODY}>
    <Link href="/dashboard/contacts">Back to contacts</Link>
    <p role="alert">{error || "Contact unavailable."}</p>
    <button type="button" onClick={() => void refresh()}>Retry contact</button>
  </div>;
  const profile = contactProfileFromApi(apiContact);
  const isDemo = false;
  const consentStatus = contactConsentStatus(apiContact);

  return (
    <div className={cn(DASHBOARD_PAGE_BODY, "mx-auto max-w-[1400px] space-y-6 sm:space-y-8")}>
      <Link
        href="/dashboard/contacts"
        className="inline-flex items-center gap-1 text-[14px] text-taupe transition-colors hover:text-rose-gold-deep"
      >
        <Icon name="arrow_back" className="text-[18px]" />
        Back to contacts
      </Link>


      <LuxuryCard padding="lg" className="luxury-gradient-hero">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
          <div className="flex shrink-0 flex-col items-center gap-4 lg:items-start">
            <ContactAvatar
              firstName={profile.firstName}
              lastName={profile.lastName}
              size="lg"
            />
            <ComplianceBadge status={consentStatus} />
            <p className="text-center text-[13px] font-medium text-emerald-muted lg:text-left">
              {profile.leadStatus}
            </p>
            <div className="flex flex-wrap justify-center gap-2 lg:justify-start">
              {profile.tags.map((tag, i) => (
                <RelationshipTag
                  key={tag}
                  label={tag}
                  variant={i % 3 === 0 ? "sage" : i % 3 === 1 ? "cream" : "bronze"}
                />
              ))}
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-taupe">
              Relationship profile
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-3">
              <h1 className="font-serif text-[28px] font-semibold leading-tight text-ink sm:text-[34px] lg:text-[40px]">
                {profile.firstName} {profile.lastName}
                <Icon name="star" className="ml-1 inline text-[22px] text-bronze sm:ml-2 sm:text-[28px]" />
              </h1>
              {apiContact ? (
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className="hidden rounded-full border border-outline-variant/30 px-4 py-2 text-[13px] font-medium text-ink hover:bg-champagne sm:inline-flex"
                >
                  Edit contact
                </button>
              ) : null}
            </div>
            {profile.title ? (
              <p className="mt-1 text-[13px] font-semibold uppercase tracking-wider text-taupe">
                {profile.title}
              </p>
            ) : null}
            <ContactInfoLinks
              email={profile.email}
              phone={profile.phone}
              location={profile.location}
            />
            <ContactQuickActions
              email={profile.email}
              phone={profile.phone}
              smsBlocked={consentStatus === "blocked"}
              contactName={`${profile.firstName} ${profile.lastName}`}
              className="mt-5"
            />
            {profile.quote ? (
              <blockquote className="mt-6 border-l-2 border-rose-gold/40 pl-4 font-serif text-[20px] italic leading-relaxed text-ink/90">
                &ldquo;{profile.quote}&rdquo;
              </blockquote>
            ) : null}
            <div className="mt-6 flex flex-wrap gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="w-full rounded-full bg-bronze px-5 py-2.5 text-[14px] font-medium text-ivory transition-opacity hover:opacity-90 sm:w-auto sm:px-6"
              >
                Edit contact
              </button>
              <AiLauncherButton
                contactId={profile.id}
                contactName={`${profile.firstName} ${profile.lastName}`}
                contactNotes={profile.notes}
                goal={profile.leadStatus}
                label="AI follow-up"
              />
              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((o) => !o)}
                  className="rounded-full border border-outline-variant/40 px-4 py-2.5 text-taupe transition-colors hover:bg-champagne"
                  aria-label="More options"
                  aria-expanded={menuOpen}
                >
                  <Icon name="more_horiz" />
                </button>
                {menuOpen ? (
                  <div className="absolute left-0 top-[calc(100%+8px)] z-20 min-w-[220px] rounded-2xl border border-outline-variant/20 bg-ivory py-2 shadow-card">
                    {apiContact && isUuid(contactId) ? (
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-[14px] text-ink hover:bg-champagne"
                        onClick={() => {
                          setMenuOpen(false);
                          setAssignCampaignOpen(true);
                        }}
                      >
                        <Icon name="campaign" className="text-[18px] text-rose-gold-deep" />
                        Assign to campaign
                      </button>
                    ) : (
                      <p className="px-4 py-2 text-[13px] text-taupe">
                        Open a saved contact to assign campaigns.
                      </p>
                    )}
                    <Link
                      href="/dashboard/campaigns"
                      className="flex items-center gap-2 px-4 py-2.5 text-[14px] text-ink hover:bg-champagne"
                      onClick={() => setMenuOpen(false)}
                    >
                      <Icon name="open_in_new" className="text-[18px] text-taupe" />
                      View all campaigns
                    </Link>
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          {profile.relationshipScore > 0 ? (
            <div className="text-center lg:text-right">
              <p className="text-[12px] uppercase tracking-wider text-taupe">Relationship score</p>
              <p className="font-serif text-[36px] font-semibold text-rose-gold-deep sm:text-[48px]">
                {profile.relationshipScore}
              </p>
            </div>
          ) : null}
        </div>
      </LuxuryCard>

      {apiContact && !isDemo && <GrowthContactLink contactId={apiContact.id}/>}
      {apiContact && !isDemo && <CustomerCareHistory key={apiContact.id} contactId={apiContact.id} />}
      {apiContact && !isDemo && <ContactReviewsPanel key={apiContact.id} contactId={apiContact.id}/>}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <LuxuryCard padding="lg" className="lg:col-span-5">
          <div id="activity" className="mb-6 flex scroll-mt-24 items-center justify-between">
            <h2 className="font-serif text-[22px] font-semibold text-ink">Relationship timeline</h2>
            {apiContact ? (
              <span className="rounded-full bg-emerald-muted/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-muted">
                Recorded activity
              </span>
            ) : null}
          </div>
          {apiContact ? (
            <ContactActivityTimeline contactId={apiContact.id} contactName={`${apiContact.first_name} ${apiContact.last_name ?? ""}`.trim()} />
          ) : (
            <Timeline events={profile.timeline} />
          )}
        </LuxuryCard>

        <div className="lg:col-span-4 space-y-6">
          <ContactNotesPanel contactId={contactId} fallback={profile.notes} isDemo={isDemo} />

          <LuxuryCard padding="lg">
            <h2 className="mb-4 font-serif text-[20px] font-semibold text-ink">Contact details</h2>
            <dl className="space-y-3">
              {profile.details.map((d) => (
                <div key={d.label} className="flex justify-between border-b border-outline-variant/15 pb-2 text-[14px]">
                  <dt className="text-taupe">{d.label}</dt>
                  <dd className="font-medium text-ink">{d.value}</dd>
                </div>
              ))}
            </dl>
          </LuxuryCard>
        </div>

        <div className="lg:col-span-3 space-y-6">
          <ContactTasksPanel
            contactId={contactId}
            demoTasks={profile.tasks}
            isDemo={isDemo}
          />

          <LuxuryCard padding="lg">
            <h2 className="mb-4 font-serif text-[20px] font-semibold text-ink">Engagement signals</h2>
            <ul className="space-y-4">
              {profile.signals.map((sig) => (
                <li key={sig.id} className="flex gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-sage-light text-emerald-muted">
                    <Icon name={sig.icon} className="text-[18px]" />
                  </div>
                  <div>
                    <p className="font-medium text-ink">{sig.label}</p>
                    <p className="text-[13px] text-slate-text">{sig.description}</p>
                    <p className="text-[12px] text-taupe">{sig.date}</p>
                  </div>
                </li>
              ))}
            </ul>
          </LuxuryCard>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <AiSuggestionPanel
          title="AI suggestions for this relationship"
          suggestions={profile.aiSuggestions}
        />
        <LuxuryCard padding="lg">
          <h2 className="mb-4 font-serif text-[22px] font-semibold text-ink">Campaign enrollment</h2>
          <ul className="space-y-2">
            {profile.enrolledCampaigns.map((name) => (
              <li
                key={name}
                className="flex items-center justify-between rounded-2xl bg-cream px-4 py-3 text-[14px]"
              >
                <span className="font-medium text-ink">{name}</span>
                <Link href="/dashboard/campaigns" className="text-rose-gold-deep text-[13px]">
                  View →
                </Link>
              </li>
            ))}
          </ul>
        </LuxuryCard>
      </div>

      {toast ? (
        <div className="fixed bottom-6 right-6 z-50 max-w-sm rounded-2xl bg-ink px-4 py-3 text-[14px] text-ivory shadow-lg">
          {toast}
        </div>
      ) : null}

      <EditContactModal
        contact={apiContact}
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onSuccess={() => void refresh()}
      />

      {apiContact && isUuid(contactId) ? (
        <AssignContactToCampaignModal
          open={assignCampaignOpen}
          onClose={() => setAssignCampaignOpen(false)}
          contactId={contactId}
          contactName={`${profile.firstName} ${profile.lastName}`.trim()}
          onAssigned={setToast}
        />
      ) : null}
    </div>
  );
}
