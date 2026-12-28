import { requireUserId } from "@/lib/auth";
import { apiError, apiOk, withApiHandler } from "@/lib/api-response";
import { subscriberBranding } from "@/lib/settings/branding-service";
export const GET = withApiHandler(async (request) => {
  const ownerId = await requireUserId();
  if (
    request.headers.get("X-MyARI-Owner") &&
    request.headers.get("X-MyARI-Owner") !== ownerId
  )
    return apiError("Workspace unavailable.", { status: 404 });
  const { kit, logoUrl } = await subscriberBranding(ownerId);
  const response = apiOk({
    ownerId,
    enabled: kit.workspaceBrandingEnabled,
    colors: {
      primaryColor: kit.primaryColor,
      secondaryColor: kit.secondaryColor,
      accentColor: kit.accentColor,
    },
    businessName: kit.businessName,
    logoUrl,
  });
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Vary", "Cookie, Authorization");
  return response;
});
