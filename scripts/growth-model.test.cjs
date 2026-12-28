const assert = require("node:assert/strict");
const { fixture } = require("./campaign-audit/harness.cjs");
const f = fixture();
const m = f.load("lib/growth/model");
const base = {
  reference: "Synthetic 123 Ocean buyer 2026",
  contactId: f.id(1),
  taskTransactionId: null,
  propertyAddress: "123 Example Ocean Way",
  transactionType: "buyer",
  currency: "USD",
  status: "potential",
  salePriceCents: 40000000,
  commissionMethod: "percent",
  commissionRateBps: 250,
  flatCommissionCents: null,
  brokerageShareBps: 2000,
  referralFeeCents: 50000,
  transactionFeeCents: 50000,
  additionalDeductionsCents: 0,
  deductionNotes: "",
  grossOverrideCents: null,
  netOverrideCents: null,
  adjustmentReason: "",
  expectedCloseDate: "2026-03-15",
  actualCloseDate: null,
  actualConfirmed: false,
  paymentStatus: "unpaid",
  receivedCents: 0,
  receivedDate: null,
  probabilityBps: null,
};
let checks = 0;
const ok = (x) => {
  assert(x);
  checks++;
};
const bad = (x) => {
  assert.throws(() => m.RevenueSchema.parse({ ...base, ...x }));
  checks++;
};
const calc = m.calculateCommission(base);
ok(calc.grossCents === 1000000);
ok(calc.netCents === 700000);
ok(calc.brokerageCents === 200000);
ok(m.percentageCents(101, 5000) === 51);
ok(m.percentageCents(1, 5000) === 1);
ok(
  m.calculateCommission({
    ...base,
    commissionMethod: "flat",
    salePriceCents: null,
    flatCommissionCents: 1200000,
  }).grossCents === 1200000,
);
bad({ commissionRateBps: null });
bad({ brokerageShareBps: 10001 });
bad({ commissionRateBps: -1 });
bad({ grossOverrideCents: 100, adjustmentReason: "" });
bad({
  netOverrideCents: 2000000,
  adjustmentReason: "Synthetic adjustment reason",
});
bad({ receivedCents: 1 });
bad({ status: "closed" });
bad({ expectedCloseDate: "2026-02-30" });
bad({ status: "closed", actualCloseDate: "2099-01-01", actualConfirmed: true });
bad({ taskTransactionId: f.id(9), contactId: null });
bad({ additionalDeductionsCents: 99999999 });
const closed = {
  ...base,
  status: "closed",
  actualCloseDate: "2026-03-01",
  actualConfirmed: true,
  paymentStatus: "partial",
  receivedCents: 100000,
  receivedDate: "2026-03-02",
};
const row = (n, p) => ({
  id: f.id(n),
  owner_id: f.owner,
  version: 1,
  payload: p,
  created_at: "2026-01-01",
  updated_at: "2026-01-01",
});
const rows = [
  row(10, closed),
  row(11, {
    ...base,
    reference: "Pending",
    status: "pending",
    probabilityBps: 8000,
  }),
  row(12, { ...base, reference: "Potential", probabilityBps: 5000 }),
  row(13, { ...base, reference: "No probability" }),
  row(14, {
    ...base,
    reference: "Canceled",
    status: "canceled",
    probabilityBps: 10000,
  }),
  row(15, { ...base, reference: "No date", expectedCloseDate: null }),
];
const goal = row(50, {
  year: 2026,
  currency: "USD",
  incomeTargetCents: 1400000,
  incomeBasis: "net",
  closingTarget: 2,
});
const filter = m.ReportQuery.parse({ year: 2026, period: "year" });
const r = m.growthReport(rows, goal, filter);
ok(r.totals.netEarnedCents === 700000);
ok(r.totals.grossEarnedCents === 1000000);
ok(r.totals.receivedCents === 100000);
ok(r.totals.earnedAwaitingPaymentCents === 600000);
ok(r.totals.pendingNetCents === 700000);
ok(r.totals.potentialNetCents === 1400000);
ok(r.totals.projectedNetCents === 910000);
ok(r.totals.unweightedEstimates === 1);
ok(r.totals.missingDates === 1);
ok(r.totals.completedClosings === 1);
ok(r.annual.progress === 50);
ok(r.months[2].netCents === 700000);
ok(r.months[0].netCents === 0);
const quarter = m.growthReport(
  rows,
  goal,
  m.ReportQuery.parse({ year: 2026, period: "quarter", quarter: 2 }),
);
ok(quarter.totals.netEarnedCents === 0);
ok(quarter.annual.netCents === 700000);
ok(quarter.records.length === 1);
const month = m.growthReport(
  rows,
  goal,
  m.ReportQuery.parse({ year: 2026, period: "month", month: 3 }),
);
ok(month.totals.netEarnedCents === 700000);
const otherContact = row(20, {
  ...closed,
  contactId: f.id(2),
  reference: "Other contact",
});
const scoped = m.growthReport([...rows, otherContact], goal, {
  ...filter,
  contactId: f.id(1),
});
ok(scoped.totals.netEarnedCents === 700000);
ok(scoped.annual.netCents === 1400000);
ok(scoped.months[2].closings === 2);
const plan = m.closingsRequired(2100000, 700000, {
  salePriceCents: 40000000,
  rateBps: 250,
  brokerageShareBps: 2000,
  feesCents: 100000,
});
ok(plan.closings === 2);
ok(plan.netPerClosingCents === 700000);
ok(
  m.closingsRequired(100, 0, {
    salePriceCents: 0,
    rateBps: 0,
    brokerageShareBps: 0,
    feesCents: 0,
  }).closings === null,
);
const csv = m.revenueCsv([row(21, { ...base, reference: "=SUM(A1:A2)" })]);
ok(csv.includes("'=SUM(A1:A2)"));
ok(csv.includes("Gross USD"));
ok(m.growthReport([], null, filter).annual.progress === null);
// Ledger filters and exports share exactly the same read-only selection rules.
const filteredReport = m.growthReport(
  rows,
  goal,
  m.ReportQuery.parse({ year: 2026, status: "pending", search: "pending" }),
);
ok(
  filteredReport.recordCount === 1 &&
    filteredReport.records[0].payload.status === "pending",
);
ok(
  JSON.stringify(filteredReport.totals) ===
    JSON.stringify(m.growthReport(rows, goal, filter).totals),
);
ok(
  filteredReport.annual.netCents ===
    m.growthReport(rows, goal, filter).annual.netCents,
);
const dated = m.growthReport(
  rows,
  goal,
  m.ReportQuery.parse({
    year: 2026,
    ledgerFrom: "2026-03-02",
    ledgerTo: "2026-03-31",
    sort: "closing-asc",
  }),
);
ok(
  dated.records.every(
    (r) => r.payload.expectedCloseDate && r.payload.status !== "closed",
  ),
);
ok(!dated.records.some((r) => r.payload.reference === "No date"));
ok(
  m.filterGrowthLedger(
    rows,
    m.ReportQuery.parse({ year: 2026, status: "pending" }),
    { start: "2026-01-01", end: "2027-01-01" },
  ).length === filteredReport.recordCount,
);
ok(
  m.ReportQuery.safeParse({ ledgerFrom: "2026-12-01", ledgerTo: "2026-01-01" })
    .success === false,
);
ok(m.ReportQuery.safeParse({ ledgerFrom: "2026-02-30" }).success === false);
ok(m.ReportQuery.safeParse({ ownerId: "other" }).success === false);
ok(
  m.growthReport(
    rows,
    goal,
    m.ReportQuery.parse({ year: 2026, search: "NO PROBABILITY" }),
  ).recordCount === 1,
);
ok(
  m.growthReport(
    rows,
    goal,
    m.ReportQuery.parse({ year: 2026, transactionType: "seller" }),
  ).recordCount === 0,
);
const varied = [
  row(60, { ...base, reference: "Small synthetic", salePriceCents: 20000000 }),
  row(61, { ...base, reference: "Large synthetic", salePriceCents: 80000000 }),
];
const sorted = m.growthReport(
  varied,
  goal,
  m.ReportQuery.parse({ year: 2026, sort: "net-desc" }),
);
ok(sorted.records[0].payload.reference === "Large synthetic");
const beforeFinancialInputs = JSON.stringify(varied);
m.filterGrowthLedger(
  varied,
  m.ReportQuery.parse({ year: 2026, sort: "net-asc" }),
  { start: "2026-01-01", end: "2027-01-01" },
);
ok(JSON.stringify(varied) === beforeFinancialInputs);
console.log(
  JSON.stringify({
    result: "PASS",
    checks,
    scope:
      "Actual integer-cent financial model. No provider, billing or database calls.",
  }),
);
module.exports = { base, closed };
