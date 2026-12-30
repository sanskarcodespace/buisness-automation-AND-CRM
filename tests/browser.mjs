import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
await mkdir("screenshots", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [1440, 1280, 1024, 768, 390, 375]) {
    const p = await browser.newPage({
      viewport: { width, height: 900 },
      reducedMotion: width === 375 ? "reduce" : "no-preference",
    });
    const errors = [];
    try {
      p.setDefaultTimeout(12000);
      p.on("requestfailed", (r) =>
        errors.push(r.url() + " " + r.failure()?.errorText),
      );
      p.on("response", (r) => {
        if (r.status() >= 400) errors.push(r.status() + " " + r.url());
      });
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("console", (m) => {
        if (m.type() === "error" || /hydration/i.test(m.text()))
          errors.push(m.text());
      });
      await p.goto("http://127.0.0.1:3030/", { waitUntil: "networkidle" });
      const click = (s) => p.locator(s).first().click();
      await p.locator("#builder .node").first().waitFor();
      await p.evaluate(() => document.fonts.ready);
      const orbit = p.locator(".o0");
      const position = () =>
        orbit.evaluate((el) => getComputedStyle(el).translate);
      const before = await position();
      await p.waitForTimeout(240);
      const after = await position();
      if (width === 375) assert.equal(before, after);
      else assert.notEqual(before, after);
      for (const el of await p.locator("#process .steps > div").all())
        await el.scrollIntoViewIfNeeded();
      await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await p.waitForTimeout(850);
      for (const fullPage of [false, true])
        await p.screenshot({
          path:
            "screenshots/relay-" + width + (fullPage ? "-full" : "") + ".png",
          fullPage,
          animations: "disabled",
        });
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      for (const a of await p.locator("footer a,main a").all()) {
        const target = await a.getAttribute("href");
        if (target?.startsWith("#"))
          assert.equal(await p.locator(target).count(), 1, target);
      }
      if (width <= 1050) await click("header .mobile[aria-label=Menu]");
      for (const [i, count] of [12, 6, 8, 3].entries()) {
        await p.locator("nav button[aria-expanded]").nth(i).press("Enter");
        await p.locator(".mega").waitFor();
        assert.equal(await p.locator(".mega a").count(), count);
        for (const link of await p.locator(".mega a").all())
          assert.equal(
            await p.locator(await link.getAttribute("href")).count(),
            1,
          );
        await p.keyboard.press("Escape");
        await p.locator(".mega").waitFor({ state: "hidden" });
      }
      await p.keyboard.press("Escape");
      await click(".actions .primary");
      await p.waitForURL("**/signup");
      await p.getByRole("heading", { name: "Create your account" }).waitFor();
      await p.getByRole("link", { name: "Sign in" }).click();
      await p.waitForURL("**/login");
      await p.getByText("Forgot password?").click();
      await p.waitForURL("**/forgot-password");
      await p.goto(new URL("/", p.url()).href);
      await p.locator("#builder .node").first().waitFor();
      await click(".tint .tabs button:nth-child(2)");
      const node = p.locator("#builder .node").nth(1);
      await node.press("ArrowDown");
      await p.locator("#builder input").fill("Welcome to our demo");
      await click('[aria-label="Zoom in"]');
      await click('[aria-label="Zoom out"]');
      await click("#builder .primary");
      for (let i = 0; i < 7; i++) await click("#builder .bubble button");
      await click("#builder .tools button:last-child");
      for (let i = 0; i < 8; i++) await click("#knowledge .primary");
      await p.getByText("Preview published locally").waitFor();
      for (const id of ["agents", "industries", "analytics", "pricing", "crm"])
        await click("#" + id + " .tabs button:nth-child(2)");
      await p
        .locator("#pricing .compare")
        .first()
        .waitFor({ state: "attached" });
      await click("#pricing > details summary");
      await click("#crm .lead");
      await p.locator("#crm input").first().press("Home");
      await click(".bars button");
      await click("#faq summary");
      if (width <= 670) await click("#inbox .room .mobile");
      await click("#inbox .filters button:nth-child(3)");
      await p.locator("#inbox .search input").fill("Priya");
      await click("#inbox .thread");
      await click("#inbox .room .tag");
      await p
        .locator("#inbox .room .tag")
        .getByText("Human")
        .or(p.locator("#inbox .room .tag").filter({ hasText: "Human" }))
        .first()
        .waitFor();
      if (width <= 1050) await click('#inbox [aria-label="Customer profile"]');
      await p.locator("#inbox select").selectOption({ label: "Aditi" });
      if (width <= 1050) await click('#inbox [aria-label="Close profile"]');
      await p.locator("#inbox form input").fill("Test message");
      await click("#inbox form button");
      await p.locator("#roi input").first().fill("1000");
      await p.getByText("₹1,47,501").waitFor();
      await click(".launcher");
      await click(".suggestions button:nth-child(2)");
      await p.locator(".astra .bubble.green + .bubble").waitFor();
      await click("[aria-label=Maximise]");
      await click("[aria-label=Restore]");
      await click('[aria-label="Reset chat"]');
      await click("[aria-label=Minimise]");
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      assert.deepEqual(errors, []);
      console.log(width, "passed");
    } catch (err) {
      process.exitCode = 1;
      console.error(width, err, errors);
      await p
        .screenshot({ path: "screenshots/failure-" + width + ".png" })
        .catch(() => {});
    } finally {
      await p.close();
    }
  }
} finally {
  await browser.close();
}
