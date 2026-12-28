"use client";

import { useState } from "react";
import Link from "next/link";
import { guideSearchTerms, matchesGuide } from "@/lib/seo/resource-search";

type Entry = { path: string; title: string; keywords: string };

export function ResourceSearch({ entries }: { entries: Entry[] }) {
  const [query, setQuery] = useState("");
  const words = guideSearchTerms(query);
  const matches = words.length
    ? entries.filter(({ title, keywords }) => matchesGuide(words, title, keywords))
    : [];
  return <div role="search" className="mx-auto mt-6 max-w-[36rem] text-left">
    <label className="block text-sm font-semibold text-ink" htmlFor="guide-search">Search guides and product features</label>
    <input id="guide-search" type="search" placeholder="Try showing, AI assistant or español" value={query}
      onChange={e=>setQuery(e.target.value)} className="mt-2 w-full rounded-xl border border-taupe bg-white px-4 py-3 text-base text-ink" />
    <p role="status" className="mt-2 text-sm text-slate-text">{words.length ? matches.length ? `${matches.length} result${matches.length === 1 ? "" : "s"}` : "No matches. Try fewer words or browse the guides below." : ""}</p>
    {matches.length > 0 && <ul className="mt-2 divide-y divide-taupe/25 rounded-xl bg-ivory">{matches.map(item=><li key={item.path}><Link prefetch={false} className="block px-4 py-3 font-medium text-ink hover:underline" href={item.path}>{item.title}</Link></li>)}</ul>}
  </div>;
}
