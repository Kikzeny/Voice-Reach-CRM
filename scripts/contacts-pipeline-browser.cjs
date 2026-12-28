/* Actual pipeline, actual useContacts, actual route handlers. All auth/DB are synthetic. */
const fs = require("node:fs"),
  http = require("node:http"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const { fixture } = require("./campaign-audit/harness.cjs"),
  esbuild = require("esbuild"),
  { chromium } = require("playwright-core");
(async () => {
  const f = fixture();
  for (let i = 1; i <= 96; i++)
    f.tables.contacts.push({
      id: f.id(i),
      owner_id: f.owner,
      first_name: `Synthetic ${String(i).padStart(3, "0")}`,
      last_name: "Example",
      phone: "+14075550101",
      email: "fictional@example.invalid",
      type:
        i === 1
          ? null
          : i <= 46
            ? "Cold Lead"
            : i <= 71
              ? "Active Commercial Lead"
              : "Residential Past Client",
      created_at: "2026-12-05T00:00:00Z",
    });
  f.tables.contacts.push({
    id: f.id(500),
    owner_id: "other",
    first_name: "PRIVATE OTHER",
    phone: "+14075550102",
    type: "Active Lead",
  });
  const get = f.load("lib/contacts/page-handler").createContactPageHandler({
    requireOwnerId: async () => f.owner,
    readContacts: async () =>
      f.tables.contacts.filter((c) => c.owner_id === f.owner),
    loadCategories: async () => [],
  });
  const patch = f.load("app/api/contacts/[id]/stage/route").PATCH;
  const stub = "/tmp/pipeline-clerk.jsx",
    bundle = "/tmp/pipeline-ui.js";
  fs.writeFileSync(
    stub,
    `export function useUser(){return{isLoaded:true,isSignedIn:true,user:{id:'qa-owner'}}}`,
  );
  fs.writeFileSync(
    "/tmp/pipeline-link.jsx",
    `import React from"react";export default function Link(props){return <a {...props}/>}`,
  );
  await esbuild.build({
    stdin: {
      contents: `import React,{useState}from'react';import{createRoot}from'react-dom/client';import{ContactPipeline}from'./components/crm/contact-pipeline';function App(){const[q,S]=useState('');const[stage,T]=useState('all');return <main className="bg-ivory p-4"><h1>Contacts</h1><label>Search contacts<input aria-label="Search contacts" value={q} onChange={e=>S(e.target.value)} /></label><label>Stage filter<select aria-label="Stage filter" value={stage} onChange={e=>T(e.target.value)}><option value="all">All stages</option><option value="active-lead">Active leads</option></select></label><ContactPipeline key={q+stage} query={'search='+encodeURIComponent(q)} segment={stage}/></main>}createRoot(document.getElementById('root')).render(<App/>);`,
      resolveDir: process.cwd(),
      loader: "jsx",
    },
    outfile: bundle,
    bundle: true,
    jsx: "automatic",
    nodePaths: [path.resolve("node_modules")],
    alias: { "@clerk/nextjs": stub, "next/link": "/tmp/pipeline-link.jsx" },
    define: { "process.env.NODE_ENV": '"production"' },
  });
  let origin,
    failNext = false;
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, origin);
      if (url.pathname.startsWith("/api/contacts/")) {
        let response;
        if (req.method === "PATCH") {
          let body = "";
          for await (const chunk of req) body += chunk;
          if (failNext) {
            failNext = false;
            res.writeHead(503, { "content-type": "application/json" });
            return res.end(
              JSON.stringify({
                success: false,
                error: "Synthetic network failure; stage unchanged.",
              }),
            );
          }
          response = await patch(
            new Request(url, {
              method: "PATCH",
              headers: { origin, "content-type": "application/json" },
              body,
            }),
            { params: Promise.resolve({ id: url.pathname.split("/")[3] }) },
          );
        } else response = await get(new Request(url));
        res.writeHead(response.status, { "content-type": "application/json" });
        return res.end(await response.text());
      }
      if (url.pathname === "/app.js") {
        res.setHeader("content-type", "text/javascript");
        return res.end(fs.readFileSync(bundle));
      }
      const css = fs
        .readdirSync(".next/static/css")
        .filter((n) => n.endsWith(".css"))
        .map((n) => fs.readFileSync(".next/static/css/" + n, "utf8"))
        .join("\n");
      res.setHeader("content-type", "text/html");
      res.end(
        "<html><head><style>" +
          css +
          '</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>',
      );
    } catch (e) {
      console.error(e);
      res.writeHead(500);
      res.end("test failure");
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  origin = "http://127.0.0.1:" + server.address().port;
  let browser;
  let checks = 0;
  const ok = (v) => {
    assert(v);
    checks++;
  };
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
      headless: true,
      args: ["--no-sandbox"],
    });
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    await page.route("**/*", (r) =>
      r.request().url().startsWith(origin) ? r.continue() : r.abort(),
    );
    await page.goto(origin);
    const cold = page.getByRole("region", {
        name: "Cold leads column",
        exact: true,
      }),
      active = page.getByRole("region", {
        name: "Active leads column",
        exact: true,
      });
    await page
      .getByLabel("Cold leads count", { exact: true })
      .filter({ hasText: "46" })
      .waitFor();
    ok((await cold.locator("article").count()) === 20);
    ok(
      (await page
        .getByLabel("Active leads count", { exact: true })
        .innerText()) === "25",
    );
    ok(!(await page.locator("body").innerText()).includes("PRIVATE OTHER"));
    await cold.getByRole("button", { name: "Next", exact: true }).click();
    await cold.getByText("2 / 3").waitFor();
    ok((await cold.locator("article").count()) === 20);
    await cold.getByRole("button", { name: "Previous", exact: true }).click();
    await cold.getByText("1 / 3").waitFor();
    failNext = true;
    await page
      .getByLabel("Stage for Synthetic 001 Example", { exact: true })
      .selectOption("active-lead");
    await page.getByRole("alert").waitFor();
    ok(f.tables.contacts[0].type === null);
    ok(
      (await cold
        .getByText("Synthetic 001 Example", { exact: true })
        .count()) === 1,
    );
    await page
      .getByLabel("Stage for Synthetic 001 Example", { exact: true })
      .selectOption("active-lead");
    await page
      .getByText(
        "Stage saved. No messages were sent and no contacts were enrolled.",
      )
      .waitFor();
    await page
      .getByLabel("Active leads count", { exact: true })
      .filter({ hasText: "26" })
      .waitFor();
    ok(f.tables.contacts[0].type === "Active Lead");
    await cold
      .locator("article")
      .filter({ hasText: "Synthetic 002 Example" })
      .dragTo(active.locator("header"));
    await page
      .getByLabel("Cold leads count", { exact: true })
      .filter({ hasText: "44" })
      .waitFor();
    ok(f.tables.contacts[1].type === "Active Lead");
    await page.reload();
    await page
      .getByLabel("Active leads count", { exact: true })
      .filter({ hasText: "27" })
      .waitFor();
    ok(f.tables.contacts[0].type === "Active Lead");
    await page
      .getByLabel("Search contacts", { exact: true })
      .fill("Synthetic 050");
    await page
      .getByLabel("Active leads count", { exact: true })
      .filter({ hasText: "1" })
      .waitFor();
    ok((await page.locator("article").count()) === 1);
    await page.getByLabel("Search contacts", { exact: true }).fill("");
    await page
      .getByLabel("Cold leads count", { exact: true })
      .filter({ hasText: "44" })
      .waitFor();
    await page
      .getByLabel("Stage filter", { exact: true })
      .selectOption("active-lead");
    await page.getByText("Showing Active leads.", { exact: false }).waitFor();
    ok((await cold.count()) === 0);
    await page.getByLabel("Stage filter", { exact: true }).selectOption("all");
    await page
      .getByLabel("Cold leads count", { exact: true })
      .filter({ hasText: "44" })
      .waitFor();
    fs.mkdirSync("docs/contacts-pipeline/screenshots", { recursive: true });
    await page.screenshot({
      path: "docs/contacts-pipeline/screenshots/pipeline-desktop.png",
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.screenshot({
      path: "docs/contacts-pipeline/screenshots/pipeline-mobile.png",
      fullPage: true,
    });
    ok(
      f.tables.campaign_recipients.length === 0 &&
        f.tables.outbound_messages.length === 0,
    );
    console.log(
      JSON.stringify({
        result: "PASS",
        checks,
        scope:
          "Actual pipeline/useContacts/route code with synthetic Clerk and in-memory database only. Card paging, counts, empty types, drag, mobile select, errors, refresh, filters, isolation, no enrollment or sending.",
      }),
    );
  } finally {
    if (browser) await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
