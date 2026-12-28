/* Actual Brand Kit editor, workspace provider and API routes; synthetic authenticated boundaries only. */
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  assert = require("node:assert/strict"),
  esbuild = require("esbuild");
const { fixture } = require("./campaign-audit/harness.cjs");
(async () => {
  const f = fixture(),
    db = f.stubs["@/lib/supabaseAdmin"].supabaseAdmin;
  let actor = f.owner,
    fail = false,
    origin,
    saves = 0,
    serial = 0;
  const rows = new Map(),
    assets = new Map();
  const defaults = f.load("lib/settings/defaults").DEFAULT_SETTINGS,
    empty = f.load("lib/settings/brand-kit").emptyBrandKit;
  for (const owner of [f.owner, "synthetic-owner-b"]) {
    const settings = {
      ...structuredClone(defaults),
      profile: { ...defaults.profile, fullName: "Synthetic Brand" },
      brandKit: {
        ...empty(),
        businessName:
          owner === f.owner ? "Example Coastal Realty" : "Private Business B",
      },
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    rows.set(owner, settings);
    f.tables.audit_logs.push({
      id: f.id(++serial),
      owner_id: owner,
      action: "SETTINGS_SAVED",
      entity_type: "user_settings",
      created_at: "2026-01-01",
      metadata: { settings },
    });
  }
  f.stubs["@clerk/nextjs/server"] = {
    auth: async () => ({ userId: actor }),
    clerkClient: async () => ({
      users: {
        getUser: async () => ({
          emailAddresses: [{ emailAddress: "synthetic@example.test" }],
          firstName: "Synthetic",
          lastName: "Brand",
          twoFactorEnabled: false,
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
    applyLiveIntegrationStatus: async (_o, rows) => rows,
  };
  f.stubs["@/lib/billing/plan-limits"] = { getPlanUsage: async () => null };
  db.rpc = async (name, p) => {
    assert.equal(name, "save_subscriber_settings");
    saves++;
    if (fail) {
      fail = false;
      return { error: { message: "synthetic outage" } };
    }
    if (rows.get(p.p_owner)?.updatedAt !== p.p_expected)
      return { error: { message: "SETTINGS_CONFLICT" } };
    rows.set(p.p_owner, p.p_settings);
    f.tables.audit_logs.push({
      id: f.id(++serial),
      owner_id: p.p_owner,
      action: "SETTINGS_SAVED",
      entity_type: "user_settings",
      created_at: new Date(Date.now() + serial).toISOString(),
      metadata: { settings: p.p_settings },
    });
    return { data: p.p_settings, error: null };
  };
  db.storage = {
    from: () => ({
      upload: async (p, bytes) => {
        assets.set(p, bytes);
        return { error: null };
      },
      createSignedUrl: async (p) => ({
        data: {
          signedUrl:
            "https://private.synthetic.example/" + encodeURIComponent(p),
        },
        error: null,
      }),
    }),
  };
  const settingsRoute = f.load("app/api/settings/route"),
    routes = {
      "GET /api/settings": settingsRoute.GET,
      "POST /api/settings": settingsRoute.POST,
      "GET /api/settings/workspace-branding": f.load(
        "app/api/settings/workspace-branding/route",
      ).GET,
      "GET /api/settings/brand-kit": f.load("app/api/settings/brand-kit/route")
        .GET,
      "POST /api/settings/brand-kit/assets": f.load(
        "app/api/settings/brand-kit/assets/route",
      ).POST,
    };
  const stubs = {
    "@clerk/nextjs": `import {useSyncExternalStore} from 'react';window.__syntheticOwner='${f.owner}';const subscribe=f=>{window.addEventListener('synthetic-owner',f);return()=>window.removeEventListener('synthetic-owner',f)};export const useUser=()=>({user:{id:useSyncExternalStore(subscribe,()=>window.__syntheticOwner)},isLoaded:true});`,
    "next/link": `import React from 'react';export default p=>React.createElement('a',p,p.children);`,
    "next/image": `import React from 'react';export default function Image({unoptimized,priority,fill,...p}){return React.createElement('img',p)}`,
    "@/components/billing/ai-usage": `export const AiUsagePanel=()=>null;`,
  };
  const source = `import React,{useEffect,useState} from 'react';import{createRoot}from'react-dom/client';import{useUser}from'@clerk/nextjs';import{WorkspaceBrandProvider,WorkspaceBusinessLogo}from'./components/branding/workspace-brand-provider';import{BrandKitPanel}from'./components/settings/brand-kit-panel';import{fetchSettings,persistSettings}from'./lib/settings/storage';function App(){const {user}=useUser();const[s,S]=useState(null),[notice,N]=useState(''),[busy,B]=useState(false);useEffect(()=>{S(null);fetchSettings().then(d=>S(d.settings))},[user.id]);async function save(){if(busy)return;B(true);N('Saving');try{const d=await persistSettings(s);S(d.settings);window.dispatchEvent(new CustomEvent('myari:settings-saved',{detail:{ownerId:user.id}}));N('Saved by server')}catch(e){N(e.message+' — not saved')}finally{B(false)}}return <><div id="outside-scope" className="bg-ivory p-3 text-sm">Synthetic Brand Kit acceptance · No customer data · No sending</div><WorkspaceBrandProvider><div className="bg-cream p-4 sm:p-8"><div className="mb-5 flex flex-wrap items-center gap-3"><strong className="font-serif text-2xl">MyARI</strong><span className="dashboard-nav-active rounded-xl px-4 py-2" style={{background:'#A77B58',color:'white'}}>Dashboard</span><button className="bg-rose-gold-deep rounded-full px-4 py-2 text-white" onClick={save} disabled={!s||busy}>{busy?'Saving':'Save all changes'}</button><span role="status">{notice}</span></div><WorkspaceBusinessLogo/>{s?<BrandKitPanel settings={s} onChange={brandKit=>S({...s,brandKit})}/>:<p>Loading saved Brand Kit</p>}</div></WorkspaceBrandProvider></>};createRoot(document.getElementById('app')).render(<App/>);`;
  const built = await esbuild.build({
    stdin: { contents: source, resolveDir: process.cwd(), loader: "tsx" },
    bundle: true,
    write: false,
    platform: "browser",
    jsx: "automatic",
    loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [
      {
        name: "synthetic-boundaries",
        setup(b) {
          b.onResolve({ filter: /.*/ }, (a) =>
            stubs[a.path] ? { path: a.path, namespace: "stub" } : undefined,
          );
          b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({
            contents: stubs[a.path],
            loader: "js",
            resolveDir: process.cwd(),
          }));
        },
      },
    ],
  });
  const css = fs.readFileSync(
    process.env.WORKSPACE_BRAND_CSS || "/tmp/workspace-branding.css",
    "utf8",
  );
  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, origin);
      if (u.pathname === "/bundle.js") {
        res.setHeader("Content-Type", "application/javascript");
        return res.end(built.outputFiles[0].text);
      }
      if (u.pathname === "/styles.css") {
        res.setHeader("Content-Type", "text/css");
        return res.end(css);
      }
      if (u.pathname.startsWith("/private-logo/")) {
        const p = decodeURIComponent(u.pathname.slice(14));
        if (!p.startsWith(actor + "/branding/") || !assets.has(p)) {
          res.statusCode = 404;
          return res.end();
        }
        res.setHeader("Content-Type", "image/png");
        return res.end(assets.get(p));
      }
      if (u.pathname === "/__synthetic_owner" && req.method === "POST") {
        actor = actor === f.owner ? "synthetic-owner-b" : f.owner;
        f.actor(actor);
        return res.end(actor);
      }
      const handler = routes[req.method + " " + u.pathname];
      if (handler) {
        let bytes = [];
        for await (const b of req) bytes.push(b);
        const body = Buffer.concat(bytes);
        const r = await handler(
          new Request(u, {
            method: req.method,
            headers: req.headers,
            ...(body.length ? { body } : {}),
          }),
        );
        res.writeHead(r.status, Object.fromEntries(r.headers));
        return res.end(Buffer.from(await r.arrayBuffer()));
      }
      if (u.pathname.startsWith("/api/")) {
        res.setHeader("Content-Type", "application/json");
        return res.end(
          JSON.stringify({
            success: true,
            steps: [],
            partners: [],
            profiles: [],
          }),
        );
      }
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(
        '<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"><title>MyARI Brand Kit · synthetic acceptance</title><body><div id="app"></div><script src="/bundle.js"></script></body></html>',
      );
    } catch (e) {
      res.statusCode = 500;
      res.end(JSON.stringify({ error: e.message }));
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${server.address().port}`;
  const { chromium } = require("playwright-core"),
    browser = await chromium.launch({
      headless: true,
      ...(fs.existsSync("/usr/bin/chromium")
        ? { executablePath: "/usr/bin/chromium" }
        : {}),
      args: ["--no-sandbox"],
    }),
    context = await browser.newContext({
      viewport: { width: 1440, height: 1100 },
    }),
    page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (u.origin === origin) return r.continue();
    if (u.hostname === "private.synthetic.example") {
      const key = decodeURIComponent(u.pathname.slice(1));
      return key.startsWith(actor + "/branding/") && assets.has(key)
        ? r.fulfill({
            status: 200,
            contentType: "image/png",
            body: Buffer.from(assets.get(key)),
          })
        : r.fulfill({ status: 404, body: "" });
    }
    return r.abort();
  });
  const shots = path.resolve("docs/workspace-branding/screenshots");
  fs.mkdirSync(shots, { recursive: true });
  let checks = 0;
  const ok = (v) => {
    assert(v);
    checks++;
  };
  const editor = () =>
    page.locator('section[aria-labelledby="workspace-brand-title"]');
  const nav = () => page.locator(".dashboard-nav-active").first();
  try {
    await page.goto(origin + "/dashboard/settings?tab=brand");
    await editor().waitFor();
    await page.screenshot({
      path: shots + "/brand-kit-default.png",
      fullPage: false,
    });
    await editor().screenshot({ path: shots + "/default-myari.png" });
    const initial = await nav().evaluate(
      (e) => getComputedStyle(e).backgroundColor,
    );
    ok(initial === "rgb(167, 123, 88)");
    const publicBg = await page
      .locator("#outside-scope")
      .evaluate((e) => getComputedStyle(e).backgroundColor);
    for (const [name, file] of [
      ["The Signature Collection", "myari-signature"],
      ["The Botanical Collection", "emerald-luxury"],
      ["The Kensington Collection", "modern-navy"],
      ["The Rosé Collection", "rose-champagne"],
      ["The Noir Collection", "classic-monochrome"],
      ["Coastal Ink", "coastal-ink"],
      ["Atelier Plum", "atelier-plum"],
      ["Modern Slate", "modern-slate"],
    ]) {
      await page
        .getByRole("button", { name: "Preview " + name, exact: true })
        .click();
      await editor().screenshot({ path: shots + "/" + file + ".png" });
      ok(
        (await nav().evaluate((e) => getComputedStyle(e).backgroundColor)) ===
          initial,
      );
    }
    fail = true;
    await page
      .getByRole("button", { name: "Save all changes", exact: true })
      .click();
    await page.getByText(/not saved$/).waitFor();
    ok(
      (await page.getByLabel("Primary HEX", { exact: true }).inputValue()) ===
        "#394953",
    );
    ok(
      (await nav().evaluate((e) => getComputedStyle(e).backgroundColor)) ===
        initial,
    );
    await page
      .getByRole("button", { name: "Save all changes", exact: true })
      .click();
    await page.getByText("Saved by server", { exact: true }).waitFor();
    await page.waitForFunction(
      () =>
        getComputedStyle(document.querySelector(".dashboard-nav-active"))
          .backgroundColor === "rgb(57, 73, 83)",
    );
    ok(true);
    ok(
      (await page
        .locator("#outside-scope")
        .evaluate((e) => getComputedStyle(e).backgroundColor)) === publicBg,
    );
    await page.reload();
    await editor().waitFor();
    await page.waitForFunction(
      () =>
        getComputedStyle(document.querySelector(".dashboard-nav-active"))
          .backgroundColor === "rgb(57, 73, 83)",
    );
    ok(true);
    await page.getByLabel("Primary HEX", { exact: true }).fill("#777777");
    ok((await editor().innerText()).includes("contrast:"));
    await page.getByLabel("Primary HEX", { exact: true }).fill("bad");
    await page.getByRole("alert").filter({ hasText: "six-digit" }).waitFor();
    await page
      .getByRole("button", { name: "Save all changes", exact: true })
      .click();
    await page.getByText(/not saved$/).waitFor();
    ok(rows.get(f.owner).brandKit.primaryColor === "#394953");
    await page.getByLabel("Primary HEX", { exact: true }).fill("#29465B");
    const png = await require("sharp")({
      create: { width: 100, height: 50, channels: 3, background: "#29465B" },
    })
      .png()
      .toBuffer();
    await page.locator("input[type=file]").nth(1).setInputFiles({
      name: "synthetic-logo.png",
      mimeType: "image/png",
      buffer: png,
    });
    await page
      .getByText(
        "Image uploaded privately. Review and save your Brand Kit to use it.",
      )
      .waitFor();
    ok(assets.size === 1);
    await page
      .getByRole("button", { name: "Save all changes", exact: true })
      .click();
    await page.getByText("Saved by server", { exact: true }).waitFor();
    await page
      .getByAltText("Example Coastal Realty logo", { exact: true })
      .waitFor({ state: "attached" });
    await page.waitForFunction(() => {
      const e = document.querySelector(
        'img[alt="Example Coastal Realty logo"]',
      );
      return e?.complete && e.naturalWidth > 0;
    });
    ok(true);
    await page
      .getByRole("button", {
        name: "Restore MyARI workspace theme",
        exact: true,
      })
      .click();
    await page
      .getByRole("button", { name: "Save all changes", exact: true })
      .click();
    await page.waitForFunction(
      () =>
        document
          .querySelector("[data-workspace-brand]")
          ?.getAttribute("data-workspace-brand") === "myari",
    );
    ok(rows.get(f.owner).brandKit.logoPath.startsWith(f.owner + "/branding/"));
    ok(rows.get(f.owner).brandKit.primaryColor === "#29465B");
    for (const [name, width, height] of [
      ["tablet", 768, 1024],
      ["mobile", 390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await page
        .getByRole("button", { name: "Preview Coastal Ink", exact: true })
        .click();
      await editor().screenshot({ path: shots + "/" + name + ".png" });
      ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
    }
    await page.evaluate(async () => {
      const id = await (
        await fetch("/__synthetic_owner", { method: "POST" })
      ).text();
      window.__syntheticOwner = id;
      window.dispatchEvent(new Event("synthetic-owner"));
    });
    await page
      .getByText("Private Business B", { exact: true })
      .first()
      .waitFor();
    ok(
      !(
        await page.locator("[data-workspace-brand]").first().innerText()
      ).includes("Example Coastal Realty"),
    );
    ok(
      (await nav().evaluate((e) => getComputedStyle(e).backgroundColor)) ===
        initial,
    );
    ok(errors.length === 0);
    ok(saves === 4);
    ok(f.tables.outbound_messages.length === 0);
    console.log(
      JSON.stringify({
        result: "PASS",
        checks,
        scope:
          "Actual Brand Kit, workspace provider and HTTP handlers; synthetic trial session, billing/DB/storage and page controller. Eight palettes, preview isolation, retry, invalid HEX, refresh, reset, private logo upload/reuse, account switch, responsive layout and no sends.",
        screenshots: shots,
      }),
    );
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
