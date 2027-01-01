// W8: every colour in the app comes from design/tokens.css.
import { describe, expect, it } from "vitest";
import { read, tokenColours, tokenNames, walk } from "./helpers";

const NAMED = ["black", "white", "red", "green", "yellow", "blue", "gray", "grey", "gold", "orange", "purple", "pink", "silver", "navy", "teal", "lime", "aqua", "maroon", "olive", "brown", "crimson", "tomato", "goldenrod", "whitesmoke", "gainsboro", "darkgray", "dimgray", "lightgray", "lightgrey"];
const sources = walk("src", [".css", ".tsx", ".ts"]);
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("colours", () => {
  it("has no colour literal in CSS, TSX or TS", () => {
    const found: string[] = [];
    for (const file of sources) {
      const text = strip(read(file));
      for (const m of text.matchAll(/#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\s*\(/g)) found.push(`${file}: ${m[0]}`);
    }
    expect(found).toEqual([]);
  });

  it("uses no named colour in a CSS declaration", () => {
    const found: string[] = [];
    for (const file of sources.filter((f) => f.endsWith(".css"))) {
      for (const m of strip(read(file)).matchAll(/([a-z-]+)\s*:\s*([^;{}]+);/g)) {
        const value = m[2].replace(/var\([^)]*\)/g, "");
        for (const name of NAMED) if (new RegExp(`(^|[\\s,(])${name}($|[\\s,)])`, "i").test(value)) found.push(`${file}: ${m[1]}: ${m[2]}`);
      }
    }
    expect(found).toEqual([]);
  });

  it("only refers to tokens that exist", () => {
    const names = tokenNames();
    // Layout variables of the app itself (a cell of the calendar, the phone bar, where a popover or a sheet sits, how tall the
    // strip on the shell is), not design tokens.
    const local = new Set(["--cell", "--gap", "--dot", "--tiny", "--nav-h", "--pop-left", "--pop-bottom", "--pop-origin", "--vv-left", "--vv-top", "--vv-bottom", "--vv-width", "--vv-height", "--strip-h",
      // The parts of a card of Today that go by its label (the card's background, the label's edge, fill and words): each
      // is set from a token.
      "--tbg", "--lbg", "--mc", "--ring",
      // How high a button and a small button are (web#427): 36 and 32 on a desktop, the token's 44 under a finger.
      "--btn-h", "--btn-h-small",
      // The gap under a page's title, and how high the line under Today's title is, which a line that comes late
      // grows to (web#532): measured by the line itself.
      "--head-gap", "--line-height",
      // The width over the height of an item's only picture, set by the page once the picture has arrived (web#276).
      "--shape",
      // The two columns of a desktop (web#285): how wide what stands in the column beside the list may be, and the
      // room left at each side of it.
      "--read-w", "--read-pad",
      // How far down the screen the page's first row reaches, which a notice at the top stands under (web#328): read
      // from the screen by the notice itself.
      "--said-under",
      // The place of a row among those that come in one after another (web#384): set by src/enter.ts.
      "--i",
      // How far what is under a card that left a list has just moved up (web#386): set by src/leave.ts.
      "--gone",
      // How long a wait has lasted already when a "Loading…" takes it over from another (web#396): set by `Loading`.
      "--wait-ago",
      // How high the actions at the foot of an item's page are, with the room over them (web#479): set by the page.
      "--bar-h",
      // The column and the row of the chosen day in the digest's month, where its solid ground stands (ticket 904):
      // set by the month.
      "--day-col", "--day-row",
      // How large a day of that month is, and the room between its rows: larger on a phone, where a day is 44 to
      // press (ticket 904). Set by the page's own rule in app.css.
      "--dcal-cell", "--dcal-gap"]);
    const missing: string[] = [];
    for (const file of sources) for (const m of read(file).matchAll(/var\((--[a-z0-9-]+)/g)) if (!names.has(m[1]) && !local.has(m[1])) missing.push(`${file}: ${m[1]}`);
    expect(missing).toEqual([]);
  });

  it("uses only the token radii (0, 8, 14, 20, 28, pill) and circles", () => {
    const bad: string[] = [];
    for (const m of strip(read("src/styles/app.css")).matchAll(/border-radius\s*:\s*([^;]+);/g)) {
      const parts = m[1].trim().split(/\s+/);
      if (!parts.every((p) => /^var\(--ke-radius(-mark|-tag|-card|-sheet|-control)?\)$/.test(p) || p === "0" || p === "50%")) bad.push(m[1]);
    }
    expect(bad).toEqual([]);
  });

  it("keeps the page, the manifest and inline SVG within the token colours", () => {
    const allowed = tokenColours();
    const used = [
      ...read("index.html").matchAll(/#[0-9a-fA-F]{6}\b/g),
      ...read("public/manifest.webmanifest").matchAll(/#[0-9a-fA-F]{6}\b/g),
      ...read("public/sw.js").matchAll(/#[0-9a-fA-F]{6}\b/g),
    ].map((m) => m[0].toUpperCase());
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((c) => !allowed.has(c))).toEqual([]);
    const manifest = JSON.parse(read("public/manifest.webmanifest"));
    expect(manifest.background_color.toUpperCase()).toBe("#0B0B0B");
  });

  it("has no colour among the tokens beyond the greys, gold, red and the five label pairs", () => {
    // Red is the only functional colour; gold is the only accent.
    // The greys, the paper, black and white; gold and its darker ink (#795600, #F2D27D: a gold word only); red and its dark-theme twin.
    const base = ["#0B0B0B", "#191817", "#252321", "#292725", "#343231", "#383532", "#3D3936", "#45403D", "#605B59", "#625C57", "#795600", "#B3261E", "#BDB5AF", "#C5A229", "#D7D1CF", "#DDD7D2", "#E9E5E1", "#EBE7E3", "#EFEBE7", "#F2877B", "#F2D27D", "#F4F1EE", "#F5F5F3", "#F6F3F0", "#FFFFFF"];
    // The label of a list card (--ke-st-*, web#279): words and the fill under them, light then dark. "Worth a deep dive" takes
    // its words from the gold ink, and the fill of "received" in the light theme is a grey that was already there.
    const labels = ["#5A544F", "#2F5873", "#E5EDF2", "#3B5E44", "#E4EEE5", "#F5EDD5", "#973A2E", "#F6E6E2", "#D2CBC5", "#3A3633", "#A8C6DB", "#24323C", "#AECFB4", "#26342B", "#3B3220", "#F0A89C", "#3E2824"];
    expect([...tokenColours()].sort()).toEqual([...base, ...labels].sort());
  });

  it("gives the dark theme the same values whether the system or the switch chose it", () => {
    const css = read("design/tokens.css");
    const body = (from: string) => { const at = css.indexOf(from); return css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at)).split("\n").map((l) => l.trim()).filter(Boolean); };
    expect(body(':root[data-theme="dark"]')).toEqual(body(':root:not([data-theme="light"])'));
  });

  // web#427: a card is white on a paper one step darker, and its line is a fainter one of its own. The stronger line
  // is not made fainter: the calendar writes a day that cannot be pressed in it.
  it("has a card's own line, the see-through fill and the open card's frame, in both themes, and leaves --ke-line as it was", () => {
    const css = read("design/tokens.css");
    const light = css.slice(css.indexOf(":root {"), css.indexOf("@media"));
    const dark = css.slice(css.indexOf(':root[data-theme="dark"]'));
    const value = (part: string, name: string) => part.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim();
    expect([value(light, "--ke-bg"), value(light, "--ke-card"), value(light, "--ke-quiet"), value(light, "--ke-card-line"), value(light, "--ke-frame"), value(light, "--ke-line")]).toEqual(["#F4F1EE", "#FFFFFF", "#EBE7E3", "#E9E5E1", "#605B59", "#D7D1CF"]);
    expect(value(light, "--ke-fill")).toBe("rgb(37 35 33 / 8%)");
    expect([value(dark, "--ke-bg"), value(dark, "--ke-card"), value(dark, "--ke-card-line"), value(dark, "--ke-frame"), value(dark, "--ke-line")]).toEqual(["#191817", "#292725", "#3D3936", "#F6F3F0", "#625C57"]);
    expect(value(dark, "--ke-fill")).toBe("color-mix(in srgb, #F6F3F0 12%, transparent)");
  });

  it("has the tokens of the first interface cut, each label with its words and its fill", () => {
    const names = tokenNames();
    const want = ["--ke-raised", "--ke-scrim", "--ke-shadow", "--ke-field-height", "--ke-dock-height", "--ke-list-width", "--ke-read-width", "--ke-aside-width",
      ...[1, 2, 3, 4, 5, 6].map((n) => `--ke-space-${n}`),
      ...["title", "item", "body", "secondary", "caption"].map((n) => `--ke-lh-${n}`),
      ...["received", "working", "known", "worth", "failed"].flatMap((n) => [`--ke-st-${n}`, `--ke-st-${n}-bg`])];
    expect(want.filter((n) => !names.has(n))).toEqual([]);
  });
});
