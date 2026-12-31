"use client";

import { useCallback, useEffect, useState } from "react";
import { CustomerCareConsent } from "./customer-care-consent";
import { LuxuryCard } from "@/components/crm/luxury-card";

const labels = {
  internal_home_search_qa: "Internal home-search test (one live SMS)",
  agent_check_in: "Agent check-in",
  appointment_reminder: "Appointment confirmation",
  inquiry_follow_up: "Requested information follow-up",
  transaction_update: "Transaction status update",
};
type Option = { purpose: keyof typeof labels; contextId: string; date: string };
type History = {
  subscriber?: { sender:string; isReply:boolean; issue:string; link:string|null; preview:{body:string;confirmation:string;charge:number}|null };
  optedOut: boolean;
  canMarkRead: boolean;
  historyAvailable: boolean;
  options: Option[];
  outbound: { id: string; body?: string; status: string; created_at: string }[];
  messages: { message_sid: string; body: string; kind: string; created_at: string; unread: boolean }[];
};
type Review = { recipient: string; sender: string; body: string; segments: number; issue: string; confirmation: string | null };

export function CustomerCareHistory({ contactId }: { contactId: string }) {
  return <ContactThread key={contactId} contactId={contactId} />;
}

function ContactThread({ contactId }: { contactId: string }) {
  const url = `/api/contacts/${encodeURIComponent(contactId)}/customer-care`;
  const [history, setHistory] = useState<History | null>(null);
  const [reply,setReply]=useState("");
  const [reviewedReply,setReviewedReply]=useState("");
  const [notice, setNotice] = useState("");
  const [choice, setChoice] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch(url, { signal, cache: "no-store" });
    if (response.status === 404) { if (!signal?.aborted) setHistory(null); return; }
    if (!response.ok) throw new Error("Customer Care history is temporarily unavailable.");
    const data: History = await response.json();
    if (!signal?.aborted) { setHistory(data); setReviewedReply(""); }
  }, [url]);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal).catch(() => {
      if (!controller.signal.aborted) setNotice("Customer Care history is temporarily unavailable.");
    });
    return () => controller.abort();
  }, [refresh]);

  const pending = history?.outbound.find(row =>
    ["Submitted","Sent","Awaiting reconciliation"].includes(row.status))?.created_at;
  useEffect(() => {
    if (!pending || !(Date.parse(pending) > Date.now() - 300_000)) return;
    const controller = new AbortController();
    let attempts = 0;
    const timer = window.setInterval(() => {
      if (++attempts >= 30) window.clearInterval(timer);
      if (!document.hidden) void refresh(controller.signal).catch(() => undefined);
    }, 10_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [pending, refresh]);

  const option = history?.options.find((item) => `${item.purpose}:${item.contextId}` === choice);
  const unread = history?.messages.filter((message) => message.unread) ?? [];
  const run = async (action: "review" | "send" | "read" | "refresh") => {
    setBusy(true);
    setNotice("");
    const confirmation = history?.subscriber?.preview?.confirmation ?? review?.confirmation;
    if (action !== "read" && action !== "refresh") setReview(null);
    try {
      if (action === "refresh") {
        await refresh();
        return;
      }
      const payload = history?.subscriber ? {action,confirmation:action==="send"?confirmation:undefined,reply:reply.trim()||undefined} : action === "read"
        ? { action, messages: unread.map((message) => message.message_sid) }
        : { action, purpose: option?.purpose, contextId: option?.contextId, ...(action === "send" ? { confirmation } : {}) };
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) {
        setNotice(result.error || "Customer Care could not complete the request.");
        if (action === "send") await refresh().catch(() => undefined);
        return;
      }
      if (action === "review" && history?.subscriber) { setHistory(result);setReviewedReply(reply.trim()); }
      else if (action === "review") setReview(result);
      else {
        if (action === "send") {setReply("");setReviewedReply("");setNotice("Message submitted. Checking delivery automatically.");}
        await refresh().catch(() => undefined);
      }
    } catch {
      setNotice(action === "send"
        ? "The submission result is unavailable. Refresh the conversation before taking further action."
        : "Customer Care is temporarily unavailable.");
    } finally {
      setBusy(false);
    }
  };

  if (!history && !notice) return null;
  const timeline = [
    ...(history?.messages ?? []).map((message) => ({
      id: message.message_sid, date: message.created_at, body: message.body,
      status: message.kind === "stop" ? "Opt-out received" : message.kind === "help" ? "Help request received" : "Reply received",
      unread: message.unread,
    })),
    ...(history?.outbound ?? []).map((message) => ({
      id: message.id, date: message.created_at, body: message.body, status: message.status, unread: false,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <LuxuryCard>
      <h2>Customer Care SMS</h2>
      {history && !history.subscriber && <CustomerCareConsent key={contactId} contactId={contactId} onChange={() => { setReview(null); void refresh().catch(() => setNotice("Refresh to see updated permissions.")); }}/> }
      {notice && <p role="status">{notice}</p>}
      {history && (
        <>
          {history.optedOut && <p>SMS is suppressed for this contact.</p>}
          {history.optedOut && !history.subscriber && <p>Only the recipient can request a restart by texting START or UNSTOP. Separate consent and do-not-contact restrictions still apply.</p>}
          {history.subscriber && <div className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm">
            <p>From {history.subscriber.sender}</p>
            <p role="status">{history.subscriber.issue || "Service texts permitted"}</p>
            <a className="underline" href="/dashboard/settings/messaging">Messaging settings</a>
            {history.subscriber.link && <a className="ml-3 underline" href={history.subscriber.link}>Service opt-in form</a>}
            {history.subscriber.preview && <>
              {history.subscriber.isReply && <label className="grid gap-1">Service reply
                <textarea disabled={busy} value={reply} rows={2} maxLength={160}
                  placeholder="Answer this customer’s question or use the suggested reply below"
                  className="rounded-lg border p-2" onChange={e=>setReply(e.target.value)}/>
              </label>}
              {reply.trim()!==reviewedReply ? <button type="button" disabled={busy} onClick={()=>reply.trim()?void run("review"):void run("refresh")}>
                {reply.trim()?"Preview service reply":"Restore suggested message"}
              </button> : <>
              <p>{history.subscriber.preview.body}</p>
              <button type="button" disabled={busy} className="rounded-full bg-rose-gold-deep px-4 py-2 text-white" onClick={()=>void run("send")}>
                {history.subscriber.isReply?"Send service reply":"Send service check-in"} · 1 segment · up to ${(history.subscriber.preview.charge/1000000).toFixed(6)}
              </button>
              </>}
            </>}
          </div>}
          {!history.historyAvailable && <p>Outgoing history is temporarily unavailable.</p>}
          <button type="button" disabled={busy} onClick={() => void run("refresh")}>Refresh messages</button>
          {unread.length > 0 && history.canMarkRead && (
            <button type="button" disabled={busy} onClick={() => void run("read")}>
              Mark {unread.length} unread {unread.length === 1 ? "reply" : "replies"} as read
            </button>
          )}
          {timeline.length === 0 && <p>No Customer Care messages recorded.</p>}
          {timeline.map((message) => (
            <article key={message.id}>
              <small>{message.unread && "Unread · "}{message.status} · {new Date(message.date).toLocaleString()}</small>
              <p className="whitespace-pre-wrap break-words">{message.body}</p>
            </article>
          ))}
          {history.options.length > 0 && !history.optedOut && (
            <>
              <label>
                Service message
                <select value={choice} disabled={busy} onChange={(event) => {
                  setChoice(event.target.value);
                  setReview(null);
                }}>
                  <option value="">Choose a message</option>
                  {history.options.map((item) => (
                    <option key={`${item.purpose}:${item.contextId}`} value={`${item.purpose}:${item.contextId}`}>
                      {labels[item.purpose]} · {new Date(item.date).toLocaleDateString()}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" disabled={busy || !option} onClick={() => void run("review")}>Review message</button>
            </>
          )}
          {review && (
            <section aria-label="Review Customer Care message">
              <p>From {review.sender} to {review.recipient} · {review.segments} SMS segments</p>
              {option?.purpose === "internal_home_search_qa" && <p>Internal test · One live SMS to the authorized owner phone. No retries.</p>}
            <p>{review.body}</p>
              {review.issue && <p>{review.issue}</p>}
              {review.confirmation && !history.optedOut && (
                <button type="button" disabled={busy || !option} onClick={() => void run("send")}>Confirm and send</button>
              )}
              <button type="button" disabled={busy} onClick={() => setReview(null)}>Cancel review</button>
            </section>
          )}
        </>
      )}
    </LuxuryCard>
  );
}

