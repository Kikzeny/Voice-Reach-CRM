function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function guideSearchTerms(query: string) {
  return normalize(query).split(/[^\p{L}0-9]+/u).filter(Boolean);
}

export function matchesGuide(terms: string[], title: string, keywords: string) {
  const index = normalize(title + " " + keywords);
  return terms.length > 0 && terms.every(term => index.includes(term));
}
