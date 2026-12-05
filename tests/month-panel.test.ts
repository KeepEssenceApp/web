// QA #125: the month card beside Today on a wide screen shows four numbers for the month and said nothing about what
// they are. "Saved" stayed at 174 after the one item saved in a test was deleted. That is the rule: the core adds up
// what was saved on each day of the month and takes nothing back when an item is deleted later (core
// `src/handlers/reading.ts`, `calendarMonth`). On the card it read as a counter that had gone stale.
// The card now carries the calendar's own sentence, the one the opened month shows, as words on the page. The shipped
// `MonthPanel` is drawn here in both languages, and what is read is what it puts in the card.
import { h, type ComponentChild, type VNode } from "preact";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Calendar } from "../src/types";

type Lang = "zh" | "en";

/** What the card is to say, written out so that a reader sees the sentences themselves. */
const WORDS = {
  zh: {
    rule: "月历只记当天发生过什么：之后删除条目，圆点和数字都不变。",
    head: "月历 · 2026年11月",
    open: "打开月历",
    labels: ["存入", "每日摘要", "读了的摘要", "笔记"],
  },
  en: {
    rule: "The calendar records what happened on each day. Deleting an item later changes neither the dots nor the numbers.",
    head: "Calendar · November 2026",
    open: "Open the calendar",
    labels: ["Saved", "Daily digests", "Digests read", "Notes"],
  },
} as const;

/** November 2026 as the core answers it on the 29th: the 30th is still to come. The four numbers are the report's. */
const COUNTS = { saved: 174, digests: 21, read: 17, notes: 5 };
const CAL: Calendar = {
  month: "2026-11",
  today: "2026-11-29",
  days: Array.from({ length: 30 }, (_, i) => {
    const day = `2026-11-${String(i + 1).padStart(2, "0")}`;
    return { day, mark: i === 29 ? "future" : i % 3 === 0 ? "digest_read" : "saved", has_digest: i !== 29 && i % 3 === 0 } as Calendar["days"][number];
  }),
  counts: COUNTS,
};

interface Drawn {
  tag: string;
  props: Record<string, unknown>;
  kids: (Drawn | string)[];
}

/**
 * What a component puts on the page, without a page: its own components are called with their props, down to plain
 * elements and text. The card, its dots and its numbers keep no state, so calling them is all that drawing them is.
 */
function draw(child: ComponentChild): (Drawn | string)[] {
  if (child === null || child === undefined || typeof child === "boolean") return [];
  if (Array.isArray(child)) return child.flatMap(draw);
  if (typeof child !== "object") return [String(child)];
  const node = child as VNode<{ children?: ComponentChild }>;
  if (typeof node.type === "function") return draw((node.type as (props: object) => ComponentChild)(node.props));
  const { children, ...props } = node.props;
  return [{ tag: node.type, props, kids: draw(children) }];
}
/** The text of an element as a reader of the page gets it: its own and its children's, in order. */
const text = (n: Drawn | string): string => (typeof n === "string" ? n : n.kids.map(text).join(""));
/** Every element under `n`, itself included, in the order of the page. */
const all = (n: Drawn | string): Drawn[] => (typeof n === "string" ? [] : [n, ...n.kids.flatMap(all)]);
const byTestId = (n: Drawn, id: string) => all(n).filter((e) => e.props["data-testid"] === id);
const classes = (n: Drawn) => String(n.props.class ?? "").split(/\s+/);

let i18n: typeof import("../src/i18n");
let MonthPanel: typeof import("../src/components/Panels").MonthPanel;

beforeAll(async () => {
  // The app's modules expect a page around them: storage for the language, the document's language, an address.
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  vi.stubGlobal("location", { pathname: "/", search: "" });
  vi.stubGlobal("window", { addEventListener: () => undefined });
  i18n = await import("../src/i18n");
  ({ MonthPanel } = await import("../src/components/Panels"));
});

/** The card as it is drawn beside Today (or beside Notes) in one language. */
function card(lang: Lang, from: "today" | "notes" = "today"): Drawn {
  i18n.setLang(lang);
  const drawn = draw(h(MonthPanel, { cal: CAL, from }));
  expect(drawn).toHaveLength(1);
  const panel = drawn[0] as Drawn;
  expect(panel.props["data-testid"]).toBe("month-panel");
  return panel;
}

/** The four numbers of the card as the page has them: which number, under which name. */
const numbers = (panel: Drawn) => {
  const grids = byTestId(panel, "month-counts");
  expect(grids).toHaveLength(1);
  return (grids[0].kids as Drawn[]).map((cell) => ({
    id: cell.props["data-stat"],
    label: text(all(cell).find((e) => e.tag === "dt")!),
    n: text(all(cell).find((e) => e.tag === "dd")!),
  }));
};

describe.each(["zh", "en"] as const)("the month card beside Today on a wide screen (QA #125), %s", (lang) => {
  const words = WORDS[lang];

  it("says on the card itself that the numbers record what happened and that deleting an item later does not change them", () => {
    const panel = card(lang);
    const rules = byTestId(panel, "month-rule");
    expect(rules).toHaveLength(1);
    const rule = rules[0];
    expect(text(rule)).toBe(words.rule);
    // The calendar's own sentence, the one the opened month shows: not a second wording of the rule.
    expect(text(rule)).toBe(i18n.t("calendar.rule"));
    // Words on the page, small and quiet: not a hint that only shows when the card is pointed at, and not hidden.
    expect(rule.kids).toEqual([words.rule]);
    expect(classes(rule)).toEqual(expect.arrayContaining(["quiet", "small"]));
    for (const attr of ["title", "hidden", "aria-hidden", "aria-label", "style"]) expect(rule.props[attr], attr).toBeUndefined();
    // It is the last thing in the card, under the month it speaks of and the numbers it explains.
    expect(panel.kids.at(-1)).toBe(rule);
    expect(text(panel.kids[0])).toBe(words.head);
    expect(byTestId(panel.kids[1] as Drawn, "month-counts")).toHaveLength(1);
  });

  it("shows the same four numbers under the same names", () => {
    expect(numbers(card(lang))).toEqual([
      { id: "saved", label: words.labels[0], n: "174" },
      { id: "digests", label: words.labels[1], n: "21" },
      { id: "read", label: words.labels[2], n: "17" },
      { id: "notes", label: words.labels[3], n: "5" },
    ]);
  });

  it("is still one link that opens the month, with a dot for every day", () => {
    const panel = card(lang);
    expect(panel.tag).toBe("a");
    expect(panel.props.href).toBe("/calendar?from=today");
    expect(panel.props["aria-label"]).toBe(words.open);
    expect(typeof panel.props.onClick).toBe("function");
    expect(classes(panel)).toEqual(expect.arrayContaining(["card", "month-card", "month-wide"]));
    // Nothing in the card is a link or a button of its own: pressing the sentence opens the month, as the rest does.
    expect(all(panel).filter((e) => e !== panel && (e.tag === "a" || e.tag === "button"))).toEqual([]);
    const days = all(panel).filter((e) => classes(e).includes("cal-day"));
    expect(days.map((d) => d.props["data-day"])).toEqual(CAL.days.map((d) => d.day));
  });

  it("says the same beside Notes, where the same card is shown", () => {
    const panel = card(lang, "notes");
    expect(panel.props.href).toBe("/calendar");
    expect(byTestId(panel, "month-rule").map(text)).toEqual([words.rule]);
    expect(numbers(panel).map((c) => c.n)).toEqual(["174", "21", "17", "5"]);
  });
});
