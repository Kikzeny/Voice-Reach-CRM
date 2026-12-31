import { classifyReply } from "@/lib/communications/inbound";

export function preferenceKind(body: string, type: string) {
  const text = body.trim();
  if (
    type === "STOP" ||
    classifyReply(text) === "Opt-out" ||
    /^(?:REVOKE|OPT[ -]?OUT)\b/i.test(text)
  )
    return "stop";
  if (type === "HELP" || /^HELP$/i.test(text)) return "help";
  if (type && type !== "START") return "reply";
  if (/^(START|UNSTOP)$/i.test(text)) return "start";
  if (/^JOIN [0-9a-f]{12}$/i.test(text)) return "join";
  return "reply";
}

// A callback signature authenticates the body, not its age. Never use arrival
// time to release a block. A stale, redacted or unavailable record fails closed.
export async function inboundDate(
  account: string,
  token: string,
  sid: string,
  from: string,
  to: string,
  body: string,
) {
  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${account}/Messages/${sid}.json`,
      {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(4000),
        headers: {
          Authorization:
            "Basic " + Buffer.from(account + ":" + token).toString("base64"),
        },
      },
    );
    if (!response.ok) return null;
    const row = await response.json();
    if (
      row.sid !== sid ||
      row.account_sid !== account ||
      row.direction !== "inbound" ||
      row.from !== from ||
      row.to !== to ||
      row.body !== body ||
      typeof row.date_created !== "string"
    )
      return null;
    return new Date(row.date_created).toISOString();
  } catch {
    return null;
  }
}
