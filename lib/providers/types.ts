import type { ApprovedMessage } from "./assistant-message";
export type ProviderChannel = "voicemail" | "sms" | "email" | "video";

export type EmailAttachmentPayload = {
  filename: string;
  content: string;
};

export type SendRequest = {
  /** Untrusted classification request: the delivery boundary re-renders and verifies owned context. */
  ownerSmsService?: import("@/lib/messaging/owner-sms/service-context").OwnerServiceContext;
  approvedMessage?: ApprovedMessage;
  ownerId?: string;
  contactId?: string;
  idempotencyKey?: string;
  channel: ProviderChannel;
  to: string;
  from?: string;
  audioUrl?: string;
  body?: string;
  subject?: string;
  /** Public HTTPS URLs for Twilio MMS (MediaUrl). */
  mediaUrls?: string[];
  /** Base64-encoded files for Resend email attachments. */
  emailAttachments?: EmailAttachmentPayload[];
  campaignId: string;
  recipientId: string;
  stepId?: string;
};

export type SendResult = {
  uncertain?: boolean;
  ok: boolean;
  providerMessageId?: string;
  status: "sent" | "queued" | "mock_sent" | "failed" | "blocked";
  rawResponse?: unknown;
  error?: string;
};

export type WebhookEvent = {
  provider: string;
  externalId?: string;
  eventType:
    | "delivered"
    | "listened"
    | "failed"
    | "opt_out"
    | "callback"
    | "opened"
    | "clicked"
    | "replied"
    | "blocked"
    | "unknown";
  campaignId?: string;
  recipientId?: string;
  occurredAt: string;
  raw: Record<string, unknown>;
};

export interface ProviderAdapter {
  readonly id: string;
  readonly label: string;
  readonly channels: ProviderChannel[];
  send(request: SendRequest): Promise<SendResult>;
  parseWebhook?(
    raw: Record<string, unknown>,
    headers?: Record<string, string>,
  ): WebhookEvent | null;
}
