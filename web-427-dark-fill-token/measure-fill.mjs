// What the layer in src/styles/app.css (color-mix … 12 %) comes to in a browser, beside rgb(246 243 240 / 12%).
// Real files: web's design/tokens.css and the two override lines of app.css, both ways the dark ground is chosen.
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const tokens = readFileSync(new URL("../design/tokens.css", import.meta.url), "utf8");
const specNew = readFileSync(new URL("../../spec-dark-fill-94/design/tokens.css", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8");
const layer = app.split("\n").filter((l) => l.includes("--ke-fill: color-mix")).join("\n");
if (layer.split("\n").length !== 2) throw new Error("expected the two override lines");
const grounds = ["--ke-bg", "--ke-card", "--ke-quiet"];
const html = (withLayer, t = tokens) => `<!doctype html><style>${t}\n${withLayer ? layer : ""}
body{margin:0;background:#000} .g{width:40px;height:40px;float:left} .g i{display:block;width:40px;height:40px}
.once{background:VALUE} .twice{background:VALUE;background-image:linear-gradient(VALUE,VALUE)} .grad{background-image:linear-gradient(VALUE,VALUE)}</style>
${grounds.map((g) => `<div class="g" style="background:var(${g})"><i class="once"></i></div><div class="g" style="background:var(${g})"><i class="twice"></i></div><div class="g" style="background:var(${g})"><i class="grad"></i></div>`).join("")}`;

const out = {};
const browser = await chromium.launch();
for (const dpr of [1, 3]) {
  for (const how of ["system", "switch"]) {
    for (const [name, withLayer, value, t] of [["web-now", true, "var(--ke-fill)", tokens], ["spec-new", false, "var(--ke-fill)", specNew], ["rgb-12", false, "rgb(246 243 240 / 12%)", tokens], ["token-8-as-is", false, "var(--ke-fill)", tokens]]) {
      const ctx = await browser.newContext({ viewport: { width: 360, height: 40 }, deviceScaleFactor: dpr, colorScheme: how === "system" ? "dark" : "light" });
      const page = await ctx.newPage();
      await page.setContent(html(withLayer, t).replaceAll("VALUE", value));
      if (how === "switch") await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
      const said = await page.evaluate(() => ({
        custom: getComputedStyle(document.documentElement).getPropertyValue("--ke-fill").trim(),
        background: getComputedStyle(document.querySelector(".once")).backgroundColor,
        text: getComputedStyle(document.documentElement).getPropertyValue("--ke-text").trim(),
      }));
      const file = new URL(`./fill-${name}-${how}-${dpr}.png`, import.meta.url).pathname;
      await page.screenshot({ path: file });
      const px = JSON.parse(execFileSync("python3", ["-I", "-c", `
import sys, json
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB"); d = int(sys.argv[2]); res = []
for i in range(9):
    box = im.crop((i*40*d, 0, (i+1)*40*d, 40*d)); cols = box.getcolors()
    res.append([list(c[1]) for c in cols])
print(json.dumps(res))`, file, String(dpr)]).toString());
      out[`${name} ${how} dpr${dpr}`] = { ...said, pixels: Object.fromEntries(px.map((p, i) => [`${grounds[Math.floor(i / 3)]} ${["once", "twice", "grad"][i % 3]}`, p.length === 1 ? `rgb(${p[0].join(",")})` : p])) };
      await ctx.close();
    }
  }
}
out.version = browser.version();
await browser.close();
writeFileSync(new URL("./fill-measure.json", import.meta.url), JSON.stringify(out, null, 2));
console.log("done");
