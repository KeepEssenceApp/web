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

  it("the sentence once Refuse was pressed, in the words that were set, one for each of the three", () => {
    expect(zh["approve.shortcut_refused_before"]).toBe("已拒绝，这部手机还不能往你的 KeepEssence 里存东西。刚才那条没有存进去，还替你留在这部手机上。还想存的话，把刚才那条照样再存一次，到这一页时点「允许」。");
    expect(en["approve.shortcut_refused_before"]).toBe("Refused. This phone can’t save anything to your KeepEssence yet. What you were saving didn’t go in. It’s still kept for you on this phone. If you still want it saved, save it again the same way, then tap “Allow” when you reach this page.");
    expect(zh["approve.shortcut_refused"]).toBe("打开这一页时，这部手机上等着的内容都没有存。还想存哪一条，回去再存一次，然后点「允许」。");
    expect(en["approve.shortcut_refused"]).toBe("Nothing that was waiting on this phone when you opened this page was saved. If there’s one you still want saved, just go back, save it again, then tap “Allow”.");
    expect(zh["approve.shortcut_refused_keep"]).toBe("这部手机上等着的内容，一部分没有存。另一部分还在，下次点「允许」时一起存进去。没存的那些，还想存哪一条，回去再存一次，然后点「允许」。");
    expect(en["approve.shortcut_refused_keep"]).toBe("Some of what was waiting on this phone wasn’t saved. The rest is still here and will go in next time you tap “Allow”. If you still want one that wasn’t saved, just go back, save it again, then tap “Allow”.");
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

  it("the small lines are drawn on the short page only, for a build from 706 on only, each under its own button and named as that button's description", () => {
    const src = page();
    expect(src).toContain('const notes = simple && refusal !== "before";');
    const buttons = src.slice(src.indexOf("const buttons = ("), src.indexOf("const after = "));
    expect(buttons).toContain('<div class={notes ? "approve-choices" : "row"}>');
    expect(buttons).toContain('{notes && <span class="quiet small" id="approve-allow-note" data-testid="approve-allow-note">{t("approve.shortcut_allow_note")}</span>}');
    expect(buttons).toContain('{notes && <span class="quiet small" id="approve-refuse-note" data-testid="approve-refuse-note">{t(refusal === "some" ? "approve.shortcut_refuse_note_keep" : "approve.shortcut_refuse_note")}</span>}');
    expect(buttons).toContain('aria-describedby={notes ? "approve-allow-note" : undefined}');
    expect(buttons).toContain('aria-describedby={notes ? "approve-refuse-note" : undefined}');
    // Four things in two columns, in this order: the two buttons, then the two lines, so each line is under its button.
    const order = ['t("approve.allow")', 't("approve.refuse")', 'id="approve-allow-note"', 'id="approve-refuse-note"'].map((x) => buttons.indexOf(x));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(read("src/styles/app.css")).toContain(".approve-choices { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));");
    // Nowhere else on the page.
    for (const key of ["approve.shortcut_allow_note", "approve.shortcut_refuse_note_keep"]) expect(src.split(key).length - 1, key).toBe(1);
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
    expect(refused).toContain('<p class="sentence">{t(REFUSED[refusal])}</p>');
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
});
