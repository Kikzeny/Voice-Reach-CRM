import { managedDeliveryWebhook } from "@/lib/messaging/isv/delivery-webhook";

export const POST = (request: Request) => managedDeliveryWebhook(request, "customer-care");
