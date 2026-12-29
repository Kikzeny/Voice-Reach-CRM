import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { apiOk, apiError, withApiHandler } from "@/lib/api-response";
import { hasInternalAccess } from "@/lib/billing/internal/service";
import { ACCEPTANCE_STAGES } from "@/lib/legal/acceptance-contract";
import { recordCustomerAcceptance } from "@/lib/legal/acceptance-receipts";

const body = z.object({
  stage: z.enum(ACCEPTANCE_STAGES),
  bundleHash: z.string().regex(/^[a-f0-9]{64}$/),
  ownerBinding: z.string().regex(/^[a-f0-9]{64}$/),
  accepted: z.literal(true),
}).strict();

export const POST = withApiHandler(async (request) => {
  const owner = await requireUserId();
  // The browser must be on the current same-origin UI. No cross-origin assent.
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return apiError("Open MyARI directly to accept the customer terms.", { status: 403 });
  if (await hasInternalAccess(owner))
    return apiError("Complimentary internal access requires no subscription.", { status: 409 });
  const challenge = body.parse(await request.json());
  try {
    if (!(await recordCustomerAcceptance(owner, challenge)))
      return apiError("Your account or policies changed. Review the current terms before continuing.", { status: 409, code: "customer_terms_stale" });
    return apiOk({ accepted: true });
  } catch {
    return apiError("Could not save your acceptance. No billing change was made.", { status: 503, code: "customer_terms_unavailable" });
  }
});
