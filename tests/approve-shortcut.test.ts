// The approval page, reached from the iPhone shortcut (internal-qa#132): it asks "was that you?" and
// shows no short code and no tier to pick, but only when the address AND the core's answer both say it
// is the shortcut's own save-only request. Everything else gets the full page.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import type { ClientKind, Tier } from "../src/types";
import { read, walk } from "./helpers";

let way: typeof import("../src/shortcut-return");

beforeAll(async () => {
  // The dictionaries set the page's language when they load: there is no page here, so one stands in.
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  way = await import("../src/shortcut-return");
});
afterAll(() => vi.unstubAllGlobals());

const CLIENTS: ClientKind[] = ["web", "phone", "extension", "shortcut", "share", "menubar", "eink"];
const TIERS: Tier[] = ["save", "read", "manage"];
const page = () => read("src/pages/Approve.tsx");
/** The part of the page drawn when it is the short one. */
const shortPart = () => {
  const src = page();
  const from = src.indexOf(") : simple ? (");
  const to = src.indexOf(") : (", from + 1);
  expect(from).toBeGreaterThan(0);
  expect(to).toBeGreaterThan(from);
  return src.slice(from, to);
};

describe("the approval page: when it is the short one", () => {
  it("all three hold (opened by the shortcut, the core says the shortcut asks, the core says save-only): the short page", () => {
    expect(way.simpleApproval(true, { client: "shortcut", requested_tier: "save" })).toBe(true);
  });

  it("any one of the three missing: the full page", () => {
    // Not opened by the shortcut: the same request, typed by hand or opened from the devices page.
    expect(way.simpleApproval(false, { client: "shortcut", requested_tier: "save" })).toBe(false);
    // Opened with from=shortcut, but the core says someone else asks.
    for (const client of CLIENTS.filter((c) => c !== "shortcut")) expect(way.simpleApproval(true, { client, requested_tier: "save" }), client).toBe(false);
    // Opened with from=shortcut, the core says the shortcut asks, but for more than save-only.
    for (const tier of TIERS.filter((x) => x !== "save")) expect(way.simpleApproval(true, { client: "shortcut", requested_tier: tier }), tier).toBe(false);
    // The core has not answered, or has no such request.
    expect(way.simpleApproval(true, null)).toBe(false);
    expect(way.simpleApproval(true, undefined)).toBe(false);
    // Every combination: the short page for exactly one of them.
    const short: string[] = [];
    for (const from of [true, false]) for (const client of CLIENTS) for (const tier of TIERS) if (way.simpleApproval(from, { client, requested_tier: tier })) short.push(`${from} ${client} ${tier}`);
    expect(short).toEqual(["true shortcut save"]);
  });

  it("the page goes by the address and the core's answer together, and runs the shortcut back only from the short page", () => {
    expect(page()).toContain("const simple = simpleApproval(fromShortcut, r);");
    expect(page()).toContain("const fromShortcut = shortcut !== null;");
    expect(page()).toContain("const back = simple && shortcut ? shortcutReturnUrl(shortcut, code) : null;");
    // The address gives `shortcut` only with from=shortcut.
    expect(read("src/App.tsx")).toContain('shortcut={query.get("from") === "shortcut" ? shortcutName(query.get("name")) : null}');
  });

  it("\"Allow\" on the short page gives save-only, whatever the page holds", () => {
    expect(way.SIMPLE_TIER).toBe("save");
    expect(page()).toContain("api.approveCode(code, simple ? SIMPLE_TIER : tier ?? r!.requested_tier)");
    // Nothing on the short page can pick another tier.
    expect(shortPart()).not.toContain("setTier");
    expect(shortPart()).not.toContain('type="radio"');
  });

  it("the short page shows no short code, asks nobody to compare one, and does not show the name the one asking gave itself", () => {
    const part = shortPart();
    for (const absent of ["{code}", "short-code", "approve.check", "device_name", "approve.wants", "r.client", "approve.requested"]) expect(part, absent).not.toContain(absent);
    // The name is drawn in one place only, on the full page.
    expect(page().split("r.device_name").length - 1).toBe(1);
    // After "Allow" on the short page the words carry the shortcut's own name (one of ours), not the device's.
    expect(page()).toContain('if (!back || !shortcut) return t("approve.allowed", { name: d.name });');
    expect(page()).toContain('return shortcutText("allowed", { name: shortcut });');
  });

  it("the short page asks the question, says the permission is save-only and sees nothing, says what Allow does, and has both buttons", () => {
    const part = shortPart();
    for (const used of ['t("approve.shortcut_ask")', 't("approve.shortcut_give")', "t(`tier.${SIMPLE_TIER}`)", "t(`tier.${SIMPLE_TIER}.desc`)", 't("install.approve_note")', "{buttons}", 't("install.approve_after")']) expect(part, used).toContain(used);
    // In that order: the question, the permission, what Allow does, the buttons, and under them what is different from then on.
    const at = ['t("approve.shortcut_ask")', "t(`tier.${SIMPLE_TIER}`)", 't("install.approve_note")', "{buttons}", 't("install.approve_after")'].map((x) => part.indexOf(x));
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    // One pair of buttons for both pages: allow, and the one that says no.
    const buttons = page().slice(page().indexOf("const buttons = ("), page().indexOf("return (", page().indexOf("const buttons = (")));
    expect(buttons).toContain('t("approve.allow")');
    expect(buttons).toContain('t("approve.refuse")');
    expect(buttons).toContain("api.denyCode(code)");
    expect(zh["approve.shortcut_ask"]).toBe("是你刚在这部 iPhone 上点的分享吗？");
    expect(en["approve.shortcut_ask"]).toBe("Did you just share something from this iPhone?");
    // "Tap Allow" is said once, by the sentence under the question, not by the question too.
    for (const text of [zh["approve.shortcut_ask"], en["approve.shortcut_ask"]]) expect(text).not.toMatch(/允许|Allow/);
    // The question is the page's heading on this route.
    expect(part).toContain('<h1 data-testid="approve-ask">{t("approve.shortcut_ask")}</h1>');
    // What Allow does, above the buttons; what is different from then on, under them. Together they stand where one sentence stood.
    expect(zh["install.approve_note"]).toBe("刚才要存的已经替你留着，还没存进去。点「允许」，就存进你的 KeepEssence。");
    expect(en["install.approve_note"]).toBe("What you were about to save is being kept for you. It isn’t saved yet. Tap Allow, and it’s saved to your KeepEssence.");
    expect(zh["install.approve_after"]).toBe("以后在任何 App 里点分享就能存，不用再来这一页。");
    expect(en["install.approve_after"]).toBe("From then on, you can save from any app by tapping Share, and you won’t need this page again.");
    expect(part.split("install.approve_note").length - 1).toBe(1);
    expect(part.split("install.approve_after").length - 1).toBe(1);
    // The small line promises no "straight away": whether iOS asks again for an app it has not seen is not measured.
    expect(zh["install.approve_after"]).not.toContain("直接");
    expect(en["install.approve_after"]).not.toMatch(/straight away|directly|just/i);
    // No name is shown on this page, so its permission label names no "it". The full page's label is its own key, unchanged.
    expect(zh["approve.shortcut_give"]).toBe("这次给的权限");
    expect(en["approve.shortcut_give"]).toBe("Permission given this time");
    expect(part).not.toContain('t("approve.give")');
    expect(page().split('t("approve.shortcut_give")').length - 1).toBe(1);
    expect(page().split('t("approve.give")').length - 1).toBe(1);
    expect(page()).toContain('<legend class="label">{t("approve.give")}</legend>');
    expect(zh["approve.give"]).toBe("给它的权限");
    expect(en["approve.give"]).toBe("Permission it gets");
    expect(zh["tier.save"]).toBe("只存入");
    expect(zh["tier.save.desc"]).toBe("只能存入，看不到任何内容");
    expect(zh["approve.allow"]).toBe("允许");
    expect(zh["approve.refuse"]).toBe("拒绝");
    // The question names no short code.
    for (const text of [zh["approve.shortcut_ask"], en["approve.shortcut_ask"]]) expect(text).not.toMatch(/短码|核对|code/i);
  });

  it("on the route from the shortcut the title \"Allow a device\" is not drawn: not on the short page, not after Allow, not on a page that cannot be opened", () => {
    const src = page();
    // No answer from the core yet or none to come (`!r`), or the short page and what follows it (`simple`): no title.
    expect(src).toContain('const title = fromShortcut && (!r || simple) ? null : <h1>{t("approve.title")}</h1>;');
    expect(src).toContain("const fromShortcut = shortcut !== null;");
    // The title is drawn in that one place only.
    expect(src.split('t("approve.title")').length - 1).toBe(2); // the page that asks for a code to be typed, and this one
    expect(shortPart()).not.toContain("approve.title");
    expect(zh["approve.title"]).toBe("允许一台设备");
    expect(en["approve.title"]).toBe("Allow a device");
  });

  it("a code that was answered or is too old, on the route from the shortcut: one plain sentence and a button to Today, no way to the page that asks for a short code", () => {
    const src = page();
    expect(zh["approve.shortcut_expired"]).toBe("这一页用不上了。你要存的东西没丢：已经存好的在「今天」里；还没存进去的，下次存东西时会一起存进去。");
    expect(en["approve.shortcut_expired"]).toBe("This page can’t be used anymore. What you were saving isn’t lost: anything already saved is in Today, and anything not saved yet will go in with the next thing you save.");
    expect(zh["approve.shortcut_today"]).toBe("去「今天」看看");
    expect(en["approve.shortcut_today"]).toBe("Go to Today");
    // The button's English is the one already in use for going to Today; its Chinese is a key of its own.
    expect(en["approve.shortcut_today"]).toBe(en["share.go_today"]);
    expect(zh["share.go_today"]).toBe("去今天");
    // For a shortcut that does not queue what is not saved yet (every phone today): the same first half and the same
    // button; what is not saved yet gets in when it is saved again the way it was saved (shared, or the back of the
    // phone tapped), so the sentence names neither.
    for (const text of [zh["approve.shortcut_expired_before"], en["approve.shortcut_expired_before"]]) expect(text).not.toMatch(/分享|share/i);
    expect(zh["approve.shortcut_expired_before"]).toBe("这一页用不上了。你要存的东西没丢：已经存好的在「今天」里；还没存进去的，回到刚才的 App，刚才怎么存的，就把它照样再存一次。");
    expect(en["approve.shortcut_expired_before"]).toBe("This page can’t be used anymore. What you were saving isn’t lost: anything already saved is in Today; for anything not saved yet, go back to the app you were in and save it again the same way you did before.");
    const half = (text: string, at: string) => text.slice(0, text.indexOf(at) + at.length);
    expect(half(zh["approve.shortcut_expired_before"], "；")).toBe(half(zh["approve.shortcut_expired"], "；"));
    expect(half(en["approve.shortcut_expired_before"], "is in Today")).toBe(half(en["approve.shortcut_expired"], "is in Today"));
    expect(src).toContain('<p class="sentence">{t(words === "queued" ? "approve.shortcut_expired" : "approve.shortcut_expired_before")}</p>');
    expect(src).toContain("const words = expiredWords(build);");
    // The core's two answers for a code that is not there to be answered, when the page is opened or when a button is pressed.
    expect(src).toContain("const gone = (status: number) => status === 404 || status === 410;");
    expect(src).toContain("const expired = fromShortcut && (lapsed || (!r && gone(req.status)));");
    expect(src).toContain("if (simple && err instanceof ApiError && gone(err.status)) setLapsed(true);");
    // Not in the colour of an error; under it one button, to Today, and nothing else.
    const part = src.slice(src.indexOf("{expired ? ("), src.indexOf(") : done && returning && back ? ("));
    expect(part).toContain('<div class="stack" role="status" data-testid="approve-expired" data-words={words}>');
    expect(part).toContain('<a class="btn install-button" href="/" data-testid="approve-expired-see">');
    expect(part).toContain('{t("approve.shortcut_today")}');
    expect(part.split("href=").length - 1).toBe(1);
    for (const absent of ["bad", "/approve", "common.back", "<button", "approve.title"]) expect(part, absent).not.toContain(absent);
    // The words point to no short code and to no going back.
    for (const text of [zh["approve.shortcut_expired"], en["approve.shortcut_expired"], zh["approve.shortcut_expired_before"], en["approve.shortcut_expired_before"], zh["approve.shortcut_today"], en["approve.shortcut_today"]]) expect(text).not.toMatch(/短码|code|返回|Back\b/);
  });

  it("which of the two sentences: the build the shortcut says in the address (v=706 on: the queue), and nothing else hangs on it", () => {
    // Not said, 705, 706, "7.6", "abc": one each.
    expect(way.expiredWords(way.shortcutBuild(null))).toBe("again");
    expect(way.expiredWords(way.shortcutBuild("705"))).toBe("again");
    expect(way.expiredWords(way.shortcutBuild("706"))).toBe("queued");
    expect(way.expiredWords(way.shortcutBuild("7.6"))).toBe("again");
    expect(way.expiredWords(way.shortcutBuild("abc"))).toBe("again");
    // The threshold has a name, and is the `seq` of the first build that queues.
    expect(way.QUEUES_FROM_BUILD).toBe(706);
    expect(read("src/shortcut-return.ts")).toContain("export const QUEUES_FROM_BUILD = 706;");
    expect(way.expiredWords(way.QUEUES_FROM_BUILD - 1)).toBe("again");
    expect(way.expiredWords(way.QUEUES_FROM_BUILD)).toBe("queued");
    expect(way.expiredWords(710)).toBe("queued");
    // Three to five digits and nothing else are a build.
    expect(way.shortcutBuild("706")).toBe(706);
    expect(way.shortcutBuild("0706")).toBe(706);
    expect(way.shortcutBuild("10706")).toBe(10706);
    for (const no of [undefined, null, "", "70", "100706", "7.6", "706.0", "abc", "706a", " 706", "706 ", "-706", "+706", "7e2", "７０６"]) expect(way.shortcutBuild(no), String(no)).toBe(null);
    // The shortcut published today never comes to the approval page: it saves through the page at /save (r7.8,
    // `"way": "web"`) and is no device of the account, so its number, 708, is never said in `v`. The last one that
    // does come here is r7.5: 705, below the threshold, and it says no build at all.
    const live = JSON.parse(read("public/ios/latest.json")) as { seq: number; way?: string };
    if (live.way !== "web") expect(live.seq).toBeLessThan(way.QUEUES_FROM_BUILD);
    else expect(way.expiredWords(null)).toBe("again");
    // Read where `from` and `name` are read, and handed to the page as a number or nothing.
    expect(read("src/App.tsx")).toContain('shortcut={query.get("from") === "shortcut" ? shortcutName(query.get("name")) : null} build={shortcutBuild(query.get("v"))} />;');
    // It picks the sentence and nothing else: no part of the three conditions, of the tier, or of the way back.
    const src = page();
    for (const line of src.split("\n").filter((l) => /\bbuild\b/.test(l) && !l.trim().startsWith("*") && !l.trim().startsWith("/"))) expect(line).toMatch(/expiredWords\(build\)|build = null|build=\{build\}|build: number \| null/);
    expect(way.simpleApproval.length).toBe(2);
    expect(read("src/shortcut-return.ts")).toContain("export const simpleApproval = (fromShortcut: boolean, asked: Pick<DeviceCodeRequest, \"client\" | \"requested_tier\"> | null | undefined): boolean =>\n  fromShortcut && !!asked && asked.client === \"shortcut\" && asked.requested_tier === \"save\";");
  });

  it("the shortcut says it comes again (again=1 in the address, web#134): only the literal 1 says so, it is read where the build is read, and it is no part of when the page is short or of what Allow gives", () => {
    expect(way.comesAgain("1")).toBe(true);
    // Not said, 0, true, 01, a 1 with a space, and everything else that is not that one character: the first time.
    for (const no of [undefined, null, "", "0", "true", "TRUE", "yes", "again", "01", "10", "11", " 1", "1 ", "+1", "-1", "1.0", "1e0", "１", "一"]) expect(way.comesAgain(no), String(no)).toBe(false);
    expect(read("src/shortcut-return.ts")).toContain('export const comesAgain = (again: string | null | undefined): boolean => again === "1";');
    // Read where `from`, `name` and `v` are read, as it stands in the address (not trimmed, no other spelling), and handed to the page as yes or no.
    expect(read("src/App.tsx")).toContain('<Approve code={(query.get("code") ?? "").trim().toUpperCase()} cameAgain={comesAgain(query.get("again"))} shortcut={query.get("from") === "shortcut" ? shortcutName(query.get("name")) : null} build={shortcutBuild(query.get("v"))} />;');
    // No part of the three conditions: they take the two things they took, and the page asks them as it did.
    expect(way.simpleApproval.length).toBe(2);
    expect(read("src/shortcut-return.ts")).toContain("export const simpleApproval = (fromShortcut: boolean, asked: Pick<DeviceCodeRequest, \"client\" | \"requested_tier\"> | null | undefined): boolean =>\n  fromShortcut && !!asked && asked.client === \"shortcut\" && asked.requested_tier === \"save\";");
    const src = page();
    expect(src).toContain("const simple = simpleApproval(fromShortcut, r);");
    // On the page it is handed down and then used in three places and no more: each of them a line of the short page, behind the way back.
    const named = src.split("\n").filter((l) => /cameAgain/.test(l) && !l.trim().startsWith("*") && !l.trim().startsWith("/"));
    for (const line of named) expect(line).toMatch(/cameAgain = false|cameAgain\?: boolean|cameAgain=\{cameAgain\}|cameAgain: boolean|^\s*\{!?cameAgain && back && <p /);
    const used = named.filter((l) => /cameAgain &&/.test(l)).map((l) => l.trim());
    expect(used).toEqual([
      '{!cameAgain && back && <p data-testid="approve-note">{t("install.approve_note")}</p>}',
      '{cameAgain && back && <p data-testid="approve-again">{t("approve.again_note")}</p>}',
      '{!cameAgain && back && <p class="quiet small" data-testid="approve-after">{t("install.approve_after")}</p>}',
    ]);
    for (const line of used) expect(shortPart(), line).toContain(line);
    // Outside the short page the page itself decides nothing by it: not the full page, not the page for a code that cannot
    // be answered, not "Try again", not what a button is answered with. It is handed on twice and no more: to the part of
    // the page that decides, and to the card drawn once "Allow" was pressed, for one sentence of "saved" (two cases down).
    expect(src.replace(shortPart(), "")).not.toMatch(/cameAgain &&|cameAgain \?|approve\.again|approve-again/);
    expect(src.match(/cameAgain=\{cameAgain\}/g)).toHaveLength(2);
    expect(src).toMatch(/<Decide [^>]*\bcameAgain=\{cameAgain\}/);
    expect(src).toMatch(/<SavedAfterAllow [^>]*\bcameAgain=\{cameAgain\}/);
    // And it gives nothing: what "Allow" sends and where it runs back to are worked out without it.
    expect(src.slice(src.indexOf("const allow = () =>"), src.indexOf("const run = ("))).not.toContain("cameAgain");
    expect(src).toContain("api.approveCode(code, simple ? SIMPLE_TIER : tier ?? r!.requested_tier)");
    expect(src).toContain("const back = simple && shortcut ? shortcutReturnUrl(shortcut, code) : null;");
  });

  it("one who comes again, on the short page: above the buttons, in place of the first-time sentence, that a confirmation is needed once more and that Allow carries on with what was being saved; under the buttons nothing; the heading as it was", () => {
    // User experience chose the wording that names the button (web#134, comment 7436590999); the English is KE Market's
    // second version (comment 7436321811).
    expect(zh["approve.again_note"]).toBe("需要你再确认一次。点「允许」，刚才要存的就接着存。");
    expect(en["approve.again_note"]).toBe("We need you to confirm once more. Tap Allow, and what you were saving picks up where it left off.");
    // The condition of that choice: the word it says to tap is the page's own button, letter for letter, in both
    // languages. In Chinese it is the one thing in quotation marks; the English has none, as in the first-time sentence.
    expect(zh["approve.again_note"]).toContain(`点「${zh["approve.allow"]}」`);
    expect(zh["approve.again_note"].match(/「[^」]*」/g)).toEqual([`「${zh["approve.allow"]}」`]);
    expect(en["approve.again_note"]).toContain(`Tap ${en["approve.allow"]},`);
    expect(en["approve.again_note"]).not.toMatch(/[“”"「」]/);
    expect(en["approve.allow"]).toBe("Allow");
    for (const text of [zh["approve.again_note"], en["approve.again_note"]]) {
      // It names no reason for coming again: the core gives one answer for a device that was removed, one not used for
      // 90 days, and an account that was suspended. And it is right for one thing kept and for several.
      expect(text).not.toMatch(/撤销|移除|\d|停用|过期|失效|revoked|removed|expired|suspended|\bdays?\b|那条|那一条|the item|the link/i);
      // It is a sentence of the approval page, not an install word: "once more" is said here of confirming, and the
      // install words may not say it, where it would be of pressing the install button (tests/install-entry.test.ts).
      // What else those words may not say, this one does not say either.
      expect(text).not.toMatch(/还没看到|不会丢|做错|再点一次|nothing is lost|nothing you did/i);
      expect(text).not.toMatch(/替换|再分享一次|旧版|旧的那条|\breplace\b|share once more|older version/i);
      expect(text).not.toMatch(/\br\d+(\.\d+)*\b|\.shortcut|shortcuts:\/\/|签名|\bsign(ed|ing|ature)?\b|\bPR\b|#\d+|KeepEssenceApp|github|\bURL\b|\bscheme\b|PWA/i);
    }
    // One sentence and no more: nothing was written for the place under the buttons.
    expect(Object.keys(zh).filter((k) => k.startsWith("approve.again"))).toEqual(["approve.again_note"]);
    expect(Object.keys(en).filter((k) => k.startsWith("approve.again"))).toEqual(["approve.again_note"]);
    const part = shortPart();
    expect(page().split('t("approve.again_note")').length - 1).toBe(1);
    // Where the first-time sentence stands, and drawn as it is (a plain paragraph, not small, not in the colour of an error): one or the other, never both.
    expect(part).toMatch(/\{!cameAgain && back && <p data-testid="approve-note">\{t\("install\.approve_note"\)\}<\/p>\}\s*\{\/\*[^]*?\*\/\}\s*\{cameAgain && back && <p data-testid="approve-again">\{t\("approve\.again_note"\)\}<\/p>\}\s*\{buttons\}/);
    // In that order: the question, the permission, the sentence, the buttons.
    const at = ['t("approve.shortcut_ask")', "t(`tier.${SIMPLE_TIER}`)", 't("approve.again_note")', "{buttons}"].map((x) => part.indexOf(x));
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    // Under the buttons the short page draws one thing, the small line, and that one not for one who comes again.
    expect(part.slice(part.indexOf("{buttons}")).match(/\bt\([^)]*\)/g)).toEqual(['t("install.approve_after")']);
    expect(part.slice(part.indexOf("{buttons}"))).toContain('{!cameAgain && back && <p class="quiet small" data-testid="approve-after">{t("install.approve_after")}</p>}');
    // The heading is the question whatever the address says.
    expect(part).toContain('<h1 data-testid="approve-ask">{t("approve.shortcut_ask")}</h1>');
  });

  it("one who comes again, once what was being saved is in: the page that says \"saved\" keeps only the second half of its sentence about from now on; for everyone else that sentence is as it was", () => {
    // User experience, web#134 comment 7449450761: that reader was told the last time that saving would not interrupt
    // them, and this page has just done so. The English is the second half that was there already (KE Market's, web#146).
    expect(zh["install.saved_in_today"]).toBe("存好的都在「今天」里。");
    expect(en["install.saved_in_today"]).toBe("Everything you save is in Today.");
    // The whole sentence is not touched, and the new key is its second half, character for character.
    expect(zh["install.saved_stay"]).toBe("以后在哪儿存，就留在哪儿，不打断你。存好的都在「今天」里。");
    expect(en["install.saved_stay"]).toBe("From now on, when you save, you’ll stay right where you are and we won’t interrupt you. Everything you save is in Today.");
    expect(zh["install.saved_stay"]).toBe("以后在哪儿存，就留在哪儿，不打断你。" + zh["install.saved_in_today"]);
    expect(en["install.saved_stay"]).toBe("From now on, when you save, you’ll stay right where you are and we won’t interrupt you. " + en["install.saved_in_today"]);
    // What it leaves out is the promise.
    for (const text of [zh["install.saved_in_today"], en["install.saved_in_today"]]) expect(text).not.toMatch(/以后|留在|打断|from now on|\bstay\b|interrupt/i);
    // One key and no more for it.
    expect(Object.keys(zh).filter((k) => k.startsWith("install.saved_in"))).toEqual(["install.saved_in_today"]);
    expect(Object.keys(en).filter((k) => k.startsWith("install.saved_in"))).toEqual(["install.saved_in_today"]);
    const card = read("src/components/InstallEntry.tsx");
    const whole = '{!cameAgain && <p class="sentence" data-testid="approve-saved-stay">{t("install.saved_stay")}</p>}';
    const half = '{cameAgain && <p class="sentence" data-testid="approve-saved-today">{t("install.saved_in_today")}</p>}';
    // One or the other, never both, in the same place and drawn the same way: under the item and the line about the
    // screen, right above the way out, whether the item is new or was there before.
    expect(card.split(whole).length - 1).toBe(1);
    expect(card.split(half).length - 1).toBe(1);
    expect(card.split('t("install.saved_stay")').length - 1).toBe(1);
    expect(card.split('t("install.saved_in_today")').length - 1).toBe(1);
    expect(card).toMatch(/\{!cameAgain && <p class="sentence" data-testid="approve-saved-stay">\{t\("install\.saved_stay"\)\}<\/p>\}\s*\{\/\*[^]*?\*\/\}\s*\{cameAgain && <p class="sentence" data-testid="approve-saved-today">\{t\("install\.saved_in_today"\)\}<\/p>\}\s*<a class="btn install-button" href="\/" data-testid="approve-see">/);
    expect(card.indexOf(whole)).toBeGreaterThan(card.indexOf('data-testid="approve-saved-screen"'));
    expect(card.indexOf(whole)).toBeGreaterThan(card.indexOf('<div class="stack" role="status" data-testid="approve-saved" data-kind={found.kind}>'));
    // Nothing else of that card hangs on it: not the heading, the item's name, the line about the screen or the way out;
    // not the page that says a picture was left out; not the one that says nothing came in.
    const named = card.split("\n").map((l) => l.trim()).filter((l) => /cameAgain/.test(l) && !l.startsWith("*") && !l.startsWith("/") && !l.startsWith("{/*"));
    expect(named).toHaveLength(3);
    // Drawn without being told, the card says the whole sentence.
    expect(named[0]).toMatch(/^export function SavedAfterAllow\(\{[^}]*\bcameAgain = false\b[^}]*\}: \{[^}]*\bcameAgain\?: boolean\b/);
    expect(named.slice(1)).toEqual([whole, half]);
    // It gets there with no new way of carrying it: the card is drawn by the page that holds what the address said, in
    // the same drawing in which "Allow" was pressed, and only there.
    expect(walk("src", [".ts", ".tsx"]).filter((f) => read(f).includes("<SavedAfterAllow"))).toEqual(["src/pages/Approve.tsx"]);
    expect(page().split("<SavedAfterAllow ").length - 1).toBe(1);
  });

  it("any other failure to open the page, on the route from the shortcut: \"Try again\" in the words already in use, not the way back to the page that asks for a short code", () => {
    const src = page();
    const part = src.slice(src.indexOf(") : !r ? ("), src.indexOf(") : simple ? ("));
    expect(part).toContain("(fromShortcut ? (");
    expect(part).toContain('<button class="btn" type="button" data-testid="approve-retry" onClick={again}>');
    expect(part).toContain('{t("today.unknown_retry")}');
    // The way back to the page that asks for a code stays for every other way in.
    expect(part).toContain('<a class="link" href="/approve">');
    expect(zh["today.unknown_retry"]).toBe("再试一次");
    expect(en["today.unknown_retry"]).toBe("Try again");
    // No key of its own was added for it.
    expect(Object.keys(zh).filter((k) => k.startsWith("approve.shortcut"))).toEqual(["approve.shortcut_ask", "approve.shortcut_give", "approve.shortcut_expired", "approve.shortcut_expired_before", "approve.shortcut_today"]);
    expect(Object.keys(en).filter((k) => k.startsWith("approve.shortcut"))).toEqual(["approve.shortcut_ask", "approve.shortcut_give", "approve.shortcut_expired", "approve.shortcut_expired_before", "approve.shortcut_today"]);
    // "Try again" draws the page anew, which asks the core again.
    expect(src).toContain("<Decide key={`${code}:${attempt}`} code={code} shortcut={shortcut} build={build} cameAgain={cameAgain} again={() => setAttempt((n) => n + 1)} />");
  });

  it("the full page is as it was: who asks, the short code to compare, the tier to pick", () => {
    const src = page();
    const full = src.slice(src.indexOf(") : (", src.indexOf(") : simple ? (") + 1));
    for (const kept of ['t("approve.wants", { name: r.device_name })', "t(`client.${r.client}`)", 't("approve.check")', 'data-testid="short-code">{code}</code>', 'type="radio"', "ORDER.slice(0, ORDER.indexOf(r.requested_tier) + 1)", "{buttons}"]) expect(full, kept).toContain(kept);
    expect(full).not.toContain("approve.shortcut_ask");
    expect(zh["approve.check"]).toBe("核对这个短码和那台设备上显示的一样");
  });
});
