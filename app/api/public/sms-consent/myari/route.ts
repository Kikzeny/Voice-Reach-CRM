import { apiError, apiSuccess } from "@/lib/api-response";
import { Submission, recordSubmission } from "@/lib/messaging/myari-marketing/store";
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (
    !origin ||
    origin !== new URL(request.url).origin ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    return apiError("Submit preferences from this website.", { status: 403 });
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return apiError("Use the consent form.", { status: 415 });
  try {
    const reader = request.body?.getReader();
    if (!reader) return apiError("No preferences received.", { status: 400 });
    const parts: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2048) {
        await reader.cancel();
        return apiError("Request too large.", { status: 413 });
      }
      parts.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const part of parts) {
      bytes.set(part, offset);
      offset += part.length;
    }
    const parsed = Submission.safeParse(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
    );
    if (!parsed.success)
      return apiError("Check the phone number, preferences and form version.", {
        status: 400,
      });
    const result = await recordSubmission(parsed.data);
    return apiSuccess(result);
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "invalid_phone")
      return apiError("Enter a valid US mobile number.", { status: 400 });
    if (code === "rate_limited")
      return apiError("Please wait a minute before trying again.", {
        status: 429,
      });
    if (code === "request_conflict")
      return apiError("Preferences changed. Reload the form before saving.", {
        status: 409,
      });
    if (error instanceof SyntaxError || error instanceof TypeError)
      return apiError("Check the form.", { status: 400 });
    // Never log phone numbers, request bodies or database responses.
    return apiError(
      "Preferences could not be saved. Your choices remain here; please retry.",
      { status: 503 },
    );
  }
}
