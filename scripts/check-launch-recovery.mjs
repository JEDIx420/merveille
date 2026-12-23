/** Fault injection on the compiled, loopback-only Worker. No live Access or email calls. */
import { chromium, webkit, devices } from "playwright";
import assert from "node:assert/strict";
import { mockStudio, person, project } from "./studio-fixture.mjs";

const baseURL = process.env.BASE_URL || "http://127.0.0.1:8818";
assert.match(baseURL, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const button = (p, name) => p.getByRole("button", { name, exact: true });
const link = (p, name) => p.getByRole("link", { name, exact: true });
const home = p => p.getByRole("heading", { name: "Hello, Mia", exact: true }).waitFor();
const resume = p => p.evaluate(() =>
  window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));

async function run(engine, device) {
  const browser = await engine.launch();
  async function test(name, exercise) {
    const page = await browser.newPage({ ...devices[device], baseURL, serviceWorkers: "block" });
    page.setDefaultTimeout(24000);
    try {
      await mockStudio(page, "dark", "full");
      await exercise(page);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      console.log(device, name, "passed");
    } finally {
      await page.close();
    }
  }
  try {
    await test("switching project tabs without a document reload", async page => {
      const errors = [];
      let documents = 0;
      page.on("pageerror", error => errors.push(error.message));
      page.on("request", request => { if (request.isNavigationRequest()) documents++; });
      const path = "/projects/" + project.id + "/";
      await page.goto(path + "tasks");
      const tabs = page.getByRole("navigation", { name: "Project sections" });
      for (const name of ["Overview", "Tasks", "Overview", "Tasks"]) {
        await link(tabs, name).tap();
        await page.waitForURL(path + name.toLowerCase());
        await link(tabs, name).and(tabs.locator('a[aria-current="page"]')).waitFor();
      }
      assert.equal(documents, 1);
      assert.deepEqual(errors, []);
    });

    await test("dropped project screen on dock navigation", async page => {
      let documents = 0, failures = 0;
      page.on("request", req => { if (req.isNavigationRequest()) documents++; });
      // Register before Home renders, in case the All projects link warms the route.
      await page.route("**/_next/static/chunks/**", route => {
        const file = decodeURIComponent(new URL(route.request().url()).pathname);
        if (!failures && file.includes("/(portal)/projects/page-")) {
          failures++;
          return route.abort();
        }
        return route.fallback();
      });
      await page.goto("/overview");
      await home(page);
      const dock = page.getByRole("navigation", { name: "Quick access" });
      await link(dock, "Projects").tap();
      await page.waitForURL("**/projects");
      await button(page, "Board").waitFor();
      assert.equal(failures, 1);
      assert.equal(documents, 2);
      assert.equal(page.url(), baseURL + "/projects");
    });

    for (const fault of ["failed", "hung", "twice", "persistent"]) {
      await test("startup script " + fault, async page => {
        let scripts = 0, manual = false, pages = 0;
        page.on("request", req => { if (req.isNavigationRequest()) pages++; });
        await page.route("**/_next/static/chunks/main-app-*.js", route => {
          scripts++;
          if (scripts === 1 && fault === "hung") return;
          if (scripts === 1 || (fault === "twice" && scripts === 2) || (!manual && fault === "persistent")) return route.abort();
          return route.continue();
        });
        await page.goto("/overview?launch=test", { waitUntil: "commit" });
        if (fault === "persistent") {
          const retry = link(page, "Try again");
          await retry.waitFor();
          assert.equal(pages, 3);
          manual = true;
          await retry.tap();
        }
        await home(page);
        assert.equal(pages, manual ? 4 : fault === "twice" ? 3 : 2);
        assert.equal(scripts, pages);
        assert.equal(page.url(), baseURL + "/overview?launch=test");
        assert.equal(await page.evaluate(() => sessionStorage.getItem("studio:launch-retry")), null);
      });
    }

    for (const fault of ["hung", "network", "503"]) {
      await test("session " + fault, async page => {
        let reads = 0;
        await page.route("**/api/session", route => {
          if (++reads > 1) return route.fallback();
          if (fault === "hung") return;
          if (fault === "network") return route.abort();
          return route.fulfill({ status: 503, body: "" });
        });
        await page.goto("/overview");
        await home(page);
        assert.equal(reads, 2);
      });
    }

    await test("expired session, return to task view and sign out", async page => {
      // WebKit does not allow a synthetic 303. Model the browser return
      // from the identity provider without contacting any external host.
      const redirect = (route, target) => route.fulfill({
        contentType: "text/html",
        body: `<meta http-equiv="refresh" content="0;url=${target}">`,
      });
      const path = "/waiting?from=mobile";
      let signedIn = false, reads = 0;
      await page.route("**/api/session", route => {
        reads++;
        return signedIn ? route.fallback() : route.fulfill({ status:401, json:{status:"UNAUTHENTICATED"} });
      });
      await page.route("**/api/auth/login?*", route => {
        signedIn = true;
        return redirect(route, path);
      });
      await page.route("**/api/auth/logout", route => {
        signedIn = false;
        return redirect(route, "/login");
      });
      await page.goto(path);
      const login = link(page, "Continue securely");
      assert.equal(await login.getAttribute("href"), "/api/auth/login?returnTo=" + encodeURIComponent(path));
      assert.equal(reads, 1);
      await login.tap();
      await button(page, "Open navigation").tap();
      assert.equal(page.url(), baseURL + path);
      await page.getByText(/^.+ · \d+\.\d+\.\d+\.\d+$/).waitFor();
      await link(page, "Sign out").tap();
      await link(page, "Continue securely").waitFor();
      assert.equal(page.url(), baseURL + "/login");
      assert.equal(await page.locator("[data-mobile-bar]").count(), 0);
    });

    await test("invited account, explicit acceptance exactly once", async page => {
      let accepts = 0;
      const token = "a".repeat(64);
      await page.route("**/api/session", route => accepts ? route.fallback() :
        route.fulfill({status:401, json:{status:"UNREGISTERED"}}));
      await page.route("**/api/invite/accept", route => {
        accepts++;
        assert.equal(route.request().method(), "POST");
        assert.equal(route.request().postDataJSON().token, token);
        return route.fulfill({json:{ok:true}});
      });
      await page.goto("/overview");
      await page.getByRole("heading", {name:"Invitation required"}).waitFor();
      await page.goto("/invite/accept#token=" + token);
      const accept = button(page, "Accept invitation");
      await accept.waitFor();
      assert.equal(page.url(), baseURL + "/invite/accept");
      assert.equal(accepts, 0);
      await accept.tap();
      await link(page, "Open workspace").tap();
      await home(page);
      assert.equal(accepts, 1);
    });

    await test("safe automatic update on return, with a single reload per build", async page => {
      let documents = 0;
      page.on("request", request => { if (request.isNavigationRequest()) documents++; });
      await page.goto("/overview?entry=return");
      await home(page);
      await page.route("**/api/session", route => route.fulfill({json:{principal:person},headers:{"X-Studio-Build":"new-version"}}));
      const refreshed = page.waitForEvent("load");
      await resume(page);
      await refreshed;
      await home(page);
      await page.waitForTimeout(2600);
      assert.equal(documents,2);
      assert.ok(page.url().endsWith("/overview?entry=return"));
    });

    await test("resume, connection loss, update notice and revoked account", async page => {
      let mode = "active", reads = 0;
      await page.route("**/api/session", route => {
        reads++;
        if (mode === "unavailable") return route.fulfill({status:503, body:""});
        if (mode === "updated") return route.fulfill({json:{principal:person},headers:{"X-Studio-Build":"next"}});
        if (mode === "disabled") return route.fulfill({status:401, json:{status:"DISABLED"}});
        return route.fallback();
      });
      await page.goto("/overview");
      await home(page);
      await button(page, "Add task").tap();
      const field = page.getByLabel("Task name", {exact:true});
      await field.fill("Keep my draft");
      mode = "unavailable";
      await resume(page);
      await page.getByText("Connection interrupted").waitFor();
      assert.equal(reads, 3);
      assert.equal(await field.inputValue(), "Keep my draft");
      mode = "updated";
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await button(page, "Reload").waitFor();
      await page.waitForTimeout(10500);
      assert.equal(await field.inputValue(), "Keep my draft");
      mode = "disabled";
      await resume(page);
      await page.getByRole("heading", {name:"Access is disabled"}).waitFor();
      assert.equal(reads, 5);
      assert.equal(await field.count(), 0);
      assert.equal(await page.locator("[data-mobile-bar]").count(), 0);
    });
  } finally {
    await browser.close();
  }
}
await Promise.all([run(chromium, "Pixel 7"), run(webkit, "iPhone 13")]);
