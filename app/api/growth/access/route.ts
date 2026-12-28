import { growthHandler } from "@/lib/growth/server";
import { apiOk } from "@/lib/api-response";
export const GET = growthHandler(async () => apiOk({ enabled: true }));
