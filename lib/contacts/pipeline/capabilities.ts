import "server-only";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
let cached: { until: number; tags: boolean } | null = null;
/** HEAD query only: detect an optional existing column without reading tag values. */
export async function pipelineCapabilities(owner: string) {
  if (!owner) throw Error("Unauthorized");
  if (cached && cached.until > Date.now()) return { tags: cached.tags };
  const r = await db
    .from("contacts")
    .select("tags", { head: true })
    .eq("owner_id", owner)
    .limit(1);
  if (!r.error) {
    cached = { until: Date.now() + 300000, tags: true };
    return { tags: true };
  }
  if (["42703", "PGRST204"].includes(r.error.code ?? ""))
    cached = { until: Date.now() + 300000, tags: false };
  return { tags: false };
}
