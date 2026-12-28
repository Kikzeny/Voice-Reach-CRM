"use client";
import { GrowthContactLink } from "@/components/growth/access";
import Link from "next/link";
import { useRef, useState } from "react";
import { useContacts, type ApiContact } from "@/lib/hooks/use-contacts";
import {
  CONTACT_SEGMENT_TABS,
  contactSegment,
  type ContactSegment,
} from "@/lib/contacts/lifecycle";
import { notifyContactsChanged } from "@/lib/contacts/change-events";
import type { PipelineStage } from "@/lib/contacts/pipeline";

export function ContactPipeline({
  query,
  segment,
}: {
  query: string;
  segment: ContactSegment;
}) {
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const dragged = useRef<ApiContact | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [draggingFrom, setDraggingFrom] = useState<PipelineStage | null>(null);

  function clearDrag() {
    dragged.current = null;
    setDraggingId(null);
    setDraggingFrom(null);
  }

  async function move(contact: ApiContact, stage: PipelineStage) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setNotice("Saving stage…");
    try {
      const response = await fetch(`/api/contacts/${contact.id}/stage`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ stage, expectedType: contact.type ?? null }),
      });
      const result = await response.json();
      if (
        !response.ok ||
        result.success !== true ||
        result.contact?.id !== contact.id
      )
        throw Error(result.error || "Stage could not be confirmed.");
      setNotice(
        "Stage saved. No messages were sent and no contacts were enrolled.",
      );
      notifyContactsChanged();
    } catch (e) {
      setNotice("");
      setError(
        e instanceof Error
          ? e.message
          : "Stage could not be saved. Refresh before retrying.",
      );
    } finally {
      locked.current = false;
      setBusy(false);
      clearDrag();
    }
  }
  return (
    <section aria-label="Contact pipeline" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl text-ink">
            Your relationship pipeline
          </h2>
          <p className="mt-1 text-sm text-taupe">
            New contacts begin in Cold leads. Drag a card onto another stage
            column (Cold leads, Active leads, or Past clients), or use the Stage
            menu on the card. Counts reflect your current filters.
          </p>
        </div>
      </div>
      {segment !== "all" && (
        <p className="rounded-xl bg-champagne p-3 text-sm">
          Showing {CONTACT_SEGMENT_TABS.find((s) => s.id === segment)?.label}.
          Choose All stages above to see your full pipeline, including new
          contacts.
        </p>
      )}
      {draggingId && (
        <p
          role="status"
          className="rounded-xl border border-bronze/30 bg-champagne px-3 py-2 text-sm text-ink"
        >
          Drop on a highlighted stage column to move this contact. Or use the
          Stage menu on the card.
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-ink">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-champagne p-3 text-ink">
          {error}
        </p>
      )}
      <p className="text-sm text-taupe lg:hidden">
        Swipe between stages. Use each card’s Stage control to move a contact, or
        drag onto another column.
      </p>
      <div
        className={`flex min-w-0 snap-x snap-mandatory gap-4 overflow-x-auto pb-2 lg:grid lg:overflow-visible ${segment === "all" ? "lg:grid-cols-3" : "lg:grid-cols-1"}`}
      >
        {CONTACT_SEGMENT_TABS.filter((s) => s.id !== "all").map((stage) => (
          <PipelineColumn
            key={stage.id}
            stage={stage.id as PipelineStage}
            label={stage.label}
            query={query}
            visible={segment === "all" || segment === stage.id}
            busy={busy}
            isDragging={Boolean(draggingId)}
            isDropTarget={
              Boolean(draggingId) && draggingFrom !== (stage.id as PipelineStage)
            }
            draggingId={draggingId}
            onMove={move}
            onDrag={(c) => {
              dragged.current = c;
              setDraggingId(c?.id ?? null);
              setDraggingFrom(c ? contactSegment(c.type) : null);
            }}
            onDrop={(stage) => {
              const c = dragged.current;
              if (c) void move(c, stage);
            }}
          />
        ))}
      </div>
    </section>
  );
}
function PipelineColumn({
  stage,
  label,
  query,
  visible,
  busy,
  isDragging,
  isDropTarget,
  draggingId,
  onMove,
  onDrag,
  onDrop,
}: {
  stage: PipelineStage;
  label: string;
  query: string;
  visible: boolean;
  busy: boolean;
  isDragging: boolean;
  isDropTarget: boolean;
  draggingId: string | null;
  onMove: (c: ApiContact, s: PipelineStage) => Promise<void>;
  onDrag: (c: ApiContact | null) => void;
  onDrop: (s: PipelineStage) => void;
}) {
  const [page, setPage] = useState(1);
  const [over, setOver] = useState(false);
  const params = new URLSearchParams(query);
  params.set("segment", stage);
  params.set("page", String(page));
  params.set("pageSize", "20");
  const { contacts, meta, loading, error, refresh } = useContacts(
    undefined,
    "all",
    "all",
    params.toString(),
    visible,
  );
  if (!visible) return null;
  const highlight = isDropTarget && (over || isDragging);
  return (
    <section
      aria-label={`${label} column`}
      onDragEnter={(e) => {
        e.preventDefault();
        if (isDropTarget) setOver(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (isDropTarget) setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setOver(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onDrop(stage);
      }}
      className={[
        "max-h-[70vh] w-72 min-w-0 max-w-full shrink-0 snap-start overflow-y-auto rounded-2xl border bg-cream p-4 transition-all lg:w-auto",
        highlight
          ? over
            ? "border-bronze border-dashed bg-champagne/80 ring-2 ring-bronze/40"
            : "border-bronze/50 border-dashed ring-1 ring-bronze/25"
          : "border-outline-variant/20",
      ].join(" ")}
    >
      <header className="workspace-brand-pipeline-heading sticky top-0 z-10 mb-4 flex flex-col gap-2 bg-cream pb-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-serif text-xl">{label}</h3>
          <span
            aria-label={`${label} count`}
            className="workspace-brand-pipeline-count rounded-full bg-white px-3 py-1 text-sm"
          >
            {loading || error ? "—" : (meta?.filtered ?? "—")}
          </span>
        </div>
        {isDropTarget ? (
          <p
            className={[
              "rounded-lg px-2 py-1.5 text-center text-xs font-medium uppercase tracking-wide",
              over
                ? "bg-bronze text-white"
                : "bg-white text-bronze ring-1 ring-bronze/30",
            ].join(" ")}
          >
            {over ? `Drop here · ${label}` : `Drop onto ${label}`}
          </p>
        ) : isDragging ? (
          <p className="rounded-lg bg-white/70 px-2 py-1.5 text-center text-xs text-taupe">
            Current stage
          </p>
        ) : (
          <p className="text-xs text-taupe">Drop contacts here to move them</p>
        )}
      </header>
      {loading ? (
        <p role="status">Loading contacts…</p>
      ) : error ? (
        <div role="alert">
          <p>Contacts unavailable.</p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="underline"
          >
            Retry {label}
          </button>
        </div>
      ) : (
        <>
          <div className="space-y-3">
            {contacts.map((c) => (
              <article
                key={c.id}
                draggable={!busy}
                onDragStart={(e) => {
                  onDrag(c);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", c.id);
                }}
                onDragEnd={() => onDrag(null)}
                className={[
                  "min-w-0 rounded-xl border border-outline-variant/15 bg-white p-4 shadow-sm",
                  draggingId === c.id ? "opacity-50 ring-2 ring-bronze/30" : "",
                  !busy ? "cursor-grab active:cursor-grabbing" : "",
                ].join(" ")}
              >
                <Link
                  href={`/dashboard/contacts/${c.id}`}
                  className="block break-words font-semibold text-ink underline-offset-4 hover:underline"
                >
                  {c.first_name} {c.last_name}
                </Link>
                {c.type && (
                  <p className="mt-1 break-words text-sm text-taupe">
                    {c.type}
                  </p>
                )}
                <p className="mt-2 break-all text-sm">
                  {c.email || c.phone || "No contact details recorded"}
                </p>
                {(c.category || c.preferred_area) && (
                  <p className="mt-1 break-words text-sm text-taupe">
                    {[c.category, c.preferred_area].filter(Boolean).join(" · ")}
                  </p>
                )}
                <div className="mt-3"><GrowthContactLink contactId={c.id}/></div>
                  <label className="mt-3 block text-sm">
                  Stage for {c.first_name} {c.last_name}
                  <select
                    aria-label={`Stage for ${c.first_name} ${c.last_name ?? ""}`.trim()}
                    value={stage}
                    disabled={busy}
                    onChange={(e) =>
                      void onMove(c, e.target.value as PipelineStage)
                    }
                    className="mt-1 w-full min-w-0 rounded-lg border border-outline-variant/30 bg-ivory p-2"
                  >
                    {CONTACT_SEGMENT_TABS.filter((s) => s.id !== "all").map(
                      (s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              </article>
            ))}
          </div>
          {!contacts.length && (
            <p
              className={[
                "rounded-xl p-4 text-sm",
                highlight
                  ? "border border-dashed border-bronze/40 bg-champagne/50 text-ink"
                  : "bg-white text-taupe",
              ].join(" ")}
            >
              {highlight
                ? `Drop here to move into ${label}.`
                : "No contacts in this stage match your filters."}
            </p>
          )}
          {meta && (meta.pages ?? 1) > 1 && (
            <nav
              aria-label={`${label} pages`}
              className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm"
            >
              <button
                disabled={busy || (meta.page ?? 1) <= 1}
                onClick={() => setPage((meta.page ?? 1) - 1)}
              >
                Previous
              </button>
              <span>
                {meta.page} / {meta.pages}
              </span>
              <button
                disabled={busy || (meta.page ?? 1) >= (meta.pages ?? 1)}
                onClick={() => setPage((meta.page ?? 1) + 1)}
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
