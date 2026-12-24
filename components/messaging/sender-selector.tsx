"use client";
import { UserButton, useSession, useSessionList } from "@clerk/nextjs";
import { useState } from "react";

export function SenderSelector({ activeBrand }: { activeBrand: string }) {
  const { session } = useSession();
  const { sessions, setActive, isLoaded } = useSessionList();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const choices = (sessions ?? []).filter((s) => s.status === "active");
  async function select(id: string) {
    if (!setActive || !choices.some((s) => s.id === id) || id === session?.id)
      return;
    setBusy(true);
    try {
      await setActive({ session: id });
      window.location.replace("/dashboard/settings/messaging");
    } catch {
      setNotice("Could not switch workspaces. Sign in to that account again.");
      setBusy(false);
    }
  }
  return (
    <section className="mx-auto mt-4 max-w-5xl rounded-2xl border bg-white p-5">
      <label className="grid gap-2 text-sm font-semibold">
        Sender workspace
        <select
          className="min-h-11 min-w-0 rounded-lg border px-3"
          value={session?.id ?? ""}
          disabled={!isLoaded || busy || choices.length < 2}
          onChange={(e) => void select(e.target.value)}
        >
          {choices.map((s) => (
            <option key={s.id} value={s.id}>
              {s.id === session?.id && activeBrand !== "Current workspace"
                ? activeBrand
                : s.user?.primaryEmailAddress?.emailAddress?.toLowerCase() ===
                    "hello@myari.io"
                  ? "MyARI business communications"
                  : s.user?.primaryEmailAddress?.emailAddress ||
                    (s.id === session?.id ? activeBrand : "Signed-in workspace")}
            </option>
          ))}
        </select>
      </label>
      <p className="mt-2 text-sm">
        Each workspace has its own sender, contacts, permissions and budget.
        Save changes before switching.
      </p>
      {isLoaded && !busy && (
        <div className="mt-3 flex items-center gap-3 border-t pt-3">
          <UserButton />
          <p className="min-w-0 text-sm">
            Open your profile here and choose <strong>Add account</strong> to
            sign in to another workspace. If that option is unavailable, use
            <strong> Account menu → Log out</strong> and sign in with the other account.
          </p>
        </div>
      )}
      {notice && <p role="alert">{notice}</p>}
    </section>
  );
}
