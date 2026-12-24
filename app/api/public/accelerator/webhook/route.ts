import { apiError, apiSuccess } from "@/lib/api-response";
import { acceleratorConfig } from "@/lib/marketing/accelerator/config";
import { correlateProviderEvent, readLimited } from "@/lib/marketing/accelerator/service";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const config = acceleratorConfig(true);
  if (!config || new URL(req.url).origin !== config.origin) return apiError("Unavailable.", { status: 503 });
  try {
    const raw = await readLimited(req, 65536);
    const result = await correlateProviderEvent(req.headers, raw, config);
    if (!result?.ok && !result?.ignored) return apiError("Receipt not available; retry.", { status: 503 });
    return apiSuccess({ received: true });
  } catch (e) {
    if (e instanceof Error && e.message === "bad_signature") return apiError("Invalid signature.", { status: 401 });
    if (e instanceof Error && e.message === "too_large") return apiError("Body too large.", { status: 413 });
    return apiError("Callback not processed; retry.", { status: 503 });
  }
}
