import { z } from "zod";
import { apiOk, apiError, withApiHandler } from "@/lib/api-response";
import { requireUserId } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import {
  PipelinePreferences,
  customizationEnabled,
} from "@/lib/contacts/pipeline/configuration";
import { DEFAULT_SETTINGS } from "@/lib/settings/defaults";
import { loadSavedSettings } from "@/lib/billing/settings-store";
const Body = z
  .object({
    expectedUpdatedAt: z.string().nullable(),
    preferences: PipelinePreferences,
  })
  .strict();
export const GET = withApiHandler(async () => {
  const ownerId = await requireUserId();
  if (!customizationEnabled()) return apiError("Not enabled.", { status: 404 });
  const saved = await loadSavedSettings(ownerId);
  const response = apiOk({
    ownerId,
    updatedAt: saved?.updatedAt ?? null,
    preferences: PipelinePreferences.parse(
      saved?.pipelinePreferences ?? { views: [] },
    ),
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
});
export const POST = withApiHandler(async (request) => {
  const ownerId = await requireUserId();
  if (!customizationEnabled()) return apiError("Not enabled.", { status: 404 });
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return apiError("Invalid origin.", { status: 403 });
  const body = Body.parse(await request.json());
  const saved = await loadSavedSettings(ownerId);
  if ((saved?.updatedAt ?? null) !== body.expectedUpdatedAt)
    return apiError(
      "Settings changed elsewhere. Reload before saving this view.",
      { status: 409 },
    );
  const settings = {
    ...(saved ?? DEFAULT_SETTINGS),
    pipelinePreferences: body.preferences,
    updatedAt: new Date().toISOString(),
  };
  const { data, error } = await supabaseAdmin.rpc("save_subscriber_settings", {
    p_owner: ownerId,
    p_expected: body.expectedUpdatedAt,
    p_settings: settings,
  });
  if (error)
    return apiError("View could not be saved. Reload before retrying.", {
      status: error.message.includes("SETTINGS_CONFLICT") ? 409 : 503,
    });
  return apiOk({
    ownerId,
    updatedAt: data.updatedAt,
    preferences: body.preferences,
  });
});
