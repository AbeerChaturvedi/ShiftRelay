import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 830 },
  });
  await page.goto(process.env.URL || "http://127.0.0.1:3000");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.locator("article").first().waitFor();
  await page.screenshot({ path: "docs/board.png", fullPage: true });
  await page.setViewportSize({ width: 375, height: 810 });
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    375,
  );
  await click("New handoff");
  const title = page.getByLabel("Title");
  await title.fill("   ");
  assert.equal(await title.evaluate((input) => input.checkValidity()), false);
  await title.fill("Review logs");
  assert.equal(await title.evaluate((input) => input.checkValidity()), true);
  await page.getByLabel("Context").fill("Compare timestamps");
  await click("Create handoff");
  const card = page
    .locator("article")
    .filter({ hasText: "Review logs" })
    .first();
  await card.getByText("Claim", { exact: true }).click();
  const owner = page.getByLabel("Your name");
  await owner.fill("  ");
  assert.equal(await owner.evaluate((input) => input.checkValidity()), false);
  await owner.fill("Avery");
  assert.equal(await owner.evaluate((input) => input.checkValidity()), true);
  await click("Confirm claim");
  await page.getByLabel("Search handoffs").fill("Avery");
  await card.getByText("Resolve", { exact: true }).click();
  await card.getByText("Reopen").click();
  await card.getByText("Unassigned").waitFor();
  await page.reload();
  await card.getByText("Open", { exact: true }).waitFor();
  console.log("Mobile handoff and reload passed");
} finally {
  await browser.close();
}
