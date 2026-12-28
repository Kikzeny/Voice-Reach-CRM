"use client";
import { useUser } from "@clerk/nextjs";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  workspaceTheme,
  HexColor,
  type BrandColors,
} from "@/lib/branding/workspace-theme";
import "./workspace-branding.css";
type Saved = {
  ownerId: string;
  enabled: boolean;
  colors: BrandColors;
  businessName: string;
  logoUrl: string;
};
const Branding = createContext<Saved | null>(null);
export function WorkspaceBrandProvider({ children }: { children: ReactNode }) {
  const { user } = useUser(),
    owner = user?.id;
  const [state, S] = useState<Saved | null>(null);
  useEffect(() => {
    S(null);
    if (!owner) return;
    let live = true,
      serial = 0,
      controller: AbortController | undefined;
    const refresh = async () => {
      const attempt = ++serial;
      controller?.abort();
      controller = new AbortController();
      try {
        const r = await fetch("/api/settings/workspace-branding", {
            cache: "no-store",
            signal: controller.signal,
            headers: { "X-MyARI-Owner": owner },
          }),
          d = await r.json();
        if (!live || attempt !== serial) return;
        if (!r.ok || d.success !== true || d.ownerId !== owner) throw Error();
        if (
          ![
            d.colors?.primaryColor,
            d.colors?.secondaryColor,
            d.colors?.accentColor,
          ].every((v) => HexColor.safeParse(v).success)
        )
          throw Error();
        S({
          ownerId: owner,
          enabled: d.enabled === true,
          colors: d.colors,
          businessName:
            typeof d.businessName === "string" ? d.businessName : "",
          logoUrl:
            typeof d.logoUrl === "string" && d.logoUrl.startsWith("https://")
              ? d.logoUrl
              : "",
        });
      } catch {
        if (live && attempt === serial) S(null);
      }
    };
    const saved = (event: Event) => {
      if ((event as CustomEvent).detail?.ownerId === owner) void refresh();
    };
    void refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("myari:settings-saved", saved);
    const timer = setInterval(refresh, 55 * 60 * 1000);
    return () => {
      live = false;
      serial++;
      controller?.abort();
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("myari:settings-saved", saved);
    };
  }, [owner]);
  const active = owner && state?.ownerId === owner ? state : null;
  return (
    <Branding.Provider value={active}>
      <div
        data-workspace-brand={active?.enabled ? "custom" : "myari"}
        style={
          active?.enabled
            ? (workspaceTheme(active.colors) as CSSProperties)
            : undefined
        }
      >
        {children}
      </div>
    </Branding.Provider>
  );
}
/** Carry the same authorized workspace variables into portals without a second theme store. */
export function useWorkspaceBrandStyle(useSelectedPalette = false) {
  const saved = useContext(Branding);
  return saved && (saved.enabled || useSelectedPalette)
    ? (workspaceTheme(saved.colors) as CSSProperties)
    : undefined;
}
export function WorkspaceBusinessLogo() {
  const saved = useContext(Branding),
    [failed, F] = useState("");
  if (!saved?.enabled || (!saved.logoUrl && !saved.businessName)) return null;
  return (
    <div className="mx-5 mb-4 rounded-xl border border-outline-variant/20 bg-white px-3 py-3">
      <p className="mb-2 text-[11px] uppercase tracking-wider text-taupe">
        Your workspace
      </p>
      {saved.logoUrl && failed !== saved.logoUrl ? (
        // Signed private image from the existing owner-scoped Brand Kit service. Never sent to image optimization.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={saved.logoUrl}
          alt={
            saved.businessName
              ? `${saved.businessName} logo`
              : "Your business logo"
          }
          referrerPolicy="no-referrer"
          className="max-h-14 max-w-full object-contain"
          onError={() => F(saved.logoUrl)}
        />
      ) : null}
      {saved.businessName && (
        <p className="mt-2 break-words text-sm font-medium text-ink">
          {saved.businessName}
        </p>
      )}
    </div>
  );
}
