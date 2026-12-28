"use client";

import { useState } from "react";
import { smsSegments } from "../../lib/messaging/managed-policy";

/** Local-only practice. No contact, subscription mutation, send handler or network request. */
export function SmsPractice() {
  const [body, setBody] = useState("Sample Realty: How can we help with your home search? Reply STOP to opt out or HELP for help.");
  const [reply, setReply] = useState<"stop" | "help" | null>(null);
  const sample = "[Internal test] " + body.trim();
  const count = smsSegments(sample);
  return (
    <details className="rounded-xl border border-outline-variant/30 bg-white p-4 text-sm">
      <summary className="cursor-pointer font-semibold">Try SMS without sending</summary>
      <div className="mt-3 grid min-w-0 gap-3">
        <p>Internal test only. No contact, registration or payment needed. Replies are simulated.</p>
        <label className="grid gap-1">Sample message
          <textarea className="w-full min-w-0 rounded-lg border p-3" rows={3} maxLength={480}
            value={body} onChange={event => setBody(event.target.value)} />
        </label>
        <div className="rounded-xl bg-slate-50 p-3 [overflow-wrap:anywhere]">
          {sample}
          <p className="mt-2 text-xs">{count} SMS {count === 1 ? "segment" : "segments"} including the test label · $0</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded-lg border px-3 py-2" onClick={() => setReply("help")} disabled={reply === "stop"}>Simulate HELP</button>
          <button type="button" className="rounded-lg border px-3 py-2" onClick={() => setReply("stop")} disabled={reply === "stop"}>Simulate STOP</button>
          <button type="button" className="px-2" onClick={() => setReply(null)}>Reset simulation</button>
        </div>
        <p role="status">{reply === "stop" ? "Simulated opt-out. Further texts are blocked in this example." :
          reply === "help" ? "Simulated help request. The sender should provide support details and opt-out instructions." :
          "This preview never sends a text or changes consent."}</p>
      </div>
    </details>
  );
}
