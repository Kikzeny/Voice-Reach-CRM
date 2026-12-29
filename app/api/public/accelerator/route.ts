import { apiError, apiSuccess } from "@/lib/api-response";
import { acceleratorConfig } from "@/lib/marketing/accelerator/config";
import { RequestBody, readLimited, requestKit, sameOrigin } from "@/lib/marketing/accelerator/service";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const config = acceleratorConfig();
  if (!config) return apiError("The kit email service is temporarily unavailable.", { status: 503 });
  if (!sameOrigin(req, config)) return apiError("Use the kit request form.", { status: 403 });
  try {
    const parsed = RequestBody.safeParse(JSON.parse(await readLimited(req, 4096)));
    if (!parsed.success) return apiError("Check your email address and the form.", { status: 400 });
    return apiSuccess(await requestKit(config, parsed.data));
  } catch (e) {
    const code = e instanceof Error ? e.message : "";
    if (code === "too_large") return apiError("Request too large.", { status: 413 });
    if (code === "rate_limited") return apiError("Please try again later.", { status: 429 });
    if (code === "request_conflict") return apiError("Refresh the page before trying again.", { status: 409 });
    if (code === "qa_recipient_blocked") return apiError("This isolated preview only accepts approved test addresses.", { status: 403 });
    if (e instanceof SyntaxError || e instanceof TypeError || code === "invalid") return apiError("Check the form.", { status: 400 });
    return apiError("Email delivery could not be confirmed. You can still download the kit here.", { status: 503 });
  }
}
