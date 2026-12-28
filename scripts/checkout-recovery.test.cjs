// Local browser regression only. All API calls are intercepted. No Stripe credentials.
const { chromium } = require("playwright");
const { buildSync } = require("esbuild");
const assert = require("node:assert/strict");
const path = require("node:path");
const origin = "http://localhost:9191";
const bundle = buildSync({
  stdin: {
    loader: "jsx", resolveDir: process.cwd(),
    contents: `
      import {createRoot} from "react-dom/client";
      import {ClerkSignUp} from "./components/auth/clerk-sign-up";
      import {UpgradePlanProvider} from "./components/billing/upgrade-plan-provider";
      createRoot(document.getElementById("root")).render(
        location.pathname === "/sign-up" ? <ClerkSignUp/> :
          <UpgradePlanProvider>Dashboard</UpgradePlanProvider>
      );`,
  },
  bundle: true, write: false, jsx: "automatic", loader: { ".css": "empty" },
  define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" },
  alias: {
    "@clerk/nextjs": path.resolve("scripts/checkout-recovery/clerk.jsx"),
    "next/navigation": path.resolve("scripts/contacts-browser/stubs.jsx"),
    "next/link": path.resolve("scripts/contacts-browser/link.jsx"),
    "next/image": path.resolve("scripts/contacts-browser/image.jsx"),
    "next/server": path.resolve("scripts/contacts-browser/server.jsx"),
  },
}).outputFiles[0].text;
const defaults = require("./campaign-audit/harness.cjs").fixture()
  .load("lib/settings/defaults.ts").DEFAULT_SETTINGS;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/chromium" });
  try {
    for (const route of ["/sign-up", "/dashboard"]) {
      for (const mode of ["stored", "trial", "blocked", ...(route === "/sign-up" ? ["query"] : [])]) {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
        const errors = [];
        page.on("pageerror", e => errors.push(e.message));
        await page.addInitScript(mode => {
          localStorage.setItem("ari_pending_plan", "growth");
          localStorage.setItem("ari_pending_billing_period", "yearly");
          if (mode === "stored") sessionStorage.setItem("ari_checkout_session_id", "cs_test_fixture");
          if (mode === "blocked") Object.defineProperty(window, "sessionStorage", {
            get() { throw new DOMException("Storage disabled", "SecurityError"); },
          });
          window.calls = [];
          const original = window.fetch.bind(window);
          window.fetch = (url, opts) => {
            if (typeof url === "string" && ["/api/billing/start-trial", "/api/billing/claim"].includes(url)) {
              window.calls.push([url, JSON.parse(opts.body)]);
            }
            return original(url, opts);
          };
        }, mode);
        await page.route("**/*", r => {
          const u = new URL(r.request().url());
          if (u.origin !== origin) return r.abort();
          if (u.pathname === "/app.js") return r.fulfill({contentType:"text/javascript",body:bundle});
          if (u.pathname === "/api/settings") return r.fulfill({json:{settings:defaults}});
          if (u.pathname.startsWith("/api/")) return r.fulfill({json:{planId:"growth",trialing:false}});
          return r.fulfill({contentType:"text/html",body:'<div id="root"></div><script src="/app.js"></script>'});
        });
        await page.goto(origin + route + (mode === "query" ? "?session_id=cs_test_fixture" : ""));
        await page.waitForFunction(() => window.calls.length && !localStorage.getItem("ari_pending_plan"), null, {timeout:7000});
        const checkout = mode === "stored" || mode === "query";
        assert.deepEqual(await page.evaluate(() => window.calls), [checkout
          ? ["/api/billing/claim", {sessionId:"cs_test_fixture"}]
          : ["/api/billing/start-trial", {planId:"growth", billingPeriod:"yearly"}]]);
        assert.deepEqual(errors, []);
        console.log("PASS", route, mode);
        await page.close();
      }
    }
    // Status must come from verified settings, never the return URL or stale local data.
    for (const [status, verified, expected] of [
      ["active", false, "couldn't confirm"],
      ["none", true, "couldn't confirm"],
      ["trialing", true, "Your trial is active."],
      ["active", true, "Your subscription is active."],
      ["offline", false, "couldn't confirm"],
      ["failed-claim", false, "couldn't link"],
    ]) {
      const page = await browser.newPage();
      const calls = [];
      if (status === "failed-claim") await page.addInitScript(() => {
        sessionStorage.setItem("ari_checkout_session_id", "cs_test_fixture");
        localStorage.setItem("ari_pending_plan", "growth");
      });
      await page.route("**/*", r => {
        const u = new URL(r.request().url());
        if (u.origin !== origin) return r.abort();
        if (u.pathname === "/app.js") return r.fulfill({ contentType: "text/javascript", body: bundle });
        if (u.pathname === "/api/settings") return r.fulfill({
          status: status === "offline" ? 503 : 200,
          json: { settings: defaults, billingVerification: { verified, status } },
        });
        if (u.pathname.startsWith("/api/")) {
          calls.push(u.pathname);
          return r.fulfill({ status: 503, json: {} });
        }
        return r.fulfill({ contentType: "text/html", body: '<div id="root"></div><script src="/app.js"></script>' });
      });
      await page.goto(origin + "/dashboard?checkout=success");
      const toast = await page.getByRole("status").innerText({ timeout: 6000 });
      assert.ok(toast.includes(expected), toast);
      assert.ok(!toast.includes("Payment received"));
      assert.deepEqual(calls, status === "failed-claim" ? ["/api/billing/claim"] : []);
      console.log("PASS return", status, verified);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
