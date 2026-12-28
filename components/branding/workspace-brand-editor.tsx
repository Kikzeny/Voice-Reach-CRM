"use client";
import { useState, type CSSProperties } from "react";
import {
  BRAND_PALETTES,
  MYARI_COLORS,
  HexColor,
  contrast,
  workspaceTheme,
  type BrandColors,
} from "@/lib/branding/workspace-theme";
import type { BrandKit } from "@/lib/settings/brand-kit";
export function WorkspaceBrandPreview({
  colors,
  logoUrl = "",
  businessName = "Your business",
}: {
  colors: BrandColors;
  logoUrl?: string;
  businessName?: string;
}) {
  const theme = workspaceTheme(colors);
  return (
    <div
      aria-label="Workspace design preview"
      data-workspace-brand="custom"
      style={theme as CSSProperties}
      className="mt-5 overflow-hidden rounded-2xl border border-outline-variant/30 bg-ivory text-ink shadow-sm"
    >
      <p className="border-b border-outline-variant/20 bg-white px-4 py-3 text-xs text-taupe">
        DESIGN PREVIEW · Illustrative layout, not subscriber records
      </p>
      <div className="grid sm:grid-cols-[160px_1fr]">
        <aside className="workspace-brand-surface flex flex-wrap gap-2 border-b border-outline-variant/20 p-4 sm:flex-col sm:border-b-0 sm:border-r">
          <p className="w-full font-serif text-xl">MyARI</p>
          {logoUrl && (
            // Existing private Brand Kit preview. Do not export signed URLs or send to optimizers.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoUrl}
              alt="Your business logo preview"
              referrerPolicy="no-referrer"
              className="max-h-12 max-w-full object-contain"
            />
          )}
          <p className="w-full break-words text-sm">
            {businessName || "Your business"}
          </p>
          <span
            className="dashboard-nav-active rounded-xl px-3 py-2 text-sm"
            style={{
              background: theme["--workspace-primary"],
              color: theme["--workspace-on-primary"],
            }}
          >
            Dashboard
          </span>
          <span className="px-3 py-2 text-sm">Contacts</span>
          <span className="px-3 py-2 text-sm">Campaigns</span>
        </aside>
        <div className="min-w-0 space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wider text-taupe">
                A workspace that feels like you
              </p>
              <h3 className="mt-1 font-serif text-2xl">Your next chapter</h3>
            </div>
            <button
              type="button"
              disabled
              className="workspace-brand-button rounded-full px-4 py-2 text-sm"
              style={{
                background: theme["--workspace-primary"],
                color: theme["--workspace-on-primary"],
              }}
            >
              Primary action preview
            </button>
          </div>
          <section className="rounded-xl border border-outline-variant/20 bg-white p-4">
            <h4 className="font-serif text-lg">Your Growth Journey</h4>
            <p className="mt-1 text-sm text-taupe">
              Your saved goals and verified progress belong here.
            </p>
            <div
              className="mt-3 h-2 overflow-hidden rounded-full bg-champagne"
              aria-label="Illustrative progress, not actual account data"
            >
              <div
                className="workspace-brand-progress h-full w-2/5"
                style={{ background: theme["--workspace-primary"] }}
              />
            </div>
          </section>
          <div className="grid grid-cols-2 gap-3">
            <section
              className="workspace-brand-pipeline-heading rounded-xl bg-white p-3"
              style={{ borderTop: `3px solid ${theme["--workspace-chart"]}` }}
            >
              <h4 className="text-sm font-semibold">Active leads</h4>
              <p className="mt-2 text-sm text-taupe">Your contact cards</p>
            </section>
            <section className="rounded-xl bg-white p-3">
              <h4 className="text-sm font-semibold">Performance chart style</h4>
              <div
                className="mt-3 flex h-14 items-end gap-2"
                aria-label="Illustrative chart, not actual performance"
              >
                {[35, 65, 50, 85].map((height, i) => (
                  <span
                    key={i}
                    className="workspace-brand-chart w-5 rounded-t"
                    style={{
                      height: `${height}%`,
                      background: theme["--workspace-chart"],
                    }}
                  />
                ))}
              </div>
            </section>
          </div>
          <p
            role="alert"
            className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
          >
            Example warning: important alerts keep their standard status colors.
          </p>
        </div>
      </div>
    </div>
  );
}
export function WorkspaceBrandEditor({
  kit,
  onChange,
  logoUrl,
}: {
  kit: BrandKit;
  onChange: (kit: BrandKit) => void;
  logoUrl: string;
}) {
  const [preview, P] = useState(true);
  const valid = [kit.primaryColor, kit.secondaryColor, kit.accentColor].every(
    (c) => HexColor.safeParse(c).success,
  );
  const patch = (values: Partial<BrandKit>, paletteChanged = false) =>
    onChange({
      ...kit,
      ...values,
      ...(paletteChanged ? { approved: false } : {}),
    });
  const colors = {
    primaryColor: kit.primaryColor,
    secondaryColor: kit.secondaryColor,
    accentColor: kit.accentColor,
  };
  const vars = valid ? workspaceTheme(colors) : null;
  return (
    <section
      className="brand-card workspace-brand-editor"
      aria-labelledby="workspace-brand-title"
    >
      <p className="text-xs uppercase tracking-widest text-taupe">
        Personalized workspace
      </p>
      <h2 id="workspace-brand-title" className="mt-2 font-serif text-2xl">
        Make MyARI feel like your business.
      </h2>
      <p className="mt-2 text-sm text-taupe">
        Keep the MyARI layout and typography. Add your colors to supported
        navigation, actions, charts and Pipeline details. Your public MyARI
        website and other subscribers are unaffected.
      </p>
      <label className="workspace-brand-toggle mt-4 flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={kit.workspaceBrandingEnabled}
          onChange={(e) =>
            patch({ workspaceBrandingEnabled: e.target.checked })
          }
        />
        <span>
          Use my brand colors in my workspace. Available without an AI add-on.
        </span>
      </label>
      <div
        className="mt-5 grid gap-3 sm:grid-cols-2"
        aria-label="Curated brand palettes"
      >
        {BRAND_PALETTES.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-label={`Preview ${p.name}`}
            onClick={() => {
              patch(
                {
                  primaryColor: p.primaryColor,
                  secondaryColor: p.secondaryColor,
                  accentColor: p.accentColor,
                  workspaceBrandingEnabled: p.id !== "myari",
                },
                true,
              );
              P(true);
            }}
            className="rounded-xl border border-outline-variant/30 bg-white p-4 text-left"
          >
            <span className="mb-3 flex gap-2" aria-hidden>
              {[p.primaryColor, p.secondaryColor, p.accentColor].map(
                (color, i) => (
                  <span
                    key={i}
                    className="h-6 w-6 rounded-full border border-black/10"
                    style={{ background: color }}
                  />
                ),
              )}
            </span>
            <strong className="text-sm">{p.name}</strong>
            <span className="mt-1 block text-sm text-taupe">
              {p.description}
            </span>
          </button>
        ))}
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        {(["primaryColor", "secondaryColor", "accentColor"] as const).map(
          (key, i) => (
            <div key={key}>
              <label className="block text-sm font-medium">
                {["Primary", "Secondary", "Accent"][i]} HEX
                <input
                  aria-label={`${["Primary", "Secondary", "Accent"][i]} HEX`}
                  value={kit[key]}
                  maxLength={7}
                  onChange={(e) => patch({ [key]: e.target.value }, true)}
                  aria-invalid={!HexColor.safeParse(kit[key]).success}
                  className="mt-2 w-full rounded-xl border border-outline-variant/30 bg-white px-3 py-2.5 text-base"
                  spellCheck={false}
                />
              </label>
              <label className="mt-2 flex items-center gap-2 text-sm text-taupe">
                Color picker
                <input
                  aria-label={`${["Primary", "Secondary", "Accent"][i]} color picker`}
                  type="color"
                  value={
                    HexColor.safeParse(kit[key]).success
                      ? kit[key]
                      : MYARI_COLORS[key]
                  }
                  onChange={(e) => patch({ [key]: e.target.value }, true)}
                  className="h-9 w-12"
                />
              </label>
            </div>
          ),
        )}
      </div>
      {!valid && (
        <p role="alert" className="mt-3 text-sm text-error">
          Use six-digit HEX values. Your saved workspace has not changed.
        </p>
      )}
      {vars && (
        <p className="mt-3 text-sm text-taupe">
          Primary button contrast:{" "}
          {contrast(kit.primaryColor, vars["--workspace-on-primary"]).toFixed(
            2,
          )}
          :1. Text and chart accents are adjusted for legibility; warnings,
          errors and statuses keep their own colors.
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => P(!preview)}
          aria-expanded={preview}
          className="rounded-full border border-outline-variant/30 bg-white px-4 py-2 text-sm"
        >
          {preview ? "Hide workspace preview" : "Preview workspace"}
        </button>
        <button
          type="button"
          onClick={() => patch({ workspaceBrandingEnabled: false })}
          className="rounded-full px-4 py-2 text-sm underline"
        >
          Restore MyARI workspace theme
        </button>
      </div>
      {preview && valid && (
        <WorkspaceBrandPreview
          colors={kit.workspaceBrandingEnabled ? colors : MYARI_COLORS}
          logoUrl={logoUrl}
          businessName={kit.businessName}
        />
      )}
      <p className="mt-4 text-sm font-medium">
        Preview only until you choose “Save all changes” below. Restoring MyARI
        changes only your workspace styling; your logo, marketing colors and
        content remain saved.
      </p>
      <p className="mt-2 text-sm text-taupe">
        Your existing logo upload below is reused. Saved colors also inform
        supported branded flyer artwork. Existing newsletter campaign steps
        remain text-based; this does not add HTML newsletter sending or alter
        approved messages. Mortgage PDF templates retain their validated
        presentation.
      </p>
    </section>
  );
}
