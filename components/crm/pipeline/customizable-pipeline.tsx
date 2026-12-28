"use client";
import Link from "next/link";
import Image from "next/image";
import { useFinancialPrivacy } from "@/lib/hooks/use-financial-privacy";
import { PipelineContactDrawer } from "./pipeline-contact-drawer";
import { AddContactModal } from "@/components/crm/add-contact-modal";
import { ContactAvatar } from "@/components/crm/contact-avatar";
import { phoneToTelUri } from "@/lib/phone";
import { PipelineGlyph } from "./pipeline-glyph";
import { GrowthContactLink } from "@/components/growth/access";
import "@/components/branding/workspace-editorial-fonts.css";
import "./pipeline.css";
import { useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useUser } from "@clerk/nextjs";
import { type ApiContact } from "@/lib/hooks/use-contacts";
import {
  CONTACTS_CHANGED,
  notifyContactsChanged,
} from "@/lib/contacts/change-events";
import {
  type SavedPipelineView,
  PipelinePreferences,
} from "@/lib/contacts/pipeline/configuration";

type Stage = {
  id: string;
  name: string;
  color: string;
  system_stage: "cold-lead" | "active-lead" | "past-client";
  version: number;
  is_system: boolean;
};
type Totals = {
  potential: number;
  pending: number;
  earned: number;
  received: number;
};
const money = (cents: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(cents / 100);
const FinancialPrivacy = createContext(false);
function usePipelineMoney() {
  const hidden = useContext(FinancialPrivacy);
  return (cents: number) => (hidden ? "Hidden" : money(cents));
}
type CardContext = {
  followup?: { title: string; date: string } | null;
  appointment?: { title: string; date: string } | null;
  campaigns?: { name: string; status: string }[];
};
type Card = ApiContact & { pipelineVersion: number; pipelineStageId: string };
type Summary = {
  ownerId: string;
  configured: boolean;
  stages: Stage[];
  groups: { key: string; label: string; count: number }[];
  groupPages: number;
  total: number;
  activeTotal?: number;
  capabilities?: { tags: boolean };
  buckets: { stageId: string; groupKey: string; count: number }[];
};
const initial = (): SavedPipelineView => ({
  id: crypto.randomUUID(),
  name: "My pipeline",
  groupBy: "none",
  density: "compact",
  fields: ["type", "property", "tags"],
  collapsedStages: [],
});
async function get(path: string) {
  const r = await fetch(path, { cache: "no-store" });
  const body = await r.json();
  if (!r.ok || !body.success)
    throw Error(body.error ?? "Pipeline unavailable. Please retry.");
  return body;
}
export function CustomizablePipeline({ query }: { query: string }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false),
    [draggingId, setDraggingId] = useState<string | null>(null),
    [dropTarget, setDropTarget] = useState<string | null>(null);
  const listParams = new URLSearchParams(query);
  listParams.set("view", "list");
  const listHref = `/dashboard/contacts?${listParams}`;
  const dialogRef = useRef<HTMLElement>(null);
  const workspaceRef = useRef<HTMLElement>(null);
  const [financialPrivacy, setFinancialPrivacy] = useFinancialPrivacy();
  const [focusMode, setFocusMode] = useState(false);
  const [selectedContact, setSelectedContact] = useState<string | null>(null);
  const formatMoney = financialPrivacy ? () => "Hidden" : money;
  useEffect(() => {
    const refresh = () => setRevision((v) => v + 1);
    window.addEventListener(CONTACTS_CHANGED, refresh);
    return () => window.removeEventListener(CONTACTS_CHANGED, refresh);
  }, []);
  useEffect(() => {
    if (!focusMode) return;
    const previous = document.activeElement as HTMLElement | null,
      oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    workspaceRef.current
      ?.querySelector<HTMLElement>("[data-exit-focus]")
      ?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        document.querySelector("[data-pipeline-overlay]")
      )
        return;
      if (event.key === "Escape") {
        event.preventDefault();
        setFocusMode(false);
      }
      if (event.key !== "Tab") return;
      const items = [
        ...(workspaceRef.current?.querySelectorAll<HTMLElement>(
          "button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),summary",
        ) ?? []),
      ].filter((e) => e.getClientRects().length);
      const first = items[0],
        last = items.at(-1);
      if (
        event.shiftKey &&
        (document.activeElement === first ||
          !workspaceRef.current?.contains(document.activeElement))
      ) {
        event.preventDefault();
        last?.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last ||
          !workspaceRef.current?.contains(document.activeElement))
      ) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = oldOverflow;
      document.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [focusMode]);
  const { user } = useUser(),
    owner = user?.id;
  const [view, setView] = useState<SavedPipelineView>(initial),
    [saved, setSaved] = useState<SavedPipelineView[]>([]),
    [updated, setUpdated] = useState<string | null>(null),
    [summary, setSummary] = useState<Summary | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [revision, setRevision] = useState(0),
    [groupPage, setGroupPage] = useState(1),
    [settings, setSettings] = useState(false),
    [busy, setBusy] = useState(false);
  const expanded = view.expandedGroups ?? [];
  const [financials, setFinancials] = useState<{
    buckets: Record<string, Totals>;
    contacts: Record<string, Totals>;
    overview?: {
      estimatedTransactionValueCents: number;
      potentialNetCents: number;
      upcomingClosings: number;
      knownValueRecords: number;
      recordCount: number;
    };
  } | null>(null);
  useEffect(() => {
    if (!settings) return;
    const old = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    dialog?.querySelector<HTMLElement>("button")?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSettings(false);
      if (event.key !== "Tab") return;
      const items = Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          "button:not([disabled]),input:not([disabled]),select:not([disabled]),a[href]",
        ) ?? [],
      );
      const first = items[0],
        last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        last?.focus();
        event.preventDefault();
      } else if (!event.shiftKey && document.activeElement === last) {
        first?.focus();
        event.preventDefault();
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      old?.focus();
    };
  }, [settings]);
  const [newLifecycle, setNewLifecycle] =
    useState<Stage["system_stage"]>("active-lead");
  const [optimistic, setOptimistic] = useState<{
    card: Card;
    to: string;
  } | null>(null);
  const lock = useRef(false),
    dragged = useRef<Card | null>(null);
  useEffect(() => {
    if (!notice || notice === "Saving…") return;
    const timeout = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timeout);
  }, [notice]);
  const params = new URLSearchParams(query);
  for (const key of [...params.keys()])
    if (
      ![
        "q",
        "search",
        "segment",
        "type",
        "source",
        "category",
        "compliance",
        "activity",
        "sort",
      ].includes(key)
    )
      params.delete(key);
  params.set("groupBy", view.groupBy);
  params.set("groupPage", String(groupPage));
  const key = params.toString();
  useEffect(() => {
    let canceled = false;
    setSummary(null);
    setError("");
    get(`/api/contacts/pipeline?${key}`)
      .then((data) => {
        if (!canceled && data.ownerId === owner) {
          setSummary(data);
          if (
            data.capabilities?.tags === false &&
            new URLSearchParams(key).get("groupBy") === "tags"
          ) {
            setView((v) => ({ ...v, groupBy: "none" }));
            setNotice(
              "Tags are not available here. Showing all relationships.",
            );
          }
          if (data.groups?.length)
            setView((v) =>
              v.expandedGroups
                ? v
                : { ...v, expandedGroups: [data.groups[0].key] },
            );
        }
      })
      .catch((e) => {
        if (!canceled) setError(e.message);
      });
    return () => {
      canceled = true;
    };
  }, [owner, key, revision]);
  useEffect(() => {
    let canceled = false;
    setSaved([]);
    setView(initial());
    get("/api/contacts/pipeline/preferences")
      .then((data) => {
        if (canceled || data.ownerId !== owner) return;
        const prefs = PipelinePreferences.parse(data.preferences);
        setSaved(prefs.views);
        setUpdated(data.updatedAt);
        const selected = prefs.views.find((v) => v.id === prefs.activeViewId);
        if (selected) setView(selected);
      })
      .catch(() => {
        if (!canceled)
          setError(
            "Saved views could not be loaded. Reload before saving preferences.",
          );
      });
    return () => {
      canceled = true;
    };
  }, [owner]);
  const mutate = useCallback(
    async (action: string, data: unknown) => {
      if (lock.current) throw Error("Wait for the current save.");
      lock.current = true;
      setBusy(true);
      setError("");
      setNotice("Saving…");
      try {
        const r = await fetch("/api/contacts/pipeline", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            operationId: crypto.randomUUID(),
            action,
            data,
          }),
        });
        const body = await r.json();
        if (!r.ok || !body.success || body.ownerId !== owner)
          throw Error(body.error ?? "Save could not be confirmed.");
        setNotice("Saved.");
        setRevision((x) => x + 1);
        notifyContactsChanged();
        return body;
      } catch (e) {
        setNotice("");
        setError(e instanceof Error ? e.message : "Save failed.");
        throw e;
      } finally {
        lock.current = false;
        setBusy(false);
      }
    },
    [owner],
  );
  useEffect(() => {
    let canceled = false;
    setFinancials(null);
    if (!summary?.groups.length) return;
    const params = new URLSearchParams(key);
    params.set("groups", JSON.stringify(summary.groups.map((g) => g.key)));
    get(`/api/contacts/pipeline/financials?${params}`)
      .then((data) => {
        if (!canceled && data.available && data.ownerId === owner)
          setFinancials(data);
      })
      .catch(() => {});
    return () => {
      canceled = true;
    };
  }, [owner, key, summary, revision]);
  async function saveView() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const views = [...saved.filter((v) => v.id !== view.id), view];
      const r = await fetch("/api/contacts/pipeline/preferences", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          expectedUpdatedAt: updated,
          preferences: { activeViewId: view.id, views },
        }),
      });
      const body = await r.json();
      if (!r.ok || !body.success || body.ownerId !== owner)
        throw Error(body.error ?? "View not saved.");
      setSaved(views);
      setUpdated(body.updatedAt);
      setNotice("View saved.");
      setSettings(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "View not saved.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function move(card: Card, stageId: string) {
    if (lock.current || card.pipelineStageId === stageId) return;
    setOptimistic({ card, to: stageId });
    try {
      await mutate("move", {
        contactId: card.id,
        stageId,
        expectedType: card.type ?? null,
        expectedPositionVersion: card.pipelineVersion,
      });
    } catch {
      /* Roll back the optimistic card; the backend rejected this change. */
    } finally {
      setOptimistic(null);
    }
  }
  const update = (part: Partial<SavedPipelineView>) => {
    setView((v) => ({
      ...v,
      ...part,
      ...(part.groupBy && part.groupBy !== v.groupBy
        ? { expandedGroups: undefined }
        : {}),
    }));
    setGroupPage(1);
  };
  return (
    <FinancialPrivacy.Provider value={financialPrivacy}>
      <section
        ref={workspaceRef}
        role={focusMode ? "dialog" : undefined}
        aria-modal={focusMode ? true : undefined}
        aria-label={
          focusMode ? "Full-screen Pipeline" : "Personalized contact pipeline"
        }
        className={`pipeline-workspace space-y-4 ${focusMode ? "pipeline-focus" : ""}`}
      >
        <header className="pipeline-editorial">
          <div>
            <p className="pipeline-eyebrow">MYARI / PIPELINE</p>
            <h1>Relationships in motion.</h1>
            <p className="pipeline-tagline">
              Every connection holds potential.
            </p>
          </div>
          <div className="pipeline-editorial-image">
            <Image
              src="/brand/heroes/campaign-library-interior.png"
              alt=""
              fill
              sizes="(max-width: 640px) 100vw, 60vw"
              quality={80}
              priority
            />
          </div>
        </header>
        <div className="pipeline-overview" aria-label="Pipeline overview">
          <Metric
            icon="briefcase"
            title="Active opportunities"
            value={
              summary?.activeTotal === undefined
                ? "—"
                : String(summary.activeTotal)
            }
            detail="Contacts matching this view"
          />
          <Metric
            icon="home"
            title="Estimated transaction value"
            value={
              financials?.overview
                ? financials.overview.recordCount > 0 &&
                  financials.overview.knownValueRecords === 0
                  ? "—"
                  : formatMoney(
                      financials.overview.estimatedTransactionValueCents,
                    )
                : "—"
            }
            detail="Current groups · recorded open sales"
          />
          <Metric
            icon="coin"
            title="Potential commissions"
            value={
              financials?.overview
                ? formatMoney(financials.overview.potentialNetCents)
                : "—"
            }
            detail="Net estimates · not earned income"
          />
          <Metric
            icon="calendar"
            title="Upcoming closings"
            value={
              financials?.overview
                ? String(financials.overview.upcomingClosings)
                : "—"
            }
            detail="Current groups · next 30 days"
          />
        </div>
        <div className="pipeline-toolbar">
          <div
            role="group"
            aria-label="Contacts view"
            className="pipeline-view-switch"
          >
            <Link href={listHref}>
              <PipelineGlyph name="list" />
              List
            </Link>
            <button type="button" aria-pressed="true">
              <PipelineGlyph name="board" />
              Pipeline
            </button>
          </div>
          <form
            className="pipeline-search"
            onSubmit={(e) => {
              e.preventDefault();
              const input = new FormData(e.currentTarget);
              const next = new URLSearchParams(query);
              next.set("search", String(input.get("search") ?? ""));
              router.push(`/dashboard/contacts?${next}`);
            }}
          >
            <button type="submit" aria-label="Search">
              <PipelineGlyph name="search" />
            </button>
            <input
              aria-label="Search contacts"
              name="search"
              type="search"
              placeholder="Search relationships"
              defaultValue={new URLSearchParams(query).get("search") ?? ""}
            />
          </form>
          <details className="pipeline-filter-menu">
            <summary>
              <PipelineGlyph name="filter" />
              Filters
              {Array.from(new URLSearchParams(query)).filter(([key, value]) => ["segment", "category", "source", "type", "search", "compliance"].includes(key) && value && value !== "all").length > 0 ? " · Active" : ""}
            </summary>
            <form
              className="pipeline-filter-panel"
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                const next = new URLSearchParams(query);
                for (const field of ["segment", "category", "source", "sort"]) {
                  const value = String(data.get(field) ?? "");
                  if (!value || value === "all") next.delete(field);
                  else next.set(field, value);
                }
                router.push(`/dashboard/contacts?${next}`);
                e.currentTarget.closest("details")?.removeAttribute("open");
              }}
            >
              <label>
                Lifecycle
                <select
                  name="segment"
                  aria-label="Lifecycle"
                  defaultValue={
                    new URLSearchParams(query).get("segment") ?? "all"
                  }
                >
                  <option value="all">All stages</option>
                  <option value="cold-lead">Cold leads</option>
                  <option value="active-lead">Active leads</option>
                  <option value="past-client">Past clients</option>
                </select>
              </label>
              <label>
                Category
                <input
                  name="category"
                  placeholder="Any existing category"
                  defaultValue={
                    new URLSearchParams(query).get("category") ?? ""
                  }
                />
              </label>
              <label>
                Lead source
                <input
                  name="source"
                  placeholder="Any recorded source"
                  defaultValue={new URLSearchParams(query).get("source") ?? ""}
                />
              </label>
              <label>
                Sort
                <select
                  name="sort"
                  defaultValue={
                    new URLSearchParams(query).get("sort") ?? "name-asc"
                  }
                >
                  <option value="name-asc">Name A–Z</option>
                  <option value="name-desc">Name Z–A</option>
                  <option value="recent">Most recent</option>
                </select>
              </label>
              <button className="btn-primary">Apply filters</button>
            </form>
          </details>
          <label className="pipeline-select">
            <span>Divide by</span>
            <select
              aria-label="Divide by"
              value={view.groupBy}
              onChange={(e) =>
                update({
                  groupBy: e.target.value as SavedPipelineView["groupBy"],
                })
              }
            >
              {[
                ["none", "Ungrouped"],
                ["relationship", "Relationship"],
                ["category", "Category"],
                ["source", "Lead source"],
                ["tags", "Tags"],
              ]
                .filter(
                  ([id]) =>
                    id !== "tags" || summary?.capabilities?.tags !== false,
                )
                .map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
          <label className="pipeline-select pipeline-saved-select">
            <span>Views</span>
            <select
              aria-label="Saved view"
              value={saved.some((v) => v.id === view.id) ? view.id : ""}
              onChange={(e) => {
                const found = saved.find((v) => v.id === e.target.value);
                if (found) setView(found);
              }}
            >
              <option value="">Unsaved view</option>
              {saved.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
          <button
            className="pipeline-toolbar-action"
            aria-label="Save current view"
            title="Name and save this view"
            onClick={() => setSettings(true)}
          >
            <PipelineGlyph name="save" />
            <span>Save view</span>
          </button>
          <button
            className="pipeline-toolbar-action"
            aria-label="Pipeline Settings"
            onClick={() => setSettings(true)}
          >
            <PipelineGlyph name="tune" />
            <span>Personalize</span>
          </button>
          <button
            className="btn-primary pipeline-add"
            onClick={() => setAdding(true)}
          >
            <PipelineGlyph name="add" />
            Add contact
          </button>
        </div>
        <div className="pipeline-secondary-toolbar">
          <span className="pipeline-relationship-count">
            {summary?.total ?? "—"} {summary?.total === 1 ? "relationship" : "relationships"} in this view
          </span>
          <button
            type="button"
            aria-pressed={financialPrivacy}
            onClick={() => setFinancialPrivacy((v) => !v)}
            title="Temporarily hide amounts on this board for screen sharing. Exports and permissions are unchanged."
          >
            <PipelineGlyph name="privacy" />
            {financialPrivacy
              ? "Show financial figures"
              : "Hide financial figures"}
          </button>
          <button
            type="button"
            data-exit-focus={focusMode ? "true" : undefined}
            aria-pressed={focusMode}
            onClick={() => setFocusMode((v) => !v)}
            title="Expand the Pipeline to fill your screen. Press Escape to exit."
          >
            <PipelineGlyph name="focus" />
            {focusMode ? "Exit focus mode" : "Focus mode"}
          </button>
          {view.groupBy === "none" && summary?.groups[0] && (
            <button type="button" aria-expanded={expanded.includes(summary.groups[0].key)} onClick={() => {
              const group = summary.groups[0].key;
              setView(v => ({...v, expandedGroups: expanded.includes(group) ? expanded.filter(key => key !== group) : [...expanded, group]}));
            }}>
              <PipelineGlyph name="chevron" />
              {expanded.includes(summary.groups[0].key) ? "Collapse board" : "Expand board"}
            </button>
          )}
          <details className="pipeline-help">
            <summary>
              <PipelineGlyph name="info" />
              <span>About this view</span>
            </summary>
            <p>
              Active filters can hide a relationship after its stage changes.
              Stage moves do not send messages, enroll campaigns or confirm
              income. Financial summaries use actual transaction records in the
              current groups. Estimates are not earned income; received amounts
              can also be included in earned totals. SMS requires approved
              registration and activation.
            </p>
          </details>
        </div>
        {view.groupBy === "tags" && (
          <p className="text-sm text-taupe">
            Contacts with multiple tags appear in multiple groups. Group counts
            and commissions overlap.
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-900">
            {error}{" "}
            <button onClick={() => setRevision((x) => x + 1)}>Retry</button>
          </p>
        )}
        {notice && (
          <p role="status" className="pipeline-toast">
            <PipelineGlyph name={busy ? "save" : "check"} />
            {notice}
          </p>
        )}
        {!summary && !error && <p role="status">Loading your pipeline…</p>}
        {summary && !summary.configured && (
          <div className="rounded-2xl bg-white p-6">
            <h3 className="font-serif text-xl">
              Make room for your next opportunity.
            </h3>
            <p>
              Start with your existing MyARI stages. No contacts are created or
              changed.
            </p>
            <button
              disabled={busy}
              onClick={() => void mutate("initialize", {}).catch(() => {})}
              className="btn-primary"
            >
              Personalize my pipeline
            </button>
          </div>
        )}
        {summary?.configured && summary.groups.length === 0 && (
          <p className="rounded-xl bg-white p-5">
            No contacts match these filters.
          </p>
        )}
        {summary?.configured && (
          <p className="text-sm text-taupe md:hidden">
            Swipe across to see each stage. Open a contact’s More actions menu
            to change its stage.
          </p>
        )}
        {summary?.groups.map((group) => (
          <section key={group.key} className="pipeline-group">
            {view.groupBy !== "none" && <button
              aria-expanded={expanded.includes(group.key)}
              className="pipeline-group-heading"
              onClick={() =>
                setView((v) => ({
                  ...v,
                  expandedGroups: expanded.includes(group.key)
                    ? expanded.filter((k) => k !== group.key)
                    : [...expanded, group.key],
                }))
              }
            >
              <span className="pipeline-group-title">
                <PipelineGlyph name="chevron" />
                {group.label}
              </span>
              <span>
                {group.count}{" "}
                {group.count === 1 ? "relationship" : "relationships"} ·{" "}
                {expanded.includes(group.key) ? "Collapse" : "Expand"}
              </span>
            </button>}
            {expanded.includes(group.key) && (
              <div className="pipeline-columns">
                {summary.stages.map((stage) => {
                  const collapsed = view.collapsedStages.includes(stage.id),
                    count =
                      summary.buckets.find(
                        (b) =>
                          b.stageId === stage.id && b.groupKey === group.key,
                      )?.count ?? 0;
                  return (
                    <div
                      key={stage.id}
                      data-stage-id={stage.id}
                      data-stage-theme={stage.is_system && stage.color.toUpperCase() === ({ "cold-lead": "#9A7B4F", "active-lead": "#A77B58", "past-client": "#786A5A" }[stage.system_stage]) ? stage.system_stage : "custom"}
                      data-drop={
                        dropTarget === stage.id && draggingId ? "true" : "false"
                      }
                      className={
                        collapsed
                          ? "pipeline-column pipeline-column--collapsed"
                          : "pipeline-column"
                      }
                      style={
                        {
                          "--stage-color": stage.color,
                        } as import("react").CSSProperties
                      }
                      onDragOver={(e) => {
                        if (dragged.current) {
                          e.preventDefault();
                          setDropTarget(stage.id);
                        }
                      }}
                      onDragLeave={(e) => {
                        if (
                          !e.currentTarget.contains(
                            e.relatedTarget as Node | null,
                          )
                        )
                          setDropTarget(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const card = dragged.current;
                        dragged.current = null;
                        setDraggingId(null);
                        setDropTarget(null);
                        if (card) void move(card, stage.id);
                      }}
                    >
                      <div className="pipeline-stage-header">
                        <button
                          title={stage.name}
                          aria-label={
                            collapsed ? `Expand ${stage.name}` : undefined
                          }
                          className="pipeline-stage-toggle"
                          aria-expanded={!collapsed}
                          onClick={() =>
                            update({
                              collapsedStages: collapsed
                                ? view.collapsedStages.filter(
                                    (id) => id !== stage.id,
                                  )
                                : [...view.collapsedStages, stage.id],
                            })
                          }
                        >
                          <span className="pipeline-stage-dot" />
                          <span className="pipeline-stage-name">
                            {stage.name}
                          </span>
                        </button>
                        <span className="pipeline-stage-count">{count}</span>
                      </div>
                      {!collapsed && (
                        <Bucket
                          onOpenContact={setSelectedContact}
                          owner={owner ?? ""}
                          stage={stage}
                          group={group.key}
                          stages={summary.stages}
                          query={key}
                          revision={revision}
                          view={view}
                          optimistic={optimistic}
                          totals={
                            financials?.buckets[`${group.key}|${stage.id}`]
                          }
                          count={count}
                          busy={busy}
                          onAdd={
                            stage.is_system &&
                            stage.system_stage === "cold-lead"
                              ? () => setAdding(true)
                              : undefined
                          }
                          onDrag={(card) => {
                            dragged.current = card;
                            setDraggingId(card?.id ?? null);
                            if (!card) setDropTarget(null);
                          }}
                          onMove={move}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ))}
        {summary && summary.groupPages > 1 && (
          <div className="flex gap-3">
            <button
              disabled={groupPage === 1}
              onClick={() => setGroupPage((p) => p - 1)}
            >
              Previous groups
            </button>
            <span>
              Page {groupPage} of {summary.groupPages}
            </span>
            <button
              disabled={groupPage >= summary.groupPages}
              onClick={() => setGroupPage((p) => p + 1)}
            >
              Next groups
            </button>
          </div>
        )}
        <AddContactModal
          open={adding}
          onClose={() => setAdding(false)}
          openProfileAfterSave={false}
          onSuccess={() => {
            setAdding(false);
            setRevision((v) => v + 1);
          }}
        />
        {settings && (
          <div
            className="fixed inset-0 z-50 flex justify-end bg-black/30"
            onClick={() => setSettings(false)}
          >
            <aside
              ref={dialogRef}
              data-pipeline-overlay="settings"
              role="dialog"
              aria-modal="true"
              aria-label="Pipeline Settings"
              className="h-full w-full max-w-lg overflow-y-auto bg-ivory p-6 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between">
                <h2 className="font-serif text-2xl">Pipeline Settings</h2>
                <button onClick={() => setSettings(false)}>Close</button>
              </div>
              <label className="mt-5 block">
                View name
                <input
                  className="mt-1 w-full"
                  value={view.name}
                  maxLength={60}
                  onChange={(e) => update({ name: e.target.value })}
                />
              </label>
              <label className="my-4 block">
                Card layout
                <select
                  value={view.density}
                  onChange={(e) =>
                    update({
                      density: e.target.value as SavedPipelineView["density"],
                    })
                  }
                >
                  <option value="compact">Compact</option>
                  <option value="expanded">Detailed</option>
                  <option value="signature">Signature</option>
                </select>
              </label>
              <p className="pipeline-layout-help">
                Compact keeps your day efficient. Detailed gives selected
                information more room. Signature highlights your relationship
                and property details. Choose which information appears below.
              </p>
              <fieldset>
                <legend>Card information</legend>
                <button
                  type="button"
                  className="pipeline-suggested-fields"
                  onClick={() =>
                    update({
                      fields:
                        view.density === "compact"
                          ? ["type", "property", "followup"]
                          : [
                              "type",
                              "property",
                              "value",
                              "transactionValue",
                              "commission",
                              "followup",
                              "appointment",
                              "campaign",
                              "activity",
                            ],
                    })
                  }
                >
                  Use suggested information for this layout
                </button>
                {[
                  "type",
                  "property",
                  "value",
                  "transactionValue",
                  "commission",
                  "followup",
                  "appointment",
                  "campaign",
                  "activity",
                  "tags",
                ]
                  .filter(
                    (field) =>
                      field !== "tags" || summary?.capabilities?.tags !== false,
                  )
                  .map((field) => (
                    <label key={field} className="mr-4 inline-flex gap-2">
                      <input
                        type="checkbox"
                        checked={view.fields.includes(field as never)}
                        onChange={(e) =>
                          update({
                            fields: e.target.checked
                              ? [...view.fields, field as never]
                              : view.fields.filter((x) => x !== field),
                          })
                        }
                      />
                      {
                        {
                          type: "Client type",
                          property: "Property address",
                          value: "Recorded budget",
                          transactionValue: "Transaction value",
                          commission: "Commission estimates",
                          followup: "Next follow-up",
                          appointment: "Upcoming appointment",
                          campaign: "Campaign status",
                          activity: "Last communication",
                          tags: "Tags",
                        }[field]
                      }
                    </label>
                  ))}
              </fieldset>
              <p className="my-3 text-sm text-taupe">
                Agent assignment, priority, appointments and communication
                status are not configured as card fields. SMS is not enabled by
                these settings.
              </p>
              <div className="my-4 flex flex-wrap gap-2">
                <button
                  disabled={busy || !view.name.trim()}
                  className="btn-primary"
                  onClick={() => void saveView()}
                >
                  Save view
                </button>
                <button
                  onClick={() => setView(initial())}
                  className="btn-secondary"
                >
                  New view / MyARI default
                </button>
                <Link
                  href="/dashboard/settings?tab=brand"
                  className="btn-secondary"
                >
                  Workspace Brand Kit
                </Link>
              </div>
              <p className="text-sm">
                Resetting a view does not delete stages or move contacts.
              </p>
              <h3 className="my-4 font-serif text-xl">Your stages</h3>
              {summary?.stages.map((stage, index) => (
                <StageSettings
                  key={stage.id + stage.version}
                  stage={stage}
                  index={index}
                  stages={summary.stages}
                  busy={busy}
                  mutate={mutate}
                />
              ))}
              <label className="my-3 block">
                New stage lifecycle
                <select
                  value={newLifecycle}
                  onChange={(e) =>
                    setNewLifecycle(e.target.value as Stage["system_stage"])
                  }
                >
                  <option value="cold-lead">Cold lead</option>
                  <option value="active-lead">Active lead</option>
                  <option value="past-client">Past client</option>
                </select>
              </label>
              <button
                disabled={busy || !summary?.configured}
                className="btn-secondary mt-4"
                onClick={() =>
                  void mutate("save", {
                    id: crypto.randomUUID(),
                    expectedVersion: 0,
                    name: `New stage ${Date.now().toString().slice(-5)}`,
                    color: "#9A7B4F",
                    systemStage: newLifecycle,
                  }).catch(() => {})
                }
              >
                Add custom stage
              </button>
              <p className="mt-3 text-sm text-taupe">
                A custom stage inherits its original lifecycle. Archiving
                returns cards to that lifecycle; it does not delete contacts or
                change campaign enrollment.
              </p>
            </aside>
          </div>
        )}
        {selectedContact && (
          <PipelineContactDrawer
            key={`${owner}:${selectedContact}`}
            contactId={selectedContact}
            hideFinancials={financialPrivacy}
            onClose={() => setSelectedContact(null)}
          />
        )}
      </section>
    </FinancialPrivacy.Provider>
  );
}
function StageSettings({
  stage,
  index,
  stages,
  busy,
  mutate,
}: {
  stage: Stage;
  index: number;
  stages: Stage[];
  busy: boolean;
  mutate: (action: string, data: unknown) => Promise<unknown>;
}) {
  const [name, setName] = useState(stage.name),
    [color, setColor] = useState(stage.color);
  return (
    <div className="mb-3 rounded-xl bg-white p-3">
      <label>
        Stage name
        <input
          className="w-full"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
        />
      </label>
      <label className="flex items-center justify-between">
        Column color
        <input
          type="color"
          value={color}
          onChange={(e) => setColor(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-3 text-sm">
        <button
          disabled={busy}
          onClick={() =>
            void mutate("save", {
              id: stage.id,
              expectedVersion: stage.version,
              name,
              color,
              systemStage: stage.system_stage,
            }).catch(() => {})
          }
        >
          Save stage
        </button>
        <button
          disabled={busy || index === 0}
          onClick={() => {
            const reordered = [...stages];
            [reordered[index - 1], reordered[index]] = [
              reordered[index],
              reordered[index - 1],
            ];
            void mutate("reorder", {
              stages: reordered.map((s) => ({ id: s.id, version: s.version })),
            }).catch(() => {});
          }}
        >
          Move earlier
        </button>
        {!stage.is_system && (
          <button
            disabled={busy}
            onClick={() => {
              if (
                confirm(
                  "Archive this stage? Contacts stay in their matching MyARI lifecycle. Nothing is deleted.",
                )
              )
                void mutate("archive", {
                  id: stage.id,
                  expectedVersion: stage.version,
                }).catch(() => {});
            }}
          >
            Archive
          </button>
        )}
      </div>
    </div>
  );
}
function Bucket({
  onOpenContact,
  owner,
  stage,
  group,
  stages,
  query,
  revision,
  view,
  optimistic,
  totals,
  count,
  busy,
  onDrag,
  onMove,
  onAdd,
}: {
  onOpenContact: (id: string) => void;
  owner: string;
  stage: Stage;
  group: string;
  stages: Stage[];
  query: string;
  revision: number;
  view: SavedPipelineView;
  optimistic: { card: Card; to: string } | null;
  totals?: Totals;
  count: number;
  busy: boolean;
  onDrag: (card: Card | null) => void;
  onMove: (card: Card, stage: string) => Promise<void>;
  onAdd?: () => void;
}) {
  const money = usePipelineMoney();
  const ref = useRef<HTMLDivElement>(null),
    [visible, setVisible] = useState(false),
    [page, setPage] = useState(1),
    [cards, setCards] = useState<Card[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setVisible(true);
    });
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    setPage(1);
  }, [query, revision]);
  useEffect(() => {
    if (!visible) return;
    let canceled = false;
    setCards([]);
    setError("");
    const params = new URLSearchParams(query);
    params.set("stageId", stage.id);
    params.set("groupKey", group);
    params.set("page", String(page));
    get(`/api/contacts/pipeline?${params}`)
      .then((data) => {
        if (!canceled && data.ownerId !== owner)
          throw Error("Workspace unavailable. Refresh before retrying.");
        if (!canceled && data.ownerId === owner) setCards(data.contacts);
      })
      .catch((e) => {
        if (!canceled) setError(e.message);
      });
    return () => {
      canceled = true;
    };
  }, [visible, owner, query, stage.id, group, page, revision]);
  const [cardValues, setCardValues] = useState<
    Record<string, { potential: number; pending: number; closed: number }>
  >({});
  const [contexts, setContexts] = useState<Record<string, CardContext>>({});
  useEffect(() => {
    let canceled = false;
    setContexts({});
    if (
      !cards.length ||
      !view.fields.some((f) =>
        ["followup", "appointment", "campaign"].includes(f),
      )
    )
      return;
    get(
      `/api/contacts/pipeline/card-context?ids=${cards.map((c) => c.id).join(",")}`,
    )
      .then((data) => {
        if (!canceled && data.ownerId === owner) setContexts(data.contexts);
      })
      .catch(() => {});
    return () => {
      canceled = true;
    };
  }, [cards, owner, view.fields]);
  const [cardCommissions, setCardCommissions] = useState<
    Record<string, Totals>
  >({});
  useEffect(() => {
    let canceled = false;
    setCardCommissions({});
    setCardValues({});
    if (
      !cards.length ||
      !view.fields.some((f) => f === "commission" || f === "transactionValue")
    )
      return;
    const params = new URLSearchParams(query);
    params.set("groups", JSON.stringify([group]));
    params.set("contactIds", JSON.stringify(cards.map((c) => c.id)));
    get(`/api/contacts/pipeline/financials?${params}`)
      .then((data) => {
        if (!canceled && data.available && data.ownerId === owner) {
          setCardCommissions(data.contacts);
          setCardValues(data.values ?? {});
        }
      })
      .catch(() => {});
    return () => {
      canceled = true;
    };
  }, [cards, group, query, owner, view.fields]);
  return (
    <div ref={ref} className="pipeline-column-content">
      {totals && (
        <div
          className="pipeline-column-financials"
          title="Estimates and confirmed income come from saved transactions. Moving a contact never confirms income or payment."
        >
          <div>
            <span>Potential</span>
            <strong>{money(totals.potential)}</strong>
          </div>
          <div>
            <span>Pending</span>
            <strong>{money(totals.pending)}</strong>
          </div>
          <p>
            Earned <b>{money(totals.earned)}</b> · Received{" "}
            <b>{money(totals.received)}</b>
          </p>
        </div>
      )}
      <div className="pipeline-column-scroll">
        {error && <p role="alert">{error}</p>}
        {[
          ...cards.filter(
            (card) => !optimistic || card.id !== optimistic.card.id,
          ),
          ...(optimistic?.to === stage.id ? [optimistic.card] : []),
        ].map((card) => (
          <PipelineContactCard
            key={card.id}
            onOpenContact={onOpenContact}
            card={card}
            stage={stage}
            stages={stages}
            view={view}
            busy={busy}
            totals={cardCommissions[card.id]}
            value={cardValues[card.id]}
            context={contexts[card.id]}
            onDrag={onDrag}
            onMove={onMove}
          />
        ))}
        {count === 0 && (
          <div className="pipeline-empty">
            <span>
              <PipelineGlyph name="board" />
            </span>
            <p>Room for your next opportunity.</p>
            <small>Move a relationship here when you’re ready.</small>
          </div>
        )}
      </div>
      {onAdd && (
        <button className="pipeline-column-add" onClick={onAdd}>
          <PipelineGlyph name="add" />
          Add relationship
        </button>
      )}
      {count > 25 && (
        <div className="flex items-center justify-between gap-2 text-sm">
          <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </button>
          <span>
            {page} / {Math.ceil(count / 25)}
          </span>
          <button
            disabled={page >= Math.ceil(count / 25)}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}

function Metric({
  icon,
  title,
  value,
  detail,
}: {
  icon: Parameters<typeof PipelineGlyph>[0]["name"];
  title: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="pipeline-metric">
      <span className="pipeline-metric-icon">
        <PipelineGlyph name={icon} />
      </span>
      <div>
        <p>{title}</p>
        <strong>{value}</strong>
        <small title={detail}>{detail}</small>
      </div>
    </div>
  );
}
function PipelineContactCard({
  onOpenContact,
  card,
  stage,
  stages,
  view,
  busy,
  totals,
  value,
  context,
  onDrag,
  onMove,
}: {
  onOpenContact: (id: string) => void;
  card: Card;
  stage: Stage;
  stages: Stage[];
  view: SavedPipelineView;
  busy: boolean;
  totals?: Totals;
  value?: { potential: number; pending: number; closed: number };
  context?: CardContext;
  onDrag: (card: Card | null) => void;
  onMove: (card: Card, stage: string) => Promise<void>;
}) {
  const money = usePipelineMoney();
  const name = `${card.first_name} ${card.last_name ?? ""}`.trim(),
    href = `/dashboard/contacts/${card.id}`,
    phone = phoneToTelUri(card.phone);
  return (
    <article
      className={`pipeline-card pipeline-card--${view.density}`}
      draggable={!busy}
      onDragStart={(e) => {
        if (
          (e.target as HTMLElement).closest("a,button,input,select,summary")
        ) {
          e.preventDefault();
          return;
        }
        e.dataTransfer.setData("text/plain", card.id);
        onDrag(card);
      }}
      onDragEnd={() => onDrag(null)}
    >
      <div className="pipeline-card-heading">
        <span className="pipeline-drag-handle" title="Drag to another stage">
          <PipelineGlyph name="grip" />
        </span>
        <ContactAvatar
          firstName={card.first_name || "?"}
          lastName={card.last_name}
          size="sm"
          className="pipeline-avatar"
        />
        <div className="pipeline-card-identity">
          <Link
            href={href}
            aria-haspopup="dialog"
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                onOpenContact(card.id);
              }
            }}
          >
            {name || "Open contact"}
          </Link>
          {view.fields.includes("type") && (
            <span>{card.lead_type ?? card.type ?? "Relationship"}</span>
          )}
        </div>
      </div>
      <div className="pipeline-card-body">
        {view.fields.includes("property") && card.property_address && (
          <p className="pipeline-card-property">
            <PipelineGlyph name="home" />
            <span>{card.property_address}</span>
          </p>
        )}
        {view.fields.includes("value") && card.budget != null && (
          <p className="pipeline-card-value">
            <span>Recorded budget</span>
            <strong>
              {Number.isFinite(Number(card.budget))
                ? money(Math.round(Number(card.budget) * 100))
                : String(card.budget)}
            </strong>
          </p>
        )}
        {view.fields.includes("transactionValue") && value && (
          <p className="pipeline-card-value">
            <span>Open sales estimate</span>
            <strong>{money(value.potential + value.pending)}</strong>
          </p>
        )}
        {view.fields.includes("commission") && totals && (
          <div className="pipeline-card-commission">
            <span>Potential net commission</span>
            <strong>{money(totals.potential)}</strong>
            {totals.pending > 0 && (
              <small>Pending {money(totals.pending)}</small>
            )}
            {totals.earned > 0 && (
              <small>
                Earned {money(totals.earned)} · Received{" "}
                {money(totals.received)}
              </small>
            )}
          </div>
        )}
        {view.fields.includes("followup") && context?.followup && (
          <p
            className="pipeline-card-dated"
            data-overdue={
              Date.parse(context.followup.date) < Date.now()
                ? "true"
                : undefined
            }
            title={
              Date.parse(context.followup.date) < Date.now()
                ? "Recorded follow-up is overdue"
                : "Recorded follow-up"
            }
          >
            <PipelineGlyph name="task" />
            <span>
              {context.followup.title}
              <small>{localDate(context.followup.date)}</small>
            </span>
          </p>
        )}
        {view.fields.includes("appointment") && context?.appointment && (
          <p className="pipeline-card-dated">
            <PipelineGlyph name="calendar" />
            <span>
              {context.appointment.title}
              <small>{localDate(context.appointment.date)}</small>
            </span>
          </p>
        )}
        {view.fields.includes("campaign") && context?.campaigns?.length ? (
          <p className="pipeline-card-campaign">
            <PipelineGlyph name="briefcase" />
            <span>
              {context.campaigns[0].name}
              <small>
                {context.campaigns[0].status} ·{" "}
                {context.campaigns.length > 1
                  ? `${context.campaigns.length} campaigns`
                  : "Recorded campaign status"}
              </small>
            </span>
          </p>
        ) : null}
        {view.fields.includes("activity") && card.last_contacted && (
          <p className="pipeline-card-activity">
            Last communication:{" "}
            {card.last_contacted
              ? localDate(card.last_contacted)
              : "Not recorded"}
          </p>
        )}
        {view.fields.includes("tags") && card.tags?.length ? (
          <div className="pipeline-card-tags">
            {card.tags.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        ) : null}
      </div>
      <div
        className="pipeline-card-actions"
        aria-label={`Quick actions for ${name}`}
      >
        {phone && (
          <a
            href={`tel:${phone}`}
            title="Call using your device"
            aria-label={`Call ${name} using your device`}
          >
            <PipelineGlyph name="call" />
          </a>
        )}
        {card.email && (
          <a
            href={`mailto:${encodeURIComponent(card.email.trim())}`}
            title="Draft email in your email app"
            aria-label={`Draft email to ${name}`}
          >
            <PipelineGlyph name="mail" />
          </a>
        )}
        <Link
          href={href}
          title="Open notes and tasks"
          aria-label={`Open notes and tasks for ${name}`}
        >
          <PipelineGlyph name="note" />
        </Link>
        <Link
          href="/dashboard/calendar"
          title="Open calendar"
          aria-label="Open calendar"
        >
          <PipelineGlyph name="calendar" />
        </Link>
        <span className="pipeline-card-stage-label">{stage.name}</span>
      </div>
      <details
        className="pipeline-card-overflow"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.currentTarget.open = false;
            e.currentTarget.querySelector<HTMLElement>("summary")?.focus();
          }
        }}
      >
        <summary aria-label={`More actions for ${name}`} title="More actions">
          <PipelineGlyph name="more" />
        </summary>
        <div className="pipeline-card-menu-panel">
          <label>
            Move to stage
            <select
              aria-label={`Move ${card.first_name}`}
              value={stage.id}
              disabled={busy}
              onChange={(e) => void onMove(card, e.target.value)}
            >
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={() => onOpenContact(card.id)}>
            Open contact details
          </button>
          <Link href={href}>Open full workspace</Link>
          <GrowthContactLink contactId={card.id} />
          <Link href="/dashboard/settings?tab=integrations">
            SMS setup & registration
          </Link>
          <p>Stage changes do not send messages or confirm income.</p>
        </div>
      </details>
    </article>
  );
}
function localDate(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(date)
    : "Date unavailable";
}
