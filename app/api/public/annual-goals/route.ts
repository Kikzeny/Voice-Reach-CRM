import { createAnnualGoalsSubmission } from "@/lib/campaigns/annual-goals-submission";
import { openAnnualGoalBinding } from "@/lib/campaigns/annual-goals-token";
import { annualGoalsConfig, annualGoalsAudienceForBinding } from "@/lib/campaigns/annual-goals-config";
import { parseAnnualGoalsForAudience } from "@/lib/campaigns/annual-goals";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const config = annualGoalsConfig();
  return createAnnualGoalsSubmission({
    enabled: !!config, origin: config?.origin ?? "",
    parseGoals: (input, binding) => {
      const audience = config && annualGoalsAudienceForBinding(config, binding);
      return audience ? parseAnnualGoalsForAudience(input, audience) : null;
    },
    openToken: token => {
      if (!config) return null;
      const b = openAnnualGoalBinding(token, config.key);
      return b && annualGoalsAudienceForBinding(config, b) ? b : null;
    },
    record: async (binding, goals) => {
      // Deliberately requires the reviewed service-only RPC; absent migration or denial fails closed.
      const { data, error } = await supabaseAdmin.rpc("record_annual_goals_candidate", {
        p_owner: binding.ownerId, p_campaign: binding.campaignId, p_recipient: binding.recipientId,
        p_contact: binding.contactId, p_goals: goals,
      });
      if (error || typeof data !== "string") throw new Error("unavailable");
      return data;
    }
  })(request);
}
