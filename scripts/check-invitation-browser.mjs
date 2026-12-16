import { chromium } from "playwright";
import assert from "node:assert/strict";

// Local browser-only transport fixture; never represents Google or API acceptance.
const base = process.env.BASE_URL || "http://localhost:3022";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const browser = await chromium.launch({ headless: true });
try {
  const errors = [];
  const sent = [];
  for (const suffix of [
    "#token=fixture%2Btoken",
    "?token=fixture%2Btoken",
    "#fixture+token",
  ]) {
    const page = await browser.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/api/invite/accept", async (route) => {
      sent.push(route.request().postDataJSON());
      await route.fulfill({
        contentType: "application/json",
        body: '{"ok":true}',
      });
    });
    await page.goto(`${base}/invite/accept${suffix}`);
    await page
      .getByRole("button", { name: "Accept invitation", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Welcome to your workspace" })
      .waitFor();
    assert.deepEqual(sent.at(-1), { token: "fixture+token" });
    const url = new URL(page.url());
    assert.equal(url.search, "");
    assert.equal(url.hash, "");
    await page.close();
  }
  const page = await browser.newPage({ viewport: { width: 375, height: 710 } });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/invite/accept", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ json: { ok: true } });
  });
  const link = base + "/invite/accept";
  const example = "f".repeat(64);
  await page.goto(link);
  const original = page.getByLabel("Original invitation link");
  for (const badLink of [
    "https://other.example.invalid/invite/accept#token=" + example,
    base + "/login#token=" + example,
    link + "?token=" + example,
    link + "#token=" + example + "&returnTo=unwanted",
  ]) {
    await original.fill(badLink);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByText(/Paste the full private invitation link/).waitFor();
    assert.equal(await original.inputValue(), "");
    assert.equal(
      await page.getByRole("button", { name: "Accept invitation" }).count(),
      0,
    );
    assert.equal(sent.length, 3);
    assert.equal(page.url(), link);
  }
  await original.fill(link + "#token=" + example);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page
    .getByRole("button", { name: "Accept invitation", exact: true })
    .waitFor();
  assert.equal(sent.length, 3);
  await page
    .getByRole("button", { name: "Accept invitation", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Welcome to your workspace" })
    .waitFor();
  assert.deepEqual(sent.at(-1), { token: example });
  assert.equal(page.url(), link);
  assert.deepEqual(errors, []);
  console.log(
    "Passed invitation URL cleanup, explicit acceptance, four malformed links and a same-origin recovery with fixture responses.",
  );
} finally {
  await browser.close();
}
