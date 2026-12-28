"use client";
import { useCallback, useSyncExternalStore } from "react";
import { useUser } from "@clerk/nextjs";
const EVENT = "myari:financial-privacy";
const memory = new Map<string, boolean>();
const keyFor = (owner: string) => `${EVENT}:${owner}`;
function read(owner: string) {
  if (!owner) return false;
  try {
    const stored = sessionStorage.getItem(keyFor(owner));
    if (stored !== null) return stored === "true";
  } catch {}
  return memory.get(owner) ?? false;
}
function subscribe(listener: () => void) {
  window.addEventListener(EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}
/** Temporary presentation preference only; no financial data, entitlement or database writes. */
export function useFinancialPrivacy() {
  const { user } = useUser();
  const owner = user?.id ?? "";
  const hidden = useSyncExternalStore(
    subscribe,
    () => read(owner),
    () => false,
  );
  const setHidden = useCallback(
    (value: boolean | ((previous: boolean) => boolean)) => {
      if (!owner) return;
      const next = typeof value === "function" ? value(read(owner)) : value;
      memory.set(owner, next);
      try {
        sessionStorage.setItem(keyFor(owner), String(next));
      } catch {}
      window.dispatchEvent(new Event(EVENT));
    },
    [owner],
  );
  return [hidden, setHidden] as const;
}
export function useFinancialMoney() {
  const [hidden] = useFinancialPrivacy();
  return useCallback(
    (cents: number) =>
      hidden
        ? "Hidden"
        : new Intl.NumberFormat("en-US", {
            style: "currency",
            currency: "USD",
          }).format(cents / 100),
    [hidden],
  );
}
