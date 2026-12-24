import { INTERNAL_IDS } from "../billing/internal/policy";
export function managedSetupAllowed(owner: string, env: NodeJS.ProcessEnv = process.env) {
  return !!owner && env.MANAGED_MESSAGING_SETUP_ENABLED === "true" &&
    (owner===INTERNAL_IDS[1] || (env.MANAGED_MESSAGING_SETUP_OWNER_IDS ?? "").split(",").map(x => x.trim()).filter(Boolean).includes(owner));
}

