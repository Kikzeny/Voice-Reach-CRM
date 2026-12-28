/* Real owner manager component; synthetic Clerk/API only. Never connects to real accounts. */
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  assert = require("node:assert/strict");
const esbuild = require("esbuild"),
  { chromium } = require("playwright-core");
(async () => {
  const root = process.cwd(),
    stub = "/tmp/owner-manager-clerk.jsx",
    bundle = "/tmp/owner-manager-ui.js";
  fs.writeFileSync(
    stub,
    `import{useState,useEffect}from'react';export function useUser(){const[id,setId]=useState('qa-owner');useEffect(()=>{const f=()=>setId('different-account');window.addEventListener('test-account-change',f);return()=>window.removeEventListener('test-account-change',f)},[]);return{isLoaded:true,user:{id}}}`,
  );
  await esbuild.build({
    stdin: {
      contents: `import React from'react';import{createRoot}from'react-dom/client';import{OwnerSmsConsentManager}from'./components/settings/owner-sms-consent-manager';createRoot(document.getElementById('root')).render(<OwnerSmsConsentManager ownerId="qa-owner"/>);`,
      resolveDir: root,
      loader: "jsx",
    },
    outfile: bundle,
    bundle: true,
    jsx: "automatic",
    nodePaths: [path.join(root, "node_modules")],
    alias: { "@clerk/nextjs": stub },
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    base = {
      createdAt: "2026-12-02T01:00:00Z",
      version: "2026-12-02.1",
      source: "https://www.myari.io/sms-consent/kikrealty",
      disclosures: {
        service: "Synthetic service disclosure",
        marketing: "Synthetic marketing disclosure",
      },
      reviewedScopes: { service: false, marketing: false },
      history: [],
    };
  const rows = [
    {
      ...base,
      id: id(1),
      phone: "+14075550101",
      status: "pending",
      selected: { service: true, marketing: false },
    },
    {
      ...base,
      id: id(2),
      phone: "+14075550102",
      status: "pending",
      selected: { service: false, marketing: true },
    },
  ];
  let fail = true,
    posts = [],
    counter = 10;
  const css = fs
    .readdirSync(".next/static/css")
    .filter((n) => n.endsWith(".css"))
    .map((n) => fs.readFileSync(".next/static/css/" + n, "utf8"))
    .join("\n");
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const json = (body, status = 200) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (url.pathname === "/app.js") {
      res.setHeader("content-type", "text/javascript");
      return res.end(fs.readFileSync(bundle));
    }
    if (url.pathname === "/style.css") {
      res.setHeader("content-type", "text/css");
      return res.end(css);
    }
    if (url.pathname === "/api/owner/sms-consent/review") {
      if (req.method === "POST") {
        let text = "";
        for await (const chunk of req) text += chunk;
        const body = JSON.parse(text);
        posts.push(body);
        if (fail) {
          fail = false;
          return json({ success: false, error: "Synthetic failure" }, 503);
        }
        const row = rows.find((r) => r.id === body.receiptId);
        row.status =
          body.decision === "approve"
            ? "approved"
            : body.decision === "reject"
              ? "rejected"
              : "revoked";
        row.reviewedScopes = body.scopes;
        row.history.unshift({
          id: id(counter++),
          createdAt: "2026-12-02T02:00:00Z",
          decision: body.decision,
          verified: body.verified,
          method: body.method,
          reference: body.reference,
          scopes: body.scopes,
        });
        return json({
          success: true,
          data: { saved: true, sendingAuthorized: false },
        });
      }
      const receipt = url.searchParams.get("receiptId");
      if (receipt)
        return json({
          success: true,
          data: {
            history: rows.find((r) => r.id === receipt).history,
            page: 0,
            hasNext: false,
          },
        });
      return json({
        success: true,
        data: { submissions: rows, page: 0, hasNext: false },
      });
    }
    res.setHeader("content-type", "text/html");
    res.end(
      '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><body><div id="root"></div><script src="/app.js"></script></body></html>',
    );
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = "http://127.0.0.1:" + server.address().port;
  let browser,
    checks = 0;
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
    page.on("dialog", (d) => d.accept());
    await page.goto(origin);
    await page.getByRole("button", { name: /14075550101/ }).click();
    const approve = page.getByRole("button", {
      name: "Approve selected consent",
    });
    ok(await approve.isDisabled());
    ok(
      await page
        .getByLabel("Approve marketing evidence", { exact: true })
        .isDisabled(),
    );
    await page
      .getByLabel("Evidence reference or reason", { exact: true })
      .fill("Synthetic written evidence TEST ONLY");
    await page.getByLabel(/I reviewed genuine evidence/).check();
    ok(await approve.isEnabled());
    await approve.click();
    await page.getByRole("alert").waitFor();
    ok(
      (await page
        .getByLabel("Evidence reference or reason", { exact: true })
        .inputValue()) === "Synthetic written evidence TEST ONLY",
    );
    await approve.click();
    await page
      .getByText("Evidence approval saved. Sending remains disabled.")
      .waitFor();
    ok(posts[0].operationId === posts[1].operationId);
    ok(posts.at(-1).scopes.service && !posts.at(-1).scopes.marketing);
    await page
      .getByLabel("Evidence reference or reason", { exact: true })
      .fill("Synthetic withdrawal request TEST ONLY");
    await page.getByRole("button", { name: "Revoke all SMS consent" }).click();
    await page.getByText(/Revocation saved/).waitFor();
    ok(!posts.at(-1).verified && posts.at(-1).decision === "revoke");
    ok(await approve.isDisabled());
    await page.getByRole("button", { name: /14075550102/ }).click();
    ok(
      await page
        .getByLabel("Approve service evidence", { exact: true })
        .isDisabled(),
    );
    await page
      .getByLabel("Evidence reference or reason", { exact: true })
      .fill("Synthetic rejection TEST ONLY");
    await page.getByRole("button", { name: "Reject submission" }).click();
    await page.getByText("Rejection saved. No SMS was authorized.").waitFor();
    ok(posts.at(-1).decision === "reject");
    await page.getByRole("button", { name: "Refresh history" }).click();
    await page
      .getByRole("listitem")
      .filter({ hasText: "Synthetic rejection TEST ONLY" })
      .waitFor();
    ok(
      (await page.getByRole("heading", { name: "Consent history" }).count()) ===
        1,
    );
    fs.mkdirSync("docs/owner-sms-compliance/screenshots", { recursive: true });
    await page.screenshot({
      path: "docs/owner-sms-compliance/screenshots/owner-review-desktop.png",
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.screenshot({
      path: "docs/owner-sms-compliance/screenshots/owner-review-mobile.png",
      fullPage: true,
    });
    await page.evaluate(() =>
      window.dispatchEvent(new Event("test-account-change")),
    );
    await page
      .getByText(
        "Sign in with the authorized business owner account to manage consent.",
      )
      .waitFor();
    ok(!(await page.locator("body").innerText()).includes("+14075550102"));
    ok(posts.every((p) => !Object.hasOwn(p, "ownerId")));
    console.log(
      JSON.stringify({
        result: "PASS",
        checks,
        scope:
          "Actual Settings manager with synthetic Clerk/API. Approval scopes, failed save preservation, retry, reject/revoke/history, account-change privacy and desktop/mobile. No real users, DB or provider calls.",
      }),
    );
  } finally {
    if (browser) await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
