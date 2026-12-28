import { z } from "zod";
export const INTERNAL_IDS = ["user_3K3RSKGuUrGj35waMWovWke7S9K","user_3LbCsPoH76YvWJhXwzhHPzltnoR"] as const;
export const FOUNDER_ID = INTERNAL_IDS[0];
export const isInternalIdentity=(owner:string)=>INTERNAL_IDS.some(id=>id===owner);
export const DailyLimits=z.object({sms:z.number().int().min(0).max(1000000),email:z.number().int().min(0).max(1000000),voicemail:z.number().int().min(0).max(1000000),ai:z.number().int().min(0).max(1000000)}).strict();
export const PolicyChange=z.object({ownerId:z.enum(INTERNAL_IDS),expectedVersion:z.number().int().min(0),enabled:z.boolean(),dailyLimits:DailyLimits,monthlyBudgetMicros:z.number().int().min(0).max(10000000000),reason:z.string().trim().min(10).max(500)}).strict();
export const INITIAL_INTERNAL_POLICY={dailyLimits:{sms:10000,email:10000,voicemail:10000,ai:10000},monthlyBudgetMicros:100000000,monthlyNumericalLimits:null,spendingApproved:false};
export function warnings(used:number,limit:number){return limit>0?[75,90].filter(p=>used*100>=limit*p):[];}
