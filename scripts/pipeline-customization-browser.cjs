/* Real React UI and API handlers with isolated PostgreSQL; synthetic Clerk only. */
const fs = require("node:fs"),
  http = require("node:http"),
  assert = require("node:assert/strict"),
  esbuild = require("esbuild"),
  { PGlite } = require("@electric-sql/pglite"),
  { fixture } = require("./campaign-audit/harness.cjs");
(async () => {
  require("node:child_process").execFileSync(
    process.execPath,
    ["scripts/workspace-branding-styles.cjs"],
    { stdio: "inherit" },
  );
  const f = fixture(),
    db = new PGlite();
  process.env.PIPELINE_CUSTOMIZATION_ENABLED = "true";
  process.env.GROWTH_TRACKER_ENABLED = "true";
  await db.exec(
    "create role anon;create role authenticated;create role service_role bypassrls;create table contacts(id uuid primary key,owner_id text,type text,first_name text,last_name text,source text,category text,tags jsonb,phone text,property_address text,budget numeric,lead_type text,created_at timestamptz default now());create table consent_records(id uuid,owner_id text,contact_id uuid,status text,created_at timestamptz);create table audit_logs(id uuid default gen_random_uuid(),owner_id text,action text,entity_type text,entity_id uuid,metadata jsonb,created_at timestamptz default now());",
  );
  await db.exec(
    fs.readFileSync(
      "supabase/migrations/20261205233246_customizable_contact_pipeline.sql",
      "utf8",
    ),
  );
  await db.exec(
    fs.readFileSync(
      "supabase/migrations/20261205235627_pipeline_group_identity.sql",
      "utf8",
    ),
  );
  await db.exec(
    fs.readFileSync(
      "supabase/migrations/20261207004332_pipeline_view_summary.sql",
      "utf8",
    ),
  );
  await db.query(
    "insert into contacts(id,owner_id,type,first_name,last_name,source,category,tags,property_address,budget,lead_type) values($1,$2,'Residential Lead','Alex','Morgan','Referral','Residential','[\"Priority review\"]','124 Coastal Avenue',750000,'Buyer'),($3,'private-owner','Commercial Lead','PRIVATE','RECORD','Private','Commercial','[]',null,null,null)",
    [f.id(1), f.owner, f.id(2)],
  );
  // Clearly synthetic visual fixtures; these exist only in the isolated PostgreSQL instance.
  await db.exec(
    fs.readFileSync(
      "supabase/migrations/20261205163824_business_growth_tracker.sql",
      "utf8",
    ),
  );
  await db.exec(
    fs.readFileSync(
      "supabase/migrations/20261205222304_growth_ledger_service_grants.sql",
      "utf8",
    ),
  );
  const { base } = require("./growth/fixtures.cjs");
  const names = [
    ["Avery", "Sample"],
    ["Jordan", "Example"],
    ["Casey", "Sample"],
    ["Morgan", "Example"],
    ["Taylor", "Sample"],
    ["Riley", "Example"],
    ["Sam", "Sample"],
    ["Drew", "Example"],
    ["Quinn", "Sample"],
  ];
  f.tables.contacts = [
    {
      id: f.id(1),
      owner_id: f.owner,
      first_name: "Alex",
      last_name: "Morgan",
      phone: "+12025550199",
      email: "alex@example.invalid",
      property_address: "124 Synthetic Coastal Avenue",
      type: "Residential Lead",
      dnc: true,
    },
  ];
  for (let i = 0; i < names.length; i++) {
    const id = f.id(100 + i),
      type = [
        "Residential Lead",
        "Active Residential Lead",
        "Residential Past Client",
      ][i % 3];
    await db.query(
      "insert into contacts(id,owner_id,type,first_name,last_name,source,category,tags,property_address,budget,lead_type,phone) values($1,$2,$3,$4,$5,'Synthetic staging only','Residential','[]',$6,$7,'Buyer',$8)",
      [
        id,
        f.owner,
        type,
        ...names[i],
        `${100 + i} Example Coast Lane`,
        450000 + i * 25000,
        `+120255501${String(i).padStart(2, "0")}`,
      ],
    );
    f.tables.contacts.push({ id, owner_id: f.owner });
    f.tables.contact_tasks ??= [];
    f.tables.contact_tasks.push({ id: f.id(400+i), owner_id: f.owner, contact_id: id, title: ["Initial consultation", "Property showing", "Client check-in"][i%3], due_at: new Date(Date.now()+(i+2)*86400000).toISOString(), completed_at: null });
    const payload = {
      ...base,
      reference: `Synthetic sample ${i}`,
      contactId: id,
      propertyAddress: `${100 + i} Example Coast Lane`,
      salePriceCents: 45000000 + i * 2500000,
      expectedCloseDate: new Date(Date.now() + (i + 1) * 86400000)
        .toISOString()
        .slice(0, 10),
      status: i % 2 ? "pending" : "potential",
    };
    await db.query(
      "insert into business_growth_records(id,owner_id,record_type,payload) values($1,$2,'revenue',$3)",
      [f.id(200 + i), f.owner, payload],
    );
  }
  let fail = false,
    saved = null;
  const service = f.stubs["@/lib/supabaseAdmin"].supabaseAdmin;
  service.rpc = async (name, p) => {
    if (fail) {
      fail = false;
      return { error: { message: "synthetic network failure" } };
    }
    if (name === "save_subscriber_settings") {
      if ((saved?.updatedAt ?? null) !== p.p_expected)
        return { error: { message: "SETTINGS_CONFLICT" } };
      saved = p.p_settings;
      return { data: saved };
    }
    try {
      const args =
        name === "manage_contact_pipeline"
          ? [p.p_owner, p.p_operation, p.p_action, p.p_data]
          : [p.p_owner, p.p_query];
      const sql = `select ${name}(${args.map((_, i) => "$" + (i + 1)).join(",")}) as r`;
      return { data: (await db.query(sql, args)).rows[0].r };
    } catch (e) {
      return { error: { message: e.message } };
    }
  };
  f.stubs["@/lib/billing/settings-store"] = {
    loadSavedSettings: async () => saved,
  };
  const routes = {
    "/api/contacts/pipeline": f.load("app/api/contacts/pipeline/route"),
    "/api/contacts/pipeline/preferences": f.load(
      "app/api/contacts/pipeline/preferences/route",
    ),
    "/api/contacts/pipeline/card-context": f.load(
      "app/api/contacts/pipeline/card-context/route",
    ),
    "/api/contacts/pipeline/financials": f.load(
      "app/api/contacts/pipeline/financials/route",
    ),
  };
  const stubs = {
    "next/server": `export class NextResponse extends Response{static json(value,init){return Response.json(value,init)}}`,
    "@/components/growth/access": `export const GrowthContactLink=()=>null;`,
    "@clerk/nextjs": `export const useUser=()=>({user:{id:'${f.owner}'},isLoaded:true,isSignedIn:true});`,
    "next/image": `import React from 'react';export default function Image({fill,priority,quality,sizes,...props}){return React.createElement("img",{...props,style:fill?{position:"absolute",inset:0,width:"100%",height:"100%"}:undefined})}`,
    "next/link": `import React from 'react';export default function Link(p){return React.createElement('a',p,p.children)}`,
    "next/navigation": `export const useRouter=()=>({push:u=>location.href=u,refresh:()=>{}});`,
  };
  const bundle = await esbuild.build({
    stdin: {
      contents: `import React from 'react';import{createRoot}from'react-dom/client';import{CustomizablePipeline}from'./components/crm/pipeline/customizable-pipeline';createRoot(document.getElementById('app')).render(<CustomizablePipeline query={location.search.slice(1)}/>);`,
      resolveDir: process.cwd(),
      loader: "tsx",
    },
    bundle: true,
    write: false,
    loader: { ".css": "empty" },
    platform: "browser",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [
      {
        name: "synthetic-clerk",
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
  let origin;
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, origin);
      if (
        [
          "/brand/marketing/public-architectural-hero.webp",
          "/brand/heroes/campaign-library-interior.png",
        ].includes(url.pathname)
      ) {
        res.setHeader(
          "content-type",
          url.pathname.endsWith("png") ? "image/png" : "image/webp",
        );
        return res.end(fs.readFileSync("public" + url.pathname));
      }
      if (["bodoni-moda-400.woff", "bodoni-moda-500.woff", "dm-sans-400.woff", "dm-sans-500.woff"].some(name => url.pathname === "/fonts/pipeline/" + name)) {
        res.setHeader("content-type", "font/woff");
        return res.end(fs.readFileSync("public" + url.pathname));
      }
      if (url.pathname === "/bundle.js")
        return res.end(bundle.outputFiles[0].text);
      if (url.pathname === "/styles.css") {
        res.setHeader("content-type", "text/css");
        return res.end(
          fs.readFileSync("/tmp/workspace-branding.css", "utf8") +
            "\n" +
            fs.readFileSync("components/crm/pipeline/pipeline.css", "utf8") + "\n" + fs.readFileSync("components/branding/workspace-editorial-fonts.css", "utf8"),
        );
      }
      if (/^\/api\/contacts\/[0-9a-f-]{36}$/.test(url.pathname)) {
        const route = f.load("app/api/contacts/[id]/route");
        const result = await route.GET(new Request(url), {
          params: Promise.resolve({ id: url.pathname.split("/").at(-1) }),
        });
        res.writeHead(result.status, Object.fromEntries(result.headers));
        return res.end(Buffer.from(await result.arrayBuffer()));
      }
      if (routes[url.pathname]) {
        let body = "";
        for await (const chunk of req) body += chunk;
        const result = await routes[url.pathname][req.method](
          new Request(url, {
            method: req.method,
            headers: { origin, ...req.headers },
            ...(body ? { body } : {}),
          }),
        );
        res.writeHead(result.status, Object.fromEntries(result.headers));
        return res.end(Buffer.from(await result.arrayBuffer()));
      }
      res.end(
        '<html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"><body class="bg-ivory text-ink"><main style="padding:24px"><p>Synthetic isolated Pipeline acceptance — no customer data</p><div id="app"></div></main><script src="/bundle.js"></script></html>',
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
      executablePath: "/usr/bin/chromium",
      args: ["--no-sandbox"],
    });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  let checks = 0;
  const ok = (v) => {
    assert(v);
    checks++;
  };
  try {
    const errors = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error("Synthetic browser runtime:", e.message);
    });
    await page.goto(origin);
    ok((await page.request.get(origin + "/styles.css")).status() === 200);
    await page
      .getByRole("button", { name: "Personalize my pipeline" })
      .waitFor();
    ok(
      (await page
        .getByRole("button", { name: "Personalize my pipeline" })
        .evaluate((button) => getComputedStyle(button).color)) ===
        "rgb(0, 0, 0)",
    );
    await page.getByRole("button", { name: "Personalize my pipeline" }).click();
    await page
      .getByRole("link", { name: "Alex Morgan", exact: true })
      .waitFor();
    ok(!(await page.getByText("PRIVATE RECORD").count()));
    const hero = page.locator(".pipeline-editorial");
    ok(
      (await hero.boundingBox()).height >= 105 &&
        (await hero.boundingBox()).height <= 120,
    );
    await page
      .getByRole("button", { name: "Hide financial figures", exact: true })
      .click();
    ok(!(await page.locator(".pipeline-workspace").innerText()).includes("$"));
    await page
      .getByRole("button", { name: "Show financial figures", exact: true })
      .click();
    await page.getByRole("button", { name: "Focus mode", exact: true }).click();
    ok(!(await page.locator(".pipeline-overview").isVisible()));
    ok(!(await hero.isVisible()));
    await page.screenshot({
      path: "docs/pipeline-customization/screenshots/focus-desktop.png",
      fullPage: true,
    });
    ok(
      await page
        .getByRole("dialog", { name: "Full-screen Pipeline" })
        .isVisible(),
    );
    await page.keyboard.press("Escape");
    ok(
      !(await page
        .getByRole("dialog", { name: "Full-screen Pipeline" })
        .count()),
    );
    await page.getByRole("link", { name: "Alex Morgan", exact: true }).click();
    await page
      .getByRole("dialog", { name: "Relationship details", exact: true })
      .waitFor();
    await page
      .getByRole("heading", { name: "Alex Morgan", exact: true })
      .waitFor();
    await page.screenshot({
      path: "docs/pipeline-customization/screenshots/contact-drawer-desktop.png",
      fullPage: true,
    });
    ok(!(await page.getByText("PRIVATE RECORD").count()));
    await page
      .getByRole("button", { name: "Edit contact", exact: true })
      .click();
    await page.getByRole("dialog", { name: /Edit contact/i }).waitFor();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");

    await page
      .getByLabel("More actions for Alex Morgan", { exact: true })
      .click();
    await page.getByLabel("Move Alex").selectOption({ label: "Active leads" });
    await page.getByRole("status").filter({ hasText: "Saved." }).waitFor();
    ok(
      (await db.query("select type from contacts where id=$1", [f.id(1)]))
        .rows[0].type === "Active Residential Lead",
    );
    await page
      .getByRole("button", { name: "Active leads", exact: true })
      .scrollIntoViewIfNeeded();
    await page
      .getByRole("link", { name: "Alex Morgan", exact: true })
      .waitFor();
    fs.mkdirSync("docs/pipeline-customization/screenshots", {
      recursive: true,
    });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: "docs/pipeline-customization/screenshots/default-desktop.png",
      fullPage: true,
    });
    await page.addScriptTag({ path: require.resolve("axe-core") });
    const accessibility = await page.evaluate(async () => {
      const r = await window.axe.run(
        document.querySelector(".pipeline-workspace"),
        { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] } },
      );
      return r.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => ({
          target: n.target,
          summary: n.failureSummary,
        })),
      }));
    });
    fs.writeFileSync(
      "docs/pipeline-customization/screenshots/accessibility-desktop.json",
      JSON.stringify(accessibility, null, 2),
    );
    assert.deepEqual(accessibility, [], "Pipeline WCAG accessibility");
    checks++;
    const boardPolish = await page.evaluate(() => {
      const column = document.querySelector(".pipeline-column");
      const header = column.querySelector(".pipeline-stage-header");
      const avatar = column.querySelector(".pipeline-avatar");
      const card = column.querySelector(".pipeline-card");
      return {
        tintedSurface: getComputedStyle(header).backgroundColor === "rgba(0, 0, 0, 0)" && getComputedStyle(column).backgroundColor !== "rgb(255, 255, 255)",
        editorial: getComputedStyle(column.querySelector(".pipeline-stage-toggle")).fontFamily.includes("MyARI Pipeline Serif"),
        fontsLoaded: document.fonts.check('16px "MyARI Pipeline Serif"') && document.fonts.check('14px "MyARI Pipeline Sans"'),
        circular: getComputedStyle(avatar).borderRadius === "50%",
        stableCardHeight: getComputedStyle(card).flexShrink === "0",
      };
    });
    assert.deepEqual(boardPolish, { tintedSurface: true, editorial: true, fontsLoaded: true, circular: true, stableCardHeight: true });
    checks++;

    await page
      .getByRole("button", { name: "Pipeline Settings", exact: true })
      .click();
    for (const density of ["expanded", "signature"]) {
      await page.getByLabel("Card layout").selectOption(density);
      await page
        .getByRole("button", {
          name: "Use suggested information for this layout",
          exact: true,
        })
        .click();
      await page.getByRole("button", { name: "Close", exact: true }).click();
      await page.locator(`.pipeline-card--${density}`).first().waitFor();
      await page.screenshot({
        path: `docs/pipeline-customization/screenshots/cards-${density}-desktop.png`,
        fullPage: true,
      });
      ok((await page.locator(`.pipeline-card--${density}`).count()) > 0);
      await page
        .getByRole("button", { name: "Pipeline Settings", exact: true })
        .click();
    }
    await page.getByRole("button", { name: "Add custom stage" }).click();
    await page.getByRole("status").filter({ hasText: "Saved." }).waitFor();
    await page.getByLabel("Stage name").last().fill("Offer preparation");
    await page
      .getByRole("button", { name: "Save stage", exact: true })
      .last()
      .click();
    await page
      .getByRole("button", { name: "Offer preparation", exact: true })
      .first()
      .waitFor();
    await page.getByLabel("Card layout").selectOption("signature");
    await page.getByLabel("View name").fill("My client journey");
    await page.getByRole("button", { name: "Save view", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "View saved" }).waitFor();
    ok(saved.pipelinePreferences.views[0].name === "My client journey");
    ok(saved.pipelinePreferences.views[0].density === "signature");
    await page.keyboard.press("Escape");
    ok((await page.getByRole("dialog").count()) === 0);
    await page.reload();
    await page
      .getByRole("button", { name: "Active leads", exact: true })
      .scrollIntoViewIfNeeded();
    await page
      .getByRole("link", { name: "Alex Morgan", exact: true })
      .waitFor();
    ok(
      (await page
        .getByRole("option", { name: "My client journey" })
        .count()) === 1,
    );
    await page.getByLabel("Divide by").selectOption("tags");
    await page.getByRole("button", { name: /Priority review/ }).waitFor();
    if (
      (await page
        .getByRole("button", { name: /Priority review/ })
        .getAttribute("aria-expanded")) !== "true"
    )
      await page.getByRole("button", { name: /Priority review/ }).click();
    await page
      .getByRole("button", { name: "Active leads", exact: true })
      .scrollIntoViewIfNeeded();
    await page
      .getByRole("link", { name: "Alex Morgan", exact: true })
      .waitFor();
    await page.screenshot({
      path: "docs/pipeline-customization/screenshots/grouped-desktop.png",
      fullPage: true,
    });
    fail = true;
    await page
      .getByLabel("More actions for Alex Morgan", { exact: true })
      .click();
    await page.getByLabel("Move Alex").selectOption({ label: "Past clients" });
    await page.getByRole("alert").waitFor();
    ok(
      (await db.query("select type from contacts where id=$1", [f.id(1)]))
        .rows[0].type === "Active Residential Lead",
    );
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await page
      .getByRole("link", { name: "Alex Morgan", exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: "Pipeline Settings", exact: true })
      .click();
    await page.screenshot({
      path: "docs/pipeline-customization/screenshots/settings-desktop.png",
      fullPage: true,
    });
    await page.keyboard.press("Escape");
    await page.getByLabel("Divide by").selectOption("none");
    await page
      .getByRole("button", { name: "Active leads", exact: true })
      .scrollIntoViewIfNeeded();
    await page
      .getByRole("link", { name: "Alex Morgan", exact: true })
      .waitFor();
    await page.addScriptTag({ path: require.resolve("axe-core") });
    const branding = f.load("lib/branding/workspace-theme");
    for (const palette of branding.BRAND_PALETTES.filter((p) =>
      ["myari", "parisian", "modern-estate", "emerald-luxury", "modern-navy", "rose-champagne"].includes(p.id),
    )) {
      const theme = branding.workspaceTheme(palette);
      await page.evaluate((theme) => {
        for (const [key, value] of Object.entries(theme))
          document.documentElement.style.setProperty(key, value);
      }, theme);
      const paletteAxe = await page.evaluate(async () => {
        const r = await window.axe.run(
          document.querySelector(".pipeline-workspace"),
          {
            runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
          },
        );
        return r.violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => ({
            target: n.target,
            summary: n.failureSummary,
          })),
        }));
      });
      fs.writeFileSync(
        `docs/pipeline-customization/screenshots/accessibility-${palette.id}.json`,
        JSON.stringify(paletteAxe, null, 2),
      );
      assert.deepEqual(paletteAxe, [], `${palette.name} accessibility`);
      checks++;
      await page.screenshot({
        path: `docs/pipeline-customization/screenshots/palette-${palette.id}.png`,
        fullPage: true,
      });
      await page.setViewportSize({ width: 390, height: 1000 });
      await page.screenshot({
        path: `docs/pipeline-customization/screenshots/palette-${palette.id}-mobile.png`,
        fullPage: true,
      });
      await page.setViewportSize({ width: 1440, height: 1000 });
    }
    await page
      .getByRole("button", { name: "Pipeline Settings", exact: true })
      .click();
    await page.keyboard.press("Escape");
    const custom = branding.workspaceTheme({
      primaryColor: "#51394F",
      secondaryColor: "#F7F0F3",
      accentColor: "#A16C7B",
    });
    await page.evaluate((theme) => {
      for (const [key, value] of Object.entries(theme))
        document.documentElement.style.setProperty(key, value);
    }, custom);
    await page.screenshot({
      path: "docs/pipeline-customization/screenshots/palette-custom.png",
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 1000 });
    await page.screenshot({
      path: "docs/pipeline-customization/screenshots/palette-custom-mobile.png",
      fullPage: true,
    });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page
      .getByRole("button", { name: "Pipeline Settings", exact: true })
      .click();
    const pale = branding.workspaceTheme({
      primaryColor: "#FFFFEE",
      secondaryColor: "#FFFEF9",
      accentColor: "#9A7B4F",
    });
    await page.evaluate((theme) => {
      for (const [key, value] of Object.entries(theme))
        document.documentElement.style.setProperty(key, value);
    }, pale);
    ok(
      (await page
        .getByRole("button", { name: "Save view", exact: true })
        .evaluate((button) => getComputedStyle(button).color)) ===
        "rgb(0, 0, 0)",
    );
    await page.evaluate(() => {
      document.documentElement.removeAttribute("style");
    });
    await page.keyboard.press("Escape");
    for (const width of [768, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      await page
        .getByRole("button", { name: "Active leads", exact: true })
        .scrollIntoViewIfNeeded();
      await page
        .getByRole("link", { name: "Alex Morgan", exact: true })
        .waitFor();
      await page.screenshot({
        path: `docs/pipeline-customization/screenshots/pipeline-${width}.png`,
        fullPage: true,
      });
      ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("button", { name: "Pipeline Settings", exact: true }).click();
    await page.getByLabel("Card layout").selectOption("compact");
    await page.getByRole("button", { name: "Use suggested information for this layout", exact: true }).click();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    const densityMeasurements = [];
    for (const palette of branding.BRAND_PALETTES.filter(p => ["myari", "parisian"].includes(p.id))) {
      for (const [width,height] of [[1440,900],[1536,864],[1920,1080]]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(theme => { for (const [key,value] of Object.entries(theme)) document.documentElement.style.setProperty(key,value); }, branding.workspaceTheme(palette));
        await page.evaluate(() => { window.scrollTo(0,0); document.querySelectorAll(".pipeline-column-scroll").forEach(e => e.scrollTop=0); });
        await page.evaluate(() => document.fonts.ready);
        const measure = await page.evaluate(() => {
          const board=document.querySelector(".pipeline-columns").getBoundingClientRect();
          const scroll=document.querySelector(".pipeline-column-scroll").getBoundingClientRect();

          const firstColumn=document.querySelector(".pipeline-column-scroll");
          const visible=[...firstColumn.querySelectorAll(".pipeline-card")].filter(card=>card.getBoundingClientRect().bottom<=Math.min(scroll.bottom,innerHeight)+.5).length;
          return { width:innerWidth,height:innerHeight,boardTop:Math.round(board.top),boardRatio:board.top/innerHeight,cardBounds:[...firstColumn.querySelectorAll(".pipeline-card")].slice(0,2).map(c=>({top:c.getBoundingClientRect().top,bottom:c.getBoundingClientRect().bottom,height:c.getBoundingClientRect().height,layout:c.className,text:c.innerText})),scrollBottom:scroll.bottom,fullyVisibleCompactCards:visible,heroHeight:document.querySelector(".pipeline-editorial").getBoundingClientRect().height };
        });
        await page.screenshot({path:"/tmp/parisian-density-debug.png",fullPage:true});
        assert(measure.boardRatio<=.45, JSON.stringify(measure));
        assert(measure.fullyVisibleCompactCards>=2, JSON.stringify(measure));
        assert(measure.heroHeight>=105 && measure.heroHeight<=120);
        densityMeasurements.push({palette:palette.id,...measure});checks++;
        await page.screenshot({ path:`docs/pipeline-customization/screenshots/density-${palette.id}-${width}x${height}.png`, fullPage:true });
      }
    }
    fs.writeFileSync("docs/pipeline-customization/screenshots/density-measurements.json",JSON.stringify(densityMeasurements,null,2));
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page
      .getByRole("link", { name: "Alex Morgan", exact: true })
      .locator("xpath=ancestor::article")
      .dragTo(
        page
          .getByRole("button", { name: "Past clients", exact: true })
          .locator(".."),
      );
    await page.getByRole("status").filter({ hasText: "Saved." }).waitFor();
    ok(
      (await db.query("select type from contacts where id=$1", [f.id(1)]))
        .rows[0].type === "Residential Past Client",
    );
    ok(errors.length === 0);
    console.log(
      JSON.stringify({
        result: "PASS",
        checks,
        scope:
          "Actual React and API handlers, isolated PostgreSQL, synthetic auth; movement, saved views, grouping, failed-write preservation, dialog escape, mobile/tablet overflow and no private records.",
      }),
    );
  } finally {
    await browser.close();
    server.close();
    await db.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
