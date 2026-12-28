import { contactMarket, type ContactSegment } from "./lifecycle";
export type PipelineStage = Exclude<ContactSegment, "all">;
/** Keep the existing type-based market classification; never change consent or enrollment. */
export function typeForPipelineStage(
  type: string | null | undefined,
  stage: PipelineStage,
) {
  const market = contactMarket(type);
  const prefix =
    market === "commercial"
      ? "Commercial"
      : market === "residential"
        ? "Residential"
        : "";
  if (stage === "past-client")
    return prefix ? `${prefix} Past Client` : "Past Client";
  if (stage === "active-lead")
    return prefix ? `Active ${prefix} Lead` : "Active Lead";
  return prefix ? `${prefix} Lead` : "Cold Lead";
}
export const CONTACT_PIPELINE_HREF =
  "/dashboard/contacts?view=pipeline&segment=active-lead";
