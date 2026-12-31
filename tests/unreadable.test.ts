// Which rows say "Couldn't read" (`src/unreadable.ts`). An item without a title is named by its kind whether it was read or
// not (core#120), so a row that has a title and no analysis says in words when its item could not be read. Today's lists
// carry the item, so the two fields decide; a deep-read queue entry and a line of a daily digest carry the core's
// `unreadable` (spec#42), and a core older than the field leaves the row as it was.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { itemUnreadable, rowUnreadable } from "../src/unreadable";
import type { Analysis } from "../src/types";

const who = { id: "as_builtin", name: "内置助手" };
/** An analysis that says something, and one that says only that the content could not be read (the built-in assistant after three tries). */
const read: Analysis = { unavailable: false, summary: "一句编的摘要。", verdict: "good_to_know", assistant: who };
const notRead: Analysis = { unavailable: true, summary: "没取到内容", assistant: who };

describe("an item of Today's lists: the two fields the list already carries", () => {
  it("nothing of it was fetched: marked, with the built-in assistant's analysis and before anyone analysed it", () => {
    expect(itemUnreadable({ content_unavailable: true, analysis: notRead })).toBe(true);
    expect(itemUnreadable({ content_unavailable: true, analysis: null })).toBe(true);
    expect(itemUnreadable({ content_unavailable: true })).toBe(true);
  });

  it("it was fetched and the analysis was not written in three tries: marked by the analysis alone", () => {
    expect(itemUnreadable({ content_unavailable: false, analysis: notRead })).toBe(true);
    expect(itemUnreadable({ analysis: notRead })).toBe(true);
  });

  it("either field alone is enough: nothing was fetched and the analysis says something (a pair the real core does not make) is marked", () => {
    expect(itemUnreadable({ content_unavailable: true, analysis: read })).toBe(true);
  });

  it("it was read, or nobody has analysed it yet: not marked", () => {
    expect(itemUnreadable({ content_unavailable: false, analysis: read })).toBe(false);
    expect(itemUnreadable({ analysis: read })).toBe(false);
    expect(itemUnreadable({ content_unavailable: false, analysis: null })).toBe(false);
    expect(itemUnreadable({})).toBe(false);
  });
});

describe("a row the core marks: a deep-read queue entry, a line of a daily digest", () => {
  it("only `true` marks it", () => {
    expect(rowUnreadable({ unreadable: true })).toBe(true);
    expect(rowUnreadable({ unreadable: false })).toBe(false);
  });

  it("a core older than the field, and a digest line whose item is gone, send nothing: no mark", () => {
    expect(rowUnreadable({})).toBe(false);
    expect(rowUnreadable({ unreadable: undefined })).toBe(false);
  });

  it("anything that is not the boolean is not a mark", () => {
    for (const odd of [1, "true", "false", null, {}, []]) expect(rowUnreadable({ unreadable: odd as unknown as boolean })).toBe(false);
  });
});

describe("the words, and where they are asked for", () => {
  it("the key of the row of an item not analysed yet, with the words that are settled", () => {
    expect(zh["today.unreadable"]).toBe("没读出来");
    expect(en["today.unreadable"]).toBe("Couldn't read");
  });

  it("the mark is one element, with one key and no colour of its own", () => {
    const ui = readFileSync("src/components/ui.tsx", "utf8");
    const mark = /export function Unreadable\(\) \{\n\s*return (<span [^\n]+<\/span>);\n\}/.exec(ui)?.[1];
    expect(mark).toBe('<span class="quiet small" data-testid="unreadable-mark">{t("today.unreadable")}</span>');
  });

  it("each of the four rows asks for it, and Today's cards say it in their mark, from the field that row has", () => {
    const uses = (file: string, by: string) => readFileSync(file, "utf8").split(by).length - 1;
    // Today has no row with a title alone any more (web#245): every card carries a label, and the label of an item that
    // could not be read says so by the same definition, in this page's own words ("couldn't analyse", cto's default 5:
    // the label is user experience's, and the other rows keep theirs).
    expect(uses("src/pages/Today.tsx", "<Unreadable />")).toBe(0);
    expect(uses("src/today-list.ts", 'if (itemUnreadable(i)) return "unreadable";')).toBe(1);
    expect(uses("src/components/Cards.tsx", 'return t("today.unreadable");')).toBe(0);
    expect(uses("src/components/Cards.tsx", 'case "unreadable":')).toBe(1);
    expect(zh["today.label.unreadable"]).toBe("没能解读");
    expect(en["today.label.unreadable"]).toBe("Couldn't analyse");
    // A row of the deep-read queue in Notes, and the queue in short beside Notes.
    // Since web#286 an entry that could not be read and has no deep read says so in its label ("Couldn't be read",
    // `queueStateOf`), so the small words are for the one left: a deep read there is, of an item that could not be read.
    expect(uses("src/pages/NotesPage.tsx", '{rowUnreadable(e) && state !== "failed" && <Unreadable />}')).toBe(1);
    expect(uses("src/components/Panels.tsx", '{rowUnreadable(e) && queueStateOf(e) !== "failed" && <>{" · "}<Unreadable /></>}')).toBe(1);
    expect(uses("src/queue-card.ts", 'if (e.unreadable === true) return "failed";')).toBe(1);
    // A daily digest: a line worth a deep dive, and a line of everything else.
    expect(uses("src/pages/DigestPage.tsx", '{rowUnreadable(w) && <>{" · "}<Unreadable /></>}')).toBe(1);
    // A line of everything else is written twice: in the calendar's panel, and as a phone's row (ticket 904); a
    // phone's card says it after the site its item came from.
    expect(uses("src/pages/DigestPage.tsx", "{rowUnreadable(r) && <Unreadable />}")).toBe(2);
    expect(uses("src/pages/DigestPage.tsx", "{rowUnreadable(w) && <Unreadable />}")).toBe(1);
  });
});
