"use client";
import { useState, type FormEvent } from "react";
import { ANNUAL_GOALS, parseAnnualGoals, type AnnualGoalId, type AnnualGoalLanguage } from "@/lib/campaigns/annual-goals";

type Props = {
  language?: AnnualGoalLanguage;
  submit: (goals: AnnualGoalId[]) => Promise<void>;
};

/** Presentation only: parent must supply a verified POST submission handler. */
export function AnnualGoalsForm({ language = "en", submit }: Props) {
  const [selected, setSelected] = useState<AnnualGoalId[]>([]);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const es = language === "es";
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const goals = parseAnnualGoals(selected);
    if (!goals || state === "saving" || state === "saved") return;
    setState("saving");
    try { await submit(goals); setState("saved"); }
    catch { setState("error"); }
  }
  return (
    <form onSubmit={onSubmit} className="mx-auto w-full max-w-xl space-y-5 rounded-2xl border border-stone-200 bg-white p-5 text-stone-900 sm:p-8">
      <fieldset disabled={state === "saving" || state === "saved"} className="space-y-3">
        <legend className="mb-4 text-2xl font-semibold">{es ? "¿Cuáles son tus planes inmobiliarios?" : "What are your real estate goals?"}</legend>
        <p className="text-sm text-stone-700">{es ? "Selecciona todas las opciones que correspondan." : "Select all that apply."}</p>
        {ANNUAL_GOALS.map(goal => (
          <label key={goal.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-stone-300 p-3 has-[:checked]:border-emerald-700 has-[:checked]:bg-emerald-50">
            <input type="checkbox" className="h-5 w-5 accent-emerald-700" checked={selected.includes(goal.id)} onChange={event => {
              setSelected(prev => event.target.checked ? [...prev, goal.id] : prev.filter(id => id !== goal.id));
            }} />
            <span>{goal[language]}</span>
          </label>
        ))}
      </fieldset>
      <p className="text-sm text-stone-700">{es ? "Tus selecciones ayudan a orientar el seguimiento. No cambian tus preferencias de marketing." : "Your selections help guide follow-up. They do not change your marketing preferences."}</p>
      <button type="submit" disabled={!selected.length || state === "saving" || state === "saved"} className="min-h-12 w-full rounded-xl bg-emerald-800 px-4 py-3 font-semibold text-white disabled:opacity-50">
        {state === "saving" ? (es ? "Guardando…" : "Saving…") : state === "saved" ? (es ? "Enviado" : "Submitted") : (es ? "Enviar mis planes" : "Submit my goals")}
      </button>
      <p role="status" aria-live="polite" className="text-sm">{state === "saved" ? (es ? "Gracias. Hemos recibido tus planes." : "Thank you. Your goals have been received.") : state === "error" ? (es ? "No se guardaron tus planes. Inténtalo nuevamente." : "Your goals were not saved. Please try again.") : ""}</p>
    </form>
  );
}
