import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { apiError, apiOk, withApiHandler } from "@/lib/api-response";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { writeAuditLog } from "@/lib/audit";
import { typeForPipelineStage } from "@/lib/contacts/pipeline";
const Body = z
  .object({
    stage: z.enum(["cold-lead", "active-lead", "past-client"]),
    expectedType: z.string().nullable(),
  })
  .strict();
export const PATCH = withApiHandler<{ params: Promise<{ id: string }> }>(
  async (request, context) => {
    const ownerId = await requireUserId();
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success)
      return apiError("Contact not found.", { status: 404 });
    if (request.headers.get("origin") !== new URL(request.url).origin)
      return apiError("Invalid origin.", { status: 403 });
    const body = Body.parse(await request.json());
    const type = typeForPipelineStage(body.expectedType, body.stage);
    let query = supabaseAdmin
      .from("contacts")
      .update({ type, updated_at: new Date().toISOString() })
      .eq("owner_id", ownerId)
      .eq("id", id);
    query =
      body.expectedType === null
        ? query.is("type", null)
        : query.eq("type", body.expectedType);
    const { data, error } = await query.select("id, type").maybeSingle();
    if (error)
      return apiError("Stage could not be saved. Refresh before retrying.", {
        status: 503,
      });
    if (!data)
      return apiError(
        "Contact unavailable or changed elsewhere. Refresh before moving it again.",
        { status: 409 },
      );
    await writeAuditLog({
      ownerId,
      action: "contact.stage_updated",
      entityType: "contact",
      entityId: id,
      metadata: { previousType: body.expectedType, type, stage: body.stage },
    });
    return apiOk({ contact: data });
  },
);
