import { apiOk, withApiHandler } from "@/lib/api-response";
import { requireUserId } from "@/lib/auth";
import { isLiveOutboundAllowed } from "@/lib/billing/live-outbound";
import { gmailCampaignAvailable } from "@/lib/providers/gmail-campaign-readiness";
import { isLiveProvidersConfigured, listAdapters } from "@/lib/providers/registry";

export const GET = withApiHandler(async () => {
  const ownerId = await requireUserId();
  const configured = { ...isLiveProvidersConfigured(), gmail: await gmailCampaignAvailable(ownerId) };
  const liveOutboundAllowed = isLiveOutboundAllowed();
  const providersReady = configured.voicemail || configured.sms || configured.email || configured.gmail;
  return apiOk({
    configured,
    adapters: listAdapters().map(adapter=>adapter.id==="gmail"?{...adapter,configured:configured.gmail}:adapter),
    liveOutboundAllowed,
    canSendLive: liveOutboundAllowed && providersReady,
    missing: {
      voicemail: configured.voicemail
        ? null
        : "Add SLYBROADCAST_USERNAME, SLYBROADCAST_PASSWORD, and SLYBROADCAST_CALLER_ID in Vercel.",
      sms: configured.sms
        ? null
        : "Add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER in Vercel.",
      email: configured.email || configured.gmail
        ? null
        : "Connect an eligible email sender in Settings.",
    },
  });
});
