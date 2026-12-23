/** Exercise the production Worker on loopback. Only API data uses a fixture. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { mockStudio } from "./studio-fixture.mjs";

const brand = JSON.parse(await fs.readFile("brand/identity.json", "utf8"));
const base = process.env.BASE_URL || "http://127.0.0.1:8818";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const out = process.env.BROWSER_OUTPUT || ".private/pwa/install";
await fs.mkdir(out, { recursive: true });
const phone = { baseURL: base, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const button = (root, name) => root.getByRole("button", { name, exact: true });
const dock = (page) => page.getByRole("navigation", { name: "Quick access" });

async function installation(browser) {
  // No interception here. The document, service worker and icons must all
  // actually come from the compiled Worker, including when coming back online.
  const context = await browser.newContext(phone);
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const cdp = await context.newCDPSession(page);
  await page.goto("/overview");
  const manifest = await cdp.send("Page.getAppManifest");
  assert.equal(manifest.url, base + "/studio.webmanifest");
  assert.deepEqual(manifest.errors, []);
  const data = JSON.parse(manifest.data);
  assert.equal(data.name, brand.name);
  assert.equal(data.short_name, brand.name);
  assert.equal(data.theme_color, brand.canvas);
  assert.equal(await page.locator("meta[name=apple-mobile-web-app-title]").getAttribute("content"), brand.name);
  assert.equal(data.display, "standalone");
  assert.equal(data.scope, "/");
  assert.equal(data.start_url, "/overview");
  assert.equal(data.id, "/");
  assert.equal(await page.locator("link[rel=manifest]").getAttribute("crossorigin"), "use-credentials");
  const apple = await page.locator("link[rel=apple-touch-icon]").getAttribute("href");
  for (const src of [apple, ...data.icons.map(i => i.src), await page.locator("link[rel=icon]").getAttribute("href")]) {
    assert.equal(new URL(src, base).searchParams.get("v"), brand.name);
  }
  assert.deepEqual(data.icons.map(i => [i.sizes, i.purpose]),
    [["192x192", "any"], ["512x512", "any"], ["512x512", "maskable"]]);
  for (const {src, sizes} of [...data.icons, { src: apple, sizes: "180x180" }]) {
    const size = await page.evaluate(async url => {
      const icon = new Image();
      icon.src = url;
      await icon.decode();
      return icon.naturalWidth + "x" + icon.naturalHeight;
    }, src);
    assert.equal(size, sizes);
  }
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active);
  await page.reload();
  assert.equal(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL), base + "/studio-worker.js");
  const {installabilityErrors} = await cdp.send("Page.getInstallabilityErrors");
  assert.deepEqual(installabilityErrors, []);
  await cdp.detach();
  console.log("Chromium manifest, four icon sizes/variants, worker control and installability passed");
  await context.setOffline(true);
  await page.getByText(/Reconnect before saving/).waitFor();
  const response = await page.goto("/projects");
  assert.equal(response.status(), 503);
  assert.equal(response.headers()["cache-control"], "no-store");
  await page.getByRole("heading", {name:"Waiting for a connection"}).waitFor();
  assert.equal(await page.title(), "Reconnect to " + brand.name);
  assert.equal(await page.locator("main strong svg").count(), 1);
  await page.screenshot({path:out + "/reconnect.png"});
  assert.deepEqual(await page.evaluate(() => caches.keys()), []);
  const returning = page.waitForResponse(r => r.request().isNavigationRequest() && r.url() === base + "/projects" && r.ok());
  await context.setOffline(false);
  await returning;
  await page.locator("link[rel=manifest]").waitFor({state:"attached"});
  assert.deepEqual(await page.evaluate(() => caches.keys()), []);
  await context.close();
  console.log("Offline status, uncached launch fallback and automatic reconnect passed");
}

async function ui(browser, engine) {
  const context = await browser.newContext({...phone, serviceWorkers:"block"});
  let page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  await mockStudio(page, "dark", "full");
  const snap = async name => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({path:out + "/" + engine + "-" + name + ".png", animations:"disabled"});
  };
  await page.goto("/overview");
  await page.locator("[data-child]").nth(5).waitFor();
  await button(page, "Open navigation").tap();
  await button(page.locator("#studio-navigation"), "Install " + brand.name).tap();
  const guide = page.getByRole("dialog", { name:"Install " + brand.name });
  await guide.getByText("Open as Web App").waitFor();
  await guide.locator("img").evaluate(el => el.decode());
  await snap("install");
  await page.keyboard.press("Escape");
  await guide.waitFor({state:"hidden"});
  // Reproduce iOS standalone detection without installing into a user's profile.
  // Launch a separate page like a Home Screen shortcut. Reloading the open
  // browser tab would interrupt pending fixture requests in WebKit.
  page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", err => errors.push(err.message));
  await mockStudio(page, "dark", "full");
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", {value:true}));
  await page.goto("/overview");
  await page.locator("[data-child]").nth(5).waitFor();
  await button(page, "Open navigation").tap();
  const drawer = page.locator("#studio-navigation");
  await button(drawer, "Close menu").waitFor();
  assert.equal(await button(drawer, "Install " + brand.name).count(), 0);
  await button(drawer, "Close menu").tap();
  await button(dock(page), "Search workspace").tap();
  const search = page.getByRole("dialog", {name:"Find your work"});
  const field = search.getByRole("searchbox");
  await field.waitFor();
  assert.ok(await field.evaluate(el => el === document.activeElement));
  // Headless browsers have no software keyboard. Exercise the panned
  // visual viewport while focus is still in the search field.
  await page.evaluate(() => {
    Object.defineProperties(visualViewport, {
      height: { configurable: true, value: 340 },
      offsetTop: { configurable: true, value: 32 },
    });
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await page.locator("html[data-keyboard]").waitFor();
  await field.fill("courtyard");
  await search.locator("[data-kind=project]").first().waitFor();
  await snap("keyboard");
  const box = await field.boundingBox();
  assert.ok(box && box.y >= 32 && box.y + box.height < 372);
  await field.fill("");
  await page.evaluate(() => {
    delete visualViewport.height;
    delete visualViewport.offsetTop;
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await page.locator("html[data-keyboard]").waitFor({state:"detached"});
  await button(search, "Assigned to me").tap();
  await search.locator("[data-kind=task]").nth(11).waitFor();
  await snap("search");
  await button(search, "Show more results").tap();
  assert.equal(await search.locator("[data-kind=task]").count(), 24);
  await button(search, "Completed").tap();
  await button(search, "Clear filter").tap();
  await button(search, "Projects").tap();
  await search.locator("[data-kind=project]").first().waitFor();
  assert.equal(await search.locator("[data-kind=task]").count(), 0);
  await page.keyboard.press("Escape");
  await search.waitFor({state:"hidden"});
  await dock(page).getByRole("link", {name:"My Tasks", exact:true}).tap();
  await button(page, "Manage view").tap();
  await page.getByRole("dialog",{name:"Manage view"}).getByRole("switch",{name:"Compact mode"}).waitFor();
  await snap("view");
  assert.deepEqual(errors, []);
  await context.close();
  console.log(engine + " touch installation guide, simulated standalone, search shortcuts, pagination and view sheet passed");
}

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    if (engine === chromium) await installation(browser);
    await ui(browser, engine.name());
  } finally {
    await browser.close();
  }
}
