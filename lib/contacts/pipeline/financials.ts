import { RevenueSchema, calculateCommission } from "@/lib/growth/model";
const addExact = (a: number, b: number) => {
  const n = a + b;
  if (!Number.isSafeInteger(n))
    throw Error("Financial summary exceeds exact supported range.");
  return n;
};
export type CommissionTotals = {
  potential: number;
  pending: number;
  earned: number;
  received: number;
};
export function pipelineFinancials(
  owner: string,
  rows: {
    id: string;
    owner_id: string;
    payload: unknown;
    stage_id: string;
    group_keys: string[];
  }[],
) {
  const buckets: Record<string, CommissionTotals> = {},
    contacts: Record<string, CommissionTotals> = {};
  const seen = new Set<string>();
  const values: Record<
    string,
    { potential: number; pending: number; closed: number }
  > = {};
  const overview = {
    estimatedTransactionValueCents: 0,
    knownValueRecords: 0,
    potentialNetCents: 0,
    pendingNetCents: 0,
    upcomingClosings: 0,
    recordCount: rows.length,
  };
  const today = new Date().toISOString().slice(0, 10),
    end = new Date(Date.now() + 31 * 86400000).toISOString().slice(0, 10);
  for (const row of rows) {
    if (row.owner_id !== owner || seen.has(row.id))
      throw Error("Invalid financial scope");
    seen.add(row.id);
    const r = RevenueSchema.parse(row.payload);
    if (!r.contactId) throw Error("Missing contact");
    const c = calculateCommission(r);
    const item = { potential: 0, pending: 0, earned: 0, received: 0 };
    if (r.status === "closed" && r.actualConfirmed && r.actualCloseDate) {
      item.earned = c.netCents;
      item.received = r.receivedCents;
    } else if (r.status === "pending") item.pending = c.netCents;
    else if (r.status === "potential") item.potential = c.netCents;
    const add = (target: Record<string, CommissionTotals>, key: string) => {
      target[key] ??= { potential: 0, pending: 0, earned: 0, received: 0 };
      for (const field of [
        "potential",
        "pending",
        "earned",
        "received",
      ] as const)
        target[key][field] = addExact(target[key][field], item[field]);
    };
    overview.potentialNetCents = addExact(
      overview.potentialNetCents,
      item.potential,
    );
    overview.pendingNetCents = addExact(overview.pendingNetCents, item.pending);
    const open = r.status === "potential" || r.status === "pending";
    if (
      open &&
      r.expectedCloseDate &&
      r.expectedCloseDate >= today &&
      r.expectedCloseDate < end
    )
      overview.upcomingClosings++;
    if (
      ["buyer", "seller", "commercial-sale"].includes(r.transactionType) &&
      r.salePriceCents !== null
    ) {
      values[r.contactId] ??= { potential: 0, pending: 0, closed: 0 };
      if (open) {
        values[r.contactId][r.status as "potential" | "pending"] = addExact(
          values[r.contactId][r.status as "potential" | "pending"],
          r.salePriceCents,
        );
        overview.estimatedTransactionValueCents = addExact(
          overview.estimatedTransactionValueCents,
          r.salePriceCents,
        );
        overview.knownValueRecords++;
      } else if (r.status === "closed" && r.actualConfirmed)
        values[r.contactId].closed = addExact(
          values[r.contactId].closed,
          r.salePriceCents,
        );
    }
    for (const key of new Set(row.group_keys))
      add(buckets, `${key}|${row.stage_id}`);
    add(contacts, r.contactId);
  }
  return { buckets, contacts, values, overview };
}
