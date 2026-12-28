import { z } from "zod";
import { apiOk } from "@/lib/api-response";
import { growthHandler } from "@/lib/growth/server";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
export const GET = growthHandler(async (request, owner) => {
  const p = z
    .object({
      q: z.string().max(120).default(""),
      selectedId: z.string().uuid().optional(),
    })
    .strict()
    .parse(Object.fromEntries(new URL(request.url).searchParams));
  let query = db
    .from("task_transactions")
    .select("id,owner_id,contact_id,payload")
    .eq("owner_id", owner)
    .order("updated_at", { ascending: false })
    .limit(50);
  if (p.q)
    query = query.ilike(
      "payload->>name",
      "%" + p.q.replace(/[\\%_]/g, "\\$&") + "%",
    );
  const r = await query;
  if (r.error) {
    if (["42P01", "PGRST205"].includes(r.error.code))
      return apiOk({ ownerId: owner, available: false, transactions: [] });
    throw r.error;
  }
  const rows = r.data ?? [];
  if (p.selectedId && !rows.some((x) => x.id === p.selectedId)) {
    const selected = await db
      .from("task_transactions")
      .select("id,owner_id,contact_id,payload")
      .eq("owner_id", owner)
      .eq("id", p.selectedId)
      .maybeSingle();
    if (selected.error) throw selected.error;
    if (selected.data) rows.unshift(selected.data);
  }
  if (rows.some((x) => x.owner_id !== owner)) throw Error("ownership");
  return apiOk({
    ownerId: owner,
    available: true,
    transactions: rows.map((x) => ({
      id: x.id,
      contactId: x.contact_id,
      name: String(x.payload?.name ?? "Transaction"),
      closingDate: x.payload?.closingDate ?? null,
    })),
  });
});
