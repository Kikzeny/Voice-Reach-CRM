import { growthHandler, saveGrowth } from "@/lib/growth/server";
export const POST = growthHandler(saveGrowth);
