import { z } from "zod";
import { apiOk, apiError, withApiHandler } from "@/lib/api-response";
import { requireUserId } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import {
  PipelineQuery,
  customizationEnabled,
} from "@/lib/contacts/pipeline/configuration";
import { pipelineFinancials } from "@/lib/contacts/pipeline/financials";
export const GET = withApiHandler(async (request) => {
  const owner = await requireUserId();
  if (!customizationEnabled() || process.env.GROWTH_TRACKER_ENABLED !== "true")
    return apiOk({ available: false });
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const groups = z
    .array(z.string().max(400))
    .max(5)
    .parse(JSON.parse(params.groups ?? "[]"));
  const ids = z
    .array(z.string().uuid())
    .max(50)
    .parse(JSON.parse(params.contactIds ?? "[]"));
  delete params.contactIds;
  delete params.groups;
  const {
    groupBy,
    sort,
    groupPage,
    stageId,
    groupKey,
    page,
    pageSize,
    ...filters
  } = PipelineQuery.parse(params);
  void sort;
  void groupPage;
  void stageId;
  void groupKey;
  void page;
  void pageSize;
  const { data, error } = await supabaseAdmin.rpc(
    "read_contact_pipeline_financials",
    { p_owner: owner, p_query: { groupBy, filters, groupKeys: groups } },
  );
  if (error || !data?.available || !Array.isArray(data.records))
    return apiOk({ available: false });
  if (data.records.length > 10000)
    return apiError(
      "Narrow the pipeline filters to review commission estimates.",
      { status: 422 },
    );
  const result = pipelineFinancials(owner, data.records);
  const contacts = Object.fromEntries(
    Object.entries(result.contacts).filter(([id]) => ids.includes(id)),
  );
  const response = apiOk({
    ownerId: owner,
    available: true,
    buckets: result.buckets,
    contacts,
    values: Object.fromEntries(
      Object.entries(result.values).filter(([id]) => ids.includes(id)),
    ),
    overview: result.overview,
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
});
