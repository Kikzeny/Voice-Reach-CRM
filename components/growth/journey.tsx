"use client";
import Image from "next/image";
import { useFinancialMoney } from "@/lib/hooks/use-financial-privacy";
import { PerformanceChart } from "./performance-chart";
import { useEffect, useState } from "react";
import type { growthReport } from "@/lib/growth/model";
type Report = ReturnType<typeof growthReport>;
export function GrowthHero() {
  return (
    <section className="growth-hero">
      <div className="growth-hero-copy">
        <p>Goals & Performance</p>
        <h1>Your Growth Journey</h1>
        <span>Every milestone brings you closer to your vision.</span>
      </div>
      <div className="growth-hero-image">
        <Image
          src="/brand/heroes/notes-botanical-office.png"
          alt=""
          fill
          sizes="(max-width: 640px) 100vw, 60vw"
          quality={80}
          priority
        />
      </div>
    </section>
  );
}
export function GoalInvitation({
  owner,
  year,
  canEdit,
  onBegin,
}: {
  owner: string;
  year: number;
  canEdit: boolean;
  onBegin: () => void;
}) {
  const key = `myari:growth-guide-dismissed:${owner}:${year}`,
    [skipped, S] = useState(false);
  useEffect(() => {
    try {
      S(localStorage.getItem(key) === "true");
    } catch {}
  }, [key]);
  return (
    <section className="rounded-2xl border border-outline-variant/20 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-rose-gold-deep">
            A thoughtful first step
          </p>
          <h2 className="mt-2 font-serif text-2xl">
            {skipped
              ? "Your vision is ready when you are."
              : "What does success look like for you?"}
          </h2>
          <p className="mt-2 max-w-[48rem] text-sm text-taupe">
            Set your income and closing goals. Add your own assumptions to see
            what each next milestone could look like—without assuming a
            commission rate.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            disabled={!canEdit}
            onClick={onBegin}
            className="min-h-11 rounded-full bg-rose-gold-deep px-5 text-sm font-semibold text-white disabled:opacity-50"
          >
            Start my growth plan
          </button>
          {!skipped && (
            <button
              onClick={() => {
                S(true);
                try {
                  localStorage.setItem(key, "true");
                } catch {}
              }}
              className="min-h-11 px-3 text-sm underline"
            >
              Skip for now
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
export function JourneyOverview({
  data,
  onPersonalize,
  canEdit,
}: {
  data: Report;
  onPersonalize: () => void;
  canEdit: boolean;
}) {
  const money = useFinancialMoney();
  const goal = data.goal?.payload,
    j = data.journey,
    target = goal?.incomeTargetCents ?? 0,
    earned =
      goal?.incomeBasis === "gross"
        ? data.annual.grossCents
        : data.annual.netCents,
    percent = data.annual.progress,
    circ = 2 * Math.PI * 48;
  return (
    <section
      aria-label="Annual growth progress"
      className="growth-annual-centerpiece"
    >
      <div className="growth-annual-ring">
        <svg
          viewBox="0 0 120 120"
          className="h-full w-full -rotate-90"
          role="img"
          aria-label={
            percent === null
              ? "Set an annual goal to measure progress"
              : `${percent.toFixed(1)} percent of your annual goal`
          }
        >
          <circle
            cx="60"
            cy="60"
            r="48"
            fill="none"
            stroke="var(--workspace-soft,#F3EBE0)"
            strokeWidth="7"
          />
          <circle
            cx="60"
            cy="60"
            r="48"
            fill="none"
            stroke="var(--workspace-chart,#9A7B4F)"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={circ * (1 - (percent ?? 0) / 100)}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <strong className="font-serif text-3xl">
            {percent === null ? "Your goal" : `${percent.toFixed(0)}%`}
          </strong>
          <span className="mt-1 text-sm text-taupe">
            {percent === null ? "Start with a goal" : "Annual goal progress"}
          </span>
        </div>
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-taupe">
              Actual {goal?.incomeBasis ?? "net"} commission earned
            </p>
            <h2 className="growth-annual-earned">
              {money(earned)}{" "}
              <span className="text-lg text-taupe">
                {target > 0 ? `of ${money(target)}` : "· set your annual goal"}
              </span>
            </h2>
          </div>
          <button
            disabled={!canEdit}
            onClick={onPersonalize}
            className="min-h-10 text-sm text-rose-gold-deep underline disabled:opacity-50"
          >
            Revisit my plan
          </button>
        </div>
        <div className="growth-annual-metrics mt-5 grid grid-cols-2 gap-4 xl:grid-cols-4">
          {[
            [
              "Income still to go",
              target > 0 ? money(j.remainingIncomeCents) : "Set your goal",
            ],
            [
              "Additional closings",
              j.estimatedAdditionalClosings === null
                ? "Add assumptions"
                : `≈ ${j.estimatedAdditionalClosings}`,
            ],
            [
              "Completed closings",
              `${data.annual.closings}${goal ? ` / ${goal.closingTarget}` : ""}`,
            ],
            ["Annual sales volume", money(data.annual.salesVolumeCents)],
          ].map(([title, value]) => (
            <div key={title} data-growth-metric={title}>
              <p className="text-sm text-taupe">{title}</p>
              <p className="mt-1 break-words font-serif text-xl">{value}</p>
            </div>
          ))}
        </div>
        {(goal?.salesVolumeTargetCents ?? 0) > 0 && (
          <div className="mt-4 text-sm">
            <p>
              Sales volume goal {money(goal!.salesVolumeTargetCents!)} ·{" "}
              {money(data.annual.remainingSalesVolumeCents ?? 0)} remaining
            </p>
            <div
              role="progressbar"
              aria-label="Annual sales volume goal"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={data.annual.salesVolumeProgress ?? 0}
              className="mt-2 h-2 overflow-hidden rounded-full bg-champagne"
            >
              <div
                className="h-full bg-bronze"
                style={{ width: `${data.annual.salesVolumeProgress ?? 0}%` }}
              />
            </div>
          </div>
        )}
        {data.annual.unvaluedSales > 0 && (
          <p className="mt-2 text-sm text-taupe">
            {data.annual.unvaluedSales} confirmed sale(s) have no recorded
            value; they are not estimated into sales volume.
          </p>
        )}
        <p className="mt-3 text-xs text-taupe">
          {j.closingEstimateSource
            ? `Closing estimate uses ${j.closingEstimateSource}. `
            : ""}
          Estimates are not earned or received income.
        </p>
        <div
          className="growth-milestone-track"
          aria-label="Annual goal milestones"
        >
          {j.milestones.map((m) => (
            <span
              key={m.percent}
              className={`growth-milestone ${m.achieved ? "growth-milestone--achieved" : ""}`}
              style={
                {
                  "--milestone-fill": `${Math.min(100, Math.max(0, ((percent ?? 0) - (m.percent - 25)) * 4))}%`,
                } as import("react").CSSProperties
              }
            >
              {m.achieved ? "✓ " : ""}
              {m.percent}% {m.achieved ? "achieved" : "milestone"}
            </span>
          ))}
        </div>
        <p className="growth-next-milestone">
          {!target
            ? "Personalize your plan to choose your next milestone."
            : j.nextMilestone
              ? `${money(j.nextMilestone.remainingCents)} to your ${j.nextMilestone.percent}% milestone.`
              : "Your annual income goal is achieved. Take a moment to recognize your progress."}
        </p>
      </div>
    </section>
  );
}
export function JourneyDetails({
  data,
  onReview,
  contactNames = {},
}: {
  data: Report;
  contactNames?: Record<string, string>;
  onReview: (id: string) => void;
}) {
  const money = useFinancialMoney();
  const j = data.journey,
    max = Math.max(
      1,
      ...j.expectedMonths.map((m) => m.pendingNetCents + m.potentialNetCents),
    );
  const pace = {
    on_pace: "At or ahead of estimated pace",
    below_estimated_pace: "A clear opportunity for your next step",
    not_started: "Your selected period is still ahead",
    no_goal: "Choose a goal to see your pace",
    contact_scope: "Annual pace remains workspace-wide",
  }[j.pace.status];
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="growth-insight-card rounded-2xl bg-white p-6 shadow-sm">
        <h2 className="font-serif text-2xl">Your next milestones</h2>
        <p className="mt-3 font-medium">{pace}</p>
        {j.pace.status !== "contact_scope" && data.goal && (
          <p className="mt-2 text-sm text-taupe">
            {money(j.pace.earnedCents)} earned in this period ·{" "}
            {money(j.pace.estimatedTargetToDateCents)} estimated pace to date.
          </p>
        )}
        <details className="mt-3 text-sm text-taupe">
          <summary className="cursor-pointer underline">
            How pace is estimated
          </summary>
          <p className="mt-2">
            Your annual goal is spread evenly across months, then adjusted for
            elapsed time in the selected period. This is a planning guide, not a
            forecast or a guarantee. Seasonality and individual transactions may
            change your actual pace.
          </p>
        </details>
        <div className="mt-5 space-y-4 border-t border-outline-variant/20 pt-4">
          {j.weekly && (
            <div>
              <h3 className="text-sm font-semibold">Your last seven days</h3>
              <p className="mt-1 text-sm text-taupe">
                {j.weekly.closings} confirmed closings ·{" "}
                {money(j.weekly.netCents)} net earned by actual closing date.
              </p>
            </div>
          )}
          <div>
            <h3 className="text-sm font-semibold">Personal best</h3>
            <p className="mt-1 text-sm text-taupe">
              {j.personalBest
                ? `Highest recorded month: ${j.personalBest.month} · ${money(j.personalBest.netCents)} net across ${j.personalBest.closings} closings.`
                : "Your first recorded closing will begin your performance history."}
            </p>
          </div>
          <div>
            <h3 className="text-sm font-semibold">
              Your own previous performance
            </h3>
            <p className="mt-1 text-sm text-taupe">
              {j.previousPeriod
                ? `${money(Math.abs(j.previousPeriod.netChangeCents))} ${j.previousPeriod.netChangeCents >= 0 ? "more" : "less"} net earned than the previous recorded period.`
                : "No closings recorded for the previous matching period yet. Add genuine historical transactions to compare."}
            </p>
          </div>
          {j.overdue > 0 && (
            <p className="rounded-xl bg-champagne p-3 text-sm">
              Review {j.overdue} open transaction date
              {j.overdue === 1 ? "" : "s"} that ha{j.overdue === 1 ? "s" : "ve"}{" "}
              passed. Estimates remain unearned until you confirm a closing.
            </p>
          )}
        </div>
      </section>
      <section className="rounded-2xl bg-white p-6 shadow-sm">
        <h2 className="font-serif text-2xl">On your closing horizon</h2>
        <p className="mt-2 text-sm text-taupe">
          Expected closings in the next 90 days. Dates and commission estimates
          are not guarantees.
        </p>
        {j.upcoming.length ? (
          <ol className="growth-closing-timeline">
            {j.upcoming.map((r) => {
              const date = new Date(r.date + "T12:00:00Z"),
                days = daysUntil(r.date);
              const contactId = data.timelineRecords.find(
                (row) => row.id === r.id,
              )?.payload.contactId;
              return (
                <li key={r.id}>
                  <time dateTime={r.date}>
                    <span>
                      {date.toLocaleString("en-US", { month: "short" })}
                    </span>
                    <strong>{date.getUTCDate()}</strong>
                  </time>
                  <div className="growth-closing-description">
                    <h3>{r.address}</h3>
                    {contactId && contactNames[contactId] && (
                      <p>{contactNames[contactId]}</p>
                    )}
                    <p>
                      <span
                        className={`growth-closing-status growth-closing-status--${r.status}`}
                      >
                        {r.status === "pending"
                          ? "Under contract"
                          : "Potential opportunity"}
                      </span>{" "}
                      ·{" "}
                      {days === 0
                        ? "Expected today"
                        : `${days} ${days === 1 ? "day" : "days"} to expected closing`}
                    </p>
                    <strong>
                      {money(r.netCents)} <small>estimated net</small>
                    </strong>
                  </div>
                  <button type="button" onClick={() => onReview(r.id)}>
                    Review
                  </button>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="mt-5 rounded-xl bg-ivory p-4 text-sm text-taupe">
            Add an expected closing date to a pending or potential transaction
            to see it here.
          </p>
        )}
      </section>
      <div className="lg:col-span-2">
        <PerformanceChart
          title={`What may be ahead · ${data.period.start.slice(0, 4)}`}
          description="Net estimates by expected closing month. Neither category is earned income. Probability-weighted estimates remain separate in the payment and outlook detail."
          months={j.expectedMonths
            .filter((m) => {
              const d = `${data.period.start.slice(0, 4)}-${String(m.month).padStart(2, "0")}-01`;
              return d >= data.period.start && d < data.period.end;
            })
            .map((m) => m.month)}
          series={[
            {
              label: "Pending net estimate",
              values: j.expectedMonths
                .filter((m) => {
                  const d = `${data.period.start.slice(0, 4)}-${String(m.month).padStart(2, "0")}-01`;
                  return d >= data.period.start && d < data.period.end;
                })
                .map((m) => m.pendingNetCents),
              color: "var(--growth-chart-primary)",
            },
            {
              label: "Potential net estimate",
              values: j.expectedMonths
                .filter((m) => {
                  const d = `${data.period.start.slice(0, 4)}-${String(m.month).padStart(2, "0")}-01`;
                  return d >= data.period.start && d < data.period.end;
                })
                .map((m) => m.potentialNetCents),
              color: "var(--growth-chart-secondary)",
            },
          ]}
          emptyMessage="No dated estimates in this period yet. Add an expected closing date to a potential or under-contract transaction."
        />
      </div>
    </div>
  );
}

function daysUntil(value: string) {
  const [y, m, d] = value.split("-").map(Number),
    now = new Date();
  return Math.max(
    0,
    Math.round(
      (Date.UTC(y, m - 1, d) -
        Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) /
        86400000,
    ),
  );
}
