"use client";
import { useRef, useState, type FormEvent } from "react";
import { ANNUAL_GOALS, parseAnnualGoals, type AnnualGoalId, type AnnualGoalLanguage } from "@/lib/campaigns/annual-goals";

type Props = {
  language?: AnnualGoalLanguage;
  brandName: string;
  agentSignature: string;
  submit: (goals: AnnualGoalId[]) => Promise<void>;
};

/** Presentation only: parent must supply a verified POST submission handler. */
export function AnnualGoalsForm({ language = "en", brandName, agentSignature, submit }: Props) {
  const [locale, setLocale] = useState<AnnualGoalLanguage>(language);
  const [selected, setSelected] = useState<AnnualGoalId[]>([]);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const inFlight = useRef(false);
  const es = locale === "es";
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const goals = parseAnnualGoals(selected);
    if (!goals || inFlight.current || state === "saved") return;
    inFlight.current = true;
    setState("saving");
    try { await submit(goals); setState("saved"); }
    catch { setState("error"); }
    finally { inFlight.current = false; }
  }
  return (
    <section lang={locale} className="mx-auto w-full max-w-2xl overflow-hidden rounded-3xl border border-[#dacdbb] bg-[#fff9ef] text-[#422f29] shadow-sm">
      <header className="bg-[#503b32] px-5 py-7 text-center text-[#fff9ef] sm:px-10 sm:py-10">
        <p className="text-xs font-semibold uppercase tracking-[0.26em] text-[#ead4b4]">{brandName}</p>
        <p className="mt-3 text-xs uppercase tracking-[0.19em] text-[#ead4b4]">{es ? "Tu próximo capítulo · 2027" : "Your next chapter · 2027"}</p>
        <h1 className="mt-3 font-serif text-3xl font-normal leading-tight sm:text-4xl">{es ? "Un nuevo año. Nuevas posibilidades." : "A new year. New possibilities."}</h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[#f3e9dc]">{es ? "Sea cual sea tu próximo paso, estoy aquí para ayudarte a planificarlo." : "Whatever your next move looks like, I’m here to help you plan it."}</p>
      </header>
      <form onSubmit={onSubmit} className="space-y-5 p-5 sm:p-8">
        <div role="group" aria-label={es ? "Idioma" : "Language"} className="flex justify-end gap-2">
          {(["en", "es"] as const).map(value => (
            <button type="button" key={value} aria-pressed={locale === value} onClick={() => setLocale(value)} className={"min-h-10 rounded-full border px-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#503b32] " + (locale === value ? "border-[#503b32] bg-[#503b32] text-white" : "border-[#c8b6a4] bg-transparent text-[#503b32]")}>{value === "en" ? "English" : "Español"}</button>
          ))}
        </div>
        <fieldset disabled={state === "saving" || state === "saved"} className="space-y-3">
          <legend className="mb-3 font-serif text-2xl font-normal leading-snug">{es ? "¿Qué tienes en mente para 2027?" : "What’s on your mind for 2027?"}</legend>
          <p className="text-sm text-[#5c4a40]">{es ? "Selecciona todas las opciones que correspondan." : "Choose all the goals that feel right for you."}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {ANNUAL_GOALS.map(goal => (
              <label key={goal.id} className="flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border border-[#c8b6a4] bg-[#fffdfa] px-4 py-3 leading-snug transition-colors has-[:checked]:border-[#80503c] has-[:checked]:bg-[#f3e0d2] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#503b32]">
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-[#80503c]" checked={selected.includes(goal.id)} onChange={event => {
                  const checked = event.target.checked;
                  setSelected(prev => checked ? [...prev, goal.id] : prev.filter(id => id !== goal.id));
                }} />
                <span className="text-sm font-medium">{goal[locale]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <p className="text-sm leading-relaxed text-[#5c4a40]">{es ? "Tus selecciones ayudan a orientar el seguimiento. No cambian tus preferencias de marketing." : "Your choices help guide my follow-up. They do not change your marketing preferences."}</p>
        <button type="submit" disabled={!selected.length || state === "saving" || state === "saved"} className="min-h-12 w-full rounded-xl bg-[#80503c] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#633c2c] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#503b32] disabled:opacity-50">
          {state === "saving" ? (es ? "Guardando…" : "Saving…") : state === "saved" ? (es ? "Enviado" : "Submitted") : (es ? "Compartir mis planes" : "Share my plans")}
        </button>
        <p role="status" aria-live="polite" className="text-sm leading-relaxed">{state === "saved" ? (es ? "Gracias. Hemos recibido tus planes." : "Thank you. Your goals have been received.") : state === "error" ? (es ? "No se guardaron tus planes. Inténtalo nuevamente." : "Your goals were not saved. Please try again.") : ""}</p>
        <footer className="border-t border-[#dacdbb] pt-4 text-center text-xs leading-relaxed text-[#5c4a40]">{agentSignature}</footer>
      </form>
    </section>
  );
}
