/* Actual built public pages; API POSTs intercepted with synthetic responses. No real consent or provider traffic. */
const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  http = require("node:http");
const { spawn } = require("node:child_process");
(async () => {
  const probe = http.createServer();
  await new Promise((r) => probe.listen(0, "127.0.0.1", r));
  const port = probe.address().port;
  await new Promise((r) => probe.close(r));
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([k]) =>
        !/(SECRET|TOKEN|PASSWORD|API_KEY|SUPABASE|STRIPE|TWILIO|CLERK|DATABASE|POSTGRES|RESEND|SLYBROADCAST|ANTHROPIC|OPENAI)/i.test(
          k,
        ),
    ),
  );
  env.ALLOW_LIVE_OUTBOUND = "false";
  const app = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      String(port),
    ],
    { env, stdio: "ignore" },
  );
  let browser;
  let checks = 0;
  const ok = (v) => {
    assert(v);
    checks++;
  };
  try {
    const origin = `http://127.0.0.1:${port}`;
    let ready = false;
    for (let i = 0; i < 100; i++) {
      try {
        if ((await fetch(origin + "/sms-consent/kikrealty")).ok) {
          ready = true;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 250));
    }
    assert(ready, "Local build did not start");
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
      headless: true,
      args: ["--no-sandbox"],
    });
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    let requests = [],
      fail = true,
      marketingRequests = 0;
    await page.route("**/*", async (route) => {
      const url = route.request().url();
      if (!url.startsWith(origin)) {
        if (/facebook|googletagmanager|google-analytics/.test(url))
          marketingRequests++;
        return route.abort();
      }
      if (url.endsWith("/api/public/sms-consent/kikrealty")) {
        requests.push(route.request().postDataJSON());
        await new Promise((r) => setTimeout(r, 100));
        if (fail) {
          fail = false;
          return route.fulfill({
            status: 503,
            contentType: "application/json",
            body: JSON.stringify({
              success: false,
              error: "Synthetic save outage",
            }),
          });
        }
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            success: true,
            data: {
              saved: true,
              receiptId: requests.at(-1).requestId,
              sendingAuthorized: false,
              phoneControlVerified: false,
            },
          }),
        });
      }
      return route.continue();
    });
    for (const suffix of ["", "/privacy", "/terms"]) {
      const response = await page.goto(
        origin + "/sms-consent/kikrealty" + suffix,
      );
      ok(response.status() === 200);
      ok(new URL(page.url()).pathname === "/sms-consent/kikrealty" + suffix);
      ok(
        (await page.locator("main").innerText()).includes(
          "KIKZENY CARTAGENA LLC",
        ),
      );
      ok(
        response
          .headers()
          ["content-security-policy"].includes("frame-ancestors 'none'"),
      );
    }
    await page.goto(origin + "/sms-consent/kikrealty");
    const form = page.getByRole("form", {
      name: "Real estate SMS preferences",
    });
    await form.waitFor();
    const boxes = form.getByRole("checkbox");
    ok((await boxes.count()) === 2);
    ok(!(await boxes.nth(0).isChecked()) && !(await boxes.nth(1).isChecked()));
    ok(
      !(await boxes.nth(0).getAttribute("required")) &&
        !(await boxes.nth(1).getAttribute("required")),
    );
    const phone = form.locator("input[name=phone]");
    await phone.fill("4075550101");
    await form.getByRole("button", { name: "Save preferences" }).click();
    await form.getByText(/Save failed/).waitFor();
    ok((await phone.inputValue()) === "4075550101");
    ok(!requests[0].service && !requests[0].marketing);
    await form.getByRole("button", { name: "Save preferences" }).click();
    await form.getByText(/No SMS consent was granted/).waitFor();
    ok(requests[0].requestId === requests[1].requestId);
    await boxes.nth(0).check();
    await form.getByRole("button", { name: "Save preferences" }).click();
    await form.getByText(/submission requires review/).waitFor();
    ok(requests.at(-1).service && !requests.at(-1).marketing);
    await boxes.nth(0).uncheck();
    await boxes.nth(1).check();
    await form.getByRole("button", { name: "Save preferences" }).click();
    await form.getByText(/submission requires review/).waitFor();
    ok(!requests.at(-1).service && requests.at(-1).marketing);
    fs.mkdirSync("docs/owner-sms-compliance/screenshots", { recursive: true });
    await page.screenshot({
      path: "docs/owner-sms-compliance/screenshots/owner-consent-desktop.png",
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await form.waitFor();
    ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
    await page.screenshot({
      path: "docs/owner-sms-compliance/screenshots/owner-consent-mobile.png",
      fullPage: true,
    });
    const beforeEdit = requests.length;
    await phone.fill("4075550101");
    await boxes.nth(0).check();
    await boxes.nth(1).check();
    await phone.fill("(407) 555-0101");
    ok((await boxes.nth(0).isChecked()) && (await boxes.nth(1).isChecked()));
    await phone.fill("4075550102");
    ok(!(await boxes.nth(0).isChecked()) && !(await boxes.nth(1).isChecked()));
    await boxes.nth(1).check();
    ok(!(await boxes.nth(0).isChecked()) && (await boxes.nth(1).isChecked()));
    await phone.clear();
    ok(!(await boxes.nth(1).isChecked()));
    ok(requests.length === beforeEdit);
    ok(marketingRequests === 0);
    ok(requests.every((x) => !Object.hasOwn(x, "ownerId")));
    console.log(
      JSON.stringify({
        result: "PASS",
        checks,
        scope:
          "Real local Next pages and CSP; synthetic intercepted consent POSTs, no Clerk/Production DB/provider authentication or writes.",
      }),
    );
  } finally {
    if (browser) await browser.close();
    app.kill();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
