const assert = require("node:assert/strict"),
  { fixture } = require("./campaign-audit/harness.cjs");
(async () => {
  const f = fixture(),
    m = f.load("lib/branding/workspace-theme"),
    { BrandKitSchema, emptyBrandKit } = f.load("lib/settings/brand-kit");
  let checks = 0;
  const ok = (v) => {
    assert(v);
    checks++;
  };
  ok(emptyBrandKit().workspaceBrandingEnabled === false);
  ok(emptyBrandKit().accentColor === "#9A7B4F");
  ok(
    BrandKitSchema.parse({ primaryColor: "#123456" })
      .workspaceBrandingEnabled === false,
  );
  ok(!BrandKitSchema.safeParse({ accentColor: "red;display:none" }).success);
  ok(!BrandKitSchema.safeParse({ workspaceBrandingEnabled: "true" }).success);
  for (const palette of m.BRAND_PALETTES) {
    const vars = m.workspaceTheme(palette);
    ok(m.contrast(palette.primaryColor, vars["--workspace-on-primary"]) >= 4.5);
    ok(m.contrast(vars["--workspace-accent-ink"], "#FFFFFF") >= 4.5);
    ok(m.contrast(vars["--workspace-primary-ink"], "#FFFEF9") >= 4.5);
    ok(m.contrast(vars["--workspace-chart"], "#FFFFFF") >= 3);
    ok(m.contrast("#1A1A1A", vars["--workspace-soft"]) >= 4.5);
  }
  for (const color of [
    "#000000",
    "#FFFFFF",
    "#777777",
    "#888888",
    "#00FF00",
    "#FFFF00",
    "#FF00FF",
    "#123456",
  ]) {
    const vars = m.workspaceTheme({
      primaryColor: color,
      secondaryColor: color,
      accentColor: color,
    });
    ok(m.contrast(color, vars["--workspace-on-primary"]) >= 4.5);
    ok(
      m.contrast(
        color,
        m.materialTheme({
          primaryColor: color,
          secondaryColor: color,
          accentColor: color,
        }).ink,
      ) >= 4.5,
    );
  }
  const db = f.stubs["@/lib/supabaseAdmin"].supabaseAdmin;
  db.storage = {
    from: () => ({
      createSignedUrl: async (path) => ({
        data: { signedUrl: "https://private.example.test/" + path },
        error: null,
      }),
    }),
  };
  f.stubs["@clerk/nextjs/server"] = {
    auth: async () => ({ userId: f.owner }),
    clerkClient: async () => ({
      users: {
        getUser: async () => ({
          emailAddresses: [{ emailAddress: "synthetic@example.test" }],
        }),
        updateUser: async () => ({}),
      },
    }),
  };
  f.stubs["@/lib/billing/read-subscription"] = {
    readSubscriptionStatus: async () => ({
      verified: true,
      status: "trialing",
    }),
  };
  f.stubs["@/lib/settings/live-integration-status"] = {
    applyLiveIntegrationStatus: async (_owner, rows) => rows,
  };
  f.stubs["@/lib/billing/plan-limits"] = { getPlanUsage: async () => null };
  const defaults = f.load("lib/settings/defaults").DEFAULT_SETTINGS;
  const rows = new Map();
  let conflict = false;
  db.rpc = async (name, p) => {
    assert.equal(name, "save_subscriber_settings");
    if (conflict) return { error: { message: "SETTINGS_CONFLICT" } };
    const old = rows.get(p.p_owner);
    if (old && old.updatedAt !== p.p_expected)
      return { error: { message: "SETTINGS_CONFLICT" } };
    rows.set(p.p_owner, p.p_settings);
    f.tables.audit_logs.push({
      id: f.id(f.tables.audit_logs.length + 500),
      owner_id: p.p_owner,
      action: "SETTINGS_SAVED",
      entity_type: "user_settings",
      created_at: new Date(
        Date.now() + f.tables.audit_logs.length,
      ).toISOString(),
      metadata: { settings: p.p_settings },
    });
    return { data: p.p_settings, error: null };
  };
  const settings = f.load("app/api/settings/route"),
    theme = f.load("app/api/settings/workspace-branding/route");
  const read = () =>
    theme.GET(new Request("https://qa.test/api/settings/workspace-branding"));
  const post = (settings) =>
    new Request("https://qa.test/api/settings", {
      method: "POST",
      body: JSON.stringify({ settings }),
    });
  for (const [i, owner] of [f.owner, "qa-tenant-b"].entries()) {
    f.actor(owner);
    const state = {
      ...structuredClone(defaults),
      profile: { ...defaults.profile, fullName: "Synthetic branding" },
      brandKit: {
        ...emptyBrandKit(),
        ...m.BRAND_PALETTES[i + 1],
        workspaceBrandingEnabled: true,
        businessName: owner,
        logoPath: owner + "/branding/" + f.id(i + 50) + ".png",
        email: "not-for-workspace-response@example.test",
      },
    };
    state.billing.subscriptionStatus = "active";
    const saved = await settings.POST(post(state));
    ok(saved.status === 200);
    const j = await saved.json();
    ok(j.settings.billing.subscriptionStatus !== "active");
    const readState = await read();
    ok(readState.status === 200);
    ok(readState.headers.get("cache-control").includes("no-store"));
    const d = await readState.json();
    ok(
      d.ownerId === owner &&
        d.colors.primaryColor === state.brandKit.primaryColor,
    );
    ok(d.logoUrl.includes(owner + "/branding/"));
    ok(!JSON.stringify(d).includes("not-for-workspace-response"));
  }
  f.actor(f.owner);
  ok(
    (await (await read()).json()).colors.primaryColor ===
      m.BRAND_PALETTES[1].primaryColor,
  );
  ok(
    (
      await theme.GET(
        new Request("https://qa.test/api/settings/workspace-branding", {
          headers: { "X-MyARI-Owner": "qa-tenant-b" },
        }),
      )
    ).status === 404,
  );
  const current = structuredClone(rows.get(f.owner));
  conflict = true;
  ok(
    (
      await settings.POST(
        post({
          ...current,
          brandKit: { ...current.brandKit, ...m.BRAND_PALETTES[3] },
        }),
      )
    ).status === 409,
  );
  ok(
    (await (await read()).json()).colors.primaryColor ===
      m.BRAND_PALETTES[1].primaryColor,
  );
  conflict = false;
  ok(
    (
      await settings.POST(
        post({
          ...current,
          brandKit: {
            ...current.brandKit,
            accentColor: "url(javascript:alert(1))",
          },
        }),
      )
    ).status === 400,
  );
  ok(
    (
      await settings.POST(
        post({
          ...current,
          brandKit: {
            ...current.brandKit,
            logoPath: "qa-tenant-b/branding/" + f.id(50) + ".png",
          },
        }),
      )
    ).status === 400,
  );
  ok(
    (
      await settings.POST(
        post({
          ...current,
          brandKit: { ...current.brandKit, workspaceBrandingEnabled: false },
        }),
      )
    ).status === 200,
  );
  const reset = await (await read()).json();
  ok(reset.enabled === false);
  ok(reset.colors.primaryColor === current.brandKit.primaryColor);
  f.actor(null);
  ok((await read()).status === 401);
  f.actor(f.owner);
  const svg = await f.load("lib/assistant/flyer").flyerSvg(f.owner, {
    action: { kind: "flyer", layout: "minimal", includeHeadshot: false },
    preview: {
      brand: {
        ...emptyBrandKit(),
        ...m.BRAND_PALETTES[2],
        businessName: "<script>synthetic</script>",
      },
      headline: "Synthetic listing",
      address: "Example address",
      description: "Example text",
      partners: [],
    },
  });
  ok(svg.includes(m.BRAND_PALETTES[2].secondaryColor));
  ok(svg.includes(m.BRAND_PALETTES[2].primaryColor));
  ok(!svg.includes("<script>"));
  const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL =
      "https://jojgdfpmaxvbhobjrsbm.supabase.co";
    const config = f.load("next.config.ts").default;
    const headers = await config.headers();
    const csp = headers
      .find((x) => x.source === "/dashboard")
      .headers.find((x) => x.key === "Content-Security-Policy").value;
    ok(csp.includes("https://jojgdfpmaxvbhobjrsbm.supabase.co"));
    ok(!csp.includes("*.supabase.co"));
    ok(!headers.some((x) => x.source === "/"));
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://unsafe.example.test";
    ok(
      !(await config.headers())[0].headers[0].value.includes(
        "unsafe.example.test",
      ),
    );
  } finally {
    if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl;
  }
  ok(
    f.tables.outbound_messages.length === 0 &&
      f.tables.campaign_recipients.length === 0,
  );
  console.log(
    JSON.stringify({
      result: "PASS",
      checks,
      scope:
        "Actual color, schema, Settings persistence and API code; synthetic auth, settings RPC, private signing and billing boundaries. Trial/no-AI access, CAS, reset, cross-tenant isolation, flyer and no sends.",
    }),
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
