import { growthHandler, getGrowth } from "@/lib/growth/server";
export const dynamic = "force-dynamic";
export const GET = growthHandler(getGrowth);
