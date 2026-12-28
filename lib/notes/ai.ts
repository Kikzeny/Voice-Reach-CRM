import { z } from "zod";
import { parseJsonFromLlm } from "@/lib/ai/parse-output";
export const AI_ACTIONS = [
  "Summarize & suggest actions",
  "Improve writing",
  "Extract tasks",
  "Identify follow-ups",
  "Organize meeting notes",
  "Buyer consultation summary",
  "Seller consultation summary",
  "Draft follow-up message",
  "Suggest relevant campaign",
  "Generate meeting agenda",
] as const;
const Evidence = z.object({
  text: z.string().min(1).max(2000),
  quote: z.string().min(1).max(2000),
});
export const SummarySchema = z.object({
  overview: z.string().min(1).max(3000),
  discussion: z.array(Evidence).max(15),
  preferences: z.array(Evidence).max(15),
  decisions: z.array(Evidence).max(15),
  commitments: z.array(Evidence).max(15),
  questions: z.array(z.string().max(1000)).max(15),
  suggestions: z
    .array(
      z.object({
        title: z.string().min(1).max(200),
        description: z.string().max(2000),
        quote: z.string().min(1).max(2000),
      }),
    )
    .max(12),
  draft: z.string().max(8000).default(""),
});
export type NoteSummary = z.infer<typeof SummarySchema>;
export function validateSummary(raw: unknown, source: string): NoteSummary {
  const value = typeof raw === "string" ? parseJsonFromLlm(raw) : raw;
  const parsed = SummarySchema.parse(value);
  // Quotes must be exact substrings; never accept invented evidence. This establishes traceability,
  // not semantic correctness. The entire output remains explicitly unverified until human review.
  for (const point of [
    ...parsed.discussion,
    ...parsed.preferences,
    ...parsed.decisions,
    ...parsed.commitments,
    ...parsed.suggestions,
  ])
    if (!source.includes(point.quote)) throw Error("UNGROUNDED_RESPONSE");
  return parsed;
}
