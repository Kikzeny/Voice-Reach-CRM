"use client";
import { useState, useEffect, useRef } from "react";
import {
  useFinancialMoney,
  useFinancialPrivacy,
} from "@/lib/hooks/use-financial-privacy";
type Series = {
  label: string;
  values: number[];
  color: string;
  pattern?: boolean;
};
/** Read-only visualization. Calculations, period membership and currency remain authoritative upstream. */
export function PerformanceChart({
  title,
  description,
  months,
  series,
  target,
  targetLabel,
  emptyMessage,
}: {
  title: string;
  description: string;
  months: number[];
  series: Series[];
  target?: number;
  targetLabel?: string;
  emptyMessage: string;
}) {
  const money = useFinancialMoney(),
    [hidden] = useFinancialPrivacy(),
    [selected, S] = useState<number | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const monthKey = months.join(",");
  useEffect(() => S(null), [monthKey]);
  const monthCount = months.length;
  const lastNonzero = months.reduce(
    (found, _, i) => (series.some((s) => (s.values[i] ?? 0) > 0) ? i : found),
    -1,
  );
  useEffect(() => {
    const element = scroll.current;
    if (!element) return;
    let lastWidth = -1;
    const adjust = () => {
      if (window.innerWidth >= 640 || element.clientWidth === lastWidth) return;
      lastWidth = element.clientWidth;
      if (lastNonzero >= 0)
        element.scrollLeft = Math.max(
          0,
          (element.scrollWidth * (lastNonzero + 1)) / monthCount -
            element.clientWidth +
            28,
        );
    };
    const observer = new ResizeObserver(adjust);
    observer.observe(element);
    adjust();
    return () => observer.disconnect();
  }, [monthCount, lastNonzero]);
  const max =
    Math.max(100, ...series.flatMap((s) => s.values), target ?? 0) * 1.1;
  const empty = series.every((s) => s.values.every((v) => v === 0));
  const details = (index: number) =>
    series.map((s) => `${s.label}: ${money(s.values[index] ?? 0)}`).join(" · ");
  const month = (n: number) =>
    new Date(2026, n - 1, 1).toLocaleString("en-US", { month: "short" });
  return (
    <section
      className="growth-chart-card"
      data-empty={empty ? "true" : undefined}
    >
      <header>
        <h2>{title}</h2>
        <p>{description}</p>
      </header>
      <div className="growth-chart-legend">
        {series.map((s) => (
          <span key={s.label}>
            <i
              style={{
                background: s.color,
                backgroundImage: s.pattern
                  ? "repeating-linear-gradient(135deg,transparent 0 3px,#ffffff80 3px 5px)"
                  : undefined,
              }}
            />
            {s.label}
          </span>
        ))}
        {target !== undefined && (
          <span>
            <i className="growth-target-swatch" />
            {targetLabel ?? "Monthly goal guide"}
          </span>
        )}
      </div>
      {empty && <p className="growth-chart-empty">{emptyMessage}</p>}
      <div className="growth-chart-scroll" ref={scroll}>
        <div className="growth-chart-frame">
          <div
            className="growth-chart-axis"
            aria-label="Commission dollar values"
          >
            {[1, 0.75, 0.5, 0.25, 0].map((f) => (
              <span key={f}>
                {hidden
                  ? "—"
                  : new Intl.NumberFormat("en-US", {
                      style: "currency",
                      currency: "USD",
                      notation: "compact",
                      maximumFractionDigits: 1,
                    }).format(Math.round(max * f) / 100)}
              </span>
            ))}
          </div>
          <div className="growth-chart-plot">
            <div className="growth-chart-grid" aria-hidden="true">
              {[0, 25, 50, 75, 100].map((v) => (
                <i key={v} style={{ bottom: `${v}%` }} />
              ))}
            </div>
            {target !== undefined && (
              <div
                className="growth-chart-target"
                style={{ bottom: `${(target / max) * 100}%` }}
                title={`${targetLabel ?? "Monthly target"}: ${money(target)}`}
              />
            )}
            <div
              className="growth-chart-months"
              style={{
                gridTemplateColumns: `repeat(${Math.max(months.length, 1)},minmax(0,1fr))`,
              }}
            >
              {months.map((n, index) => (
                <button
                  key={n}
                  type="button"
                  className="growth-chart-month"
                  aria-label={`${month(n)}. ${details(index)}`}
                  aria-pressed={selected === index}
                  title={`${month(n)} · ${details(index)}`}
                  onClick={() => S(selected === index ? null : index)}
                >
                  <div className="growth-chart-bars">
                    {series.map((s) => (
                      <span
                        key={s.label}
                        style={{
                          height: `${((s.values[index] ?? 0) / max) * 100}%`,
                          background: s.color,
                          backgroundImage: s.pattern
                            ? "repeating-linear-gradient(135deg,transparent 0 3px,#ffffff80 3px 5px)"
                            : undefined,
                        }}
                      />
                    ))}
                  </div>
                  <span className="growth-chart-month-label">{month(n)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      {months.length > 6 && (
        <p className="growth-chart-scroll-hint">
          Swipe across the months. Tap a month for exact amounts.
        </p>
      )}
      {selected !== null && selected < months.length && (
        <p className="growth-chart-detail" role="status">
          <strong>{month(months[selected])}</strong> · {details(selected)}
        </p>
      )}
      <details className="growth-chart-exact">
        <summary>View exact monthly amounts</summary>
        <div className="growth-table-scroll">
          <table>
            <thead>
              <tr>
                <th>Month</th>
                {series.map((s) => (
                  <th key={s.label}>{s.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {months.map((n, i) => (
                <tr key={n}>
                  <td>{month(n)}</td>
                  {series.map((s) => (
                    <td key={s.label}>{money(s.values[i] ?? 0)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
