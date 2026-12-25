import type { CampaignDefinition, CampaignStep } from "../crm/types";

export type Language = "en" | "es";
export type LeadEvent = "api" | "email";
export type StopReason = "reply" | "booking" | "opt-out";
export type PracticeLead = {
  id: string; owner: string; agent: string; source: "Realtor.com";
  externalId: string; inquiry: string; property: string; email: string;
  language: Language; channels: LeadEvent[]; stopped: StopReason | null;
};
export type PracticeState = { leads: PracticeLead[]; rejected: number; duplicates: number };
export const emptyPractice = (): PracticeState => ({ leads: [], rejected: 0, duplicates: 0 });

// Deliberately fictional fixture adapters, NOT the provider's API/email contract.
// No request endpoint or external ingestion exists until the contract is verified.
const fixture = {
  externalId: "DEMO-001", inquiry: "Requested a showing",
  property: "123 Example Lane (fictional)", email: "jordan@example.invalid",
};
export function practiceIntake(
  state: PracticeState, workspace: { owner: string; agent: string },
  input: { owner: string; agent: string; authenticated: boolean; channel: LeadEvent; language: Language },
): PracticeState {
  if (!input.authenticated || input.owner !== workspace.owner || input.agent !== workspace.agent)
    return { ...state, rejected: state.rejected + 1 };
  const id = fixture.externalId;
  const match = state.leads.find(l => l.owner === workspace.owner && l.agent === workspace.agent && l.externalId === id);
  if (match) return {
    ...state, duplicates: state.duplicates + 1,
    leads: state.leads.map(l => l === match ? { ...l, channels: Array.from(new Set([...l.channels, input.channel])) } : l),
  };
  return { ...state, leads: [...state.leads, { ...fixture, id, owner: workspace.owner, agent: workspace.agent,
    source: "Realtor.com", language: input.language, channels: [input.channel], stopped: null }] };
}
export function stopPractice(state: PracticeState, workspace: {owner: string; agent: string}, reason: StopReason): PracticeState {
  return { ...state, leads: state.leads.map(l => l.owner === workspace.owner && l.agent === workspace.agent
    ? { ...l, stopped: l.stopped === "opt-out" ? "opt-out" : reason } : l) };
}
export function practiceEligibility(lead: PracticeLead | undefined) {
  return { eligible: false as const, reason: !lead ? "No lead" : lead.stopped ? "Stopped: " + lead.stopped : "No verified channel consent or live sender; draft only" };
}
const copy = {
  en: {
    sms: "Hi [FirstName], this is [AgentName] with [Brokerage]. Thanks for your Realtor.com inquiry. Would you like to discuss the property or arrange a showing? Reply STOP to opt out.",
    email: "Subject: Your Realtor.com property inquiry\n\nHi [FirstName],\nI’m [AgentName] with [Brokerage]. Thank you for your inquiry. I can help with questions about the property or arranging a showing. Reply with your preferred time, or use [BookingLink] if you prefer.\n\n[AgentName]\n[AgentPhone]\n[BusinessAddress]\nReply if you prefer no further messages.",
    call: "Review the inquiry and channel permission. If a call is independently permitted, introduce yourself and brokerage, confirm the property, and ask whether a showing or consultation would help. Offer a mutually agreed time. Record the outcome and stop on a reply, booking, or opt-out.",
    vm: "Hi, this is [AgentName] with [Brokerage] following up on your property inquiry. If you would like to connect, please call [AgentPhone]. Thank you.",
    follow: "Subject: Would a property discussion help?\n\nHi [FirstName], if you still have questions about your inquiry, I can help. Let me know your preferred time or whether you would like me to pause.\n[AgentName]\n[BusinessAddress]\nReply to opt out.",
  },
  es: {
    sms: "Hola [FirstName], soy [AgentName] de [Brokerage]. Gracias por tu consulta en Realtor.com. ¿Te gustaría hablar sobre la propiedad o coordinar una visita? Responde STOP para cancelar.",
    email: "Asunto: Tu consulta de propiedad en Realtor.com\n\nHola [FirstName],\nSoy [AgentName] de [Brokerage]. Gracias por tu consulta. Puedo ayudarte con preguntas sobre la propiedad o coordinar una visita. Responde con el horario que prefieras o usa [BookingLink].\n\n[AgentName]\n[AgentPhone]\n[BusinessAddress]\nResponde si prefieres no recibir más mensajes.",
    call: "Revisa la consulta y los permisos. Si puedes llamar por separado, preséntate con tu compañía, confirma la propiedad y pregunta si una visita o consulta sería útil. Acuerda un horario. Registra el resultado y detén el seguimiento ante respuesta, reserva o baja.",
    vm: "Hola, soy [AgentName] de [Brokerage], dando seguimiento a tu consulta de propiedad. Si deseas conversar, llama al [AgentPhone]. Muchas gracias.",
    follow: "Asunto: ¿Te gustaría conversar sobre la propiedad?\n\nHola [FirstName], si todavía tienes preguntas sobre tu consulta, con gusto te ayudo. Dime qué horario prefieres o si deseas pausar el seguimiento.\n[AgentName]\n[BusinessAddress]\nResponde para cancelar.",
  },
};
export function realtorDraft(language: Language, followDays = 2): CampaignDefinition {
  const day = Number.isInteger(followDays) && followDays >= 1 && followDays <= 14 ? followDays : 2;
  const c = copy[language];
  // All imported steps are *tasks*, never outbound-capable types. A reviewer may
  // separately create an approved channel step in Campaign Studio when eligible.
  const rows = [
    ["Review SMS draft", c.sms, 0], ["Review email draft", c.email, 0],
    ["Agent call review", c.call, 0], ["Review ringless voicemail script (not authorized)", c.vm, 0],
    ["Review follow-up email", c.follow, day],
  ] as const;
  const steps: CampaignStep[] = rows.map(([title, description, offset], i) => ({
    id: "realtor-review-" + (i + 1), order: i + 1, type: "task", title,
    description: "DRAFT ONLY — verify consent, sender, DNC and applicable rules. Stop on reply, booking or opt-out.\n\n" + description,
    dayLabel: "Day " + (offset + 1), timeLabel: "Agent review", delayMinutes: offset * 1440, status: "draft",
  }));
  return { id: "realtor-lead-" + language, name: "Realtor.com inquiry review — " + (language === "en" ? "English" : "Español"),
    description: "Draft-only response and agent tasks. No recipient, enrollment, scheduled send, or provider connection. Replace placeholders with verified details.",
    audience: "None — draft only; independently verify eligibility", durationDays: day + 1,
    goals: ["Review inquiry and consent", "Offer a confirmed appointment", "Track reply, booking or opt-out"],
    stats: { reach: 0, replies: 0, responseRate: 0 }, steps };
}
