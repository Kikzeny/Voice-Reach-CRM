import { managedSmsWebhook } from "@/lib/messaging/isv/webhook";

export const POST = (request: Request) => managedSmsWebhook(request, "customer-care");
