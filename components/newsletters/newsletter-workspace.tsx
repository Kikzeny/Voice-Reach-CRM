"use client";
import { useEffect, useRef, useState } from "react";
import { useUser } from "@clerk/nextjs";
import Link from "next/link";
import Image from "next/image";
import { Modal } from "@/components/crm/modal";
import { useSearchParams } from "next/navigation";
import { CampaignBuilderPage } from "@/components/pages/stitch/CampaignBuilderPage";
import { WorkspaceBusinessLogo } from "@/components/branding/workspace-brand-provider";
import { WEEKLY_NEWSLETTERS, editorialEdition } from "@/lib/marketing/editorial/library";
import { newsletterTopic } from "@/lib/marketing/editorial/newsletter-topics";
import type { CampaignDefinition } from "@/lib/crm/types";
import { safeFetch } from "@/lib/api-response";
import type { LibraryCampaign } from "@/lib/campaigns/library-data";
import "./newsletter-workspace.css";

export function NewsletterWorkspace() {
  const { user, isLoaded } = useUser();
  return isLoaded && user ? <OwnerNewsletters key={user.id} /> : <p role="status">Opening your newsletter studio…</p>;
}
const editionImages = [
  "/brand/heroes/financing-interior.png",
  "/brand/heroes/calendar-home-office.png",
  "/brand/heroes/property-dining-room.png",
  "/brand/heroes/properties-hero.png",
  "/brand/heroes/tasks-home-office.png",
  "/brand/heroes/settings-office.png",
];
const topicImages: Record<string, string> = {
  "Market literacy": "/brand/heroes/activity-workspace.png",
  "Past client engagement": "/brand/campaigns/editorial/garden-flowers.webp",
  "Homeownership & lifestyle": "/brand/heroes/dashboard-interior.jpg",
};
const PAGE_SIZE = 9;

function editionImage(edition: (typeof WEEKLY_NEWSLETTERS)[number]) {
  return topicImages[newsletterTopic(edition.id)] ??
    editionImages[WEEKLY_NEWSLETTERS.indexOf(edition) % editionImages.length] ??
    editionImages[0];
}

function OwnerNewsletters() {
  const search = useSearchParams();
  const editing = search.has("newsletter") || search.has("edit") || search.get("editor") === "1";
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [preview, setPreview] = useState<(typeof WEEKLY_NEWSLETTERS)[number] | null>(null);
  const [topic, setTopic] = useState("All topics");
  const [drafts, setDrafts] = useState<LibraryCampaign[]>([]);
  const [draftSearch, setDraftSearch] = useState("");
  const [draftError, setDraftError] = useState(false);
  const [draftLoading, setDraftLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [copyBusy, setCopyBusy] = useState<string | null>(null);
  const [copyNotice, setCopyNotice] = useState<{ text: string; error: boolean } | null>(null);
  const copying = useRef(false);
  const pendingCopy = useRef<{ source: string; request: { campaignId: string; operationId: string; expectedRevision: number; snapshot: CampaignDefinition } } | null>(null);

  const duplicateDraft = async (source: string) => {
    if (copying.current || (!pendingCopy.current && !window.confirm("Create a separate copy of this newsletter draft?"))) return;
    if (pendingCopy.current && pendingCopy.current.source !== source) {
      setCopyNotice({ text: "Retry the previous copy before starting another one.", error: true });
      return;
    }
    copying.current = true;
    setCopyBusy(source);
    setCopyNotice(null);
    try {
      if (!pendingCopy.current) {
        const result = await safeFetch<{ draft: { state: string; snapshot: CampaignDefinition } | null }>(
          `/api/campaigns/drafts?id=${encodeURIComponent(source)}`, { cache: "no-store" },
        );
        const draft = result.success ? result.data.draft : null;
        if (draft?.state !== "draft" || !draft.snapshot.id.startsWith("newsletter-") ||
            draft.snapshot.steps.length !== 1 || draft.snapshot.steps[0].type !== "email") {
          setCopyNotice({ text: "This newsletter has no eligible saved draft to copy.", error: true });
          return;
        }
        const campaignId = crypto.randomUUID();
        pendingCopy.current = { source, request: {
          campaignId,
          operationId: crypto.randomUUID(),
          expectedRevision: 0,
          snapshot: {
            ...draft.snapshot,
            id: `newsletter-${campaignId}`,
            name: `${draft.snapshot.name.slice(0, 235)} (copy)`,
            stats: { reach: 0, replies: 0, responseRate: 0 },
            steps: draft.snapshot.steps.map(step => ({ ...step, id: crypto.randomUUID(), status: "draft" })),
          },
        } };
      }
      const result = await safeFetch("/api/campaigns/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pendingCopy.current.request),
      });
      if (!result.success) {
        setCopyNotice({ text: "The copy has not been confirmed. Retry this draft to check the same operation.", error: true });
        return;
      }
      pendingCopy.current = null;
      setCopyNotice({ text: "Newsletter draft copied.", error: false });
      setRetry(value => value + 1);
    } finally {
      copying.current = false;
      setCopyBusy(null);
    }
  };

  const [deleting, setDeleting] = useState<{ draft: LibraryCampaign; revision: number } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const deleteLock = useRef(false);
  const confirmDelete = async (draft: LibraryCampaign) => {
    if (deleteLock.current) return;
    deleteLock.current = true;
    setDeleteBusy(true);
    setCopyNotice(null);
    try {
      const lookup = await safeFetch<{ draft: { revision: number; state: string } | null }>(
        `/api/campaigns/drafts?id=${encodeURIComponent(draft.id)}`, { cache: "no-store" },
      );
      if (!lookup.success || lookup.data.draft?.state !== "draft") {
        setCopyNotice({ text: "This newsletter has no eligible saved draft to delete.", error: true });
        return;
      }
      setDeleting({ draft, revision: lookup.data.draft.revision });
    } finally {
      setDeleteBusy(false);
      deleteLock.current = false;
    }
  };
  const deleteDraft = async () => {
    if (!deleting || deleteLock.current) return;
    deleteLock.current = true;
    setDeleteBusy(true);
    setCopyNotice(null);
    const id = encodeURIComponent(deleting.draft.id);
    try {
      const response = await safeFetch(`/api/campaigns/drafts?campaignId=${id}&revision=${deleting.revision}`, { method: "DELETE" });
      if (!response.success) {
        setCopyNotice({ text: response.error, error: true });
        return;
      }
      setDrafts(previous => previous.filter(draft => draft.id !== deleting.draft.id));
      setCopyNotice({ text: "Newsletter draft removed from your library.", error: false });
    } finally {
      setDeleting(null);
      setDeleteBusy(false);
      deleteLock.current = false;
    }
  };

  useEffect(() => {
    if (editing) return;
    const controller = new AbortController();
    setDraftLoading(true); setDraftError(false);
    void fetch("/api/campaigns/library", { signal: controller.signal, cache: "no-store" }).then(async r => {
      const data = await r.json();
      if (!r.ok || !Array.isArray(data.campaigns)) throw Error();
      if (!controller.signal.aborted) setDrafts(data.campaigns.filter((c: LibraryCampaign) => c.status === "draft" && (c.editorKind === "newsletter" || c.name?.startsWith("Newsletter draft") || c.description?.startsWith("Original MyARI educational newsletter"))));
    }).catch(() => { if (!controller.signal.aborted) setDraftError(true); }).finally(() => { if (!controller.signal.aborted) setDraftLoading(false); });
    return () => controller.abort();
  }, [retry, editing]);
  if (editing) return <div className="newsletter-workspace"><header className="newsletter-heading"><p>THE NEWSLETTER STUDIO</p><h1>Make a meaningful connection.</h1><Link href="/dashboard/newsletters">Browse newsletters</Link></header><details className="newsletter-note"><summary>Your Brand Kit &amp; delivery preview</summary><WorkspaceBusinessLogo /><p>This workspace uses your saved Brand Kit. This editorial presentation does not become HTML email: outgoing campaign email is currently plain text. Use the editor’s personalized preview to check your saved professional information and merge fields. Saving creates a draft only.</p></details><CampaignBuilderPage newsletterMode /></div>;
  const matchingDrafts = drafts.filter(draft =>
    draft.name.toLowerCase().includes(draftSearch.trim().toLowerCase()),
  );
  const current = editorialEdition().newsletter;
  const topics = ["All topics", ...new Set(WEEKLY_NEWSLETTERS.map(n => newsletterTopic(n.id)))];
  const filtered = WEEKLY_NEWSLETTERS.filter(n => (topic === "All topics" || newsletterTopic(n.id) === topic) && `${n.title} ${n.body}`.toLowerCase().includes(query.toLowerCase()));
  const href = (id: string) => `/dashboard/newsletters?newsletter=${encodeURIComponent(id)}`;
  const pageCount = Math.ceil(filtered.length / PAGE_SIZE);
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  return (
    <div className="newsletter-workspace">
      <header className="newsletter-heading newsletter-hero">
        <div className="newsletter-hero-image"><Image src="/brand/heroes/notes-botanical-office.png" alt="" fill sizes="(max-width: 650px) 80vw, 58vw" /></div>
        <div className="newsletter-hero-copy">
          <p className="newsletter-eyebrow">The Newsletter Studio</p>
          <h1>Stay <em>meaningfully</em> connected.</h1>
          <p>Thoughtful, professional newsletters that keep you top of mind, add value, and strengthen client relationships.</p>
        </div>
      </header>
      <section className="newsletter-feature" aria-labelledby="featured-edition">
        <div className="newsletter-feature-image"><Image src={editionImage(current)} alt="" fill sizes="(max-width: 560px) 95vw, 34vw" /></div>
        <div className="newsletter-feature-copy">
          <p className="newsletter-eyebrow">This week’s evergreen edition</p>
          <h2 id="featured-edition">{current.title}</h2>
          <p>{current.body.split("\n")[2]}</p>
          <div className="newsletter-actions">
            <Link className="newsletter-primary" href={href(current.id)}>Personalize this week’s newsletter</Link>
            <button className="newsletter-secondary" onClick={() => setPreview(current)}>Preview</button>
          </div>
        </div>
      </section>
      <section aria-labelledby="newsletter-manage">
        <h2 id="newsletter-manage">Create &amp; Manage Your Newsletters</h2>
        <nav className="newsletter-controls" aria-label="Newsletter library">
          <label>Search newsletters<input value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} type="search" /></label>
          <label>Browse by topic<select value={topic} onChange={event => { setTopic(event.target.value); setPage(1); }}>{topics.map(item => <option key={item}>{item}</option>)}</select></label>
          <Link className="newsletter-primary" href={href("custom")}>Create your own newsletter</Link>
          <a className="newsletter-secondary" href="#newsletter-drafts">My Drafts</a>
          <a className="newsletter-secondary" href="#newsletter-editions" onClick={() => { setQuery(""); setTopic("All topics"); setPage(1); }}>Browse all 52 newsletters</a>
        </nav>
      </section>
      <section aria-labelledby="newsletter-drafts">
        <h2 id="newsletter-drafts">My Drafts</h2>
        {!draftLoading && !draftError && drafts.length > 0 && (
          <div className="newsletter-actions">
            <label>Find a saved draft
              <input className="block w-full rounded-xl border px-3 py-2" type="search"
                placeholder="Search by name" value={draftSearch}
                onChange={event => setDraftSearch(event.target.value)} />
            </label>
            {draftSearch && <button type="button" className="newsletter-secondary" onClick={() => setDraftSearch("")}>Clear draft search</button>}
          </div>
        )}
        {copyNotice && <p role={copyNotice.error ? "alert" : "status"}>{copyNotice.text}</p>}
        {draftLoading ? <p role="status">Loading saved drafts…</p> : draftError ? (
          <p role="alert">Saved drafts could not be loaded. <button onClick={() => setRetry(value => value + 1)}>Retry</button></p>
        ) : matchingDrafts.length ? (
          <ul className="newsletter-drafts">{matchingDrafts.map(draft => (
            <li key={draft.id}>
              <div><h3>{draft.name}</h3><p>Draft{draft.updated_at && <> · Updated {new Date(draft.updated_at).toLocaleDateString()}</>}</p></div>
              <div className="newsletter-actions"><Link className="newsletter-secondary" aria-label={`Continue editing ${draft.name}`} href={`/dashboard/newsletters?edit=${encodeURIComponent(draft.id)}`}>Continue editing</Link>
              <button className="newsletter-secondary" aria-label={`Duplicate ${draft.name}`} disabled={!!copyBusy} onClick={() => void duplicateDraft(draft.id)}>{copyBusy === draft.id ? "Copying…" : "Duplicate"}</button>
              <button className="newsletter-secondary" aria-label={`Delete ${draft.name}`} disabled={!!copyBusy || deleteBusy} onClick={() => void confirmDelete(draft)}>Delete</button>
              </div>
            </li>
          ))}</ul>
        ) : drafts.length ? <p role="status">No draft matches that name.</p> : <p>Your saved newsletter drafts will appear here.</p>}
      </section>
      <section aria-labelledby="newsletter-editions">
        <h2 id="newsletter-editions">The newsletter library</h2>
        <p role="status">{filtered.length} {filtered.length === 1 ? "edition" : "editions"} · Evergreen education · No AI add-on required</p>
        <div className="newsletter-grid">{visible.map(edition => (
          <article key={edition.id}>
            <div className="newsletter-card-image"><Image src={editionImage(edition)} alt="" fill sizes="(max-width: 560px) 95vw, (max-width: 850px) 46vw, 30vw" /></div>
            <div className="newsletter-card-copy">
              <small>{newsletterTopic(edition.id)}</small>
              <h3>{edition.title}</h3>
              <p>{edition.body.split("\n")[2]}</p>
              <div className="newsletter-actions">
                <button className="newsletter-secondary" aria-label={`Preview ${edition.title}`} onClick={() => setPreview(edition)}>Preview</button>
                <Link aria-label={`Personalize ${edition.title}`} href={href(edition.id)}>Personalize newsletter <span aria-hidden="true">→</span></Link>
              </div>
            </div>
          </article>
        ))}</div>
        {!filtered.length && <p>No editions match. Try another topic or search.</p>}
        {pageCount > 1 && (
          <nav className="newsletter-pagination" aria-label="Newsletter pages">
            <button className="newsletter-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span role="status">Page {page} of {pageCount}</span>
            <button className="newsletter-secondary" disabled={page >= pageCount} onClick={() => setPage(page + 1)}>Next</button>
          </nav>
        )}
      </section>
      {deleting && (
        <Modal open onClose={() => { if (!deleteBusy) setDeleting(null); }} title="Delete newsletter draft?"
          footer={<div className="newsletter-actions">
            <button type="button" className="newsletter-secondary" disabled={deleteBusy} onClick={() => setDeleting(null)}>Cancel</button>
            <button type="button" className="newsletter-primary" disabled={deleteBusy} onClick={() => void deleteDraft()}>{deleteBusy ? "Deleting…" : "Delete draft"}</button>
          </div>}>
          <p>Remove “{deleting.draft.name}” from your drafts? Saved revision history is retained.</p>
        </Modal>
      )}
      {preview && (
        <Modal open onClose={() => setPreview(null)} title={preview.title} description={newsletterTopic(preview.id)} useSelectedBrandKit size="lg"
          footer={<Link className="newsletter-primary" href={href(preview.id)}>Personalize newsletter</Link>}>
          <p className="newsletter-editor-copy">{preview.body}</p>
        </Modal>
      )}
    </div>
  );
}
