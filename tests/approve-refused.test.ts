// web#148: the short approval page the iPhone shortcut opens, on its refusing side. Which words it uses goes by what the
// shortcut says in the address (its build, and from r7.6 on whether the phone holds things this page does not decide);
// the words themselves are user experience's (zh) and KE Market's (en).
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { read } from "./helpers";

let way: typeof import("../src/shortcut-return");

beforeAll(async () => {
  // The dictionaries set the page's language when they load: there is no page here, so one stands in.
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  way = await import("../src/shortcut-return");
});
afterAll(() => vi.unstubAllGlobals());

const page = () => read("src/pages/Approve.tsx");
const REFUSING = ["approve.shortcut_refuse_note", "approve.shortcut_refuse_note_keep", "approve.shortcut_refused_before", "approve.shortcut_refused", "approve.shortcut_refused_keep"] as const;

describe("the short approval page: refusing", () => {
  it("keep is said by the literal 1 and by nothing else", () => {
    expect(way.keepsSome("1")).toBe(true);
    for (const not of [null, undefined, "", "0", "true", "yes", "01", " 1", "1 ", "11", "keep"]) expect(way.keepsSome(not), String(not)).toBe(false);
  });

  it("which words: before build 706 what was being saved stays on the phone; from 706 on nothing waiting is saved, or with keep some of it; keep without such a build is not listened to", () => {
    for (const build of [null, 0, 100, 705]) for (const keep of [false, true]) expect(way.refusedWords(build, keep), `${build} ${keep}`).toBe("before");
    for (const build of [706, 707, 710, 1000, 99999]) {
      expect(way.refusedWords(build, false), String(build)).toBe("all");
      expect(way.refusedWords(build, true), String(build)).toBe("some");
    }
    // The same first build as the sentence for a code that cannot be answered goes by.
    expect(way.QUEUES_FROM_BUILD).toBe(706);
    // The address is read where the build is: the page is handed both, and neither makes a page short.
    expect(read("src/App.tsx")).toContain('build={shortcutBuild(query.get("v"))} keep={keepsSome(query.get("keep"))} />');
    const simple = read("src/shortcut-return.ts");
    expect(simple.slice(simple.indexOf("export const simpleApproval"), simple.indexOf("export const SIMPLE_TIER"))).not.toMatch(/keep|build/);
  });

  it("the sentence once Refuse was pressed, in the words that were set, one for each of the three; each is two paragraphs, and the break changes no word", () => {
    // The words as they were set, and the words the second paragraph starts with (user experience, web#148 c7450255889).
    const SET = {
      "approve.shortcut_refused_before": {
        zh: ["已拒绝，这部手机还不能往你的 KeepEssence 里存东西。刚才那条没有存进去，还替你留在这部手机上。还想存的话，把刚才那条照样再存一次，到这一页时点「允许」。", "还想存的话"],
        en: ["Refused. This phone can’t save anything to your KeepEssence yet. What you were saving didn’t go in. It’s still kept for you on this phone. If you still want it saved, save it again the same way, then tap “Allow” when you reach this page.", "If you still want it saved"],
      },
      "approve.shortcut_refused": {
        zh: ["打开这一页时，这部手机上等着的内容都没有存。还想存哪一条，回去再存一次，然后点「允许」。", "还想存哪一条"],
        en: ["Nothing that was waiting on this phone when you opened this page was saved. If there’s one you still want saved, just go back, save it again, then tap “Allow”.", "If there’s one you still want saved"],
      },
      "approve.shortcut_refused_keep": {
        zh: ["这部手机上等着的内容，一部分没有存。另一部分还在，下次点「允许」时一起存进去。没存的那些，还想存哪一条，回去再存一次，然后点「允许」。", "没存的那些"],
        en: ["Some of what was waiting on this phone wasn’t saved. The rest is still here and will go in next time you tap “Allow”. If you still want one that wasn’t saved, just go back, save it again, then tap “Allow”.", "If you still want one that wasn’t saved"],
      },
    } as const;
    for (const [key, set] of Object.entries(SET) as [keyof typeof SET, (typeof SET)[keyof typeof SET]][]) {
      // One line break, and nothing else, was put into the words: taken out again (in English a space stood there), they
      // are the words that were set, character for character.
      for (const [words, [whole, second], joint] of [[zh[key], set.zh, ""], [en[key], set.en, " "]] as const) {
        const parts = words.split("\n");
        expect(parts.length, key).toBe(2);
        expect(parts.join(joint), key).toBe(whole);
        expect(parts[1].startsWith(second), key).toBe(true);
        // Each paragraph is whole sentences, with nothing left hanging at either end of the break.
        expect(parts[0], key).toMatch(/[。.]$/);
        for (const part of parts) expect(part, key).toBe(part.trim());
      }
    }
    // Both sentences of r7.6 end the same way, in both languages; "tap Allow again" is not said (it read as a second tap).
    for (const key of ["approve.shortcut_refused", "approve.shortcut_refused_keep"] as const) {
      expect(zh[key].endsWith("回去再存一次，然后点「允许」。"), key).toBe(true);
      expect(en[key].endsWith("just go back, save it again, then tap “Allow”."), key).toBe(true);
      expect(zh[key]).not.toContain("再点");
    }
    expect(page()).toContain('const REFUSED = { before: "approve.shortcut_refused_before", all: "approve.shortcut_refused", some: "approve.shortcut_refused_keep" } as const satisfies Record<RefusedWords, string>;');
  });

  it("the small lines under the two buttons, in the words that were set: one for Allow, two for Refuse; none ends in a full stop", () => {
    expect(zh["approve.shortcut_allow_note"]).toBe("这部手机上等着的内容，都存进去");
    expect(en["approve.shortcut_allow_note"]).toBe("Everything waiting on this phone will go in");
    expect(zh["approve.shortcut_refuse_note"]).toBe("打开这一页时，这部手机上等着的都不存");
    expect(en["approve.shortcut_refuse_note"]).toBe("Nothing waiting on this phone when you opened this page will be saved");
    expect(zh["approve.shortcut_refuse_note_keep"]).toBe("一部分不存，另一部分先留着");
    expect(en["approve.shortcut_refuse_note_keep"]).toBe("Some won’t be saved; the rest stays for now");
    for (const key of ["approve.shortcut_allow_note", "approve.shortcut_refuse_note", "approve.shortcut_refuse_note_keep"] as const) for (const text of [zh[key], en[key]]) expect(text, key).not.toMatch(/[。.]$/);
  });

  it("the refusing side never says that anything was deleted or cleared, nor that the page will not ask again, in either language", () => {
    for (const key of REFUSING) {
      expect(zh[key], key).not.toMatch(/删|清掉|清除|清空|不会再问|不再问|丢/);
      expect(en[key], key).not.toMatch(/delet|clear|remov|gone|eras|discard|wipe|lost|ask again|won’t ask|never|no longer/i);
    }
    // Nor does any of it say a kind (link, screen): from r7.6 on the address carries no kind, and the page knows none.
    for (const key of REFUSING) {
      expect(zh[key], key).not.toMatch(/链接|画面|截图|图片/);
      expect(en[key], key).not.toMatch(/link|screen|picture|image/i);
    }
    expect(read("src/App.tsx")).not.toContain('query.get("k")');
  });

  it("the small lines are drawn on the short page only, for a build from 706 on only, each under its own button and named as that button's description; on the short page each button is as wide as its half, whatever the build", () => {
    const src = page();
    expect(src).toContain("const lines = simple ? choiceNotes(refusal) : null;");
    expect(src).toContain("const notes = lines !== null;");
    // Which line stands under which button is one table, by the words of a refusal: none before 706, and the line
    // under "Allow" the same whether or not the phone keeps some.
    expect(way.choiceNotes("before")).toBeNull();
    expect(way.choiceNotes("all")).toEqual({ allow: "approve.shortcut_allow_note", refuse: "approve.shortcut_refuse_note" });
    expect(way.choiceNotes("some")).toEqual({ allow: "approve.shortcut_allow_note", refuse: "approve.shortcut_refuse_note_keep" });
    const buttons = src.slice(src.indexOf("const buttons = ("), src.indexOf("const after = "));
    // Two equal columns on the short page, whatever the build; the full page keeps its row.
    expect(buttons).toContain('<div class={simple ? "approve-choices" : "row"}>');
    expect(buttons).toContain('{lines && <span class="quiet small" id="approve-allow-note" data-testid="approve-allow-note">{t(lines.allow)}</span>}');
    expect(buttons).toContain('{lines && <span class="quiet small" id="approve-refuse-note" data-testid="approve-refuse-note">{t(lines.refuse)}</span>}');
    expect(buttons).toContain('aria-describedby={notes ? "approve-allow-note" : undefined}');
    expect(buttons).toContain('aria-describedby={notes ? "approve-refuse-note" : undefined}');
    // Four things in two columns, in this order: the two buttons, then the two lines, so each line is under its button.
    const order = ['t("approve.allow")', 't("approve.refuse")', 'id="approve-allow-note"', 'id="approve-refuse-note"'].map((x) => buttons.indexOf(x));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const css = read("src/styles/app.css");
    // Each button fills its column; between the columns, half the height of a button.
    expect(css).toContain(".approve-choices { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px calc(var(--ke-control-height) / 2); align-items: start; }");
    expect(css).toContain(".approve-choices > .btn { width: 100%; }");
    // On a phone 320 wide the pages on the route from the shortcut, and no other in the same box, give up half their side
    // margin (the pass line of four lines for the longer small line; measured in e2e/web-148.spec.ts).
    expect(css).toContain("@media (max-width: 340px) { .standalone.snug { padding-inline: 8px; } }");
    expect(src).toContain("<Standalone snug={fromShortcut} frame={frame} start={done || expired ? null : held}>");
    expect(src).toContain('<main class={snug ? "standalone snug" : "standalone"} ref={frame} style={start === null ? undefined : { justifyContent: "flex-start", paddingTop: `${start}px` }}>');
    for (const other of ["src/pages/Authorize.tsx", "src/pages/SharePage.tsx"]) expect(read(other), other).not.toContain("snug");
    // The line that was under the buttons before stands apart from the two new ones, and only where they are drawn.
    expect(src).toContain('{back && <p class={notes ? "quiet small approve-apart" : "quiet small"} data-testid="approve-after">{t("install.approve_after")}</p>}');
    expect(css).toContain(".approve-apart { margin-top: 16px; }");
    // Nowhere else: the page names none of the three keys itself, and the table names each once.
    const table = read("src/shortcut-return.ts");
    for (const key of ['"approve.shortcut_allow_note"', '"approve.shortcut_refuse_note"', '"approve.shortcut_refuse_note_keep"']) {
      expect(src.split(key).length - 1, key).toBe(0);
      expect(table.split(key).length - 1, key).toBe(1);
    }
  });

  it("refused on the short page: the sentence by the shortcut's build and a button to Today, as a status and not an error; the full page still says \"Refused.\" with the link to Devices", () => {
    const src = page();
    // Only a refusal the core took, and only on the short page.
    expect(src).toMatch(/api\.denyCode\(code\)\.then\(\(\) => \{\s+setRefused\(simple\);\s+return t\("approve\.refused"\);\s+\}\)/);
    const from = src.indexOf(") : done && refused ? (");
    const to = src.indexOf(") : done ? (");
    expect(from).toBeGreaterThan(0);
    expect(to).toBeGreaterThan(from);
    const refused = src.slice(from, to);
    expect(refused).toContain('<div class="stack" role="status" data-testid="approve-refused" data-words={refusal}>');
    // One paragraph for each line of the words.
    expect(refused).toContain('<div class="sentence parts">');
    expect(refused).toMatch(/\{t\(REFUSED\[refusal\]\)\.split\("\\n"\)\.map\(\(part\) => \(\s+<p key=\{part\}>\{part\}<\/p>\s+\)\)\}/);
    expect(read("src/styles/app.css")).toContain(".sentence.parts { display: flex; flex-direction: column; gap: 14px; }");
    expect(refused).toContain('<a class="btn install-button" href="/" data-testid="approve-refused-see">');
    expect(refused).toContain('{t("approve.shortcut_today")}');
    expect(refused).not.toMatch(/class="[^"]*bad|role="alert"|set\.devices|assistants\/devices|approve\.refused"/);
    expect(zh["approve.shortcut_today"]).toBe("去「今天」看看");
    expect(en["approve.shortcut_today"]).toBe("Go to Today");
    // After it, as it was: the plain result and the link to Devices, for every page that is not the short one.
    const rest = src.slice(to, src.indexOf(") : !r ? ("));
    expect(rest).toContain('<p class="sentence" data-testid="approve-result">{done}</p>');
    expect(rest).toContain('<a class="link" href="/assistants/devices">');
    expect(zh["approve.refused"]).toBe("已拒绝。");
    expect(en["approve.refused"]).toBe("Refused.");
  });

  it("a press that was not carried out because the page took a newer address: the page says it has changed and asks for the press once more, right at the buttons, as a status; the next press takes it away", () => {
    // User experience's words (web#148 c7450521357) and KE Market's (c7450527866): no place is named, no button is picked.
    expect(zh["approve.shortcut_updated"]).toBe("这一页刚更新了，请再点一次按钮。");
    expect(en["approve.shortcut_updated"]).toBe("This page has just been updated. Please tap the button again.");
    expect(zh["approve.shortcut_updated"]).not.toMatch(/上面|下面|看一下|允许|拒绝|抱歉|出错|失效/);
    expect(en["approve.shortcut_updated"]).not.toMatch(/above|below|under|check|look|Allow|Refuse|sorry|wrong|expired|!/i);
    const src = page();
    // Said only for a press that was dropped, taken away by the next press, and never on a page that is answered.
    // What is kept of that press: which button, and which words of a refusal the page had at that moment (cto, web#155 c7450656405).
    // And what the core has said since of whether the code still waits (`read`).
    expect(src).toContain('const [updated, setUpdated] = useState<{ button: "allow" | "refuse"; refusal: RefusedWords; read: DroppedRead } | null>(null);');
    expect(src).toMatch(/const said = updated && drop && !done && \(\s+<p class="approve-updated" role="status" data-testid="approve-updated" data-words=\{drop\.words\} data-read=\{updated\.read\}>\s+\{t\(saidKey\)\}\s+<\/p>\s+\);/);
    // Set at a press, and once more when the core has answered or the page has stopped waiting for it: before that
    // the page says the plain sentence, whatever was pressed.
    expect(src.split("setUpdated(").length - 1).toBe(2);
    // One place draws it. Which sentence is `updatedWords`' to say, from the button that was pressed, the words of a
    // refusal at that press, the ones the page has now, and whether it is the short page; `afterDrop` says when the
    // page may say it, and whether with or without "what was waiting is still there".
    expect(src).toContain('const UPDATED = { plain: "approve.shortcut_updated", refuse: "approve.shortcut_updated_refuse", both: "approve.shortcut_updated_both" } as const satisfies Record<UpdatedWords, string>;');
    expect(src).toContain('const UPDATED_UNSURE = { refuse: "approve.shortcut_updated_refuse_unsure", both: "approve.shortcut_updated_both_unsure" } as const satisfies Record<Exclude<UpdatedWords, "plain">, string>;');
    expect(src).toContain('const own = updated ? updatedWords(updated.button, updated.refusal, refusal, simple) : "plain";');
    expect(src).toContain("const drop = updated && afterDrop(own, updated.read);");
    expect(src).toContain('const saidKey = !drop || drop.words === "plain" ? UPDATED.plain : drop.still ? UPDATED[drop.words] : UPDATED_UNSURE[drop.words];');
    expect(src.split("approve.shortcut_updated").length - 1).toBe(5);
    // Not an error: no red, no alert.
    expect(src.slice(src.indexOf("const said = "), src.indexOf("const buttons = ("))).not.toMatch(/bad|alert/);
    // On the short page it is in the grid of the two buttons, after them and before the small lines, across both
    // columns; on the full page it follows the row.
    const buttons = src.slice(src.indexOf("const buttons = ("), src.indexOf("const after = "));
    const order = ['t("approve.refuse")', "{simple && said}", 'id="approve-allow-note"', "{!simple && said}"].map((x) => buttons.indexOf(x));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(read("src/styles/app.css")).toContain(".approve-choices > .approve-updated { grid-column: 1 / -1; }");
  });

  it("the sentence for a dropped press on Refuse whose words changed, in the words that were set: one that names the line under Refuse, one that names what is under both buttons", () => {
    // User experience's final words (web#148 c7450713418) and its second version (c7450971087, with the third sentence
    // it set afterwards, in c7451173245); the English is KE Market's: c7450697112 with the button named, and c7451245287.
    const SET = {
      "approve.shortcut_updated_refuse": {
        zh: "刚才那一下没有执行，等着的内容都还在。「拒绝」之后怎么处理，和你刚才看到的不一样了，请先看「拒绝」下面那行小字，再决定点哪个。",
        en: "Your tap just now didn’t go through. Everything waiting is still here. What happens after you tap “Refuse” is no longer what you just saw. Check the line under “Refuse” first, then decide which one to tap.",
      },
      "approve.shortcut_updated_both": {
        zh: "刚才那一下没有执行，等着的内容都还在。按钮下面的小字刚刚更新了。请先看两个按钮下面的小字，再决定点哪个。",
        en: "Your tap just now didn’t go through. Everything waiting is still here. The words under the buttons have just been updated. Check the words under the buttons first, then decide which one to tap.",
      },
    } as const;
    for (const [key, set] of Object.entries(SET) as [keyof typeof SET, (typeof SET)[keyof typeof SET]][]) {
      expect(zh[key], key).toBe(set.zh);
      expect(en[key], key).toBe(set.en);
      // Four sentences in English, each with its full stop; no "Please" beside the plain sentence's, nothing shouted,
      // nothing that reads as a fault, and the button by its name on the page, in the page's own quotation marks.
      expect(en[key].split(". ").length, key).toBe(4);
      expect(en[key], key).toMatch(/\.$/);
      expect(en[key], key).not.toMatch(/please|!|sorry|wrong|failed|expired|reject|"|'/i);
      expect(zh[key], key).not.toMatch(/抱歉|出错|失败|失效|！|"|“/);
      // It picks no button for the reader, and promises nothing about what was waiting beyond that it is still there.
      expect(zh[key], key).not.toMatch(/删|清掉|清除|清空|丢|点「允许」|点「拒绝」/);
      expect(en[key], key).not.toMatch(/delet|clear|remov|eras|discard|wipe|lost|safe|saved/i);
    }
    // The first names the button twice, as the page does, in the page's own quotation marks; the second, where both
    // lines are new, does not name it at all: its third sentence says that the small print under the buttons has just
    // changed, in the words the plain sentence uses for the page.
    expect(zh["approve.shortcut_updated_refuse"].split(`「${zh["approve.refuse"]}」`).length - 1).toBe(2);
    expect(en["approve.shortcut_updated_refuse"].split(`“${en["approve.refuse"]}”`).length - 1).toBe(2);
    expect(en["approve.shortcut_updated_refuse"]).toContain(`after you tap “${en["approve.refuse"]}”`);
    expect(zh["approve.shortcut_updated_both"]).not.toContain(zh["approve.refuse"]);
    expect(en["approve.shortcut_updated_both"]).not.toMatch(/refuse|allow/i);
    expect(en["approve.shortcut_updated_both"]).toContain("have just been updated");
    expect(en["approve.shortcut_updated"]).toContain("has just been updated");
    // Both start and end the same way in Chinese; in between, the one sentence that differs.
    const [head, tail] = ["刚才那一下没有执行，等着的内容都还在。", "，再决定点哪个。"];
    for (const key of ["approve.shortcut_updated_refuse", "approve.shortcut_updated_both"] as const) expect(zh[key].startsWith(head) && zh[key].endsWith(tail), key).toBe(true);
    expect(zh["approve.shortcut_updated_refuse"].slice(head.length, -tail.length)).toBe("「拒绝」之后怎么处理，和你刚才看到的不一样了，请先看「拒绝」下面那行小字");
    expect(zh["approve.shortcut_updated_both"].slice(head.length, -tail.length)).toBe("按钮下面的小字刚刚更新了。请先看两个按钮下面的小字");
    // In English too: the first two sentences and the end of the last are the same, the third is the one that differs.
    const [start, end] = ["Your tap just now didn’t go through. Everything waiting is still here. ", " first, then decide which one to tap."];
    for (const key of ["approve.shortcut_updated_refuse", "approve.shortcut_updated_both"] as const) expect(en[key].startsWith(start) && en[key].endsWith(end), key).toBe(true);
    expect(en["approve.shortcut_updated_refuse"].slice(start.length, -end.length)).toBe("What happens after you tap “Refuse” is no longer what you just saw. Check the line under “Refuse”");
    expect(en["approve.shortcut_updated_both"].slice(start.length, -end.length)).toBe("The words under the buttons have just been updated. Check the words under the buttons");
    expect(en["approve.refuse"]).toBe("Refuse");
    expect(zh["approve.refuse"]).toBe("拒绝");
  });

  it("the same two sentences for when the core has not said that the code still waits: short of \"everything waiting is still here\", and of nothing else; no word is added", () => {
    // User experience, 2026-12-06 (after web#148 c7452145640): three seconds without an answer, too many asks or no
    // connection, and the page says the sentence of the press without that half. In English, without that sentence.
    const [half, sentence] = ["，等着的内容都还在", "Everything waiting is still here. "];
    for (const key of ["approve.shortcut_updated_refuse", "approve.shortcut_updated_both"] as const) {
      // The half is in the whole sentence once, and taking it out gives the other one, to the letter.
      expect(zh[key].split(half).length - 1, key).toBe(1);
      expect(en[key].split(sentence).length - 1, key).toBe(1);
      const unsure = `${key}_unsure` as const;
      expect(zh[unsure], key).toBe(zh[key].replace(half, ""));
      expect(en[unsure], key).toBe(en[key].replace(sentence, ""));
      // Nothing of what was waiting is left in it, in either language: the page does not know.
      expect(zh[unsure], key).not.toMatch(/等着|还在/);
      expect(en[unsure], key).not.toMatch(/waiting|still/i);
      // Three sentences in English where the whole one has four.
      expect(en[unsure].split(". ").length, key).toBe(3);
    }
    expect(zh["approve.shortcut_updated_refuse_unsure"]).toBe("刚才那一下没有执行。「拒绝」之后怎么处理，和你刚才看到的不一样了，请先看「拒绝」下面那行小字，再决定点哪个。");
    expect(zh["approve.shortcut_updated_both_unsure"]).toBe("刚才那一下没有执行。按钮下面的小字刚刚更新了。请先看两个按钮下面的小字，再决定点哪个。");
    expect(en["approve.shortcut_updated_refuse_unsure"]).toBe("Your tap just now didn’t go through. What happens after you tap “Refuse” is no longer what you just saw. Check the line under “Refuse” first, then decide which one to tap.");
    expect(en["approve.shortcut_updated_both_unsure"]).toBe("Your tap just now didn’t go through. The words under the buttons have just been updated. Check the words under the buttons first, then decide which one to tap.");
  });

  it("what the page does about a dropped press, by the sentence that is its own and what the core has said since: the plain sentence while the core is asked; the buttons held for that long only for a Refuse whose effect changed; \"still here\" only once the core said so", () => {
    // While the core is being asked: the plain sentence, whatever the press's own is. Only a "Refuse" whose effect
    // changed (its own sentence is not the plain one) holds both buttons until then.
    expect(way.afterDrop("plain", "asking")).toEqual({ words: "plain", still: false, holds: false });
    expect(way.afterDrop("refuse", "asking")).toEqual({ words: "plain", still: false, holds: true });
    expect(way.afterDrop("both", "asking")).toEqual({ words: "plain", still: false, holds: true });
    // The core said the code still waits: the press's own sentence, whole, and the buttons are let go.
    expect(way.afterDrop("plain", "waits")).toEqual({ words: "plain", still: false, holds: false });
    expect(way.afterDrop("refuse", "waits")).toEqual({ words: "refuse", still: true, holds: false });
    expect(way.afterDrop("both", "waits")).toEqual({ words: "both", still: true, holds: false });
    // Not known (too many asks, no connection, no answer in three seconds): the press's own sentence short of
    // "what was waiting is still there", and the buttons are let go.
    expect(way.afterDrop("plain", "unknown")).toEqual({ words: "plain", still: false, holds: false });
    expect(way.afterDrop("refuse", "unknown")).toEqual({ words: "refuse", still: false, holds: false });
    expect(way.afterDrop("both", "unknown")).toEqual({ words: "both", still: false, holds: false });
    // Never both at once: while the buttons are held nothing but the plain sentence is on the page.
    for (const own of ["plain", "refuse", "both"] as const)
      for (const read of ["asking", "waits", "unknown"] as const) {
        const now = way.afterDrop(own, read);
        if (now.holds) expect(now.words, `${own} ${read}`).toBe("plain");
        if (now.still) expect(now.holds, `${own} ${read}`).toBe(false);
      }
  });

  it("which of the three sentences: by what there is under the buttons once the page has changed, not by the build", () => {
    const KINDS = ["before", "all", "some"] as const;
    // "Allow" was pressed: always the plain one, whatever changed.
    for (const was of KINDS) for (const now of KINDS) expect(way.updatedWords("allow", was, now), `allow ${was} ${now}`).toBe("plain");
    // "Refuse" was pressed. Rows: the words of a refusal at the press; columns: the ones the page has now.
    const REFUSE = {
      // Nothing was under the buttons, now two lines are (a shortcut before r7.6, then r7.6, with the same code): both are new.
      before: { before: "plain", all: "both", some: "both" },
      // Both pages have the two lines and the one under "Allow" is the same: only the one under "Refuse" changed.
      all: { before: "plain", all: "plain", some: "refuse" },
      some: { before: "plain", all: "refuse", some: "plain" },
    } as const;
    for (const was of KINDS) for (const now of KINDS) expect(way.updatedWords("refuse", was, now), `refuse ${was} ${now}`).toBe(REFUSE[was][now]);
    // No small lines after the change: there is nothing to send the reader to, so the plain one (the column "before").
    // The same words of a refusal before and after (the address differs elsewhere, as in the name): the plain one.
    // The full page draws no small lines whatever the address says: always the plain one.
    for (const button of ["allow", "refuse"] as const) for (const was of KINDS) for (const now of KINDS) expect(way.updatedWords(button, was, now, false), `full ${button} ${was} ${now}`).toBe("plain");
    // It reads the same table the page draws the lines from, and names no build.
    const src = read("src/shortcut-return.ts");
    const rule = src.slice(src.indexOf("export const updatedWords"), src.indexOf("\n};", src.indexOf("export const updatedWords")));
    expect(rule).toContain("[choiceNotes(was), choiceNotes(now)]");
    expect(rule).not.toMatch(/build|QUEUES_FROM_BUILD|706|"all"|"some"|"before"/);
  });

  it("once a press was dropped the page starts where it started then, so the box only grows downwards and the buttons stay where they were pressed; a page that is answered is in the middle again", () => {
    const src = page();
    // Measured at the press, before the page changes, and kept from the first dropped press on.
    expect(src).toMatch(/const startOf = \(frame: HTMLElement \| null\): number \| null => \{\s+const first = frame\?\.firstElementChild;\s+return frame && first \? first\.getBoundingClientRect\(\)\.top - frame\.getBoundingClientRect\(\)\.top : null;\s+\};/);
    const press = src.slice(src.indexOf("const press = ("), src.indexOf("const saidKey = "));
    expect(press).toContain("const start = held ?? startOf(frame.current);");
    expect(press.indexOf("startOf(frame.current)")).toBeLessThan(press.indexOf("turned()"));
    expect(src.split("setHeld(").length - 1).toBe(1);
    // Only while the two buttons are there.
    expect(src).toContain("start={done || expired ? null : held}");
    // The frame's own rule stays as it was: in the middle of the screen, for every page in it.
    expect(read("src/styles/app.css")).toContain(".standalone { min-height: 100dvh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 20px; padding: 32px 16px; }");
    for (const other of ["src/pages/Authorize.tsx", "src/pages/SharePage.tsx"]) expect(read(other), other).not.toMatch(/start=|frame=/);
  });
});
