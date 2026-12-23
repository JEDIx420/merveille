// Only the loopback Worker is exercised. No hosted logins or workspace writes.
import { chromium, webkit } from "playwright";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const base = process.env.BASE_URL || "http://127.0.0.1:8818";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const brand = JSON.parse(await fs.readFile("brand/identity.json","utf8"));
const out = ".private/white-label";
await fs.mkdir(out,{recursive:true});
const principal = {id:"test_admin", name:"Casey", email:"casey@example.invalid",orgId:"test_org",role:"ADMIN", roles:["ADMIN"], projectMemberships:[]};
for (const [engine,width,height,theme] of [
  [chromium,1280,820,"dark"], [webkit,390,844,"dark"], [chromium,360,800,"light"],
  [webkit,320,640,"light"], [chromium,420,900,"dark"], [webkit,515,850,"light"],
]) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({viewport:{width,height},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",colorScheme:theme});
    const errors = [];
    page.on("pageerror", e=>errors.push(e.message));
    page.setDefaultTimeout(8000);
    await page.route("**/api/**", async route=>{
      const path = new URL(route.request().url()).pathname;
      const response = {
        "/api/session":{principal}, "/api/preferences/appearance":{theme,celebrations:"off"},
        "/api/celebrations":{events:[]}, "/api/projects":{projects:[]},
        "/api/workspace":{view:"LIST",favorites:[]}, "/api/studio":{views:[],labels:[]},
        "/api/my-tasks":{items:[],internal:true}, "/api/dashboard/waiting":{items:[]},
        "/api/notifications":{notifications:[]}, "/api/announcements":{announcements:[]},
      };
      await route.fulfill({json:response[path] || {ok:true,items:[],rules:[],users:[],members:[]}});
    });
    for (const [path,expected] of [["overview","Create your first project"],["automations","Team examples"],["notifications","Inbox"],["projects","Add project"]]) {
      await page.goto(base+"/"+path);
      await page.getByText(expected,{exact:true}).filter({visible:true}).first().waitFor();
      if(path==="notifications") await page.getByRole("heading", { name:/No activity yet|You're up to date/ }).waitFor();
      if(path==="automations") {
        await page.getByRole("button",{name:"Team examples",exact:true}).click();
        await page.getByText("Product launch",{exact:true}).first().waitFor();
      }
      await page.evaluate(()=>document.fonts.ready);
      assert.ok((await page.title()).includes(brand.name));
      assert.doesNotMatch(await page.locator("body").innerText(), /merveille|plylane|courtyard|site visit|architectur|schematic design|interiors|site handover|something needs attention/i);
      const header = page.locator(width < 700 ? "[data-mobile-bar]" : "#studio-navigation");
      const identity = header.getByRole("link", {name:brand.name, exact:true});
      await identity.locator("img").evaluate(icon => icon.decode());
      if (width >= 350) assert.equal(await identity.innerText(), brand.name);
      if (width < 700) {
        const word = await identity.boundingBox();
        const controls = await header.locator("summary[aria-label=Appearance]").boundingBox();
        const visibleBrand = await identity.locator(width >= 350 ? "strong" : "img").boundingBox();
        assert.ok(word && controls && visibleBrand && visibleBrand.x + visibleBrand.width <= controls.x + 0.5);
        assert.ok(await header.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await page.screenshot({path:out+"/"+path+"-"+width+".png",animations:"disabled"});
      console.log(engine.name(),width,path,"passed");
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
}
