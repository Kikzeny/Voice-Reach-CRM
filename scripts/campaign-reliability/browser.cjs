const fs = require("node:fs"),
  http = require("node:http"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const { chromium } = require(
  process.env.MYARI_PLAYWRIGHT_MODULE || "playwright-core",
);
const esbuild = require("esbuild");
(async () => {
  const root = process.cwd(),
    fixture = path.join(root, "scripts/campaign-reliability"),
    adapters = path.join(root, "scripts/contacts-browser");
  const bundle = await esbuild.build({
    entryPoints: [path.join(fixture, "entry.jsx")],
    bundle: true,
    write: false,
    loader: { ".css": "empty" },
    jsx: "automatic",
    tsconfig: path.join(root, "tsconfig.json"),
    alias: {
      "next/server": path.join(adapters, "server.jsx"),
      "next/navigation": path.join(fixture, "stubs.jsx"),
      "@clerk/nextjs": path.join(fixture, "stubs.jsx"),
      "next/link": path.join(adapters, "link.jsx"),
      "next/image": path.join(adapters, "image.jsx"),
    },
    define: { "process.env.NODE_ENV": '"development"' },
  });
  const css =
    fs.readFileSync(path.join(root, "components/newsletters/newsletter-workspace.css"), "utf8") + "\n" +
    fs
      .readdirSync(path.join(root, ".next/static/css"))
      .filter((x) => x.endsWith(".css"))
      .map((x) =>
        fs.readFileSync(path.join(root, ".next/static/css", x), "utf8"),
      )
      .join("\n") +
    `@font-face{font-family:'Material Symbols Outlined';font-weight:400;src:url('/qa-icons.ttf') format('truetype')}.material-symbols-outlined{font-family:'Material Symbols Outlined';font-feature-settings:'liga'}`;
  const server = http.createServer((req, res) => {
    if (req.url === "/qa-icons.ttf") {
      res.setHeader("Content-Type", "font/ttf");
      return res.end(
        fs.existsSync(
          process.env.CAMPAIGN_ICON_FONT || "/tmp/campaign-icons.ttf",
        )
          ? fs.readFileSync(
              process.env.CAMPAIGN_ICON_FONT || "/tmp/campaign-icons.ttf",
            )
          : Buffer.alloc(0),
      );
    }
    if (req.url === "/bundle.js") {
      res.setHeader("Content-Type", "text/javascript");
      res.end(bundle.outputFiles[0].text);
    } else if (req.url === "/style.css") {
      res.setHeader("Content-Type", "text/css");
      res.end(css);
    } else {
      res.setHeader("Content-Type", "text/html");
      res.end(
        '<!doctype html><html><head><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>',
      );
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch({
      executablePath:
        process.env.CHROMIUM_PATH ||
        (fs.existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
      headless: true,
      args: ["--no-sandbox"],
    }),
    page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  let checks = 0;
  const ok = (v) => {
      assert(v);
      checks++;
    },
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const origin = `http://127.0.0.1:${server.address().port}`;
  await page.route("**/*", (route) =>
    route.request().url().startsWith(origin) ? route.continue() : route.abort(),
  );
  try {
    const newsletter = await browser.newPage();
    await newsletter.route("**/*", route => route.request().url().startsWith(origin) ? route.continue() : route.abort());
    newsletter.on("dialog", dialog => dialog.accept());
    await newsletter.addInitScript(() => {
      if (!sessionStorage.getItem("qa-initialized")) {
        sessionStorage.setItem("qa-initialized", "1");
        sessionStorage.setItem("qa-missing-draft-storage", "1");
      }
    });
    await newsletter.goto(origin + "/dashboard/newsletters?newsletter=custom");
    await newsletter.getByText("Draft storage unavailable. Your local changes have not been saved to the server.", {exact:false}).first().waitFor();
    await newsletter.getByLabel("Subject line", {exact:true}).fill("SYNTHETIC missing-storage recovery");
    await newsletter.getByLabel("Newsletter content", {exact:true}).fill("SYNTHETIC retained content. No message sent.");
    await newsletter.waitForFunction(() => Object.keys(localStorage).filter(k => k.startsWith("myari:campaign-draft:")).some(k => {
      try {return JSON.parse(localStorage.getItem(k)).snapshot.steps[0].title === "SYNTHETIC missing-storage recovery";} catch {return false;}
    }));
    await newsletter.reload();
    await newsletter.getByRole("button", {name:"Restore local edits into this draft"}).click();
    ok(await newsletter.getByLabel("Subject line", {exact:true}).inputValue() === "SYNTHETIC missing-storage recovery");
    await newsletter.evaluate(() => {window.__mode="ok";sessionStorage.removeItem("qa-missing-draft-storage");});
    await newsletter.getByRole("button", {name:"Retry Save Draft",exact:true}).click();
    await newsletter.getByText("Draft saved to your workspace.", {exact:true}).waitFor();
    await newsletter.reload();
    await newsletter.waitForFunction(() => document.querySelector('input[aria-label="Subject line"]')?.value === "SYNTHETIC missing-storage recovery");
    ok(await newsletter.getByLabel("Newsletter content", {exact:true}).inputValue() === "SYNTHETIC retained content. No message sent.");
    await newsletter.getByRole("button", {name:"Save Draft",exact:true}).click();
    ok(await newsletter.evaluate(() => Object.values(JSON.parse(localStorage.getItem("qa-server") || "{}")).length) === 1);
    await newsletter.goto(origin + "/dashboard/newsletters?library");
    const hero = newsletter.locator(".newsletter-hero");
    const personalize = hero.getByRole("link", {name:"Personalize this week’s newsletter", exact:true});
    const previewButton = hero.getByRole("button", {name:"Preview", exact:true});
    ok(await hero.count() === 1 && await newsletter.locator(".newsletter-feature").count() === 0);
    const editionHref = await personalize.getAttribute("href");
    ok(Boolean(editionHref && editionHref.startsWith("/dashboard/newsletters?newsletter=")));
    for (const width of [1440, 768, 390, 320]) {
      await newsletter.setViewportSize({width, height:900});
      ok(await personalize.isVisible() && await previewButton.isVisible());
      ok(await hero.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      ok(await hero.evaluate(el => [...el.querySelectorAll("a, button")].every(action => {
        const r = action.getBoundingClientRect(), h = el.getBoundingClientRect();
        return r.left >= h.left && r.right <= h.right && r.bottom <= h.bottom && r.height >= 44;
      })));
    }
    await previewButton.click();
    const modal = newsletter.getByRole("dialog");
    await modal.waitFor();
    ok(await modal.getByRole("link", {name:"Personalize newsletter", exact:true}).getAttribute("href") === editionHref);
    await newsletter.keyboard.press("Escape");
    await modal.waitFor({state:"hidden"});
    await newsletter.setViewportSize({width:1440, height:900});
    await personalize.click();
    await newsletter.getByLabel("Subject line", {exact:true}).waitFor();
    ok(new URL(newsletter.url()).searchParams.get("newsletter") === new URL(editionHref, origin).searchParams.get("newsletter"));
    await newsletter.goto(origin + "/dashboard/newsletters?library");
    const filter = newsletter.getByLabel("Find a saved draft");
    const results = newsletter.locator(".newsletter-drafts h3");
    await filter.fill(" BUYER ");
    ok((await results.allTextContents()).join() === "Buyer brief");
    await filter.fill("unmatched");
    ok(await results.count() === 0);
    await newsletter.getByRole("button", {name: "Clear draft search"}).click();
    ok(await results.count() === 2);
    await newsletter.close();
    await page.goto(origin + "/dashboard/campaigns");
    page.setDefaultTimeout(10000);
    await page
      .getByRole("button", { name: /Save Draft/ })
      .first()
      .waitFor({ state: "visible" });
    await page.waitForFunction(
      () => !document.querySelector("fieldset").disabled,
    );
    await page.getByRole("button", { name: "Add goal", exact: true }).click();
    await page.getByLabel("Campaign goal 1", { exact: true }).fill("Book a tour");
    await page.getByRole("button", { name: "Add goal", exact: true }).click();
    await page.getByRole("button", { name: "Remove goal 2" }).click();
    await page
      .getByLabel("Campaign name", { exact: true })
      .fill("Commercial preserved");
    await page
      .getByLabel("Campaign description", { exact: true })
      .fill("Hour of work — synthetic recovery test");
    await page.waitForFunction(() =>
      Object.values(JSON.parse(localStorage.getItem("qa-server") || "{}")).some(
        (x) =>
          x.snapshot.description === "Hour of work — synthetic recovery test",
      ),
    );
    ok((await page.getByRole("status").textContent()) === "Saved");
    const url = page.url();
    ok(url.includes("edit="));
    await page.reload();
    await page.waitForFunction(
      () =>
        document.querySelector('input[aria-label="Campaign name"]').value ===
        "Commercial preserved",
    );
    checks++;
    ok((await page.getByLabel("Campaign goal 1", { exact: true }).inputValue()) === "Book a tour");
    ok((await page.getByLabel("Campaign goal 2", { exact: true }).count()) === 0);
    await page.evaluate(() => (window.__mode = "offline"));
    await page
      .getByLabel("Campaign description", { exact: true })
      .fill("Network failure must retain text");
    await page.waitForFunction(
      () =>
        document.querySelector('[role="status"]').textContent === "Save Failed",
    );
    ok(
      (await page
        .getByLabel("Campaign description", { exact: true })
        .inputValue()) === "Network failure must retain text",
    );
    ok(
      await page.evaluate(() =>
        Object.entries(localStorage).some(
          ([k, v]) =>
            k.startsWith("myari:campaign-draft:synthetic-A") &&
            v.includes("Network failure must retain text"),
        ),
      ),
    );
    let warned = false;
    page.once("dialog", async (dialog) => {
      warned = true;
      await dialog.dismiss();
    });
    await page.evaluate(() => {
      const a = document.createElement("a");
      a.href = "/dashboard";
      document.body.append(a);
      a.click();
      a.remove();
    });
    ok(warned);
    await page.evaluate(() => (window.__mode = "ok"));
    await page.getByRole("button", { name: "Retry Save Draft" }).click();
    await page.waitForFunction(
      () => document.querySelector('[role="status"]').textContent === "Saved",
    );
    checks++;
    await page.getByRole("button", { name: /Version history/ }).click();
    await page.getByRole("button", { name: /Version 1 ·/ }).click();
    await page.getByText("Compare saved version with current draft").waitFor();
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Restore as new revision" }).click();
    await page.waitForFunction(
      () =>
        document.querySelector('textarea[aria-label="Campaign description"]')
          .value === "Hour of work — synthetic recovery test",
    );
    await page.waitForFunction(
      () => document.querySelector('[role="status"]').textContent === "Saved",
    );
    checks++;
    await page.evaluate(() => (window.__mode = "invalidDraft"));
    await page
      .getByLabel("Campaign description", { exact: true })
      .fill("Invalid draft — must remain editable");
    await page.waitForFunction(
      () =>
        document.querySelector('[role="status"]').textContent === "Save Failed",
    );
    await page.evaluate(() => (window.__mode = "ok"));
    await page
      .getByLabel("Campaign description", { exact: true })
      .fill("Corrected draft saves the latest text");
    await page.getByRole("button", { name: "Retry Save Draft" }).click();
    await page.waitForFunction(
      () => document.querySelector('[role="status"]').textContent === "Saved",
    );
    ok(
      await page.evaluate(() =>
        Object.values(JSON.parse(localStorage.getItem("qa-server"))).some(
          (x) =>
            x.snapshot.description === "Corrected draft saves the latest text",
        ),
      ),
    );
    await page.evaluate(() => (window.__mode = "conflict"));
    await page
      .getByLabel("Campaign name", { exact: true })
      .fill("Concurrent unsaved draft");
    await page.waitForFunction(
      () =>
        document.querySelector('[role="status"]').textContent === "Save Failed",
    );
    ok(
      (await page.getByLabel("Campaign name", { exact: true }).inputValue()) ===
        "Concurrent unsaved draft",
    );
    await page.screenshot({
      path: path.join(
        root,
        "docs/campaign-reliability/save-failed-desktop.png",
      ),
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: path.join(root, "docs/campaign-reliability/save-failed-mobile.png"),
      fullPage: true,
    });
    await page.evaluate(() => {
      window.__mode = "ok";
      window.__owner = "synthetic-B";
      window.dispatchEvent(new Event("review:auth"));
    });
    await page.waitForTimeout(350);
    ok(
      !(
        await page
          .getByRole("button", { name: /Version history/ })
          .textContent()
      ).includes("(3)"),
    );
    await page.goto(origin + "/dashboard/campaigns?new=1");
    await page.waitForFunction(
      () => !document.querySelector("fieldset").disabled,
    );
    await page.evaluate(() => (window.__mode = "offline"));
    await page
      .getByLabel("Campaign name", { exact: true })
      .fill("First save failed — recover after refresh");
    await page.waitForFunction(
      () =>
        document.querySelector('[role="status"]').textContent === "Save Failed",
    );
    await page.reload();
    await page
      .getByRole("button", { name: "Restore local edits into this draft" })
      .waitFor();
    await page
      .getByRole("button", { name: "Restore local edits into this draft" })
      .click();
    await page.waitForFunction(
      () =>
        document.querySelector('input[aria-label="Campaign name"]').value ===
        "First save failed — recover after refresh",
    );
    await page.waitForFunction(
      () => document.querySelector('[role="status"]').textContent === "Saved",
    );
    checks++;
    await page.goto(origin + "/dashboard/campaigns");
    await page.waitForFunction(
      () => !document.querySelector("fieldset").disabled,
    );
    await page
      .getByLabel("Campaign name", { exact: true })
      .fill("Activation synthetic");
    await page.getByRole("button", { name: /Add step/ }).click();
    await page
      .getByRole("dialog")
      .locator("textarea")
      .fill(
        "Subject: Synthetic test only\nHello {{first_name}}, reviewed draft.",
      );
    await page.getByRole("button", { name: "Add to sequence" }).click();
    await page.waitForFunction(
      () => document.querySelector('[role="status"]').textContent === "Saved",
    );
    await page.evaluate(() => {
      window.__mode = "invalid";
      window.__requests = [];
    });
    await page
      .getByLabel("Campaign name", { exact: true })
      .fill("Latest edits before activation");
    await page.getByRole("button", { name: /Review & activate/i }).click();
    await page.getByLabel(/All eligible/).check();
    await page.getByRole("button", { name: "Activate now" }).click();
    await page
      .getByText("Synthetic activation validation failed", { exact: true })
      .waitFor();
    ok(
      (await page.getByLabel("Campaign name", { exact: true }).inputValue()) ===
        "Latest edits before activation",
    );
    const activationRequests = await page.evaluate(() => window.__requests);
    const ai = activationRequests.findIndex(
      (x) => x.path === "/api/campaigns/builder",
    );
    ok(
      ai > 0 &&
        activationRequests
          .slice(0, ai)
          .some(
            (x) => x.path === "/api/campaigns/drafts" && x.method === "POST",
          ),
    );
    ok(
      activationRequests[ai].body.savedRevision > 0 &&
        !!activationRequests[ai].body.activationKey,
    );
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Cancel" })
      .click();
    await page.evaluate(() => (window.__mode = "expired"));
    await page
      .getByLabel("Campaign description", { exact: true })
      .fill("Expired session must preserve this copy");
    await page.waitForFunction(
      () =>
        document.querySelector('[role="status"]').textContent === "Save Failed",
    );
    ok(
      (await page
        .getByLabel("Campaign description", { exact: true })
        .inputValue()) === "Expired session must preserve this copy",
    );
    ok(
      await page.evaluate(() => {
        const e = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(e);
        return e.defaultPrevented;
      }),
    );
    await page.evaluate(() => (window.__mode = "ok"));
    await page.getByRole("button", { name: "Retry Save Draft" }).click();
    await page.waitForFunction(
      () => document.querySelector('[role="status"]').textContent === "Saved",
    );
    await page.evaluate(() => (window.__delay = 1400));
    await page
      .getByLabel("Campaign description", { exact: true })
      .fill("Rapid edit one");
    await page.waitForTimeout(1300);
    await page
      .getByLabel("Campaign description", { exact: true })
      .fill("Rapid edit two — newest");
    await page.waitForFunction(
      () => document.querySelector('[role="status"]').textContent === "Saved",
    );
    ok(
      await page.evaluate(() =>
        Object.values(JSON.parse(localStorage.getItem("qa-server"))).some(
          (x) => x.snapshot.description === "Rapid edit two — newest",
        ),
      ),
    );
    const firstStep = page.locator(".campaign-journey > li").first();
    await firstStep.locator("summary").click();
    await firstStep.getByRole("button", { name: "Edit message", exact: true }).click();
    await firstStep.locator("textarea").fill("Unconfirmed text must remain local");
    await firstStep.getByRole("button", { name: "Cancel", exact: true }).click();
    ok(await page.evaluate(() =>
      !Object.values(JSON.parse(localStorage.getItem("qa-server"))).some((item) =>
        item.snapshot.steps.some(step => step.description.includes("Unconfirmed text must remain local")),
      ),
    ));
    await firstStep.getByRole("button", { name: "Edit message", exact: true }).click();
    await firstStep.locator("input[type=file]").setInputFiles({
      name: "qa.txt", mimeType: "text/plain", buffer: Buffer.from("test"),
    });
    await firstStep.locator("textarea").fill("Typing during upload must survive");
    await firstStep.getByRole("button", { name: "Save Changes", exact: true }).click();
    await page.waitForFunction(() =>
      Object.values(JSON.parse(localStorage.getItem("qa-server"))).some((item) =>
        item.snapshot.steps.some(step =>
          step.description.includes("Typing during upload must survive") && step.attachments?.length === 1,
        ),
      ),
    );
    checks++;
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.screenshot({
      path: path.join(root, "docs/campaign-reliability/saved-desktop.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: path.join(root, "docs/campaign-reliability/saved-mobile.png"),
      fullPage: true,
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/dashboard/campaigns?new=1`);
    await page.getByLabel("Campaign name").fill("Guided draft");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "Choose audience", exact: true }).click();
    const audienceDialog = page.getByRole("dialog", { name: "Choose an audience" });
    await audienceDialog.getByLabel(/All eligible/).check();
    await audienceDialog.getByRole("button", { name: "Use this audience" }).click();
    ok(!(await page.evaluate(() => window.__requests)).some(r => r.path === "/api/campaigns/builder"));
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: /Add step/i }).click();
    const stepDialog = page.getByRole("dialog", { name: "Add automation step" });
    await stepDialog.getByRole("button", { name: /^mail email$/i }).click();
    await stepDialog.locator("input").first().fill("Guided follow-up");
    await stepDialog.getByRole("button", { name: "Add to sequence" }).click();
    const wizardStep = page.locator(".campaign-journey > li").first();
    await wizardStep.locator("summary").click();
    const inlineEdit = wizardStep.getByRole("button", { name: "Edit message", exact: true });
    await inlineEdit.click();
    const wizardSave = page.getByRole("button", { name: "Save Draft", exact: true });
    ok(await wizardSave.isDisabled());
    await wizardStep.getByRole("button", { name: "Cancel", exact: true }).click();
    ok(await wizardSave.isEnabled());
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("heading", { name: "Review campaign" }).waitFor();
    await page.getByRole("heading", { name: "Readiness checklist" }).waitFor();
    ok(await page.getByText("Unable to Verify", { exact: true }).count() >= 1);
    await page.getByRole("button", { name: "Review & activate" }).click();
    ok(await page.getByRole("dialog", { name: "Activate campaign" }).getByLabel(/All eligible/).isChecked());
    await page.getByRole("dialog", { name: "Activate campaign" }).getByRole("button", { name: "Cancel" }).click();
    ok(!(await page.evaluate(() => window.__requests)).some(r => r.path === "/api/campaigns/builder"));
    ok(errors.length === 0);
    console.log(
      `PASS ${checks} browser assertions: autosave, refresh restoration, failed requests, local recovery, navigation warning, retry, version restore, conflict preservation; actual editor + synthetic API. No hosted authentication or outbound delivery.`,
    );
  } catch (error) {
    console.error("Browser errors:", errors);
    console.error((await page.locator("body").innerText()).slice(0, 1200));
    throw error;
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
