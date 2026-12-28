// Retain only the provider, never the external URL, path or search terms.
const providers = [
  "google.com", "bing.com", "duckduckgo.com", "search.yahoo.com", "search.brave.com",
  "chatgpt.com", "chat.openai.com", "perplexity.ai", "claude.ai", "gemini.google.com", "copilot.microsoft.com"
];
export function referralProvider(referrer: string) {
  try {
    const url = new URL(referrer);
    if (!["https:", "http:"].includes(url.protocol)) return;
    return providers.find(provider => url.hostname === provider || url.hostname === "www." + provider);
  } catch {
    return;
  }
}
