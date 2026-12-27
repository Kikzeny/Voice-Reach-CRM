import "server-only";
import { getValidDotloopAccessToken } from "@/lib/integrations/dotloop";
import { DotloopError } from "@/lib/integrations/dotloop-lifecycle";
import { z } from "zod";

const DOTLOOP_API_URL = "https://api-gateway.dotloop.com/public/v2";
const LOOPS_PER_PAGE = 20;

const profileList = z.object({
  data: z.array(
    z.object({
      id: z.number().int().positive(),
      name: z.string(),
      default: z.boolean().optional(),
    }),
  ),
});

const loopList = z.object({
  meta: z.object({ total: z.number().int().nonnegative() }),
  data: z.array(
    z.object({
      id: z.number().int().positive(),
      name: z.string(),
      status: z.string().nullish(),
      loopUrl: z.string().nullish(),
    }),
  ),
});

export type DotloopTransactions = {
  profiles: { id: number; name: string }[];
  profileId: number | null;
  page: number;
  hasNext: boolean;
  loops: {
    id: number;
    name: string;
    status: string | null;
    href: string | null;
  }[];
};

export class DotloopReadError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function readDotloop(path: string, accessToken: string) {
  const response = await fetch(`${DOTLOOP_API_URL}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 401 || response.status === 403) {
    throw new DotloopReadError(
      "Reconnect Dotloop and authorize access to your profiles and loops.",
      409,
    );
  }
  if (response.status === 429) {
    throw new DotloopReadError(
      "Dotloop is limiting requests. Try again shortly.",
      429,
    );
  }
  if (!response.ok)
    throw new DotloopReadError(
      "Dotloop could not load your transactions. Try again shortly.",
      502,
    );
  return response.json();
}

function loopLink(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      ["app.dotloop.com", "www.dotloop.com", "dotloop.com"].includes(
        url.hostname,
      )
    ) {
      return url.href;
    }
  } catch {
    return null;
  }
  return null;
}

export async function readDotloopTransactions(
  ownerId: string,
  requestedProfileId: number | undefined,
  page: number,
): Promise<DotloopTransactions> {
  let accessToken: string;
  try {
    accessToken = await getValidDotloopAccessToken(ownerId);
  } catch (error) {
    if (error instanceof DotloopError) {
      if (error.code === "dotloop_operation_busy") {
        throw new DotloopReadError(
          "Dotloop authorization is being updated. Try again shortly.",
          409,
        );
      }
      if (error.code === "dotloop_reconnect_required") {
        throw new DotloopReadError(
          "Reconnect Dotloop in Settings to view your transactions.",
          409,
        );
      }
    }
    throw new DotloopReadError(
      "Dotloop authorization could not be checked. Try again shortly.",
      503,
    );
  }

  const { data } = profileList.parse(
    await readDotloop("/profile", accessToken),
  );
  const profiles = data.map(({ id, name }) => ({ id, name }));
  const profile =
    requestedProfileId === undefined
      ? (data.find((entry) => entry.default) ?? data[0])
      : data.find((entry) => entry.id === requestedProfileId);
  if (!profile) {
    if (requestedProfileId !== undefined)
      throw new DotloopReadError("That Dotloop profile is not available.", 404);
    return { profiles, profileId: null, page, hasNext: false, loops: [] };
  }

  const query = new URLSearchParams({
    batch_size: String(LOOPS_PER_PAGE),
    batch_number: String(page),
    sort: "updated:desc",
  });
  const result = loopList.parse(
    await readDotloop(`/profile/${profile.id}/loop?${query}`, accessToken),
  );
  return {
    profiles,
    profileId: profile.id,
    page,
    hasNext: page * LOOPS_PER_PAGE < result.meta.total,
    loops: result.data.map(({ id, name, status, loopUrl }) => ({
      id,
      name,
      status: status ?? null,
      href: loopLink(loopUrl),
    })),
  };
}
