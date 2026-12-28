import { growthHandler, exportGrowth } from "@/lib/growth/server";
export const GET = growthHandler(exportGrowth);
