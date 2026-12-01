import { expect, it } from "vitest";
import { contextualHelp, helpArticles, searchHelp } from "@/shared/help";
it("finds practical answers from the instructions, not only titles",()=>{
  expect(searchHelp("awaiting confirmation").some(a=>a.id==="assignment")).toBe(true);
  expect(searchHelp("delete").some(a=>a.id==="trash")).toBe(true);
  expect(searchHelp("WhatsApp").some(a=>a.id==="sharing")).toBe(true);
  expect(searchHelp("nonexistent quantum portal")).toEqual([]);
});
it("combines category, audience and all query words",()=>{
  const found=searchHelp("manager confirmation","Tasks & planning","Team");
  expect(found.length).toBeGreaterThan(0);
  expect(found.every(a=>a.category==="Tasks & planning" && (a.audience.includes("Team")||a.audience.includes("Everyone")))).toBe(true);
  expect(searchHelp("last active administrator",undefined,"Clients")).toEqual([]);
});
it("keeps guide links resolvable and current workflow context explicit",()=>{
  const ids=new Set(helpArticles.map(a=>a.id));
  expect(ids.size).toBe(helpArticles.length);
  expect(helpArticles.every(a=>a.related.every(id=>ids.has(id)))).toBe(true);
  expect(contextualHelp("/notifications")).toBe("/help#inbox");
  expect(contextualHelp("/projects/p/drawings")).toBe("/help#drawings");
  expect(contextualHelp("/waiting")).toBe("/help#tasks-create");
  expect(contextualHelp("/waiting/automations")).toBe("/help#automations");
  expect(contextualHelp("/projects/p/timeline")).toBe("/help#dependencies");
  expect(contextualHelp("/insights")).toBe("/help#work-insights");
});
