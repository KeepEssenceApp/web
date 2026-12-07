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

  it("leaves the list of a wide screen as it was", () => {
    expect(css).toContain(
      "  .split-list .tabs { flex-direction: column; gap: 0; border-bottom: 0; overflow: visible; }\n" +
        "  .split-list .tabs a { margin: 0; padding: 12px 0; border-bottom: 0; border-top: 1px solid var(--ke-line); }\n" +
        '  .split-list .tabs a[aria-current="page"] { background: var(--ke-quiet); box-shadow: -10px 0 0 var(--ke-quiet), 10px 0 0 var(--ke-quiet); }\n',
    );
  });

  it("has no other rule, and none for one language", () => {
    expect(rules.length).toBe(7);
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
