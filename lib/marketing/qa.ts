// A QA flag follows same-tab navigation, including signup/checkout links
// that do not carry the original query. Preview hosts never emit marketing events.
const KEY = "ari_marketing_qa_session";

export function isMarketingQaSession(): boolean {
  if (typeof window === "undefined") return false;
  const explicit = new URLSearchParams(window.location.search).get("qa") === "1";
  const preview = window.location.hostname.endsWith(".vercel.app") ||
    ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
  try {
    if (explicit || preview) window.sessionStorage.setItem(KEY, "1");
    return explicit || preview || window.sessionStorage.getItem(KEY) === "1";
  } catch {
    return explicit || preview;
  }
}
