"use client";
import { useState, useRef } from "react";
import { closingsRequired } from "@/lib/growth/commission";
import { leadsRequired, scheduleDate, offers } from "@/lib/seo/agent-tools";
import { trackMarketingEvent } from "@/lib/marketing/track";
import type { ResourceArticleSlug } from "@/lib/seo/resource-articles";

type Exercise = [string, string, string, string];
const exercises: Partial<Record<ResourceArticleSlug, Exercise>> = {
  "new-agent-crm": [
    "CSV preview · Sam appears twice with different permissions.",
    "Import both rows",
    "Review the match",
    "Check the address and retain the restriction. Preview one clean record, then verify the source and add a task.",
  ],
  "real-estate-crm-demo": [
    "Showing note · Alex wants a shorter commute and two options by Tuesday.",
    "Set a Tuesday task",
    "Mark an offer pending",
    "Save the commute note and compare two homes near the station. Alex has not made an offer.",
  ],
  "open-house-follow-up": [
    "Jordan requested one floor plan at Saturday’s open house.",
    "Enroll in a newsletter",
    "Review the requested document",
    "Confirm the file and permitted channel, record the request and leave newsletter enrollment off.",
  ],
  "real-estate-campaign-studio": [
    "A buyer replied to email one and booked a tour.",
    "Pause the second draft",
    "Keep the generic reminder",
    "Record the appointment. Review the sequence before any further contact so the buyer avoids a redundant reminder.",
  ],
  "real-estate-newsletter": [
    "Edition preview · The headline says prices rose 10% without a period or source.",
    "Keep the headline",
    "Replace the claim",
    "Use “Three questions to ask about condo fees” until you can verify a dated local source. Preview links before publication.",
  ],
  "real-estate-ai-assistant": [
    "Practice prompt · Turn “Alex asked about parking” into a question.",
    "Ask which parking details matter",
    "Promise two spaces",
    "Draft for review: “Alex, would you like me to verify assigned spaces or guest parking?” Check facts personally. No AI request was made.",
  ],
  "real-estate-closing-goals": [
    "Income review · A projected $6,000 closing is still pending.",
    "Count it as earned",
    "Keep it projected",
    "Keep earnings unchanged. Update the calculator when the closing is recorded, then review the remaining gap.",
  ],
  "solo-real-estate-crm": [
    "A 3 p.m. tour is confirmed. Garage measurements are still missing.",
    "Create a separate measurement task",
    "Close all tasks",
    "Keep the appointment. Add a task to verify measurements before the tour and reopen the note at review time.",
  ],
  "seguimiento-inmobiliario-bilingue": [
    "María pidió información en español sobre una casa.",
    "Preparar dos envíos",
    "Revisar un borrador en español",
    "“María, ¿qué detalles de la casa quieres confirmar?” Verifica los datos y el permiso antes de usar el canal acordado.",
  ],
};
const correctFirst = new Set([
  "real-estate-crm-demo",
  "real-estate-campaign-studio",
  "real-estate-ai-assistant",
  "solo-real-estate-crm",
]);
const money = (value: number) =>
  value.toLocaleString("en-US", { style: "currency", currency: "USD" });
const checkList = [
  "Check for duplicate records",
  "Record the request and permitted channel",
  "Verify the promised material",
  "Add the next task or record a stop",
];
const visitDays: [number, string][] = [
  [0, "Review requests and promised files"],
  [1, "Check replies and tour requests"],
  [3, "Review unanswered questions"],
  [7, "Close completed tasks or agree on a new date"],
];
const campaignDays: [number, string][] = [
  [0, "Define the audience and check exclusions"],
  [2, "Draft the first email and preview links"],
  [4, "Review replies and suppressions"],
  [7, "Review the second draft and stop conditions"],
  [14, "Compare replies and appointments"],
];
const fields =
  "block mt-1 w-full min-w-0 rounded-lg border border-stone-300 bg-white p-2 text-base";
const button =
  "min-h-11 rounded-xl border border-stone-400 px-4 py-2 text-sm font-semibold hover:bg-white focus-visible:outline-2";
export function PracticePanel({ slug }: { slug: ResourceArticleSlug }) {
  const sent = useRef(new Set<string>());
  const [values, set] = useState<Record<string, string>>({});
  const [choice, choose] = useState("");
  const [date, select] = useState("");
  const [done, mark] = useState<string[]>([]);
  const exercise = exercises[slug];
  const es = slug === "seguimiento-inmobiliario-bilingue";
  const visit = slug === "open-house-follow-up";
  const calendar = visit || slug === "real-estate-campaign-calendar";
  const goal = slug === "real-estate-closing-goals";
  const cost = slug === "real-estate-crm-cost-calculator";
  const lead = slug === "real-estate-lead-conversion-calculator";
  if (!exercise && !calendar && !goal && !cost && !lead) return null;
  function event(
    name:
      | "practice_started"
      | "practice_completed"
      | "calculator_used"
      | "checklist_used",
  ) {
    if (sent.current.has(name)) return;
    sent.current.add(name);
    trackMarketingEvent(name, { slug });
  }
  const inputs: [string, number, number, number, number][] = goal
    ? [
        ["Income goal ($)", 100000, 0, 1e8, 0.01],
        ["Earned so far ($)", 0, 0, 1e8, 0.01],
        ["Sale price ($)", 350000, 0.01, 1e8, 0.01],
        ["Agreed commission (%)", 2.75, 0, 100, 0.01],
        ["Brokerage share (%)", 25, 0, 100, 0.01],
        ["Fees per closing ($)", 800, 0, 1e8, 0.01],
      ]
    : lead
      ? [
          ["Target closings", 10, 0, 1e6, 1],
          ["Lead-to-close rate (%)", 2, 0.01, 100, 0.01],
        ]
      : cost
        ? [["Months of use", 12, 1, 60, 1]]
        : [];
  const numbers = inputs.map(([key, v]) => Number(values[key] ?? v));
  const valid = inputs.every(
    ([key, , min, max, step], i) =>
      values[key] !== "" &&
      numbers[i] >= min &&
      numbers[i] <= max &&
      Math.abs(numbers[i] / step - Math.round(numbers[i] / step)) < 0.00001,
  );
  const [target, earned, price, rate, split, fees] = numbers.map((n) =>
    Math.round(n * 100),
  );
  const result =
    goal && valid
      ? closingsRequired(target, earned, {
          salePriceCents: price,
          rateBps: rate,
          brokerageShareBps: split,
          feesCents: fees,
        })
      : null;
  const correct = exercise?.[correctFirst.has(slug) ? 1 : 2];
  return (
    <section className="rounded-2xl border border-stone-200 bg-stone-50 p-4 text-ink sm:p-6 space-y-5">
      {inputs.length > 0 && (
        <>
          <h2 className="font-serif text-2xl">
            {goal
              ? "Commission and required closings"
              : lead
                ? "How many leads do you need?"
                : "One-agent cost estimate"}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {inputs.map(([key, v, min, max, step]) => (
              <label key={key} className="min-w-0 text-sm font-medium">
                {key}
                <input
                  type="number"
                  min={min}
                  max={max}
                  step={step}
                  className={fields}
                  value={values[key] ?? v}
                  onChange={(e) => {
                    set({ ...values, [key]: e.target.value });
                    if (e.target.value && e.target.validity.valid)
                      event("calculator_used");
                  }}
                />
              </label>
            ))}
          </div>
          <div role="status" className="rounded-xl bg-white p-4 font-medium">
            {!valid ? (
              "Fill every field within the limits shown by your browser. Use whole counts and at most two decimal places for rates and dollars."
            ) : result ? (
              <>
                {earned >= target
                  ? "Goal reached · 0 more closings"
                  : result.closings === null
                    ? "Increase net income per closing above zero."
                    : result.closings.toLocaleString("en-US") +
                      " more closings"}
                <br />
                {money(result.grossPerClosingCents / 100)} gross ·{" "}
                {money(result.netPerClosingCents / 100)} after split and fees
                per closing
              </>
            ) : lead ? (
              <>
                {leadsRequired(numbers[0], earned)?.toLocaleString("en-US")}{" "}
                leads at your assumed rate
              </>
            ) : (
              <dl>
                {offers.map((o) => (
                  <div
                    key={o.name}
                    className="flex flex-wrap justify-between gap-x-3 border-b py-2"
                  >
                    <dt>
                      {o.name}
                      {o.setup > 0 ? " (includes $" + o.setup + " setup)" : ""}
                    </dt>
                    <dd>{money(o.monthly * numbers[0] + o.setup)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
          <p className="text-sm">
            {goal
              ? "Illustrative assumptions only. Commissions are negotiable. Excludes taxes and overhead."
              : cost
                ? "USD base rates plus listed setup fees shown here. Other fees, terms and included services vary. See the dated sources below."
                : "Use a rate above zero. These are planning estimates, not guaranteed outcomes."}
          </p>
        </>
      )}
      {visit && (
        <fieldset className="space-y-2">
          <legend className="font-semibold">
            Open house checklist · {done.length}/4
          </legend>
          {checkList.map((item) => (
            <label key={item} className="flex items-center min-h-11 gap-3">
              <input
                type="checkbox"
                className="size-5"
                checked={done.includes(item)}
                onChange={(e) => {
                  mark(
                    e.target.checked
                      ? [...done, item]
                      : done.filter((x) => x !== item),
                  );
                  event("checklist_used");
                }}
              />
              {item}
            </label>
          ))}
        </fieldset>
      )}
      {calendar && (
        <>
          <label className="block font-medium">
            {visit ? "Open house date" : "Campaign planning start"}
            <input
              type="date"
              className={fields}
              value={date}
              onChange={(e) => {
                select(e.target.value);
                if (e.target.value) event("calculator_used");
              }}
            />
          </label>
          <ol aria-live="polite">
            {(visit ? visitDays : campaignDays).map(([offset, item]) => (
              <li className="border-b py-2" key={item}>
                <strong>
                  {scheduleDate(date, offset) || "Day +" + offset}
                </strong>{" "}
                · {item}
              </li>
            ))}
          </ol>
          <p>Review reminders only. Nothing is scheduled or sent.</p>
        </>
      )}
      {inputs.length + (calendar ? 1 : 0) > 0 && (
        <div className="flex flex-wrap gap-2 print:hidden">
          <button className={button} onClick={() => window.print()}>
            Print or save PDF
          </button>
          <button
            className={button}
            onClick={() => {
              set({});
              select("");
              mark([]);
              choose("");
            }}
          >
            Reset
          </button>
        </div>
      )}
      {exercise && (
        <div className="space-y-3">
          <h2 className="font-serif text-xl">
            {es
              ? "Simulación con datos ficticios"
              : "Practice simulation · fictional data"}
          </h2>
          <p>{exercise[0]}</p>
          <div className="flex flex-wrap gap-2">
            {exercise.slice(1, 3).map((x) => (
              <button
                key={x}
                aria-pressed={choice === x}
                className={
                  button + " aria-pressed:bg-white aria-pressed:ring-2"
                }
                onClick={() => {
                  choose(x);
                  event("practice_started");
                  if (x === correct) event("practice_completed");
                }}
              >
                {x}
              </button>
            ))}
          </div>
          <p role="status">
            {choice &&
              (choice === correct
                ? exercise[3]
                : es
                  ? "Revisa la preferencia e inténtalo de nuevo."
                  : "Check the record and try the other action.")}
          </p>
          <details>
            <summary className="cursor-pointer">
              {es ? "Ver explicación" : "Read the walkthrough"}
            </summary>
            <p>
              {correct}. {exercise[3]}
            </p>
          </details>
        </div>
      )}
      <p className="text-sm">
        {es
          ? "Sin envíos ni cambios en tu cuenta."
          : "No account required. Entries stay on this page and reset on reload."}
      </p>
    </section>
  );
}
