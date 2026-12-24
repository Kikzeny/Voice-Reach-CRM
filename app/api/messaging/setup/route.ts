import { INTERNAL_IDS } from "@/lib/billing/internal/policy";
import { internalStatus } from "@/lib/billing/internal/service";
import {
  registrationOffer,
  registerService,
} from "@/lib/messaging/isv/registration";
import { syncPendingSender } from "@/lib/messaging/isv/provision";
import {
  assignmentForOwner,
  submitRegistration,
  registrationSnapshot,
} from "@/lib/messaging/isv/service";
import {
  publicProgram,
  smsQuote,
  serviceUsage,
} from "@/lib/messaging/isv/subscriber";
import { requireUserId } from "@/lib/auth";
import { apiError, apiOk, withApiHandler } from "@/lib/api-response";
import { managedSetupAllowed } from "@/lib/messaging/setup-access";
import { MessagingSetupSchema } from "@/lib/messaging/setup-schema";
import {
  readMessagingSetup,
  saveMessagingSetup,
} from "@/lib/messaging/setup-store";
import { readSubscriptionStatus } from "@/lib/billing/read-subscription";
import {
  senderReadiness,
  subscriptionMayUseMessaging,
} from "@/lib/messaging/managed-policy";
export const GET = withApiHandler(async () => {
  const owner = await requireUserId();
  if (!managedSetupAllowed(owner))
    return apiError("Messaging setup is not available.", { status: 404 });
  try {
    const [saved, subscription, internal] = await Promise.all([
      readMessagingSetup(owner),
      readSubscriptionStatus(owner),
      internalStatus(owner),
    ]);
    const access = internal?.enabled
      ? { verified: true, status: "active" }
      : subscription;
    // Never promote questionnaire answers to provider approval.
    let registration;
    try {
      registration = await registrationSnapshot(
        owner,
        subscriptionMayUseMessaging(access),
      );
    } catch {
      registration = {
        state: "unavailable",
        label: "Registration status unavailable",
        number: null,
      };
    }
    let link = null;
    if (saved && registration.number) {
      const assignment = await assignmentForOwner(owner);
      if (assignment && (await publicProgram(assignment.business_id)))
        link = "/b/sms/" + assignment.business_id;
    }
    const offer =
      internal?.enabled || subscriptionMayUseMessaging(subscription)
        ? await registrationOffer(owner)
        : null;
    const quote = saved ? smsQuote(owner, saved.version) : null;
    const enabled = !!(
      link &&
      quote &&
      registration.state === "enabled" &&
      process.env.DELIVERY_EVIDENCE_ENABLED === "true" &&
      (!internal?.enabled ||
        (internal.paidExecutionGateEnabled && internal.spendingApproved))
    );
    return apiOk({
      team: owner === INTERNAL_IDS[1],
      allowance: internal?.enabled ? internal.monthlyBudgetMicros : null,
      offer: offer?.fingerprint ?? null,
      link,
      quote,
      used: quote ? await serviceUsage(owner) : null,
      saved,
      registration:
        registration.state === "enabled" && !enabled
          ? {
              ...registration,
              state: "approved",
              label: "Approved · Sending paused",
              sendingEnabled: false,
            }
          : registration,
      channels: (["sms", "email", "voicemail"] as const).map((channel) => ({
        channel,
        ...(channel === "sms" && registration.number
          ? {
              state: enabled
                ? "ready"
                : ["rejected", "suspended", "incomplete"].includes(
                      registration.state,
                    )
                  ? "action_required"
                  : "pending_verification",
              reason: enabled
                ? "Sender verified. Permission and available balance are checked for every text."
                : registration.label + " · Sending paused.",
            }
          : senderReadiness({
              owner,
              channel,
              setupVersion: saved?.version ?? "",
              subscription: access,
              assignment: null,
              liveApproved: false,
            })),
      })),
      sendingEnabled: enabled,
      provisioningEnabled: !!offer,
    });
  } catch {
    return apiError(
      "Messaging setup could not be verified. Your saved details remain intact.",
      { status: 503 },
    );
  }
});
export const POST = withApiHandler(async (request) => {
  const owner = await requireUserId();
  if (!managedSetupAllowed(owner))
    return apiError("Messaging setup is not available.", { status: 404 });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin)
    return apiError("Use MyARI to update messaging setup.", { status: 403 });
  if (new URL(request.url).searchParams.get("refresh") === "sender") {
    if (!origin || origin !== new URL(request.url).origin)
      return apiError("Invalid origin.", { status: 403 });
    try {
      await syncPendingSender(owner);
      return apiOk({ refreshed: true });
    } catch {
      return apiError(
        "Can’t verify sender status yet. Your details are saved.",
        { status: 503 },
      );
    }
  }
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > 14000)
    return apiError("Setup details are too large.", { status: 413 });
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return apiError("Use valid setup details.", { status: 400 });
  }
  if (new URL(request.url).searchParams.get("action") === "register") {
    if (
      !origin ||
      !request.headers.get("content-type")?.startsWith("application/json") ||
      typeof value !== "string" ||
      !/^[a-f0-9]{64}$/.test(value) ||
      (!(await internalStatus(owner))?.enabled &&
        !subscriptionMayUseMessaging(await readSubscriptionStatus(owner)))
    )
      return apiError("Registration unavailable.", { status: 403 });
    try {
      await registerService(owner, value);
      return apiOk({ submitted: true });
    } catch {
      return apiError(
        "Check sender status before taking further action. No automatic retry will be made.",
        { status: 409 },
      );
    }
  }
  const parsed = MessagingSetupSchema.safeParse(value);
  if (!parsed.success)
    return apiError(
      "Check your business details, public HTTPS links and consent description.",
      { status: 400 },
    );
  try {
    const saved = await saveMessagingSetup(owner, parsed.data);
    if (process.env.MANAGED_SMS_REGISTRATION_ENABLED === "true") {
      // Existing assignments must still invalidate stale approval when business details change.
      if (
        saved.setup.channels.includes("sms") ||
        (await registrationSnapshot(owner)).state !== "required"
      )
        await submitRegistration(owner, saved.setup, saved.version);
    }
    return apiOk({ saved, sendingEnabled: false, provisioningEnabled: false });
  } catch {
    return apiError("Setup could not be saved. Please retry.", { status: 503 });
  }
});
