/** POST-only, bounded, fail-closed annual-goal submission. No provider send or consent mutation. */
type Binding = { ownerId: string; campaignId: string; recipientId: string; contactId: string };
type Dependencies = {
  enabled: boolean;
  origin: string;
  openToken: (token: unknown) => Binding | null;
  parseGoals: (input: unknown, binding: Binding) => string[] | null;
  record: (binding: Binding, goals: string[]) => Promise<string>;
};
const headers = { "cache-control": "no-store", "referrer-policy": "no-referrer", "content-type": "application/json; charset=utf-8" };
function answer(status: number, ok: boolean) { return new Response(JSON.stringify({ ok }), { status, headers }); }
async function limitedJson(request: Request): Promise<unknown> {
  if (!request.body) throw new Error("invalid");
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let length = 0, body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 4096) { await reader.cancel(); throw new Error("too_large"); }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } finally { reader.releaseLock(); }
}
export function createAnnualGoalsSubmission(deps: Dependencies) {
  return async function handle(request: Request): Promise<Response> {
    if (request.method !== "POST") return answer(405, false);
    if (!deps.enabled) return answer(503, false);
    if (request.headers.get("origin") !== deps.origin) return answer(403, false);
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return answer(415, false);
    const length = request.headers.get("content-length");
    if (length && (!/^\d+$/.test(length) || Number(length) > 4096)) return answer(413, false);
    let raw: unknown;
    try { raw = await limitedJson(request); }
    catch (error) { return answer(error instanceof Error && error.message === "too_large" ? 413 : 400, false); }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return answer(400, false);
    const body = raw as Record<string, unknown>;
    if (Object.keys(body).length !== 2 || !Object.hasOwn(body,"token") || !Object.hasOwn(body,"goals")) return answer(400, false);
    const binding = deps.openToken(body.token);
    if (!binding) return answer(400, false);
    const goals = deps.parseGoals(body.goals, binding);
    if (!goals) return answer(400, false);
    try {
      const result = await deps.record(binding, goals);
      if (result === "saved" || result === "already_saved") return answer(200, true);
      // Do not distinguish expired, opted-out, wrong account, missing delivery, or already-submitted records publicly.
      return answer(409, false);
    } catch { return answer(503, false); }
  };
}
