import { checkCustomerAcceptance } from "@/lib/legal/acceptance-receipts";
import { z } from "zod";
import { assistantBody } from "@/lib/assistant/body";
import { billingAiHandler } from "@/lib/assistant/api";
import { apiOk } from "@/lib/api-response";
import { newAiCheckout } from "@/lib/billing/ai/stripe";
import { aiCheckoutReturnOrigin } from "@/lib/stripe/config";
export const POST = billingAiHandler(async (request, owner) => {
  const b = z
    .object({
      planId: z.enum(["starter", "growth", "pro"]),
      requestId: z.string().uuid(),
      confirmation: z.literal("CONFIRM_NEW_AI_SUBSCRIPTION"),
    })
    .strict()
    .parse(await assistantBody(request));
  const acceptanceIssue = await checkCustomerAcceptance(owner, "trial_and_paid", request);
  if (acceptanceIssue) return acceptanceIssue;
  return apiOk(await newAiCheckout(owner, b.planId, b.requestId, aiCheckoutReturnOrigin(request)));
});
