"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useUser } from "@clerk/nextjs";
import type {
  ConsentSubmission,
  ConsentReview,
} from "@/lib/messaging/owner-sms/types";
const API = "/api/owner/sms-consent/review";
const date = (value: string) => new Date(value).toLocaleString();
export function OwnerSmsConsentManager({ ownerId }: { ownerId: string }) {
  const { user, isLoaded } = useUser();
  const [rows, setRows] = useState<ConsentSubmission[]>([]),
    [page, setPage] = useState(0),
    [hasNext, setHasNext] = useState(false);
  const [selectedId, setSelectedId] = useState(""),
    [filter, setFilter] = useState<"all" | "pending">("all");
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const [reference, setReference] = useState(""),
    [method, setMethod] = useState("written_confirmation"),
    [confirmed, setConfirmed] = useState(false);
  const [service, setService] = useState(false),
    [marketing, setMarketing] = useState(false);
  const [history, setHistory] = useState<ConsentReview[]>([]),
    [historyPage, setHistoryPage] = useState(-1),
    [moreHistory, setMoreHistory] = useState(false);
  const operation = useRef<string | null>(null),
    operationSignature = useRef(""),
    inflight = useRef(false),
    generation = useRef(0),
    historyGeneration = useRef(0),
    activeSelection = useRef("");
  const selected = useMemo(
    () => rows.find((r) => r.id === selectedId),
    [rows, selectedId],
  );
  const read = useCallback(
    async (signal?: AbortSignal) => {
      const token = ++generation.current;
      setLoading(true);
      setError("");
      try {
        const r = await fetch(`${API}?page=${page}`, {
          cache: "no-store",
          signal,
        });
        const json = await r.json();
        if (!r.ok || !json.success) throw Error();
        if (token !== generation.current) return;
        setRows(json.data.submissions);
        setHasNext(json.data.hasNext);
      } catch (e) {
        if (signal?.aborted) return;
        setError(
          "Consent records could not be loaded. Retry without changing your records.",
        );
      } finally {
        if (!signal?.aborted && token === generation.current) setLoading(false);
      }
    },
    [page],
  );
  useEffect(() => {
    setRows([]);
    setSelectedId("");
    setReference("");
    setHistory([]);
    generation.current++;
    historyGeneration.current++;
    activeSelection.current = "";
    if (!isLoaded || user?.id !== ownerId) return;
    if (window.fbq || window.gtag) {
      window.location.replace(window.location.href);
      return;
    }
    const controller = new AbortController();
    void read(controller.signal);
    return () => controller.abort();
  }, [isLoaded, user?.id, ownerId, read]);
  function choose(row: ConsentSubmission) {
    if (
      reference.trim() &&
      !window.confirm(
        "Discard the unsaved review note and open another submission?",
      )
    )
      return;
    activeSelection.current = row.id;
    historyGeneration.current++;
    setSelectedId(row.id);
    setReference("");
    setConfirmed(false);
    setService(row.selected.service);
    setMarketing(row.selected.marketing);
    setMethod("written_confirmation");
    setHistory(row.history);
    setHistoryPage(-1);
    setMoreHistory(true);
    setError("");
    setNotice("");
    operation.current = null;
  }
  function changed() {
    operation.current = null;
    setNotice("");
  }
  async function save(decision: "approve" | "reject" | "revoke") {
    if (!selected || inflight.current) return;
    if (reference.trim().length < 10) {
      setError(
        "Add a clear evidence reference or reason (at least 10 characters).",
      );
      return;
    }
    if (decision === "approve" && (!confirmed || (!service && !marketing))) {
      setError(
        "Review genuine evidence and choose at least one opted-in category.",
      );
      return;
    }
    if (
      !window.confirm(
        decision === "revoke"
          ? "Revoke both service and marketing SMS consent for this phone number?"
          : decision === "reject"
            ? "Reject this consent submission?"
            : "Approve only the selected consent categories based on the evidence you reviewed?",
      )
    )
      return;
    inflight.current = true;
    setBusy(true);
    setError("");
    setNotice("Saving review…");
    const signature = JSON.stringify([
      selected.id,
      decision,
      method,
      reference,
      service,
      marketing,
    ]);
    if (operationSignature.current !== signature || !operation.current) {
      operation.current = crypto.randomUUID();
      operationSignature.current = signature;
    }
    try {
      const r = await fetch(API, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          receiptId: selected.id,
          verified: decision === "approve",
          decision,
          method: decision === "approve" ? method : "not_verified",
          reference: reference.trim(),
          scopes: {
            service: decision === "approve" && service,
            marketing: decision === "approve" && marketing,
          },
          operationId: operation.current,
        }),
      });
      const json = await r.json();
      if (!r.ok || json.success !== true || !json.data?.saved)
        throw Error(
          r.status === 409
            ? "This submission is no longer eligible for approval. Refresh the record and obtain new affirmative consent if it was rejected, revoked or replaced."
            : "Review could not be confirmed. Your note is preserved; check history before retrying.",
        );
      setReference("");
      setConfirmed(false);
      operation.current = null;
      setNotice(
        decision === "approve"
          ? "Evidence approval saved. Sending remains disabled."
          : decision === "revoke"
            ? "Revocation saved for this phone number. Existing STOP restrictions remain."
            : "Rejection saved. No SMS was authorized.",
      );
      await read();
      await loadHistory(false);
    } catch (e) {
      setError(
        e instanceof Error && e.message
          ? e.message
          : "Review could not be confirmed. Your evidence note is preserved. Refresh history before retrying an uncertain save.",
      );
      setNotice("");
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }
  async function loadHistory(append: boolean) {
    if (!selected) return;
    const shouldAppend = append && historyPage >= 0;
    const next = shouldAppend ? historyPage + 1 : 0;
    const receipt = selected.id,
      token = ++historyGeneration.current;
    try {
      const r = await fetch(`${API}?receiptId=${selected.id}&page=${next}`, {
        cache: "no-store",
      });
      const json = await r.json();
      if (!r.ok || !json.success) throw Error();
      if (
        activeSelection.current !== receipt ||
        token !== historyGeneration.current
      )
        return;
      setHistory(
        shouldAppend
          ? (old) => [...old, ...json.data.history]
          : json.data.history,
      );
      setHistoryPage(next);
      setMoreHistory(json.data.hasNext);
    } catch {
      if (
        activeSelection.current === receipt &&
        token === historyGeneration.current
      )
        setError("History could not be loaded. Your review note is preserved.");
    }
  }
  function movePage(next: number) {
    if (
      reference.trim() &&
      !window.confirm("Discard the unsaved review note and change pages?")
    )
      return;
    setPage(next);
  }
  if (!isLoaded || user?.id !== ownerId)
    return (
      <p className="p-6">
        Sign in with the authorized business owner account to manage consent.
      </p>
    );
  const visible = rows.filter(
    (r) => filter === "all" || r.status === "pending",
  );
  return (
    <section className="space-y-6 rounded-2xl bg-ivory p-4 text-ink md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-2xl">Consent review</h2>
          <p>
            Review consent evidence here. Approval never enables SMS, enrolls
            contacts, or clears STOP restrictions.
          </p>
        </div>
        <button
          onClick={() => void read()}
          disabled={busy || loading}
          className="rounded-full border border-outline-variant/30 px-5 py-2"
        >
          Refresh submissions
        </button>
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-rose-gold/40 bg-white p-4"
        >
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(260px,1fr)_minmax(0,2fr)]">
        <div className="min-w-0 rounded-2xl bg-white p-5 shadow-sm">
          <label className="block">
            Show
            <select
              aria-label="Submission filter"
              value={filter}
              onChange={(e) => setFilter(e.target.value as "all" | "pending")}
              className="ml-3 rounded-lg border p-2"
            >
              <option value="all">All on this page</option>
              <option value="pending">Pending on this page</option>
            </select>
          </label>
          <p className="mt-2 text-sm text-taupe">
            Page {page + 1} · 25 submissions per page
          </p>
          {loading ? (
            <p role="status" className="mt-5">
              Loading submissions…
            </p>
          ) : !visible.length ? (
            <p className="mt-5">
              {filter === "pending"
                ? "No pending submissions on this page."
                : "No consent submissions on this page yet."}
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {visible.map((row) => (
                <li key={row.id}>
                  <button
                    onClick={() => choose(row)}
                    aria-pressed={selectedId === row.id}
                    className={`w-full rounded-xl border p-4 text-left ${selectedId === row.id ? "border-rose-gold bg-cream" : "border-outline-variant/20"}`}
                  >
                    <strong className="break-all">{row.phone}</strong>
                    <span className="mt-1 block capitalize">
                      {row.status === "approved"
                        ? "Evidence approved"
                        : row.status}
                    </span>
                    <span className="mt-1 block text-sm">
                      {date(row.createdAt)}
                    </span>
                    <span className="mt-2 block text-sm">
                      Service:{" "}
                      {row.selected.service ? "selected" : "not selected"} ·
                      Marketing:{" "}
                      {row.selected.marketing ? "selected" : "not selected"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-5 flex justify-between gap-3">
            <button
              disabled={page === 0 || busy || loading}
              onClick={() => movePage(page - 1)}
            >
              Previous
            </button>
            <button
              disabled={!hasNext || busy || loading}
              onClick={() => movePage(page + 1)}
            >
              Next
            </button>
          </div>
        </div>
        <div className="min-w-0 rounded-2xl bg-white p-5 shadow-sm md:p-6">
          {!selected ? (
            <p>
              Select a submission to inspect its recorded disclosures, evidence
              and history.
            </p>
          ) : (
            <>
              <h3 className="font-serif text-2xl">{selected.phone}</h3>
              <p className="mt-2 break-all text-sm">
                Receipt {selected.id} · {date(selected.createdAt)}
              </p>
              <p className="mt-2">
                Status:{" "}
                <strong>
                  {selected.status === "approved"
                    ? "Evidence approved"
                    : selected.status}
                </strong>
              </p>
              <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <dt>Service consent</dt>
                  <dd>
                    {selected.selected.service
                      ? "Affirmatively selected"
                      : "Not selected"}
                    {selected.reviewedScopes.service
                      ? " · evidence approved"
                      : ""}
                  </dd>
                </div>
                <div>
                  <dt>Marketing consent</dt>
                  <dd>
                    {selected.selected.marketing
                      ? "Affirmatively selected"
                      : "Not selected"}
                    {selected.reviewedScopes.marketing
                      ? " · evidence approved"
                      : ""}
                  </dd>
                </div>
              </dl>
              <details className="mt-5 rounded-xl bg-cream p-4">
                <summary className="cursor-pointer font-medium">
                  View exact consent disclosures
                </summary>
                <p className="mt-3 text-sm">Version {selected.version}</p>
                <p className="mt-3">{selected.disclosures.service}</p>
                <p className="mt-3">{selected.disclosures.marketing}</p>
                <p className="mt-3 break-all text-sm">
                  Source: {selected.source}
                </p>
              </details>
              <fieldset disabled={busy} className="mt-6 space-y-4">
                <legend className="font-serif text-xl">
                  Supporting evidence and decision
                </legend>
                <p className="pt-3">
                  Inspect the actual written confirmation or recorded call
                  before approving. Record a secure document/recording reference
                  and what you verified. A submitted checkbox alone does not
                  prove control of the number.
                </p>
                <label className="block">
                  Evidence method
                  <select
                    value={method}
                    onChange={(e) => {
                      setMethod(e.target.value);
                      changed();
                    }}
                    className="mt-2 block w-full rounded-lg border p-3"
                  >
                    <option value="written_confirmation">
                      Written confirmation
                    </option>
                    <option value="recorded_call">Recorded call</option>
                  </select>
                </label>
                <label className="block">
                  Evidence reference or reason
                  <textarea
                    aria-label="Evidence reference or reason"
                    value={reference}
                    onChange={(e) => {
                      setReference(e.target.value);
                      changed();
                    }}
                    maxLength={500}
                    rows={4}
                    className="mt-2 block w-full rounded-lg border p-3"
                    placeholder="Document/recording reference, verification details, rejection reason, or withdrawal request"
                  />
                </label>
                {/^https:\/\/[^\s]+$/.test(reference.trim()) && (
                  <a
                    href={reference.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block underline"
                  >
                    Open evidence reference
                  </a>
                )}
                <div className="flex flex-wrap gap-5">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={service}
                      disabled={!selected.selected.service}
                      onChange={(e) => {
                        setService(e.target.checked);
                        changed();
                      }}
                    />
                    Approve service evidence
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={marketing}
                      disabled={!selected.selected.marketing}
                      onChange={(e) => {
                        setMarketing(e.target.checked);
                        changed();
                      }}
                    />
                    Approve marketing evidence
                  </label>
                </div>
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => {
                      setConfirmed(e.target.checked);
                      changed();
                    }}
                    className="mt-1"
                  />
                  <span>
                    I reviewed genuine evidence supporting the selected
                    categories and this person’s control of the number.
                  </span>
                </label>
                <div className="flex flex-wrap gap-3">
                  <button
                    onClick={() => void save("approve")}
                    disabled={
                      !confirmed ||
                      (!service && !marketing) ||
                      reference.trim().length < 10 ||
                      [
                        "rejected",
                        "revoked",
                        "declined",
                        "superseded",
                        "unavailable",
                      ].includes(selected.status)
                    }
                    className="rounded-full bg-rose-gold-deep px-5 py-3 font-semibold text-white disabled:opacity-40"
                  >
                    Approve selected consent
                  </button>
                  <button
                    onClick={() => void save("reject")}
                    className="rounded-full border border-outline-variant/40 px-5 py-3"
                  >
                    Reject submission
                  </button>
                  <button
                    onClick={() => void save("revoke")}
                    className="rounded-full border border-rose-gold/60 px-5 py-3"
                  >
                    Revoke all SMS consent
                  </button>
                </div>
              </fieldset>
              <p className="mt-4 text-sm">
                Service-only consent never grants marketing permission.
                Unclassified campaign SMS still requires marketing consent. A
                new opt-in does not clear existing STOP suppression.
              </p>
              <section className="mt-7 border-t border-outline-variant/20 pt-5">
                <h4 className="font-serif text-xl">Consent history</h4>
                <p className="mt-2 text-sm">
                  The original submission and every review remain recorded. No
                  consent history is overwritten.
                </p>
                <button
                  className="mt-3 underline"
                  onClick={() => void loadHistory(false)}
                  disabled={busy}
                >
                  Refresh history
                </button>
                <ol className="mt-4 space-y-4">
                  <li className="rounded-xl bg-cream p-4">
                    Submitted {date(selected.createdAt)} · Service{" "}
                    {selected.selected.service ? "selected" : "declined"} ·
                    Marketing{" "}
                    {selected.selected.marketing ? "selected" : "declined"}
                  </li>
                  {history.map((item) => (
                    <li key={item.id} className="rounded-xl bg-cream p-4">
                      <strong className="capitalize">{item.decision}</strong> ·{" "}
                      {date(item.createdAt)}
                      <p className="mt-2 break-words">{item.reference}</p>
                      {/^https:\/\/[^\s]+$/.test(item.reference.trim()) && (
                        <a
                          className="mt-2 inline-block underline"
                          href={item.reference.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Open reviewed evidence
                        </a>
                      )}
                      <p className="mt-2 text-sm">
                        {item.method} · Service{" "}
                        {item.scopes.service ? "approved" : "not approved"} ·
                        Marketing{" "}
                        {item.scopes.marketing ? "approved" : "not approved"}
                      </p>
                    </li>
                  ))}
                </ol>
                {moreHistory && (
                  <button
                    onClick={() => void loadHistory(true)}
                    disabled={busy}
                    className="mt-4 underline"
                  >
                    Load more history
                  </button>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
