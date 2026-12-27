// web#653: a design token (`--ke-…`) gets its value in design/tokens.css and nowhere else. The web layer reads tokens
// with var(); it does not declare one again, in a style sheet, in a page, or from a script. The dark `--ke-fill` was
// once laid over the token in src/styles/app.css (web#427) and was moved into the token's file; nothing kept it from
// coming back.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, read, tokenNames, walk } from "./helpers";

const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/^\s*\/\/.*$/gm, "");

/** The places in a text of the web layer where a `--ke-…` name is given a value, comments left out. */
export function tokensSetIn(text: string): string[] {
  const body = strip(text);
  return [
    // A declaration, in a style sheet or in a style written as text: `--ke-fill: …`. A use is `var(--ke-fill)` or
    // `var(--ke-fill, …)`, which no colon follows.
    ...[...body.matchAll(/(--ke-[a-z0-9-]+)\s*:/g)].map((m) => m[1]),
    // The key of a style object: `{ "--ke-fill": … }`.
    ...[...body.matchAll(/["'`](--ke-[a-z0-9-]+)["'`]\s*\]?\s*:/g)].map((m) => m[1]),
    // From a script: `style.setProperty("--ke-fill", …)`.
    ...[...body.matchAll(/setProperty\(\s*["'`](--ke-[a-z0-9-]*)/g)].map((m) => m[1]),
    // Registered anew: `@property --ke-fill { … }`.
    ...[...body.matchAll(/@property\s+(--ke-[a-z0-9-]+)/g)].map((m) => m[1]),
  ];
}

// The web layer: everything under src/, the page, and what public/ serves as text.
const layer = [
  ...walk("src", [".css", ".ts", ".tsx", ".html"]),
  ...fs.readdirSync(ROOT).filter((f) => f.endsWith(".html")),
  ...walk("public", [".css", ".html", ".js", ".svg"]),
];

describe("the web layer does not give a design token a value of its own", () => {
  it("reads the layer: the style sheets, the scripts and the page", () => {
    expect(layer).toContain(path.join("src", "styles", "app.css"));
    expect(layer).toContain(path.join("src", "styles", "save-link.css"));
    expect(layer).toContain(path.join("src", "main.tsx"));
    expect(layer).toContain("index.html");
    expect(layer.some((f) => f.startsWith("design"))).toBe(false);
  });

  it("declares no --ke- name outside design/tokens.css", () => {
    const found: string[] = [];
    for (const file of layer) for (const name of tokensSetIn(read(file))) found.push(`${file}: ${name}`);
    expect(found).toEqual([]);
  });

  it("still uses the tokens, --ke-fill among them, so the rule above is not kept by an empty layer", () => {
    const css = strip(read("src/styles/app.css"));
    expect(css).toContain("var(--ke-fill)");
    expect(tokenNames().has("--ke-fill")).toBe(true);
    expect((css.match(/var\(--ke-/g) ?? []).length).toBeGreaterThan(100);
  });

  // The lines that web PR #645 took out of src/styles/app.css, as they were.
  const WAS = `/* On the dark ground the fill is the ink at 12 % and not the token's 8 (web#427): at 8 a phone did not show the
   button as one. Written here and not in the token's file for now: the shared file follows once a real phone's
   pictures say 12 is enough. The ink is the dark ground's main text colour, which is what the token mixes too. */
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --ke-fill: color-mix(in srgb, var(--ke-text) 12%, transparent); } }
:root[data-theme="dark"] { --ke-fill: color-mix(in srgb, var(--ke-text) 12%, transparent); }`;

  it("finds the two rules that once laid a dark --ke-fill over the token", () => {
    expect(tokensSetIn(WAS)).toEqual(["--ke-fill", "--ke-fill"]);
  });

  it("finds a token set from a script, as a key of a style, in a page and registered anew; a use and a comment are not one", () => {
    expect(tokensSetIn('el.style.setProperty("--ke-fill", "x")')).toEqual(["--ke-fill"]);
    expect(tokensSetIn("<div style={{ '--ke-bg': tint }} />")).toEqual(["--ke-bg"]);
    expect(tokensSetIn('<html style="--ke-text:var(--ke-muted)">')).toEqual(["--ke-text"]);
    expect(tokensSetIn("@property --ke-fill { syntax: '<color>'; }")).toEqual(["--ke-fill"]);
    expect(tokensSetIn(".a { background: var(--ke-fill); color: var(--ke-text, inherit); --btn-h: var(--ke-field-height); }")).toEqual([]);
    expect(tokensSetIn("/* (`--ke-list-width`: 420) */ // --ke-fill: 1\n<!-- --ke-bg: 2 -->")).toEqual([]);
  });
});
