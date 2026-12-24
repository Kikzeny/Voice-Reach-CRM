import { apiError, apiSuccess } from "@/lib/api-response";
import { acceleratorConfig } from "@/lib/marketing/accelerator/config";
import { PreferenceBody, preference, readLimited, sameOrigin } from "@/lib/marketing/accelerator/service";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const config = acceleratorConfig(true);
  // Preferences may not be silently changed via an image/link scanner.
  if (!config) return apiError("Preference service temporarily unavailable.", { status: 503 });
  if (!sameOrigin(req, config)) return apiError("Open the preference page.", { status: 403 });
  try {
    const parsed = PreferenceBody.safeParse(JSON.parse(await readLimited(req, 1024)));
    if (!parsed.success) return apiError("This preference link is invalid.", { status: 400 });
    const result = await preference(config, parsed.data);
    if (!result?.ok) return apiError("This link is invalid or expired.", { status: 400 });
    return apiSuccess({ updated: true });
  } catch { return apiError("Preference could not be updated. Please try again.", { status: 503 }); }
}
