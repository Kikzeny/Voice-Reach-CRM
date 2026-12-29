// Actual React component with a synthetic API boundary. Not hosted/provider acceptance.
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  assert = require("node:assert/strict");
const esbuild = require("esbuild"),
  { chromium } = require("playwright");
(async () => {
  const root = path.resolve(__dirname, ".."),
    out = "/tmp/isv-registration-browser.js";
  await esbuild.build({
    stdin: {
      contents:
        'import React from "react";import{createRoot}from"react-dom/client";import{ManagedMessagingSetup}from"./components/messaging/managed-setup";import {SenderSelector} from "./components/messaging/sender-selector";import {ServiceOptIn} from "./components/messaging/service-opt-in";import{ConversationInbox}from"./components/activity/conversation-inbox";createRoot(document.getElementById("root")).render(location.pathname==="/inbox"?<ConversationInbox/>:location.pathname==="/sender"?<SenderSelector activeBrand={location.search.startsWith("?generic")?"Current workspace":"KikRealty Customer Care"}/>:location.pathname==="/b/sms/fixture"?<ServiceOptIn name="Fixture Homes" number="+14075550187" terms="/terms" privacy="/privacy" keyword="JOIN BBBBBBBBBBBB"/>:<ManagedMessagingSetup/>);',
      resolveDir: root,
      loader: "jsx",
    },
    plugins:[{name:"fixture-sessions",setup(build){
      build.onResolve({filter:/^@clerk\/nextjs$/},()=>({path:"clerk",namespace:"fixture"}));
      build.onLoad({filter:/.*/,namespace:"fixture"},()=>({resolveDir:root,contents:`
        import { createElement } from "react";
        export const UserButton=()=>createElement("button", {type:"button"}, "Open profile");
        export const useSession=()=>({session:{id:location.search==="?generic-team"?"b":"a"}});
        export const useSessionList=()=>({isLoaded:true,sessions:[
          {id:"a",status:"active",user:{primaryEmailAddress:{emailAddress:"agent@example.com"}}},...(location.search==="?single" ? [] :
            [{id:"b",status:"active",user:{primaryEmailAddress:{emailAddress:"hello@myari.io"}}}]),
          {id:"c",status:"revoked"}],setActive:async({session})=>sessionStorage.setItem("selected",session)});
      `}));
    }}],
    bundle: true,
    outfile: out,
    alias: { "next/link": path.join(root, "scripts/contacts-browser/link.jsx") },
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const css = process.env.MYARI_ISV_BROWSER_CSS
    ? fs.readFileSync(process.env.MYARI_ISV_BROWSER_CSS, "utf8")
    : fs
        .readdirSync(path.join(root, ".next/static/css"))
        .filter((x) => x.endsWith(".css"))
        .map((x) =>
          fs.readFileSync(path.join(root, ".next/static/css", x), "utf8"),
        )
        .join("\n");
  let saved = null,
    failSave = true,
    posts = 0,
    forbidden = 0;
  const firstMessage = {
    id: "fixture-first",
    kind: "sms",
    from_number: "+12025550123",
    to_number: "+12025550145",
    body: "Yes, Saturday works for a showing.",
    status: "received",
    classification: "Needs review",
    received_at: "2026-12-29T17:00:00Z",
  };
  const messages = [firstMessage];
  let inboxReads = 0;
  const inboxCss = fs.readFileSync(
    path.join(root, "components/activity/activity-center.css"),
    "utf8",
  );
  const server = http.createServer((req, res) => {
    if (req.url === "/app.js") {
      res.setHeader("Content-Type", "text/javascript");
      return res.end(fs.readFileSync(out));
    }
    if (req.url === "/style.css") {
      res.setHeader("Content-Type", "text/css");
      return res.end(css + inboxCss);
    }
    if (req.url === "/api/communications" && req.method === "GET") {
      inboxReads++;
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ success: true, messages, outbound: [] }));
    }
    if(req.url==="/api/settings/brand-kit")return res.end(JSON.stringify({kit:{agentName:"Kit Agent",businessName:"Kit Homes"}}));
    if (req.url === "/api/messaging/setup") {
      res.setHeader("Content-Type", "application/json");
      if (req.method === "POST") {
        let b = "";
        req.on("data", (c) => (b += c));
        req.on("end", () => {
          posts++;
          if (failSave) {
            failSave = false;
            res.statusCode = 503;
            res.end(JSON.stringify({ success: false }));
            return;
          }
          saved = { setup: JSON.parse(b), savedAt: new Date().toISOString() };
          res.end(
            JSON.stringify({
              success: true,
              saved,
              sendingEnabled: false,
              registration: {
                state: "pending",
                label: "Pending approval",
                number: null,
              },
            }),
          );
        });
        return;
      }
      return res.end(
        JSON.stringify({
          success: true,
          saved,
          team: req.headers.referer?.endsWith("/team"),
          ...(saved && req.headers.referer?.endsWith("/approved") ? {offer:"a".repeat(64),link:"/b/sms/fixture",quote:{registration:1500000,monthly:2000000,inbound:9000,outbound:11000,carrier:4000,limit:25000000,expires:"2099-01-01"}}:{}),
          channels: ["sms", "email", "voicemail"].map((channel) => ({
            channel,
            state: "pending_verification",
            reason: "MyARI sender registration and routing review is pending.",
          })),
          sendingEnabled: false,
          registration: {
            state: "pending",
            label: "Pending approval",
            number: null,
          },
        }),
      );
    }
    if (req.url.startsWith("/_next/static/media/")) {
      const file = path.basename(req.url);
      const loc = path.join(root, ".next/static/media", file);
      if (fs.existsSync(loc)) return res.end(fs.readFileSync(loc));
    }
    res.setHeader("Content-Type", "text/html");
    res.end(
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MyARI managed messaging — synthetic component acceptance</title><link rel="stylesheet" href="/style.css"><body style="background:#faf7f1"><div id="root"></div><script src="/app.js"></script></body></html>',
    );
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ||
      (fs.existsSync(
        "/vercel/.cache/ms-playwright/chromium-1194/chrome-linux/chrome",
      )
        ? "/vercel/.cache/ms-playwright/chromium-1194/chrome-linux/chrome"
        : undefined),
    args: ["--no-sandbox"],
  });
  const evidence = path.join(root, "docs/messaging-isv/screenshots");
  fs.mkdirSync(evidence, { recursive: true });
  let checks = 0;
  const ok = (v) => {
    assert(v);
    checks++;
  };
  try {
    const context = await browser.newContext();
    await context.route("**/*", (route) => {
      if (new URL(route.request().url()).origin !== origin) {
        forbidden++;
        return route.abort();
      }
      return route.continue();
    });
    const page = await context.newPage();
    await page.goto(origin+"/team");
    await page.waitForFunction(()=>document.querySelector('input[type="email"]')?.value==="hello@myari.io");
    ok(await page.getByLabel("Legal business or trading name").inputValue()==="Kikzeny Cartagena LLC");
    ok(await page.getByLabel("Privacy policy URL").inputValue()==="https://www.myari.io/privacy");
    ok(await page.getByLabel("Terms URL").inputValue()==="https://www.myari.io/terms");
    ok(!await page.getByRole("checkbox").last().isChecked() && posts===0);
    for (const [width, height] of [
      [1440, 900],
      [768, 1024],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto(origin);
      await page
        .getByRole("button", { name: "Save setup details" })
        .waitFor({ state: "visible" });
      await page.waitForFunction(
        () => !document.querySelector('button[type="submit"]')?.disabled,
      );
      ok(
        (await page
          .getByText("Pending Verification", { exact: true })
          .count()) === 3,
      );
      ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      const previousPosts = posts;
      ok(await page.locator('input[type=file]').count() === 0);
      await page.getByText("Try SMS without sending", { exact:true }).click();
      await page.getByRole("button", { name:"Simulate HELP" }).click();
      await page.getByText("Simulated help request.", { exact:false }).waitFor();
      await page.getByRole("button", { name:"Simulate STOP" }).click();
      ok(await page.getByRole("button", { name:"Simulate HELP" }).isDisabled());
      await page.getByRole("button", { name:"Reset simulation" }).click();
      ok(await page.getByRole("button", { name:"Simulate HELP" }).isEnabled());
      ok(posts === previousPosts);
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (width === 1440) {
        ok(await page.getByLabel("Agent name",{exact:true}).inputValue()==="Kit Agent");
        ok(!(await page.getByLabel("I will send only").isChecked()));
        await page.getByText("Additional registration details (optional)").click();
        for (const [label, value] of [
          ["Legal business or trading name", "Synthetic Realty"],
          ["Agent name", "Synthetic Agent"],
          ["Business email", "agent@example.test"],
          ["Business phone (+country code)", "+14075550100"],
          ["Business website", "https://example.test"],
          ["Business mailing address", "123 Synthetic Street, Apopka, FL"],
          ["Privacy policy URL", "https://example.test/privacy"],
          ["Terms URL", "https://example.test/terms"],
          [
            "What will you send?",
            "Consented follow-up for our real estate buyers.",
          ],
          [
            "How do your contacts give permission?",
            "Customers explicitly opt in through our signed buyer inquiry form.",
          ],
        ])
          await page.getByLabel(label, { exact: true }).fill(value);
        await page
          .getByLabel("Legally responsible sender", { exact: true })
          .selectOption("brokerage");
        await page
          .getByLabel("Brokerage affiliation (optional)", { exact: true })
          .fill("Synthetic Brokerage");
        await page
          .getByLabel("Representative messages", { exact: true })
          .fill(
            "Synthetic Brokerage: your requested appointment. Reply STOP to opt out.",
          );
        await page.getByLabel("I will send only", { exact: false }).check();
        await page.getByRole("button", { name: "Save setup details" }).click();
        await page
          .getByText("We could not save these details.", { exact: false })
          .waitFor();
        ok(
          (await page
            .getByLabel("Agent name", { exact: true })
            .inputValue()) === "Synthetic Agent",
        );
        await page.getByRole("button", { name: "Save setup details" }).click();
        await page
          .getByText("Your setup details are saved.", { exact: false })
          .waitFor();
        ok(saved.setup.agentName === "Synthetic Agent");
        ok(saved.setup.responsibleParty === "brokerage");
        ok(saved.setup.brokerageName === "Synthetic Brokerage");
        ok(posts === 2);
        await page.reload();
        await page.waitForFunction(
          () =>
            document.querySelector('input[type="email"]')?.value ===
            "agent@example.test",
        );
        ok(
          (await page
            .getByLabel("Agent name", { exact: true })
            .inputValue()) === "Synthetic Agent",
        );
      }
      ok(
        (await page.getByText("Pending approval", { exact: true }).count()) ===
          1,
      );
      await page.screenshot({
        path: path.join(evidence, "registration-" + width + ".png"),
        fullPage: true,
      });
    }
    await page.goto(origin+"/sender?single");
    const single = page.getByLabel("Sender workspace");
    await single.waitFor();
    ok(await single.isDisabled());
    ok(await single.locator("option").count() === 1);
    ok(await page.getByRole("button", { name: "Open profile" }).isVisible());
    ok(await page.getByText("Add account", { exact: true }).isVisible());
    ok(await page.getByText(/Account menu → Log out/).isVisible());
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (const [query, expected] of [
      ["generic-personal", "agent@example.com"],
      ["generic-team", "MyARI business communications"],
    ]) {
      await page.goto(origin + "/sender?" + query);
      const active = page.getByLabel("Sender workspace").locator("option:checked");
      ok(await active.innerText() === expected);
    }
    await page.goto(origin+"/sender");
    const selector=page.getByLabel("Sender workspace");
    await selector.waitFor();
    ok(await selector.locator("option:checked").innerText() === "KikRealty Customer Care");
    ok(await selector.locator("option").count()===2);
    ok(await selector.locator('option[value="c"]').count()===0);
    ok(await selector.locator('option[value="b"]').innerText() === "MyARI business communications");
    await selector.selectOption("b");
    await page.waitForURL(origin+"/dashboard/settings/messaging");
    ok(await page.evaluate(()=>sessionStorage.getItem("selected")==="b"));
    await page.goto(origin+"/approved");
    await page.getByText(/Registration .*1.50 once/).waitFor();
    const register = page.getByRole("button", {name:"Accept rates and register sender"});
    ok(await register.isVisible());
    await page.getByLabel("Agent name", {exact:true}).fill("Edited representative");
    ok(!await register.count() && posts===2);
    const qr = page.locator("canvas");
    await qr.waitFor();
    ok(await qr.evaluate(c=>c.width>=384 && c.toDataURL().startsWith("data:image/png")));
    const download = page.waitForEvent("download");
    await page.getByText("Download QR code").click();
    ok((await download).suggestedFilename()==="sms-opt-in.png");
    await page.getByText("Preview opt-in form").click();
    const checkbox=page.getByRole("checkbox");
    await checkbox.waitFor();
    ok(!await checkbox.isChecked());
    ok(await page.locator("a[href^=sms]").count()===0);
    await checkbox.check();
    ok(await page.getByRole("link",{name:"Open text message"}).getAttribute("href")==="sms:+14075550187?body=JOIN%20BBBBBBBBBBBB");
    await checkbox.uncheck();
    ok(await page.locator("a[href^=sms]").count()===0 && posts===2);
    const inboxContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await inboxContext.route("**/*", (route) => {
      if (new URL(route.request().url()).origin !== origin) {
        forbidden++;
        return route.abort();
      }
      return route.continue();
    });
    const inboxPage = await inboxContext.newPage();
    await inboxPage.goto(origin + "/inbox");
    const conversation = inboxPage.getByRole("button", {
      name: /\+12025550123/,
    });
    await conversation.tap();
    await inboxPage.getByText(firstMessage.body, { exact: true }).waitFor();
    const search = inboxPage.getByRole("searchbox", { name: "Search conversations" });
    await search.fill("12025550123");
    const reply = "Please send the address.";
    messages.push({
      ...firstMessage,
      id: "fixture-reply",
      body: reply,
      received_at: "2026-12-29T17:02:00Z",
    });
    ok((await inboxPage.getByText(reply, { exact: true }).count()) === 0);
    await inboxPage.getByRole("button", { name: "Refresh conversations" }).tap();
    await inboxPage.getByText(reply, { exact: true }).waitFor();
    ok((await conversation.getAttribute("aria-pressed")) === "true");
    ok((await search.inputValue()) === "12025550123");
    ok(inboxReads === 2);
    ok(
      await inboxPage.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
    await inboxContext.close();
    console.log("PASS mobile conversation inbox refresh at 390px; one request and selected conversation preserved.");
    ok(forbidden === 0);
    ok(!Object.keys(saved.setup).some((k) => /key|token|sid|ownerId/i.test(k)));
    const result = {
      result: "PASS",
      checks,
      viewports: [1440, 768, 390],
      externalRequests: forbidden,
      scope:
        "Actual component; synthetic API responses, no provider delivery or hosted authentication.",
    };
    fs.writeFileSync(
      path.join(evidence, "results.json"),
      JSON.stringify(result, null, 2),
    );
    console.log(JSON.stringify(result));
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});


