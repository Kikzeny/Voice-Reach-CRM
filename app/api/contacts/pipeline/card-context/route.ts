import { z } from "zod";
import { apiOk, apiError, withApiHandler } from "@/lib/api-response";
import { requireUserId } from "@/lib/auth";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { customizationEnabled } from "@/lib/contacts/pipeline/configuration";
export const GET = withApiHandler(async (request) => {
  const ownerId = await requireUserId();
  if (!customizationEnabled()) return apiError("Not enabled.", { status: 404 });
  const ids = z
    .array(z.string().uuid())
    .max(50)
    .parse(
      (new URL(request.url).searchParams.get("ids") ?? "")
        .split(",")
        .filter(Boolean),
    );
  if (!ids.length) return apiOk({ ownerId, contexts: {} });
  const owned = await db
    .from("contacts")
    .select("id")
    .eq("owner_id", ownerId)
    .in("id", ids)
    .limit(50);
  if (owned.error)
    return apiError("Contact context unavailable.", { status: 503 });
  const allowed = (owned.data ?? []).map((c) => c.id);
  if (!allowed.length) return apiOk({ ownerId, contexts: {} });
  const [tasks, events, recipients] = await Promise.all([
    db
      .from("contact_tasks")
      .select("id,contact_id,title,due_at")
      .eq("owner_id", ownerId)
      .in("contact_id", allowed)
      .is("completed_at", null)
      .not("due_at", "is", null)
      .order("due_at", { ascending: true })
      .limit(1001),
    db
      .from("calendar_events")
      .select("id,contact_id,title,starts_at")
      .eq("owner_id", ownerId)
      .in("contact_id", allowed)
      .gte("starts_at", new Date().toISOString())
      .order("starts_at", { ascending: true })
      .limit(1001),
    db
      .from("campaign_recipients")
      .select("contact_id,campaign_id,eligibility_status,delivery_status")
      .eq("owner_id", ownerId)
      .in("contact_id", allowed)
      .limit(1001),
  ]);
  const contexts: Record<
    string,
    {
      followup?: { title: string; date: string } | null;
      appointment?: { title: string; date: string } | null;
      campaigns?: { name: string; status: string }[];
    }
  > = {};
  for (const id of allowed) contexts[id] = {};
  // Never turn truncated lookups into incorrect per-contact facts. Optional missing tables stay unavailable.
  if (!tasks.error && (tasks.data?.length ?? 0) <= 1000)
    for (const id of allowed) {
      const task = tasks.data?.find((t) => t.contact_id === id);
      contexts[id].followup = task
        ? { title: task.title, date: task.due_at }
        : null;
    }
  if (!events.error && (events.data?.length ?? 0) <= 1000)
    for (const id of allowed) {
      const event = events.data?.find((t) => t.contact_id === id);
      contexts[id].appointment = event
        ? { title: event.title, date: event.starts_at }
        : null;
    }
  if (!recipients.error && (recipients.data?.length ?? 0) <= 1000) {
    const campaignIds = [
      ...new Set((recipients.data ?? []).map((r) => r.campaign_id)),
    ];
    if (!campaignIds.length)
      for (const id of allowed) contexts[id].campaigns = [];
    else {
      const campaigns = await db
        .from("campaigns")
        .select("id,name,status")
        .eq("owner_id", ownerId)
        .in("id", campaignIds)
        .limit(1001);
      if (!campaigns.error && (campaigns.data?.length ?? 0) <= 1000)
        for (const id of allowed) {
          const unique = new Set(
            (recipients.data ?? [])
              .filter((r) => r.contact_id === id)
              .map((r) => r.campaign_id),
          );
          contexts[id].campaigns = (campaigns.data ?? [])
            .filter((c) => unique.has(c.id))
            .map((c) => ({ name: c.name, status: c.status }));
        }
    }
  }
  const response = apiOk({ ownerId, contexts });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
});
