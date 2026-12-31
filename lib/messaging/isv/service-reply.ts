import "server-only";
import type { SendRequest } from "@/lib/providers/types";

// A client-supplied field can never opt a request into the service-only path.
const replies = new WeakMap<
  SendRequest,
  {
    assignment: string;
    version: string;
    consent: string;
    captured: string;
    proof: string;
    charge: number;
    limit: number;
    expires: string;
  }
>();
export function serviceReply(
  request: SendRequest,
  evidence: NonNullable<ReturnType<typeof replyEvidence>>,
) {
  Object.freeze(request);
  replies.set(request, evidence);
  return request;
}
export function replyEvidence(request: SendRequest) {
  return replies.get(request);
}
