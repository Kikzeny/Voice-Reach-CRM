/* Actual React views and API handlers; synthetic auth, billing and database only. */
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  assert = require("node:assert/strict"),
  esbuild = require("esbuild");
const { fixture } = require("./campaign-audit/harness.cjs"),
  { base, closed } = require("./growth/fixtures.cjs");
(async () => {
  const f = fixture(),
    year = new Date().getFullYear();
  process.env.GROWTH_TRACKER_ENABLED = "true";
  f.stubs["server-only"] = {};
  f.stubs["@/lib/billing/settings-store"] = {
    loadSavedSettings: async () => ({
      billing: { subscriptionStatus: "trialing" },
    }),
  };
  f.stubs["@/lib/assistant/config"] = { assistantAccess: async () => false };
  f.tables.business_growth_records = [];
  const seed = (n, type, payload, owner = f.owner) => ({
    id: f.id(n),
    owner_id: owner,
    record_type: type,
    payload,
    version: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
  f.tables.business_growth_records.push(
    seed(10, "goal", {
      year,
      currency: "USD",
      incomeTargetCents: 10000000,
      incomeBasis: "net",
      closingTarget: 10,
    }),
    seed(11, "revenue", {
      ...closed,
      actualCloseDate: `${year}-01-02`,
      receivedDate: `${year}-01-03`,
      expectedCloseDate: `${year}-01-02`,
    }),
    seed(12, "revenue", {
      ...base,
      reference: "Synthetic pending",
      status: "pending",
      expectedCloseDate: `${year}-12-20`,
      probabilityBps: 8000,
    }),
    seed(13, "revenue", {
      ...base,
      reference: "Synthetic potential",
      expectedCloseDate: `${year}-12-25`,
      probabilityBps: 5000,
    }),
    seed(
      14,
      "revenue",
      { ...base, reference: "OTHER WORKSPACE PRIVATE" },
      "other",
    ),
  );
  f.tables.business_growth_records.push(
    seed(15, "revenue", {
      ...closed,
      reference: "Synthetic March paid",
      propertyAddress: "15 Synthetic Example Lane",
      actualCloseDate: `${year}-03-14`,
      expectedCloseDate: `${year}-03-14`,
      receivedDate: `${year}-03-16`,
      paymentStatus: "paid",
      receivedCents: 700000,
    }),
    seed(16, "revenue", {
      ...closed,
      reference: "Synthetic September unpaid",
      propertyAddress: "16 Synthetic Example Lane",
      actualCloseDate: `${year}-09-18`,
      expectedCloseDate: `${year}-09-18`,
      receivedDate: null,
      paymentStatus: "unpaid",
      receivedCents: 0,
    }),
  );
  f.tables.contacts.push({
    id: f.id(1),
    owner_id: f.owner,
    first_name: "Synthetic",
    last_name: "Contact",
    phone: "+14075550101",
  });
  let failNext = false,
    saves = 0;
  const receipts = new Map();
  f.stubs["@/lib/supabaseAdmin"].supabaseAdmin.rpc = async (name, p) => {
    saves++;
    if (failNext) {
      failNext = false;
      return { error: { message: "synthetic unavailable" } };
    }
    const key = p.p_owner + p.p_operation,
      signature = JSON.stringify(p);
    if (receipts.has(key)) {
      const old = receipts.get(key);
      return old.signature === signature
        ? { data: old.row, error: null }
        : { error: { message: "GROWTH_CONFLICT" } };
    }
    const old = f.tables.business_growth_records.find((x) => x.id === p.p_id);
    if (old && old.owner_id !== p.p_owner)
      return { error: { message: "GROWTH_NOT_FOUND" } };
    if ((old?.version ?? 0) !== p.p_expected)
      return { error: { message: "GROWTH_CONFLICT" } };
    const row = seed(99, p.p_kind, p.p_payload, p.p_owner);
    row.id = p.p_id;
    row.version = (old?.version ?? 0) + 1;
    if (old) Object.assign(old, row);
    else f.tables.business_growth_records.push(row);
    receipts.set(key, { signature, row: { ...row } });
    return { data: row, error: null };
  };
  const routes = {
    "/api/growth": f.load("app/api/growth/route").GET,
    "/api/growth/access": f.load("app/api/growth/access/route").GET,
    "/api/growth/save": f.load("app/api/growth/save/route").POST,
    "/api/growth/export": f.load("app/api/growth/export/route").GET,
  };
  const stub = {
    "next/image": `import React from 'react';export default function Image({fill,priority,quality,unoptimized,sizes,...p}){return React.createElement('img',{...p,style:fill?{position:"absolute",inset:0,width:"100%",height:"100%",objectFit:"cover"}:undefined})}`,
    "@clerk/nextjs": `export const useUser=()=>({user:{id:'${f.owner}'},isLoaded:true});`,
    "next/navigation": `export const usePathname=()=>location.pathname;export const useSearchParams=()=>new URLSearchParams(location.search);`,
    "next/link": `import React from 'react';export default function Link(p){return React.createElement('a',p,p.children)}`,
    "@/components/ai/ai-assistant-context": `export const useAiAssistant=()=>({openAssistant:()=>{throw Error('Unauthorized AI action')}});`,
    "@/lib/hooks/use-contacts": `export const useContactDirectory=()=>({contacts:[],loading:false,error:null});`,
  };
  const built = await esbuild.build({
    stdin: {
      contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {GrowthAccessProvider} from './components/growth/access';import {GrowthWorkspace,GrowthDashboardCard} from './components/growth/workspace';createRoot(document.getElementById('app')).render(<GrowthAccessProvider>{location.pathname==='/dashboard'?<GrowthDashboardCard/>:<GrowthWorkspace/>}</GrowthAccessProvider>);`,
      resolveDir: process.cwd(),
      loader: "tsx",
    },
    bundle: true,
    loader: { ".css": "empty" },
    write: false,
    platform: "browser",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [
      {
        name: "synthetic-boundaries",
        setup(b) {
          b.onResolve({ filter: /.*/ }, (a) =>
            stub[a.path] ? { path: a.path, namespace: "stub" } : undefined,
          );
          b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({
            contents: stub[a.path],
            loader: "js",
            resolveDir: process.cwd(),
          }));
        },
      },
    ],
  });
  const css =
    (process.env.GROWTH_BROWSER_CSS &&
    fs.existsSync(process.env.GROWTH_BROWSER_CSS)
      ? fs.readFileSync(process.env.GROWTH_BROWSER_CSS, "utf8")
      : (
          await require("postcss")([
            require("@tailwindcss/postcss")({ base: process.cwd() }),
          ]).process(fs.readFileSync("app/globals.css", "utf8"), {
            from: "app/globals.css",
          })
        ).css) +
    "\n" +
    fs.readFileSync("components/growth/growth.css", "utf8") + "\n" + fs.readFileSync("components/branding/workspace-editorial-fonts.css", "utf8");
  let origin;
  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, origin);
      if (
        [
          "/brand/heroes/campaign-library-interior.png",
          "/brand/heroes/notes-botanical-office.png",
        ].includes(u.pathname)
      ) {
        res.setHeader("Content-Type", "image/png");
        return res.end(fs.readFileSync("public" + u.pathname));
      }
      if (["bodoni-moda-400.woff","bodoni-moda-500.woff","dm-sans-400.woff","dm-sans-500.woff"].some(name => u.pathname === "/fonts/pipeline/"+name)) {
        res.setHeader("Content-Type", "font/woff"); return res.end(fs.readFileSync("public"+u.pathname));
      }
      if (u.pathname === "/bundle.js") {
        res.setHeader("Content-Type", "application/javascript");
        return res.end(built.outputFiles[0].text);
      }
      if (u.pathname === "/styles.css") {
        res.setHeader("Content-Type", "text/css");
        return res.end(css);
      }
      if (u.pathname === "/api/growth/links") {
        res.setHeader("Content-Type", "application/json");
        return res.end(
          JSON.stringify({ success: true, available: false, records: [] }),
        );
      }
      if (routes[u.pathname]) {
        let body = "";
        for await (const chunk of req) body += chunk;
        const r = await routes[u.pathname](
          new Request(u, {
            method: req.method,
            headers: { ...req.headers, origin },
            ...(body ? { body } : {}),
          }),
        );
        res.writeHead(r.status, Object.fromEntries(r.headers));
        return res.end(Buffer.from(await r.arrayBuffer()));
      }
      if (u.pathname.startsWith("/api/")) {
        res.statusCode = 404;
        return res.end("{}");
      }
      res.setHeader("Content-Type", "text/html");
      res.end(
        '<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"><title>MyARI Growth · synthetic acceptance</title><body class="bg-ivory text-ink"><div style="padding:12px 24px;background:#f3ede3;font-size:14px">MyARI · Synthetic development acceptance · No live financial data</div><div id="app"></div><script src="/bundle.js"></script></body></html>',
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
      ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : fs.existsSync("/usr/bin/chromium")
        ? { executablePath: "/usr/bin/chromium" }
        : {}),
      args: ["--no-sandbox"],
    });
  const context = await browser.newContext({
      viewport: { width: 1440, height: 1050 },
    }),
    page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error("Synthetic browser:", e.message);
  });
  await page.route("**/*", (r) =>
    r.request().url().startsWith(origin) ? r.continue() : r.abort(),
  );
  let checks = 0;
  const ok = (v) => {
    assert(v);
    checks++;
  };
  const shots = path.resolve("docs/growth-tracker/screenshots");
  fs.mkdirSync(shots, { recursive: true });
  try {
    await page.goto(origin + "/dashboard/goals");
    await page
      .getByRole("button", { name: "Quick entry", exact: true })
      .waitFor({ state: "visible" });
    await page.waitForFunction(
      () =>
        !document
          .querySelector("button[disabled]")
          ?.textContent?.includes("Quick entry"),
    );
    await page.getByText("Synthetic pending", { exact: true }).waitFor();
    ok(
      !(await page.locator("body").innerText()).includes(
        "OTHER WORKSPACE PRIVATE",
      ),
    );
    await page.getByText("Explore another planning scenario", {exact:true}).click();
    const field = name => page.getByLabel(name, {exact:true});
    const calculate = () => page.getByRole("button", {name:"Calculate closings required"}).click();
    await field("Net income target (USD)").fill("$107,000");
    await field("Average sale price (USD)").fill("$350,000");
    await field("Brokerage share for planning (%)").fill("25%");
    await field("Average fees per closing (USD)").fill("800");
    await calculate();
    ok(await page.getByText(/Enter commission rate/).isVisible());
    await field("Assumed commission rate (%)").fill("2.75%");
    ok(!(await page.getByText(/Enter commission rate/).isVisible()));
    await calculate();
    await page.getByRole("button", {name:"Compare this scenario"}).click();
    await field("Assumed commission rate (%)").fill("3%");
    await calculate();
    ok(await page.getByText(/1 fewer closing compared/).isVisible());
    await field("Net income target (USD)").fill("$80,000");
    ok(!(await page.getByText("First scenario").isVisible()));
    await page.getByText("Explore another planning scenario", {exact:true}).click();
    ok((await page.locator("body").innerText()).includes("$7,000"));
    ok(
      (await page
        .getByRole("button", { name: "Review growth insights with AI" })
        .count()) === 0,
    );
    await page
      .getByRole("button", { name: "Hide financial figures", exact: true })
      .click();
    await page
      .getByText("Your recorded facts & definitions", { exact: true })
      .click();
    ok(!(await page.locator("main").textContent()).includes("$"));
    await page
      .getByText("Your recorded facts & definitions", { exact: true })
      .click();
    await page
      .getByRole("button", { name: "Show financial figures", exact: true })
      .click();
    await page
      .getByLabel("Commission status", { exact: true })
      .selectOption("pending");
    await page.getByText("1 matching record", { exact: true }).waitFor();
    ok((await page.locator(".growth-ledger-table tbody tr").count()) === 1);
    await page
      .getByRole("button", { name: "Clear filters", exact: true })
      .click();
    await page
      .getByLabel("Search commission records", { exact: true })
      .fill("Synthetic March paid");
    await page.getByText("1 matching record", { exact: true }).waitFor();
    ok(
      (await page.locator(".growth-ledger-table").innerText()).includes(
        "Synthetic March paid",
      ),
    );
    await page
      .getByRole("button", { name: "Clear filters", exact: true })
      .click();
    await page.getByText("5 matching records", { exact: true }).waitFor();
    await page
      .getByRole("button", { name: /Jan. Gross earned/ })
      .first()
      .click();
    ok((await page.locator(".growth-chart-detail").count()) === 1);
    await page.evaluate(() => document.fonts.ready);
    const density = [];
    for (const [width,height] of [[1440,900],[1536,864],[1920,1080]]) {
      await page.setViewportSize({width,height});
      await page.evaluate(() => scrollTo(0,0));
      const m=await page.evaluate(()=>({width:innerWidth,height:innerHeight,heroHeight:document.querySelector(".growth-hero").getBoundingClientRect().height,annualHeight:document.querySelector(".growth-annual-centerpiece").getBoundingClientRect().height,financialTop:document.querySelector(".growth-financial-outlook").getBoundingClientRect().top,financialCount:document.querySelectorAll(".growth-financial-outlook article").length}));
      ok(m.heroHeight>=105&&m.heroHeight<=120);ok(m.financialCount===6);ok(m.financialTop<height*.5);
      density.push(m);await page.screenshot({path:shots+`/compact-${width}x${height}.png`,fullPage:true});
    }
    fs.writeFileSync(shots+"/compact-measurements.json",JSON.stringify(density,null,2));
    await page.setViewportSize({width:1440,height:1050});
    await page.screenshot({ path: shots + "/desktop.png", fullPage: true });
    await page.addScriptTag({ path: require.resolve("axe-core") });
    const accessibility = await page.evaluate(async () => {
      const result = await window.axe.run(
        document.querySelector(".growth-workspace"),
        { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] } },
      );
      return result.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => ({
          target: n.target,
          summary: n.failureSummary,
        })),
      }));
    });
    fs.writeFileSync(
      shots + "/accessibility-desktop.json",
      JSON.stringify(accessibility, null, 2),
    );
    assert.deepEqual(accessibility, [], "Growth WCAG accessibility");
    checks++;

    await page
      .getByRole("button", { name: "Quick entry", exact: true })
      .click();
    await page
      .getByText("Reference & advanced linking", { exact: true })
      .click();
    await page
      .getByLabel("Transaction name / reference", { exact: true })
      .fill("Synthetic new buyer");
    await page
      .getByLabel("Property / transaction address", { exact: true })
      .fill("456 Fictional Coast Lane");
    await page
      .getByLabel("Sale / transaction value (USD)", { exact: true })
      .fill("$350,000.00");
    const method = page.getByLabel("Commission method", { exact: true });
    const rateInput = page.getByLabel("Commission rate (%)", { exact: true });
    await rateInput.fill("invalid");
    await method.selectOption("flat");
    const flatInput = page.getByLabel("Flat commission (USD)", { exact: true });
    await flatInput.fill("$8,765.43");
    await page.getByLabel("Brokerage share (%)", { exact: true }).fill("0%");
    ok((await page.getByRole("dialog").innerText()).includes("$8,765.43"));
    await flatInput.fill("invalid");
    await method.selectOption("percent");
    ok((await rateInput.inputValue()) === "invalid");
    await rateInput.fill("2.75%");
    await page.getByLabel("Brokerage share (%)", { exact: true }).fill("25%");
    await page
      .getByText("Referral fees & other expenses", { exact: true })
      .click();
    await page.getByLabel("Referral fee (USD)", { exact: true }).fill("300");
    await page
      .getByLabel("Transaction fees (USD)", { exact: true })
      .fill("500");
    await page
      .getByLabel("Additional deductions (USD)", { exact: true })
      .fill("0");
    ok((await page.getByRole("dialog").innerText()).includes("$6,418.75"));
    const saveBounds = await page
      .getByRole("button", { name: "Save transaction", exact: true })
      .boundingBox();
    ok(saveBounds && saveBounds.y >= 0 && saveBounds.y + saveBounds.height <= page.viewportSize().height);
    await page.screenshot({
      path: shots + "/transaction-editor.png",
      fullPage: true,
    });
    failNext = true;
    await page
      .getByRole("button", { name: "Save transaction", exact: true })
      .click();
    await page.getByRole("alert").waitFor();
    ok(
      (await page
        .getByLabel("Transaction name / reference", { exact: true })
        .inputValue()) === "Synthetic new buyer",
    );
    ok(f.tables.business_growth_records.length === 7);
    await page
      .getByRole("button", { name: "Save transaction", exact: true })
      .click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    ok(f.tables.business_growth_records.length === 8);
    ok(saves === 2);
    const savedBuyer = f.tables.business_growth_records.find(
      x => x.payload.reference === "Synthetic new buyer",
    );
    ok(savedBuyer.payload.flatCommissionCents === null);
    ok(savedBuyer.payload.commissionRateBps === 275);
    await page.reload();
    await page.getByText("Synthetic new buyer", { exact: true }).waitFor();
    ok(true);
    await page
      .getByRole("button", { name: "Personalize goals", exact: true })
      .click();
    await page
      .getByLabel("Annual commission goal (USD)", { exact: true })
      .fill("120000");
    await page.getByRole("button", { name: "Save goals", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    ok(
      f.tables.business_growth_records.find((x) => x.record_type === "goal")
        .payload.incomeTargetCents === 12000000,
    );
    const download = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Export commissions", exact: true })
      .click();
    const d = await download;
    const csv = fs.readFileSync(await d.path(), "utf8");
    ok(
      csv.includes("Synthetic new buyer") &&
        !csv.includes("OTHER WORKSPACE PRIVATE"),
    );
    await page
      .getByLabel("Report period", { exact: true })
      .selectOption("month");
    await page.getByLabel("Report month", { exact: true }).waitFor();
    ok(true);
    await page
      .getByLabel("Report period", { exact: true })
      .selectOption("quarter");
    await page.getByLabel("Report quarter", { exact: true }).waitFor();
    ok(true);
    await page
      .getByLabel("Report period", { exact: true })
      .selectOption("year");
    await page
      .getByRole("button", { name: "Quick entry", exact: true })
      .click();
    const count = saves;
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    ok(saves === count);
    await page
      .getByRole("button", { name: "Hide financial figures", exact: true })
      .click();
    await page.goto(origin + "/dashboard");
    await page
      .getByRole("button", { name: "Show financial figures", exact: true })
      .waitFor();
    ok(!(await page.locator("body").innerText()).includes("$"));
    await page
      .getByRole("button", { name: "Show financial figures", exact: true })
      .click();
    await page.goto(origin + "/dashboard/goals");
    await page
      .getByRole("button", { name: "Quick entry", exact: true })
      .waitFor();
    await page.addScriptTag({ path: require.resolve("axe-core") });
    for (const [name, width, height] of [
      ["tablet", 768, 1024],
      ["mobile", 390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await page.screenshot({
        path: shots + "/" + name + ".png",
        fullPage: true,
      });
      const overflow = await page.evaluate(() =>
        [...document.querySelectorAll("body *")]
          .filter(
            (e) =>
              e.getBoundingClientRect().right > innerWidth + 1 &&
              getComputedStyle(e).position !== "absolute",
          )
          .map((e) => ({
            tag: e.tagName,
            class: e.className,
            right: e.getBoundingClientRect().right,
          }))
          .slice(0, 18),
      );
      if (
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth + 1,
        )
      )
        console.error("Synthetic overflow", name, JSON.stringify(overflow));
      if (name === "mobile") {
        const mobileAxe = await page.evaluate(async () => {
          const r = await window.axe.run(
            document.querySelector(".growth-workspace"),
            {
              runOnly: {
                type: "tag",
                values: ["wcag2a", "wcag2aa", "wcag21aa"],
              },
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
          shots + "/accessibility-mobile.json",
          JSON.stringify(mobileAxe, null, 2),
        );
        assert.deepEqual(mobileAxe, [], "Growth mobile WCAG");
        checks++;
      }
      ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(origin + "/dashboard");
    await page.getByRole("heading", { name: "Your Growth Journey" }).waitFor();
    await page.getByText("$120,000.00", { exact: true }).waitFor();
    await page.screenshot({
      path: shots + "/dashboard-card.png",
      fullPage: true,
    });
    ok(true);
    f.tables.business_growth_records.length = 0;
    await page.goto(origin + "/dashboard/goals");
    await page
      .getByRole("heading", {
        name: "What does success look like for you?",
        exact: true,
      })
      .waitFor();
    await page.screenshot({
      path: shots + "/guided-empty.png",
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "Skip for now", exact: true })
      .click();
    await page.reload();
    await page
      .getByRole("heading", {
        name: "Your vision is ready when you are.",
        exact: true,
      })
      .waitFor();
    ok(true);
    await page
      .getByRole("button", { name: "Start my growth plan", exact: true })
      .click();
    await page
      .getByLabel("Annual commission goal (USD)", { exact: true })
      .fill("84000");
    await page.getByLabel("Annual closing goal", { exact: true }).fill("12");
    await page
      .getByLabel("Average transaction value (USD)", { exact: true })
      .fill("400000");
    await page
      .getByLabel("Planning commission rate (%)", { exact: true })
      .fill("2.5");
    await page
      .getByLabel("Planning brokerage share (%)", { exact: true })
      .fill("20");
    await page
      .getByLabel("Average transaction expenses (USD)", { exact: true })
      .fill("1000");
    await page
      .getByLabel("Preferred reporting period", { exact: true })
      .selectOption("quarter");
    ok((await page.getByRole("dialog").innerText()).includes("$7,000.00"));
    const goalDialog=page.getByRole("dialog");
    ok((await goalDialog.innerText()).includes("Example: $70,000"));
    ok((await goalDialog.innerText()).includes("Example: 10 closings"));
    ok((await goalDialog.innerText()).includes("Example: $3,500,000"));
    const preview=goalDialog.getByRole("region",{name:"Live goal calculation"});
    ok((await preview.innerText()).includes("$4,800,000.00"));
    ok((await preview.innerText()).includes("$21,000.00"));
    await goalDialog.getByRole("button",{name:"Use suggested closings",exact:true}).click();
    ok(await page.getByLabel("Annual closing goal",{exact:true}).inputValue()==="12");
    await page.getByLabel("Annual closing goal",{exact:true}).fill("13");
    await page.getByLabel("Goal basis",{exact:true}).selectOption("gross");
    ok((await preview.innerText()).includes("$10,000.00"));
    ok((await preview.innerText()).includes("$3,600,000.00"));
    ok(await page.getByLabel("Annual closing goal",{exact:true}).inputValue()==="13");
    await page.getByLabel("Goal basis",{exact:true}).selectOption("net");
    await goalDialog.getByRole("button",{name:"Use suggested closings",exact:true}).click();
    await goalDialog.getByRole("button",{name:"Use suggested sales volume",exact:true}).click();
    await page.getByLabel("Goal basis",{exact:true}).focus();
    ok(await page.getByLabel("Annual sales volume goal (USD)",{exact:true}).inputValue()==="4,800,000.00");
    await page.getByLabel("Planning commission rate (%)",{exact:true}).fill("invalid");
    ok(await goalDialog.getByRole("region",{name:"Live goal calculation"}).count()===0);
    await page.getByLabel("Planning commission rate (%)",{exact:true}).fill("2.5");
    await page.setViewportSize({width:390,height:844});
    await goalDialog.getByRole("region",{name:"Live goal calculation"}).scrollIntoViewIfNeeded();
    const actions=await goalDialog.getByRole("button",{name:"Save goals",exact:true}).boundingBox();
    ok(actions.y>=0 && actions.y+actions.height<=844);
    await page.screenshot({path:shots+"/goal-planning-mobile.png",fullPage:true});
    await page.setViewportSize({width:1440,height:1050});

    await page.addScriptTag({path:require.resolve("axe-core")});
    const goalAxe = await page.evaluate(async()=> (await window.axe.run(document.querySelector(".growth-goal-dialog"),{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21aa"]}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})));
    fs.writeFileSync(shots+"/accessibility-goal-dialog.json",JSON.stringify(goalAxe,null,2));assert.deepEqual(goalAxe,[]);checks++;
    await page.screenshot({
      path: shots + "/guided-planning.png",
      fullPage: true,
    });
    await page.getByRole("button", { name: "Save goals", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="Report period"]')?.value ===
        "quarter",
    );
    ok(f.tables.business_growth_records[0].payload.planning.rateBps === 250);
    await page.reload();
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="Report period"]')?.value ===
        "quarter",
    );
    ok(true);
    await page.goto(
      origin + "/dashboard/goals?contactId=" + f.id(1) + "&record=1",
    );
    await page.getByRole("dialog").waitFor();
    ok(
      (await page
        .getByLabel("Associated contact", { exact: true })
        .inputValue()) === f.id(1),
    );
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    ok(f.tables.business_growth_records.length === 1);
    ok(errors.length === 0);
    ok(
      f.tables.outbound_messages.length === 0 &&
        f.tables.campaign_recipients.length === 0,
    );
    console.log(
      JSON.stringify({
        result: "PASS",
        checks,
        scope:
          "Actual React and API code; synthetic trial auth, database, contacts and AI boundaries. Desktop/tablet/mobile, failed-save retry, persistence, calculation, goals, export, filters, tenant exclusion and no outbound.",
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
