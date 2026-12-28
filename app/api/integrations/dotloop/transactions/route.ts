import { apiError, apiSuccess, withApiHandler } from "@/lib/api-response";
import { requireUserId } from "@/lib/auth";
import {
  DotloopReadError,
  readDotloopTransactions,
} from "@/lib/integrations/dotloop-transactions";
import { z } from "zod";

const positiveInteger = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number)
  .refine(Number.isSafeInteger);

/** Listing can refresh expired OAuth credentials. Require an explicit same-origin request. */
export const POST = withApiHandler(async (request) => {
  const ownerId = await requireUserId();
  const url = new URL(request.url);
  if (request.headers.get("origin") !== url.origin) {
    return apiError("Same-origin request required", { status: 403 });
  }
  const profile = positiveInteger
    .optional()
    .parse(url.searchParams.get("profile") ?? undefined);
  const page = positiveInteger.parse(url.searchParams.get("page") ?? "1");

  let response;
  try {
    response = apiSuccess(
      await readDotloopTransactions(ownerId, profile, page),
    );
  } catch (error) {
    response =
      error instanceof DotloopReadError
        ? apiError(error.message, { status: error.status })
        : apiError(
            "Dotloop could not load your transactions. Try again shortly.",
            { status: 502 },
          );
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
});
