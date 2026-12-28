"use client";

import { safeFetch } from "@/lib/api-response";
import type { DotloopTransactions as Transactions } from "@/lib/integrations/dotloop-transactions";
import { useState } from "react";

export function DotloopTransactions() {
  const [result, setResult] = useState<Transactions>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function load(profileId?: number | null, page = 1) {
    setLoading(true);
    setError("");
    const query = new URLSearchParams({ page: String(page) });
    if (profileId != null) query.set("profile", String(profileId));
    const response = await safeFetch<Transactions>(
      `/api/integrations/dotloop/transactions?${query}`,
      { method: "POST" },
    );
    if (response.success) setResult(response.data);
    else {
      setResult(undefined);
      setError(response.error);
    }
    setLoading(false);
  }

  const buttonClass =
    "rounded-full border border-outline-variant/30 px-4 py-2 text-sm text-ink hover:bg-ivory disabled:opacity-50";

  return (
    <section
      aria-labelledby="dotloop-transactions-title"
      aria-busy={loading}
      className="space-y-4 rounded-xl border border-outline-variant/15 bg-champagne/30 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="dotloop-transactions-title" className="font-medium text-ink">
          Dotloop transactions
        </h3>
        <button
          type="button"
          className={buttonClass}
          disabled={loading}
          onClick={() => void load(result?.profileId, result?.page)}
        >
          {loading
            ? "Loading…"
            : result
              ? "Refresh transactions"
              : "View transactions"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-ink">
          {error}
        </p>
      )}
      {result && (
        <>
          {result.profiles.length > 0 && (
            <label className="flex flex-wrap items-center gap-2 text-sm text-ink">
              Dotloop profile
              <select
                value={result.profileId ?? ""}
                disabled={loading}
                className="max-w-full rounded-lg border border-outline-variant/30 bg-ivory px-3 py-2"
                onChange={(event) => void load(Number(event.target.value))}
              >
                {result.profiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {result.loops.length > 0 ? (
            <ul className="divide-y divide-outline-variant/20">
              {result.loops.map((loop) => (
                <li
                  key={loop.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2 text-sm text-ink"
                >
                  {loop.href ? (
                    <a
                      href={loop.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-w-0 break-words underline underline-offset-2"
                    >
                      {loop.name}
                    </a>
                  ) : (
                    <span className="min-w-0 break-words">{loop.name}</span>
                  )}
                  {loop.status && (
                    <span className="capitalize text-taupe">
                      {loop.status.toLowerCase().replaceAll("_", " ")}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-taupe">
              {result.profileId === null
                ? "No profiles are available in this Dotloop account."
                : "No transactions on this page."}
            </p>
          )}
          {(result.page > 1 || result.hasNext) && (
            <div className="flex flex-wrap items-center gap-3 text-sm text-ink">
              <button
                type="button"
                className={buttonClass}
                disabled={loading || result.page === 1}
                onClick={() => void load(result.profileId, result.page - 1)}
              >
                Previous
              </button>
              <span aria-live="polite">Page {result.page}</span>
              <button
                type="button"
                className={buttonClass}
                disabled={loading || !result.hasNext}
                onClick={() => void load(result.profileId, result.page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
