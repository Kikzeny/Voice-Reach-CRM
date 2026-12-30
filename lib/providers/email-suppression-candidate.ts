// Review-only adapter for the existing email send and signed webhook boundaries.
// Install the service-only candidate SQL before enabling any caller.
type Rpc = (name: string, args: Record<string, string>) => PromiseLike<{data: unknown; error: unknown}>;
export function normalizeEmailDestination(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const address = value.trim().toLowerCase();
  return address.length <= 254 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(address)
    ? address : null;
}
export async function emailSuppressionIssue(rpc: Rpc, ownerId: string, address: unknown): Promise<string | null> {
  const normalized = normalizeEmailDestination(address);
  if (!ownerId || !normalized) return "Verify the recipient's email address.";
  try {
    const { data, error } = await rpc("email_address_blocked_candidate", {p_owner: ownerId, p_email: normalized});
    if (error || typeof data !== "boolean") return "Email eligibility could not be verified.";
    return data ? "This email address is not eligible for outreach." : null;
  } catch {
    return "Email eligibility could not be verified.";
  }
}
// Call only AFTER webhook authentication and unique provider-reference resolution;
// do NOT accept a client-supplied owner or guess a historical destination.
// Both original envelope address and signed event address must match exactly.
export async function projectEmailSuppression(
  rpc: Rpc,
  binding: {ownerId: string; messageId: string; emailDestination: unknown; channel: string; provider: string},
  event: {type: string; recipients: unknown},
): Promise<boolean> {
  if (binding.channel !== "email" || binding.provider !== "resend" ||
    !binding.ownerId || !binding.messageId || !["opt_out","bounced"].includes(event.type) ||
    !Array.isArray(event.recipients) || event.recipients.length !== 1) return false;
  const sentTo = normalizeEmailDestination(binding.emailDestination);
  const reportedTo = normalizeEmailDestination(event.recipients[0]);
  if (!sentTo || !reportedTo || sentTo !== reportedTo) return false;
  try {
    const { data, error } = await rpc("record_email_suppression_candidate",{
      p_owner:binding.ownerId,p_message:binding.messageId,p_email:reportedTo,p_event_type:event.type,
    });
    return !error && data === true;
  } catch {
    return false;
  }
}
