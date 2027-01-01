import { NextResponse } from "next/server";
import { processDeliveryWebhook } from "@/lib/delivery/webhook";
export async function POST(
  request: Request,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider } = await context.params;
  try {
    const result = await processDeliveryWebhook(request, provider);
    if (result.acknowledgement === "OK")
      return new NextResponse("OK", {
        status: result.status,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    return NextResponse.json(
      { result: result.result },
      { status: result.status },
    );
  } catch {
    return NextResponse.json(
      { error: "Delivery event processing unavailable" },
      { status: 503 },
    );
  }
}
