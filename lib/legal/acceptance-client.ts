"use client";
import { parseAcceptanceChallenge, type AcceptanceChallenge } from "./acceptance-contract";

type Presenter = (challenge: AcceptanceChallenge) => Promise<boolean>;
let presenter: Presenter | null = null;
let pending: { key: string; promise: Promise<boolean> } | null = null;
export function registerCustomerAcceptancePresenter(fn: Presenter) {
  presenter = fn;
  return () => { if (presenter === fn) presenter = null; };
}
async function promptCustomerAcceptance(challenge: AcceptanceChallenge) {
  const key = JSON.stringify(challenge);
  if (pending) return pending.key === key ? pending.promise : false;
  if (!presenter) return false;
  const promise = presenter(challenge);
  pending = { key, promise };
  try { return await promise; }
  finally { if (pending?.promise === promise) pending = null; }
}
/** Only retry a proven, server-rejected pre-provider attempt, once, after explicit assent. */
export async function fetchWithCustomerAcceptance(input: string, init: RequestInit) {
  const response = await fetch(input, init);
  if (response.status !== 428) return response;
  const body = await response.clone().json().catch(() => null);
  if (body?.code !== "customer_terms_required") return response;
  const challenge = parseAcceptanceChallenge(body.details);
  if (!challenge || !(await promptCustomerAcceptance(challenge))) return response;
  const headers = new Headers(init.headers);
  headers.set("X-MyARI-Legal-Owner-Binding", challenge.ownerBinding);
  return fetch(input, { ...init, headers });
}
