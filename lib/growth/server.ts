import { hasInternalAccess } from "@/lib/billing/internal/service";
import "server-only";
import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { apiError, apiOk, withApiHandler } from "@/lib/api-response";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { loadSavedSettings } from "@/lib/billing/settings-store";
async function mayEdit(owner: string) {
  if(await hasInternalAccess(owner))return true;
  // Owner-authorized broad Development testing. This can never unlock Production.
  const stagingUrl = "https://jojgdfpmaxvbhobjrsbm.supabase.co";
  if (
    process.env.GROWTH_TRACKER_PREVIEW_EDITING_ENABLED === "true" &&
    process.env.VERCEL_ENV === "preview" &&
    process.env.NEXT_PUBLIC_SUPABASE_URL === stagingUrl &&
    (!process.env.SUPABASE_URL || process.env.SUPABASE_URL === stagingUrl) &&
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith("pk_test_") &&
    process.env.CLERK_SECRET_KEY?.startsWith("sk_test_")
  )
    return true;
  // Complimentary internal pilots are explicit, server-only and independent of AI/Stripe.
  const pilotOwners = (process.env.GROWTH_TRACKER_PILOT_OWNER_IDS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (pilotOwners.includes(owner)) return true;
  const settings = await loadSavedSettings(owner);
  return ["active", "trialing"].includes(
    settings?.billing.subscriptionStatus ?? "none",
  );
}
import { assistantAccess } from "@/lib/assistant/config";
import {
  GoalSchema,
  RevenueSchema,
  ReportQuery,
  growthReport,
  filterGrowthLedger,
  reportPeriod,
  revenueCsv,
  type GrowthRecord,
  type GoalInput,
  type RevenueInput,
} from "./model";
export class GrowthFailure extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function growthHandler(
  fn: (r: Request, owner: string) => Promise<Response>,
) {
  return withApiHandler(async (r) => {
    const owner = await requireUserId();
    if (process.env.GROWTH_TRACKER_ENABLED !== "true")
      return apiError(
        "Goals & Performance is not enabled in this workspace yet.",
        { status: 404, code: "growth_disabled" },
      );
    if (
      r.headers.get("X-MyARI-Owner") &&
      r.headers.get("X-MyARI-Owner") !== owner
    )
      return apiError("Record unavailable.", { status: 404 });
    try {
      const response = await fn(r, owner);
      response.headers.set("Cache-Control", "private, no-store");
      response.headers.set("Vary", "Cookie, Authorization");
      return response;
    } catch (e) {
      if (e instanceof GrowthFailure)
        return apiError(e.message, { status: e.status });
      if (e instanceof z.ZodError)
        return apiError(
          e.issues[0]?.message ?? "Review your financial details.",
          { status: 400 },
        );
      const message = (e as { message?: string })?.message ?? "";
      if (/GROWTH_DUPLICATE|23505/.test(message))
        return apiError(
          "A transaction with this reference or task link already exists. Open that record instead of creating another.",
          { status: 409 },
        );
      if (/GROWTH_CONFLICT/.test(message))
        return apiError(
          "This record changed in another session. Your edits are preserved; refresh before saving again.",
          { status: 409 },
        );
      if (/GROWTH_NOT_FOUND/.test(message))
        return apiError("Linked record unavailable in this workspace.", {
          status: 404,
        });
      return apiError(
        "Performance records could not be verified. Your draft is preserved. Retry after the reviewed database setup is complete.",
        { status: 503, code: "growth_unavailable" },
      );
    }
  });
}
export async function growthRows(owner: string) {
  const rows: GrowthRecord<RevenueInput | GoalInput>[] = [];
  let expected: number | null = null;
  for (let offset = 0; ; offset += 500) {
    const r = await db
      .from("business_growth_records")
      .select("id,owner_id,record_type,payload,version,created_at,updated_at", {
        count: "exact",
      })
      .eq("owner_id", owner)
      .order("id", { ascending: true })
      .range(offset, offset + 499);
    if (
      r.error ||
      r.count === null ||
      !Array.isArray(r.data) ||
      r.count > 10000 ||
      (expected !== null && r.count !== expected)
    )
      throw Error("incomplete");
    expected = r.count;
    if (r.data.some((x) => x.owner_id !== owner)) throw Error("ownership");
    rows.push(...r.data);
    if (rows.length === expected) break;
    if (!r.data.length || rows.length > expected) throw Error("incomplete");
  }
  if (new Set(rows.map((r) => r.id)).size !== rows.length)
    throw Error("incomplete");
  const goals: GrowthRecord<GoalInput>[] = [],
    revenue: GrowthRecord<RevenueInput>[] = [];
  for (const row of rows) {
    const kind = (row as typeof row & { record_type: string }).record_type;
    if (kind === "goal")
      goals.push({ ...row, payload: GoalSchema.parse(row.payload) });
    else if (kind === "revenue")
      revenue.push({ ...row, payload: RevenueSchema.parse(row.payload) });
    else throw Error("invalid");
  }
  return { goals, revenue };
}
export async function getGrowth(r: Request, owner: string) {
  const filter = ReportQuery.parse(
    Object.fromEntries(new URL(r.url).searchParams),
  );
  const data = await growthRows(owner);
  const report = growthReport(
    data.revenue,
    data.goals.find((g) => g.payload.year === filter.year) ?? null,
    filter,
  );
  const canEdit = await mayEdit(owner);
  return apiOk({
    ...report,
    ownerId: owner,
    canEdit: canEdit,
    aiAvailable: await assistantAccess(owner),
  });
}
const Save = z
  .object({
    id: z.string().uuid(),
    kind: z.enum(["goal", "revenue"]),
    expectedVersion: z.number().int().min(0),
    operationId: z.string().uuid(),
    payload: z.unknown(),
  })
  .strict();
export async function saveGrowth(r: Request, owner: string) {
  if (r.headers.get("origin") !== new URL(r.url).origin)
    throw new GrowthFailure("Use MyARI to save financial records.", 403);
  const text = await r.text();
  if (Buffer.byteLength(text) > 16000)
    throw new GrowthFailure("This record is too large.", 413);
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new GrowthFailure("Check the record and retry.");
  }
  const b = Save.parse(json),
    canEdit = await mayEdit(owner);
  if (!canEdit)
    throw new GrowthFailure(
      "An eligible active subscription, trial or authorized internal Growth pilot is required to edit. Your existing records remain readable and exportable.",
      403,
    );
  const payload =
    b.kind === "goal"
      ? GoalSchema.parse(b.payload)
      : RevenueSchema.parse(b.payload);
  if (b.kind === "revenue") {
    const p = payload as RevenueInput;
    if (p.contactId) {
      const contact = await db
        .from("contacts")
        .select("id")
        .eq("owner_id", owner)
        .eq("id", p.contactId)
        .maybeSingle();
      if (contact.error) throw contact.error;
      if (!contact.data)
        throw new GrowthFailure("Contact unavailable in this workspace.", 404);
    }
  }
  const result = await db.rpc("save_business_growth_record", {
    p_owner: owner,
    p_id: b.id,
    p_kind: b.kind,
    p_expected: b.expectedVersion,
    p_operation: b.operationId,
    p_payload: payload,
  });
  if (result.error) throw result.error;
  if (!result.data || result.data.owner_id !== owner || result.data.id !== b.id)
    throw Error("unverified_save");
  return apiOk({ saved: true, record: result.data });
}
export async function exportGrowth(r: Request, owner: string) {
  const filter = ReportQuery.parse(
    Object.fromEntries(new URL(r.url).searchParams),
  );
  const rows = await growthRows(owner);
  const period = reportPeriod(filter);
  const records = filterGrowthLedger(rows.revenue, filter, period);
  return new Response("\uFEFF" + revenueCsv(records), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="myari-commissions-${filter.year}-${filter.period}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
