import { closingsRequired, percentageCents } from "./commission";
export { closingsRequired, percentageCents };
import { z } from "zod";
import { growthJourney } from "./journey";
const cents = z.number().int().min(0).max(1_000_000_000_000);
const bps = z.number().int().min(0).max(10000);
export const DateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(s + "T12:00:00Z");
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, "Choose a valid date");
export const GoalSchema = z
  .object({
    year: z.number().int().min(2020).max(2100),
    currency: z.literal("USD"),
    incomeTargetCents: cents,
    incomeBasis: z.enum(["gross", "net"]),
    closingTarget: z.number().int().min(0).max(100000),
    salesVolumeTargetCents: cents.nullable().optional(),
    planning: z
      .object({
        averageValueCents: cents.nullable().default(null),
        rateBps: bps.nullable().default(null),
        brokerageShareBps: bps.nullable().default(null),
        expensesCents: cents.nullable().default(null),
        preferredPeriod: z.enum(["month", "quarter", "year"]).default("year"),
      })
      .strict()
      .optional(),
  })
  .strict();
export const RevenueSchema = z
  .object({
    reference: z.string().trim().min(3).max(120),
    contactId: z.string().uuid().nullable(),
    taskTransactionId: z.string().uuid().nullable(),
    propertyAddress: z.string().trim().min(1).max(300),
    transactionType: z.enum([
      "buyer",
      "seller",
      "rental",
      "commercial-sale",
      "commercial-lease",
      "other",
    ]),
    currency: z.literal("USD"),
    status: z.enum(["potential", "pending", "closed", "canceled"]),
    salePriceCents: cents.nullable(),
    commissionMethod: z.enum(["percent", "flat"]),
    commissionRateBps: bps.nullable(),
    flatCommissionCents: cents.nullable(),
    brokerageShareBps: bps,
    referralFeeCents: cents,
    transactionFeeCents: cents,
    additionalDeductionsCents: cents,
    deductionNotes: z.string().trim().max(1000),
    grossOverrideCents: cents.nullable(),
    netOverrideCents: cents.nullable(),
    adjustmentReason: z.string().trim().max(1000),
    expectedCloseDate: DateOnly.nullable(),
    actualCloseDate: DateOnly.nullable(),
    actualConfirmed: z.boolean(),
    paymentStatus: z.enum(["unpaid", "partial", "paid"]),
    receivedCents: cents,
    receivedDate: DateOnly.nullable(),
    probabilityBps: bps.nullable(),
  })
  .strict()
  .superRefine((r, c) => {
    const bad = (path: string, message: string) =>
      c.addIssue({ code: "custom", path: [path], message });
    if (
      r.commissionMethod === "percent" &&
      (r.salePriceCents === null || r.commissionRateBps === null)
    )
      bad(
        "commissionRateBps",
        "Enter your transaction value and negotiated commission rate.",
      );
    if (r.commissionMethod === "flat" && r.flatCommissionCents === null)
      bad("flatCommissionCents", "Enter the agreed flat commission.");
    if (
      (r.grossOverrideCents !== null || r.netOverrideCents !== null) &&
      r.adjustmentReason.length < 10
    )
      bad(
        "adjustmentReason",
        "Explain the manual adjustment (at least 10 characters).",
      );
    if (r.status === "closed" && (!r.actualCloseDate || !r.actualConfirmed))
      bad(
        "actualConfirmed",
        "Confirm the actual closing date and commission before recording earned income.",
      );
    if (
      r.status !== "closed" &&
      (r.paymentStatus !== "unpaid" ||
        r.receivedCents !== 0 ||
        r.actualConfirmed ||
        r.actualCloseDate)
    )
      bad(
        "status",
        "Only confirmed closed transactions can have an actual closing or received commission.",
      );
    if (
      r.actualCloseDate &&
      r.actualCloseDate > new Date().toISOString().slice(0, 10)
    )
      bad("actualCloseDate", "An actual closing cannot be in the future.");
    if (r.receivedCents > 0 && !r.receivedDate)
      bad("receivedDate", "Record when payment was received.");
    if (r.paymentStatus === "unpaid" && r.receivedCents !== 0)
      bad(
        "receivedCents",
        "Unpaid transactions cannot contain received income.",
      );
    if (r.taskTransactionId && !r.contactId)
      bad(
        "contactId",
        "Choose the contact associated with the linked Tasks transaction.",
      );
    if (
      r.receivedDate &&
      r.receivedDate > new Date().toISOString().slice(0, 10)
    )
      bad("receivedDate", "A received payment date cannot be in the future.");
    const amount = calculateCommissionUnchecked(r);
    if (amount.netCents < 0)
      bad(
        "additionalDeductionsCents",
        "Deductions exceed the commission payout. Review the amounts or document a manual adjustment.",
      );
    if (amount.netCents > amount.grossCents)
      bad(
        "netOverrideCents",
        "Net commission cannot exceed gross commission. Review both actual amounts.",
      );
    if (r.receivedCents > Math.max(0, amount.netCents))
      bad(
        "receivedCents",
        "Received income cannot exceed the recorded net commission.",
      );
    if (r.paymentStatus === "paid" && r.receivedCents !== amount.netCents)
      bad(
        "receivedCents",
        "A paid transaction must record the full net amount received.",
      );
    if (
      r.paymentStatus === "partial" &&
      (r.receivedCents <= 0 || r.receivedCents >= amount.netCents)
    )
      bad(
        "receivedCents",
        "Partial payment must be positive and less than the net commission.",
      );
  });
export type RevenueInput = z.infer<typeof RevenueSchema>;
export type GoalInput = z.infer<typeof GoalSchema>;
export type GrowthRecord<T> = {
  id: string;
  owner_id: string;
  version: number;
  payload: T;
  created_at: string;
  updated_at: string;
};
function calculateCommissionUnchecked(r: RevenueInput) {
  const calculatedGrossCents =
    r.commissionMethod === "percent"
      ? percentageCents(r.salePriceCents ?? 0, r.commissionRateBps ?? 0)
      : (r.flatCommissionCents ?? 0);
  const grossCents = r.grossOverrideCents ?? calculatedGrossCents,
    brokerageCents = percentageCents(grossCents, r.brokerageShareBps);
  const calculatedNetCents =
    grossCents -
    brokerageCents -
    r.referralFeeCents -
    r.transactionFeeCents -
    r.additionalDeductionsCents;
  return {
    calculatedGrossCents,
    grossCents,
    brokerageCents,
    calculatedNetCents,
    netCents: r.netOverrideCents ?? calculatedNetCents,
  };
}
export function calculateCommission(input: RevenueInput) {
  return calculateCommissionUnchecked(RevenueSchema.parse(input));
}
export const ReportQuery = z
  .object({
    year: z.coerce
      .number()
      .int()
      .min(2020)
      .max(2100)
      .default(new Date().getFullYear()),
    period: z.enum(["month", "quarter", "year"]).default("year"),
    month: z.coerce
      .number()
      .int()
      .min(1)
      .max(12)
      .default(new Date().getMonth() + 1),
    quarter: z.coerce
      .number()
      .int()
      .min(1)
      .max(4)
      .default(Math.floor(new Date().getMonth() / 3) + 1),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    contactId: z.string().uuid().optional(),
    search: z.string().trim().max(200).optional(),
    status: z.enum(["potential", "pending", "closed", "canceled"]).optional(),
    transactionType: RevenueSchema.shape.transactionType.optional(),
    sort: z
      .enum(["recent", "closing-asc", "closing-desc", "net-desc", "net-asc"])
      .optional(),
    ledgerFrom: DateOnly.optional(),
    ledgerTo: DateOnly.optional(),
  })
  .strict()
  .refine(
    (f) => !f.ledgerFrom || !f.ledgerTo || f.ledgerFrom <= f.ledgerTo,
    "Choose an end date on or after the start date.",
  );
export type ReportFilter = z.infer<typeof ReportQuery>;
/** Apply ledger-only filters to already-authorized records. Summary calculations are unchanged. */
export function filterGrowthLedger(
  rows: GrowthRecord<RevenueInput>[],
  f: ReportFilter,
  period: { start: string; end: string },
) {
  const term = (f.search ?? "").toLocaleLowerCase();
  const date = (r: GrowthRecord<RevenueInput>) =>
    r.payload.status === "closed"
      ? r.payload.actualCloseDate
      : r.payload.expectedCloseDate;
  const filtered = rows.filter((row) => {
    const p = row.payload,
      d = date(row);
    return (
      (!f.contactId || p.contactId === f.contactId) &&
      (!d || (d >= period.start && d < period.end)) &&
      (!f.status || p.status === f.status) &&
      (!f.transactionType || p.transactionType === f.transactionType) &&
      (!term ||
        `${p.reference} ${p.propertyAddress}`
          .toLocaleLowerCase()
          .includes(term)) &&
      (!f.ledgerFrom || (!!d && d >= f.ledgerFrom)) &&
      (!f.ledgerTo || (!!d && d <= f.ledgerTo))
    );
  });
  if (f.sort && f.sort !== "recent") {
    const net = f.sort.startsWith("net-")
      ? new Map(
          filtered.map((r) => [r.id, calculateCommission(r.payload).netCents]),
        )
      : null;
    filtered.sort((a, b) => {
      const da = date(a),
        db = date(b);
      if (!net && (!da || !db))
        return da ? -1 : db ? 1 : a.id.localeCompare(b.id);
      const difference = net
        ? net.get(a.id)! - net.get(b.id)!
        : da!.localeCompare(db!);
      return (
        difference * (f.sort!.endsWith("desc") ? -1 : 1) ||
        a.id.localeCompare(b.id)
      );
    });
  }
  return filtered;
}

const money = (n: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n / 100);
export function reportPeriod(f: ReportFilter) {
  const start =
    f.period === "year"
      ? 1
      : f.period === "quarter"
        ? (f.quarter - 1) * 3 + 1
        : f.month;
  const end =
    f.period === "year" ? 12 : f.period === "quarter" ? start + 2 : start;
  return {
    start: `${f.year}-${String(start).padStart(2, "0")}-01`,
    end: `${end === 12 ? f.year + 1 : f.year}-${String(end === 12 ? 1 : end + 1).padStart(2, "0")}-01`,
  };
}
export function growthReport(
  rows: GrowthRecord<RevenueInput>[],
  goal: GrowthRecord<GoalInput> | null,
  f: ReportFilter,
) {
  const { start, end } = reportPeriod(f),
    within = (d: string | null) => !!d && d >= start && d < end;
  const totals = {
    grossEarnedCents: 0,
    netEarnedCents: 0,
    receivedCents: 0,
    earnedAwaitingPaymentCents: 0,
    pendingNetCents: 0,
    potentialNetCents: 0,
    projectedNetCents: 0,
    completedClosings: 0,
    salesVolumeCents: 0,
    missingDates: 0,
    unweightedEstimates: 0,
    unvaluedSales: 0,
  };
  const months = Array.from({ length: 12 }, (_, month) => ({
    month: month + 1,
    grossCents: 0,
    netCents: 0,
    closings: 0,
  }));
  let annualGrossCents = 0,
    annualNetCents = 0,
    annualClosings = 0,
    annualSalesVolumeCents = 0,
    annualUnvaluedSales = 0;
  for (const row of rows) {
    const r = RevenueSchema.parse(row.payload),
      c = calculateCommissionUnchecked(r);
    if (r.status === "closed" && r.actualConfirmed && r.actualCloseDate) {
      if (r.actualCloseDate.startsWith(f.year + "-")) {
        annualGrossCents += c.grossCents;
        annualNetCents += c.netCents;
        annualClosings++;
        if (
          ["buyer", "seller", "commercial-sale"].includes(r.transactionType)
        ) {
          annualSalesVolumeCents += r.salePriceCents ?? 0;
          if (r.salePriceCents === null) annualUnvaluedSales++;
        }
        const m = months[Number(r.actualCloseDate.slice(5, 7)) - 1];
        m.grossCents += c.grossCents;
        m.netCents += c.netCents;
        m.closings++;
      }
      if (f.contactId && r.contactId !== f.contactId) continue;
      if (within(r.actualCloseDate)) {
        totals.grossEarnedCents += c.grossCents;
        totals.netEarnedCents += c.netCents;
        totals.completedClosings++;
        totals.earnedAwaitingPaymentCents += c.netCents - r.receivedCents;
        if (
          ["buyer", "seller", "commercial-sale"].includes(r.transactionType)
        ) {
          totals.salesVolumeCents += r.salePriceCents ?? 0;
          if (r.salePriceCents === null) totals.unvaluedSales++;
        }
      }
      if (within(r.actualCloseDate)) totals.receivedCents += r.receivedCents;
    } else if (r.status !== "canceled") {
      if (f.contactId && r.contactId !== f.contactId) continue;
      if (!r.expectedCloseDate) totals.missingDates++;
      if (within(r.expectedCloseDate)) {
        if (r.status === "pending") totals.pendingNetCents += c.netCents;
        else totals.potentialNetCents += c.netCents;
        if (r.probabilityBps === null) totals.unweightedEstimates++;
        else
          totals.projectedNetCents += percentageCents(
            c.netCents,
            r.probabilityBps,
          );
      }
    }
  }
  if (
    ![
      ...Object.values(totals),
      annualGrossCents,
      annualNetCents,
      annualClosings,
      annualSalesVolumeCents,
      annualUnvaluedSales,
      ...months.flatMap((m) => [m.grossCents, m.netCents, m.closings]),
    ].every(Number.isSafeInteger)
  )
    throw Error("Financial totals exceed the supported exact range.");
  const annualEarnedCents =
      goal?.payload.incomeBasis === "gross" ? annualGrossCents : annualNetCents,
    target = goal?.payload.incomeTargetCents ?? 0;
  const filtered = filterGrowthLedger(rows, f, { start, end });
  const journey = growthJourney(
    rows.map((row) => {
      const c = calculateCommissionUnchecked(row.payload);
      return {
        ...row.payload,
        id: row.id,
        grossCents: c.grossCents,
        netCents: c.netCents,
        weightedNetCents:
          row.payload.probabilityBps === null
            ? null
            : percentageCents(c.netCents, row.payload.probabilityBps),
      };
    }),
    {
      year: f.year,
      period: f.period,
      start,
      end,
      contactId: f.contactId,
      targetCents: target,
      annualEarnedCents,
      annualClosings,
      incomeBasis: goal?.payload.incomeBasis ?? "net",
      estimatedPerClosingCents: goal
        ? (goalPlanning(goal.payload)?.basisPerClosingCents ?? null)
        : null,
    },
  );
  const pages = Math.max(1, Math.ceil(filtered.length / 20)),
    page = Math.min(f.page, pages);
  return {
    totals,
    months,
    annual: {
      grossCents: annualGrossCents,
      netCents: annualNetCents,
      closings: annualClosings,
      salesVolumeCents: annualSalesVolumeCents,
      unvaluedSales: annualUnvaluedSales,
      salesVolumeProgress:
        (goal?.payload.salesVolumeTargetCents ?? 0) > 0
          ? Math.min(
              100,
              (annualSalesVolumeCents / goal!.payload.salesVolumeTargetCents!) *
                100,
            )
          : null,
      remainingSalesVolumeCents:
        (goal?.payload.salesVolumeTargetCents ?? 0) > 0
          ? Math.max(
              0,
              goal!.payload.salesVolumeTargetCents! - annualSalesVolumeCents,
            )
          : null,
      progress:
        target > 0 ? Math.min(100, (annualEarnedCents / target) * 100) : null,
      remainingCents: Math.max(0, target - annualEarnedCents),
    },
    records: filtered.slice((page - 1) * 20, page * 20),
    page,
    pages,
    recordCount: filtered.length,
    period: { start, end },
    goal,
    journey,
    timelineRecords: journey.upcoming
      .map((item) => rows.find((row) => row.id === item.id))
      .filter((row): row is GrowthRecord<RevenueInput> => !!row),
    insightFacts: [
      `Annual confirmed net commission: ${money(annualNetCents)} across ${annualClosings} completed transactions. Average confirmed net commission: ${annualClosings ? money(Math.round(annualNetCents / annualClosings)) : "not yet available"}.`,
      `There are ${Math.max(0, Math.ceil((Date.UTC(f.year + 1, 0, 1) - Date.now()) / 86400000))} days remaining in the selected annual goal period (UTC).`,
      `Selected-period under-contract estimates: ${money(totals.pendingNetCents)}; potential estimates: ${money(totals.potentialNetCents)}. Neither is earned income.`,
      `Weighted projection: ${money(totals.projectedNetCents)}, using only probabilities explicitly entered by the subscriber.`,
      totals.missingDates
        ? `${totals.missingDates} open records need expected closing dates before they can enter a period forecast.`
        : "All open records have an expected date.",
    ],
  };
}
export function revenueCsv(rows: GrowthRecord<RevenueInput>[]) {
  const cell = (v: unknown) => {
    let s = String(v ?? "");
    if (/^\s*[=+@\-\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  const dollars = (v: number | null) =>
    v === null ? "" : (v / 100).toFixed(2);
  const header = [
    "Reference",
    "Contact ID",
    "Tasks transaction ID",
    "Property",
    "Type",
    "Status",
    "Income classification",
    "Transaction value USD",
    "Commission method",
    "Commission rate percent",
    "Flat commission USD",
    "Brokerage share percent",
    "Referral fees USD",
    "Transaction fees USD",
    "Additional deductions USD",
    "Deduction notes",
    "Calculated gross USD",
    "Gross USD",
    "Calculated net USD",
    "Net USD",
    "Manual adjustment reason",
    "Expected close",
    "Actual close",
    "Actual amounts confirmed",
    "Payment status",
    "Received USD",
    "Most recent payment date",
    "Projection probability percent",
  ];
  return (
    [
      header,
      ...rows.map((row) => {
        const r = row.payload,
          c = calculateCommission(r);
        return [
          r.reference,
          r.contactId,
          r.taskTransactionId,
          r.propertyAddress,
          r.transactionType,
          r.status,
          r.status === "closed"
            ? "Confirmed earned"
            : r.status === "canceled"
              ? "Canceled"
              : "Estimate — not earned",
          dollars(r.salePriceCents),
          r.commissionMethod,
          dollars(r.commissionRateBps),
          dollars(r.flatCommissionCents),
          dollars(r.brokerageShareBps),
          dollars(r.referralFeeCents),
          dollars(r.transactionFeeCents),
          dollars(r.additionalDeductionsCents),
          r.deductionNotes,
          dollars(c.calculatedGrossCents),
          dollars(c.grossCents),
          dollars(c.calculatedNetCents),
          dollars(c.netCents),
          r.adjustmentReason,
          r.expectedCloseDate,
          r.actualCloseDate,
          r.actualConfirmed ? "Yes" : "No",
          r.paymentStatus,
          dollars(r.receivedCents),
          r.receivedDate,
          dollars(r.probabilityBps),
        ];
      }),
    ]
      .map((row) => row.map(cell).join(","))
      .join("\r\n") + "\r\n"
  );
}

/** Planning only: the same negotiated-percentage and fee calculation engine as commission entry. */
export function goalPlanning(goal: GoalInput) {
  const p = goal.planning;
  if (
    !p ||
    p.averageValueCents === null ||
    p.rateBps === null ||
    p.brokerageShareBps === null ||
    p.expensesCents === null
  )
    return null;
  const plan = closingsRequired(goal.incomeTargetCents, 0, {
    salePriceCents: p.averageValueCents,
    rateBps: p.rateBps,
    brokerageShareBps: p.brokerageShareBps,
    feesCents: p.expensesCents,
  });
  const gross = percentageCents(p.averageValueCents, p.rateBps),
    basisPerClosingCents =
      goal.incomeBasis === "gross" ? gross : plan.netPerClosingCents;
  const closings =
    basisPerClosingCents > 0
      ? Math.ceil(goal.incomeTargetCents / basisPerClosingCents)
      : null;
  return {
    grossPerClosingCents: gross,
    netPerClosingCents: plan.netPerClosingCents,
    basisPerClosingCents,
    annualClosingsRequired: closings,
    annualVolumeClosingsRequired:
      (goal.salesVolumeTargetCents ?? 0) > 0 && p.averageValueCents > 0
        ? Math.ceil(goal.salesVolumeTargetCents! / p.averageValueCents)
        : null,
    averageMonthlyClosings: closings === null ? null : closings / 12,
    averageMonthlyIncomeCents: Math.round(goal.incomeTargetCents / 12),
  };
}
