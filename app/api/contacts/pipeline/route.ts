import { pipelineCapabilities } from "@/lib/contacts/pipeline/capabilities";
import { apiOk, apiError, withApiHandler } from "@/lib/api-response";
import { requireUserId } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import {
  PipelineQuery,
  PipelineMutation,
  customizationEnabled,
} from "@/lib/contacts/pipeline/configuration";
function failure(message: string) {
  const code = message.match(/PIPELINE_[A-Z_]+/)?.[0];
  return apiError(
    code === "PIPELINE_CONFLICT"
      ? "This pipeline changed in another session. Refresh before retrying."
      : code === "PIPELINE_NOT_FOUND"
        ? "Pipeline item unavailable."
        : code === "PIPELINE_SYSTEM_STAGE_REQUIRED"
          ? "Default stages must remain available. Collapse them instead."
          : code === "PIPELINE_MAPPING_IMMUTABLE"
            ? "The original lifecycle mapping must be preserved."
            : code === "PIPELINE_DUPLICATE"
              ? "A stage already uses that name."
              : "Pipeline could not be saved. Your contacts are unchanged; refresh before retrying.",
    {
      status: code === "PIPELINE_NOT_FOUND" ? 404 : code ? 409 : 503,
      code: code ?? "pipeline_unavailable",
    },
  );
}
export const GET = withApiHandler(async (request) => {
  const owner = await requireUserId();
  if (!customizationEnabled()) return apiOk({ enabled: false });
  const parsed = PipelineQuery.parse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  const {
    groupBy,
    groupPage,
    stageId,
    groupKey,
    page,
    pageSize,
    sort,
    ...filters
  } = parsed;
  const { data, error } = await supabaseAdmin.rpc("read_contact_pipeline", {
    p_owner: owner,
    p_query: {
      groupBy,
      groupPage,
      stageId,
      groupKey,
      page,
      pageSize,
      sort,
      filters,
    },
  });
  if (error) return failure(error.message);
  if (data?.ownerId !== owner) return failure("owner mismatch");
  const response = apiOk({
    enabled: true,
    ...data,
    capabilities: await pipelineCapabilities(owner),
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
});
export const POST = withApiHandler(async (request) => {
  const owner = await requireUserId();
  if (!customizationEnabled())
    return apiError("Pipeline customization is not enabled.", { status: 404 });
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return apiError("Invalid origin.", { status: 403 });
  const body = PipelineMutation.parse(await request.json());
  const { data, error } = await supabaseAdmin.rpc("manage_contact_pipeline", {
    p_owner: owner,
    p_operation: body.operationId,
    p_action: body.action,
    p_data: body.data,
  });
  if (error) return failure(error.message);
  if (data?.ownerId !== owner) return failure("owner mismatch");
  return apiOk(data);
});
