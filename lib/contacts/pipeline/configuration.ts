import { z } from "zod";
export const GroupBy = z.enum([
  "none",
  "relationship",
  "category",
  "source",
  "tags",
]);
export const CardField = z.enum([
  "type",
  "property",
  "value",
  "commission",
  "transactionValue",
  "followup",
  "appointment",
  "campaign",
  "activity",
  "tags",
]);
export const PipelineView = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(60),
    groupBy: GroupBy.default("none"),
    density: z.enum(["compact", "expanded", "signature"]).default("compact"),
    fields: z.array(CardField).max(10).default(["type", "property", "tags"]),
    collapsedStages: z.array(z.string().uuid()).max(30).default([]),
    expandedGroups: z.array(z.string().max(400)).max(100).optional(),
  })
  .strict();
export const PipelinePreferences = z
  .object({
    activeViewId: z.string().uuid().nullable().default(null),
    views: z.array(PipelineView).max(10).default([]),
  })
  .strict()
  .refine(
    (v) => new Set(v.views.map((x) => x.id)).size === v.views.length,
    "View IDs must be unique",
  );
export type SavedPipelineView = z.infer<typeof PipelineView>;
export const PipelineQuery = z
  .object({
    groupBy: GroupBy.default("none"),
    groupPage: z.coerce.number().int().min(1).max(100000).default(1),
    stageId: z.string().uuid().optional(),
    groupKey: z.string().max(400).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(25),
    sort: z.enum(["name-asc", "name-desc", "recent"]).default("name-asc"),
    q: z.string().max(512).optional(),
    search: z.string().max(512).optional(),
    segment: z
      .enum(["all", "cold-lead", "active-lead", "past-client"])
      .optional(),
    type: z.string().max(200).optional(),
    source: z.string().max(300).optional(),
    category: z.string().max(40).optional(),
    compliance: z.enum(["all", "valid", "pending", "blocked"]).optional(),
    activity: z.enum(["all", "7", "30", "none"]).optional(),
  })
  .strict();
const uuid = z.string().uuid(),
  version = z.number().int().min(1),
  systemStage = z.enum(["cold-lead", "active-lead", "past-client"]);
export const PipelineMutation = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("initialize"),
      operationId: uuid,
      data: z.object({}).strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal("save"),
      operationId: uuid,
      data: z
        .object({
          id: uuid,
          expectedVersion: z.number().int().min(0),
          name: z.string().trim().min(1).max(80),
          color: z.string().regex(/^#[\da-f]{6}$/i),
          systemStage,
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal("archive"),
      operationId: uuid,
      data: z.object({ id: uuid, expectedVersion: version }).strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal("reorder"),
      operationId: uuid,
      data: z
        .object({
          stages: z
            .array(z.object({ id: uuid, version }).strict())
            .min(3)
            .max(30),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal("move"),
      operationId: uuid,
      data: z
        .object({
          contactId: uuid,
          stageId: uuid,
          expectedType: z.string().max(200).nullable(),
          expectedPositionVersion: z.number().int().min(0),
        })
        .strict(),
    })
    .strict(),
]);
export const customizationEnabled = () =>
  process.env.PIPELINE_CUSTOMIZATION_ENABLED === "true";
