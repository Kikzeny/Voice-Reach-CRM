/* Presentation insights over already validated/normalized ledger amounts. No writes or AI calls. */
type Entry = {
  id: string;
  reference: string;
  propertyAddress: string;
  contactId: string | null;
  status: string;
  actualCloseDate: string | null;
  expectedCloseDate: string | null;
  grossCents: number;
  netCents: number;
  weightedNetCents: number | null;
};
type Context = {
  year: number;
  period: "month" | "quarter" | "year";
  start: string;
  end: string;
  contactId?: string;
  targetCents: number;
  annualEarnedCents: number;
  annualClosings: number;
  incomeBasis: "net" | "gross";
  estimatedPerClosingCents: number | null;
};
const day = (n: number) => new Date(n).toISOString().slice(0, 10);
const add = (a: number, b: number) => {
  const n = a + b;
  if (!Number.isSafeInteger(n))
    throw Error("Growth insight exceeds exact supported range.");
  return n;
};
export function growthJourney(rows: Entry[], c: Context, now = Date.now()) {
  const selected = rows.filter(
      (r) => !c.contactId || r.contactId === c.contactId,
    ),
    today = day(now),
    closed = selected.filter((r) => r.status === "closed" && r.actualCloseDate);
  const periodRows = closed.filter(
    (r) => r.actualCloseDate! >= c.start && r.actualCloseDate! < c.end,
  );
  const start = Date.parse(c.start + "T00:00:00Z"),
    end = Date.parse(c.end + "T00:00:00Z"),
    fraction = Math.max(0, Math.min(1, (now - start) / (end - start))),
    periodTarget = Math.round(
      c.targetCents *
        (c.period === "year" ? 1 : c.period === "quarter" ? 0.25 : 1 / 12),
    );
  // Pace refers to the same relationship scope as selected period totals; annual milestones stay workspace-wide.
  const earned = periodRows.reduce(
      (s, r) => add(s, c.incomeBasis === "gross" ? r.grossCents : r.netCents),
      0,
    ),
    expected = Math.round(periodTarget * fraction);
  const annualFraction =
    c.targetCents > 0 ? c.annualEarnedCents / c.targetCents : null;
  const milestones = [25, 50, 75, 100].map((percent) => ({
    percent,
    achieved: annualFraction !== null && annualFraction * 100 >= percent,
    targetCents: Math.ceil((c.targetCents * percent) / 100),
  }));
  const next = milestones.find((m) => !m.achieved) ?? null;
  const months = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    pendingNetCents: 0,
    potentialNetCents: 0,
    weightedNetCents: 0,
  }));
  for (const r of selected) {
    if (
      !["pending", "potential"].includes(r.status) ||
      !r.expectedCloseDate?.startsWith(c.year + "-")
    )
      continue;
    const m = months[Number(r.expectedCloseDate.slice(5, 7)) - 1];
    if (r.status === "pending")
      m.pendingNetCents = add(m.pendingNetCents, r.netCents);
    else m.potentialNetCents = add(m.potentialNetCents, r.netCents);
    if (r.weightedNetCents !== null)
      m.weightedNetCents = add(m.weightedNetCents, r.weightedNetCents);
  }
  const last90 = day(now + 90 * 86400000),
    upcoming = selected
      .filter(
        (r) =>
          ["pending", "potential"].includes(r.status) &&
          r.expectedCloseDate &&
          r.expectedCloseDate >= today &&
          r.expectedCloseDate <= last90 &&
          r.expectedCloseDate.startsWith(c.year + "-"),
      )
      .sort(
        (a, b) =>
          a.expectedCloseDate!.localeCompare(b.expectedCloseDate!) ||
          a.id.localeCompare(b.id),
      )
      .slice(0, 8)
      .map((r) => ({
        id: r.id,
        reference: r.reference,
        address: r.propertyAddress,
        date: r.expectedCloseDate!,
        status: r.status,
        netCents: r.netCents,
      }));
  const overdue = selected.filter(
    (r) =>
      ["pending", "potential"].includes(r.status) &&
      r.expectedCloseDate &&
      r.expectedCloseDate < today,
  ).length;
  const historical = new Map<
    string,
    { month: string; netCents: number; closings: number }
  >();
  for (const r of closed) {
    const key = r.actualCloseDate!.slice(0, 7),
      m = historical.get(key) ?? { month: key, netCents: 0, closings: 0 };
    m.netCents = add(m.netCents, r.netCents);
    m.closings++;
    historical.set(key, m);
  }
  const best =
    [...historical.values()].sort(
      (a, b) => b.netCents - a.netCents || b.month.localeCompare(a.month),
    )[0] ?? null;
  const previousEnd = new Date(start),
    previousStart = new Date(start);
  previousStart.setUTCMonth(
    previousStart.getUTCMonth() -
      (c.period === "year" ? 12 : c.period === "quarter" ? 3 : 1),
  );
  const prior = closed.filter(
    (r) =>
      r.actualCloseDate! >= day(previousStart.getTime()) &&
      r.actualCloseDate! < day(previousEnd.getTime()),
  );
  const previous = prior.length
    ? {
        netCents: prior.reduce((s, r) => add(s, r.netCents), 0),
        closings: prior.length,
        start: day(previousStart.getTime()),
        end: c.start,
      }
    : null;
  const currentNet = periodRows.reduce((s, r) => add(s, r.netCents), 0);
  const weeklyRows = closed.filter(
    (r) =>
      r.actualCloseDate! >= day(now - 6 * 86400000) &&
      r.actualCloseDate! <= today,
  );
  const weekly =
    c.year === new Date(now).getUTCFullYear()
      ? {
          closings: weeklyRows.length,
          netCents: weeklyRows.reduce((s, r) => add(s, r.netCents), 0),
          start: day(now - 6 * 86400000),
          end: today,
        }
      : null;
  const remaining = Math.max(0, c.targetCents - c.annualEarnedCents),
    observedAverage = c.annualClosings
      ? Math.round(c.annualEarnedCents / c.annualClosings)
      : null,
    perClosing = c.estimatedPerClosingCents ?? observedAverage;
  return {
    milestones,
    nextMilestone:
      c.targetCents > 0 && next
        ? {
            ...next,
            remainingCents: Math.max(0, next.targetCents - c.annualEarnedCents),
          }
        : null,
    remainingIncomeCents: remaining,
    estimatedAdditionalClosings:
      c.targetCents > 0 && perClosing !== null && perClosing > 0
        ? Math.ceil(remaining / perClosing)
        : null,
    closingEstimateSource:
      c.estimatedPerClosingCents !== null
        ? "your saved planning assumptions"
        : observedAverage !== null
          ? "your recorded annual average"
          : null,
    pace: {
      status: c.contactId
        ? "contact_scope"
        : !c.targetCents
          ? "no_goal"
          : now < start
            ? "not_started"
            : earned >= expected
              ? "on_pace"
              : "below_estimated_pace",
      earnedCents: earned,
      estimatedTargetToDateCents: expected,
      periodTargetCents: periodTarget,
    },
    upcoming,
    overdue,
    expectedMonths: months,
    personalBest: best,
    previousPeriod: previous
      ? { ...previous, netChangeCents: currentNet - previous.netCents }
      : null,
    weekly,
  };
}
