// web#190: the settings' tab bar wraps on to a second line; it does not scroll sideways.
// The browser tests are not run by CI (e2e/web-190.spec.ts measures the boxes): this much is checked here, from the
// style sheet and the page as they are written.
import { describe, expect, it } from "vitest";
import { read } from "./helpers";

const css = read("src/styles/app.css");
/** Every rule whose selector names the tab bar, one line each. */
const rules = css.split("\n").filter((line) => /(^|\s)\.tabs\b/.test(line.split("{")[0]) && line.includes("{"));

describe("the settings' tab bar", () => {
  it("wraps: what does not fit on one line goes on to the next, with no gap between the lines", () => {
    expect(css).toMatch(/^\.tabs \{ display: flex; flex-wrap: wrap; gap: 0 22px; border-bottom: 1px solid var\(--ke-line\); overflow-y: clip; \}$/m);
  });

  it("stands the tabs 18 px apart from 346 to 365 px, and changes nothing else there, nothing below 346 px and nothing from 366 px (web#202)", () => {
    // Chinese at 360 px: six words of 224 px and five gaps. At 22 px that is 334 px in a bar of 328 px, and the last
    // tab stood on a line of its own; at 18 px it is 314 px, with 14 px to spare. 314 px is the bar of a window 346 px
    // wide: narrower than that the closer gap does not buy one line, so the rule does not reach there.
    const block = "\n@media (min-width: 346px) and (max-width: 365.98px) {\n  .tabs { column-gap: 18px; }\n}\n";
    expect(css.split(block).length, "written once, in a block of its own").toBe(2);
    // It stands after the bar's own rule: the same selector, so the later one is the one that holds.
    expect(css.indexOf(block)).toBeGreaterThan(css.indexOf("\n.tabs { display: flex; flex-wrap: wrap; gap: 0 22px;"));
    // That block holds this one rule, and no other rule says how far apart the tabs stand: the bar's own and this
    // one. (The list of a wide screen is not the tab bar any more: web#285, below.)
    expect(rules.filter((rule) => /gap\s*:/.test(rule)).map((rule) => rule.trim())).toEqual([
      ".tabs { display: flex; flex-wrap: wrap; gap: 0 22px; border-bottom: 1px solid var(--ke-line); overflow-y: clip; }",
      ".tabs { column-gap: 18px; }",
    ]);
    // Of the blocks that hold only for some widths, one says a gap for the tabs: this one, with both of its ends
    // said. So nothing reaches the tabs' gap below 346 px, or from 366 px.
    // (A block written on one line ends with that line; one whose first line ends in "{" ends at the next "}" in column 1.)
    const blocks = css.split("\n@media ").slice(1).map((text) => {
      const line = text.slice(0, text.indexOf("\n"));
      return line.endsWith("{") ? text.slice(0, text.indexOf("\n}\n")) : line;
    });
    expect(blocks.filter((text) => /(^|\s)\.tabs\b[^{]*\{[^}]*gap\s*:/.test(text)).map((text) => text.split(" {")[0])).toEqual([
      "(min-width: 346px) and (max-width: 365.98px)",
    ]);
  });

  it("keeps room, on a phone, for each tab's word in the weight the current page's tab has: a tab is as wide on every page", () => {
    // The phone's rules are the one block that starts at "@media (max-width: 760px) {" and ends at the next "}" in column 1.
    const from = css.indexOf("\n@media (max-width: 760px) {\n");
    const phone = css.slice(from, css.indexOf("\n}\n", from));
    const rule = "  .tabs a::after { content: attr(data-label); display: block; height: 0; overflow: hidden; visibility: hidden; font-weight: 600; }\n";
    expect(from).toBeGreaterThan(0);
    expect(phone).toContain(rule);
    expect(css.split(rule).length, "written once").toBe(2);
    // The word it keeps room for is the tab's own, and the weight is the current page's tab's.
    expect(read("src/pages/AssistantsPage.tsx")).toContain("<a key={x.id} href={href} data-label={t(x.label)} {...opens(wide ? href : null, false)} aria-current={x.id === tab ? \"page\" : undefined}>\n              {t(x.label)}\n");
    expect(css).toMatch(/^\.tabs a\[aria-current="page"\] \{[^}]*font-weight: 600;/m);
  });

  it("is nothing that scrolls on its own, and hides no scrollbar", () => {
    for (const rule of rules) {
      // The copy of a tab's word (.tabs a::after) is cut to no height: that is inside a tab, and is neither the bar nor a tab.
      if (!rule.includes("::after")) expect(rule, rule).not.toMatch(/overflow(-x)?\s*:\s*(auto|scroll|hidden)/);
      expect(rule, rule).not.toMatch(/scrollbar/);
    }
    expect(css).not.toMatch(/\.tabs::-webkit-scrollbar/);
  });

  it("leaves a tab, and the current page's tab, as they were", () => {
    expect(css).toMatch(/^\.tabs a \{ padding: 8px 0; margin-bottom: -1px; border-bottom: 2px solid transparent; color: var\(--ke-text-2\); white-space: nowrap; \}$/m);
    expect(css).toMatch(/^\.tabs a\[aria-current="page"\] \{ color: var\(--ke-text\); font-weight: 600; border-bottom-color: var\(--ke-text\); \}$/m);
  });

  it("is not the list of a wide screen: there the sections are rows of one card, with rules of their own (web#285)", () => {
    // Beside a column the sections were the tab bar turned on its side. They are rows of a card now (`.set-list`),
    // so no rule of the bar is written for the wide screen, and the bar's own rules do not reach those rows.
    expect(rules.some((rule) => rule.includes(".split-list"))).toBe(false);
    expect(css).toMatch(/^  \.set-list \{ display: flex; flex-direction: column;/m);
    const page = read("src/pages/AssistantsPage.tsx");
    expect(page.split('<nav class="set-list"').length).toBe(3);
    expect(page.split('<nav class="tabs"').length).toBe(2);
  });

  it("has no other rule, and none for one language", () => {
    expect(rules.length).toBe(5);
    expect(rules.some((rule) => /:lang\(/.test(rule))).toBe(false);
  });

  it("has the six tabs it had, in the order and with the words they had", () => {
    const page = read("src/pages/AssistantsPage.tsx");
    const tabs = [...page.slice(page.indexOf("const TABS"), page.indexOf("];", page.indexOf("const TABS"))).matchAll(/id: "(\w+)", label: "([\w.]+)"/g)].map((m) => [m[1], m[2]]);
    expect(tabs).toEqual([
      ["assistants", "set.assistants"],
      ["rules", "set.rules"],
      ["devices", "set.devices"],
      ["calendar", "set.calendar"],
      ["notify", "set.notify"],
      ["account", "set.account"],
    ]);
    const words = (file: string) => tabs.map(([, key]) => new RegExp(`"${key.replace(".", "\\.")}": "([^"]+)"`).exec(read(file))?.[1]);
    expect(words("src/i18n/zh.ts")).toEqual(["助手", "规则", "设备", "我的月历", "通知", "账户"]);
    expect(words("src/i18n/en.ts")).toEqual(["Assistants", "Rules", "Devices", "My calendar", "Notifications", "Account"]);
  });
});
