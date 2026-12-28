import "server-only";
import { z } from "zod";
export const CareEvidence=z.object({
 action:z.literal("record"),requestId:z.string().uuid(),service:z.boolean(),
 method:z.enum(["web_form","crm_checkbox","verbal","written"]),capturedAt:z.string().datetime({offset:true}),
 permissionProof:z.string().trim().min(8).max(1000),agentCheckIn:z.boolean().optional(),
 confirmationEvidence:z.string().trim().min(8).max(1000),disclosureVersion:z.string().trim().min(1).max(100),
}).strict();
export const CareConsentAction=z.discriminatedUnion("action",[
 CareEvidence,
 z.object({action:z.enum(["approve","reject","revoke"]),receiptId:z.string().uuid(),verificationAttested:z.literal(true),reviewReference:z.string().trim().min(8).max(1000)}).strict(),
]);
