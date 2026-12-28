/** Round once, half up, using integer cents and basis points. No standard commission rate is assumed. */
export function percentageCents(amount: number, rate: number) {
  return Number((BigInt(amount) * BigInt(rate) + 5000n) / 10000n);
}

export function closingsRequired(
  targetCents: number,
  earnedCents: number,
  assumptions: {
    salePriceCents: number;
    rateBps: number;
    brokerageShareBps: number;
    feesCents: number;
  },
) {
  for (const n of [
    targetCents,
    earnedCents,
    assumptions.salePriceCents,
    assumptions.rateBps,
    assumptions.brokerageShareBps,
    assumptions.feesCents,
  ])
    if (!Number.isSafeInteger(n) || n < 0)
      throw Error("Enter valid planning assumptions.");
  if (assumptions.rateBps > 10000 || assumptions.brokerageShareBps > 10000)
    throw Error("Percentages cannot exceed 100%.");
  const gross = percentageCents(
      assumptions.salePriceCents,
      assumptions.rateBps,
    ),
    net =
      gross -
      percentageCents(gross, assumptions.brokerageShareBps) -
      assumptions.feesCents;
  return {
    grossPerClosingCents: gross,
    netPerClosingCents: net,
    closings:
      net > 0 ? Math.ceil(Math.max(0, targetCents - earnedCents) / net) : null,
  };
}
