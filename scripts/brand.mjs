// One set of source tokens drives the product, offline fallback and install artwork.
import fs from "node:fs/promises";
import sharp from "sharp";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const brand = JSON.parse(await fs.readFile("brand/identity.json", "utf8"));
if (!/^[\p{L}\p{N}][\p{L}\p{N} .-]{0,22}$/u.test(brand.name) ||
    !["canvas","tile","primary","secondary","highlight","ink"].every(key=>/^#[0-9a-f]{6}$/i.test(brand[key]))) throw Error("Check the brand name and colors.");
async function render(file, values = brand) {
  const template = await fs.readFile("brand/" + file, "utf8");
  return template.replace(/{{(\w+)}}/g, (_, key) => {
    if (!Object.hasOwn(values, key)) throw Error("Missing brand value " + key);
    return values[key];
  });
}
const svg = await render("mark.svg");
await fs.writeFile("public/app/flow.svg", await render("flow.svg"));
await fs.writeFile("public/app/symbol.svg", svg);
for (const size of [48,180,192,512]) {
  await sharp(Buffer.from(svg)).resize(size).png().toFile(size===48?"public/favicon.png":"public/app/mark-"+size+".png");
}
// The full check including its tips stays within Android's 80% safe circle.
await sharp(Buffer.from(svg)).resize(400).extend({top:56,bottom:56,left:56,right:56,background:brand.tile}).png().toFile("public/app/maskable-512.png");
const manifest=JSON.parse(await fs.readFile("public/studio.webmanifest","utf8"));
Object.assign(manifest, {name:brand.name,short_name:brand.name,description:brand.description,theme_color:brand.canvas,background_color:brand.canvas});
for (const icon of manifest.icons) {
  icon.src = icon.src.split("?")[0] + "?v=" + encodeURIComponent(brand.name);
}
await fs.writeFile("public/studio.webmanifest",JSON.stringify(manifest,null,2)+"\n");
const worker = await render("recovery.template.js", {...brand, symbol: svg.trim()});
await fs.writeFile("public/studio-worker.js",worker);
