/** Curated labels for actual existing editions, not claims of live market news. */
export function newsletterTopic(id: string): string {
  const week = Number(id.replace("weekly-", ""));
  if ([43,44,51].includes(week)) return "Market literacy";
  if ([27,28,29,30,31,42,45,47,48,49,50,52].includes(week)) return "Past client engagement";
  if ([26,32,33,34,35,36,37,38,39,40,41].includes(week)) return "Homeownership & lifestyle";
  return "Buyer & seller education";
}
