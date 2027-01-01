import { internalProviderFetch } from "@/lib/billing/internal/execution";
import { internalPaidActivityIssue } from "@/lib/billing/internal/service";
import type {
  ProviderAdapter,
  SendRequest,
  SendResult,
  WebhookEvent,
} from "./types";

/**
 * Slybroadcast ringless voicemail adapter.
 *
 * Env: SLYBROADCAST_USERNAME, SLYBROADCAST_PASSWORD, SLYBROADCAST_CALLER_ID
 * Audio: publicly reachable signed URL (WAV / Mp3 / M4a), > 5 seconds.
 * Docs: https://www.slybroadcast.com/documentation.php
 */
function audioTypeFromUrl(url: string): "wav" | "mp3" | "m4a" {
  const path = url.split("?")[0]?.toLowerCase() ?? "";
  if (path.endsWith(".wav")) return "wav";
  if (path.endsWith(".m4a") || path.endsWith(".mp4")) return "m4a";
  return "mp3";
}

/** The adapter's one-drop contract uses one North American 10-digit number. */
function digitsOnlyPhone(phone: string): string | null {
  if (!/^\+?[\d ().-]+$/.test(phone.trim())) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return digits.length === 10 ? digits : null;
}

/** The documented success means one submitted drop, not voicemail delivery. */
function acceptedSession(response: Response, body: string): string | null {
  if (!response.ok) return null;
  return /^\s*OK\s+session_id=([1-9][0-9]{0,31})\s+number of phone=1\s*$/.exec(body)?.[1] ?? null;
}

function unconfirmedSubmission(): SendResult {
  // An unconfirmed outcome must not be counted, billed or retried as a definitive failure.
  return {
    ok: false,
    status: "blocked",
    uncertain: true,
    error: "Ringless voicemail submission is unconfirmed. Reconcile provider evidence before retrying.",
  };
}

export const slybroadcastProvider: ProviderAdapter = {
  id: "slybroadcast",
  label: "Slybroadcast",
  channels: ["voicemail"],

  async send(request: SendRequest): Promise<SendResult> {
    if(request.ownerId&&process.env.INTERNAL_ACCOUNT_PAID_EXECUTION_ENABLED!=="true"){const issue=await internalPaidActivityIssue(request.ownerId);if(issue)return {ok:false,status:"blocked",error:issue};}
    if (request.channel !== "voicemail") {
      return {
        ok: false,
        status: "failed",
        error: "Slybroadcast only supports voicemail",
      };
    }

    const username = process.env.SLYBROADCAST_USERNAME;
    const password = process.env.SLYBROADCAST_PASSWORD;
    const callerId = process.env.SLYBROADCAST_CALLER_ID;

    if (!username || !password || !callerId) {
      return {
        ok: false,
        status: "failed",
        error:
          "Slybroadcast credentials not configured (SLYBROADCAST_USERNAME/PASSWORD/CALLER_ID).",
      };
    }
    if (!request.audioUrl) {
      return {
        ok: false,
        status: "failed",
        error: "Missing audioUrl for voicemail",
      };
    }

    const to = digitsOnlyPhone(request.to);
    const from = digitsOnlyPhone(callerId);
    if (!to || !from || to === from) {
      return {
        ok: false,
        status: "blocked",
        error: "A distinct valid North American destination and caller ID are required for Slybroadcast.",
      };
    }

    const body = new URLSearchParams({
      c_uid: username,
      c_password: password,
      c_phone: to,
      c_callerID: from,
      c_url: request.audioUrl,
      // Required when using c_url: file type, not the URL itself
      c_audio: audioTypeFromUrl(request.audioUrl),
      // Required: "now" or Eastern Time YYYY-MM-DD HH:MM:SS
      c_date: "now",
      c_title: `ARI ${request.campaignId.slice(0, 8)}`,
      mobile_only: "1",
      c_extref: `${request.campaignId}:${request.recipientId}`,
    });

    // Do not submit a paid drop without an exact, authenticated HTTPS
    // callback on the configured application origin. The callback token may
    // not be sent to an arbitrary override host.
    const secret = process.env.VOICE_WEBHOOK_SECRET?.trim();
    const callbackBlocked = {
      ok: false,
      status: "blocked" as const,
      error: "Verified voicemail delivery callbacks are not configured.",
    };
    if (process.env.DELIVERY_EVIDENCE_ENABLED !== "true" || !secret) {
      return callbackBlocked;
    }
    try {
      const base = new URL(process.env.APP_BASE_URL ?? "");
      const callback = new URL(
        process.env.SLYBROADCAST_DISPO_URL?.trim() ||
          "/api/webhooks/delivery/slybroadcast",
        base,
      );
      const canonical = callback.pathname === "/api/webhooks/delivery/slybroadcast";
      const compatibility =
        callback.pathname === "/api/webhooks/voice" &&
        callback.searchParams.get("provider") === "slybroadcast";
      if (
        base.protocol !== "https:" ||
        callback.protocol !== "https:" ||
        base.username || base.password ||
        callback.username || callback.password ||
        callback.origin !== base.origin ||
        callback.hash ||
        !(canonical || compatibility)
      ) return callbackBlocked;
      callback.search = canonical ? "" : "?provider=slybroadcast";
      callback.searchParams.set("token", secret);
      body.set("c_dispo_url", callback.toString());
    } catch {
      return callbackBlocked;
    }

    try {
      const res = await internalProviderFetch("https://www.mobile-sphere.com/gateway/vmb.php", {
        method: "POST",
        signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      }, {ownerId:request.ownerId,operationKey:request.idempotencyKey,kind:"voicemail",units:1,contract:"slybroadcast:one-drop-v1"});
      const text = await res.text();
      const session = acceptedSession(res, text);
      if (!session) return unconfirmedSubmission();
      return {
        ok: true,
        providerMessageId: session,
        status: "queued",
      };
    } catch {
      // Transport exceptions can happen after the provider has received the request.
      return unconfirmedSubmission();
    }
  },

  parseWebhook(raw): WebhookEvent | null {
    const extRef = String(raw.extref ?? raw.c_extref ?? "");
    const [campaignId, recipientId] = extRef.includes(":")
      ? extRef.split(":")
      : [undefined, undefined];
    const status = String(raw.status ?? "").toLowerCase();
    const eventType: WebhookEvent["eventType"] =
      status === "delivered"
        ? "delivered"
        : status === "listened"
          ? "listened"
          : status === "failed"
            ? "failed"
            : status === "callback"
              ? "callback"
              : "unknown";
    return {
      provider: "slybroadcast",
      externalId: String(raw.sessionid ?? raw.id ?? ""),
      eventType,
      campaignId,
      recipientId,
      occurredAt: new Date().toISOString(),
      raw,
    };
  },
};
