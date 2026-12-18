// The approval page, reached from the iPhone shortcut (internal-qa#132): it asks "was that you?" and
// shows no short code and no tier to pick, but only when the address AND the core's answer both say it
// is the shortcut's own save-only request. Everything else gets the full page. After "Allow" on the short
// page nothing is run by a name (web#417): a sentence says which card to tap, and a button opens the app.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import type { ClientKind, Tier } from "../src/types";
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

  it("the page goes by the address and the core's answer together, and has the way on to the Shortcuts app only from the short page", () => {
    expect(page()).toContain("const simple = simpleApproval(fromShortcut, r);");
    expect(page()).toContain("const fromShortcut = shortcut !== null;");
    expect(page()).toContain("const back = simple && shortcut ? SHORTCUTS_APP : null;");
    // The address gives `shortcut` only with from=shortcut.
    expect(read("src/App.tsx")).toContain('shortcut={query.get("from") === "shortcut" ? shortcutName(query.get("name")) : null}');
  });

  it("after \"Allow\" the page runs nothing by a name and does not leave by itself: a sentence says which card to tap in the Shortcuts app, and the button under it opens the app", () => {
    const src = page();
    const way_ = read("src/shortcut-return.ts");
    // The name a shortcut gets in the library is the name of the file it was added from, and a second download gets a
    // number: an address with the name the shortcut says finds nothing there (internal-qa#196 c7787813767). So no
    // address here names a shortcut, hands it an input, or carries the short code out of the page.
    // (`name=` is still read from the page's own address, where the shortcut says its name; it goes into no address.)
    for (const text of [src, way_]) expect(text).not.toMatch(/shortcuts:|run-shortcut|open-shortcut|shortcutReturnUrl|keepessence-approve|input=|encodeURIComponent\(name\)/);
    expect("shortcutReturnUrl" in way).toBe(false);
    // Where it goes is the address that opens the app, the same one "Connect" on the install page goes to.
    expect(src).toContain('import { SHORTCUTS_APP } from "../install-entry";');
    expect(read("src/install-entry.ts")).toContain('export const SHORTCUTS_APP = "shortcuts://";');
    // Only by the button: what to tap there is read first. The page itself goes nowhere after "Allow".
    expect(src).not.toMatch(/location\.(assign|replace|href)|window\.open/);
    expect(src.split("href={back}").length - 1).toBe(1);
    expect(src).toMatch(/way=\{\s*<a class="btn" href=\{back\} data-testid="shortcut-return">\s*\{shortcutText\("open"\)\}\s*<\/a>\s*\}\s*>\s*<p class="sentence" data-testid="approve-result">\{marked\(done\)\}<\/p>\s*<\/SavedAfterAllow>/);
    // Under the sentence until the item comes in: the sentence is read first, the button after it.
    expect(read("src/components/InstallEntry.tsx")).toContain("  if (!found) return <>{title}{children}{way}</>;");
    // The name is said, not used: the one the shortcut gave when it is one of ours, ours otherwise.
    expect(way.shortcutName("存入 KeepEssence")).toBe("存入 KeepEssence");
    expect(way.shortcutName("存入 KeepEssence r5")).toBe("存入 KeepEssence r5");
    expect(way.shortcutName("存入 KeepEssence 调试")).toBe("存入 KeepEssence 调试");
    for (const other of [null, undefined, "", "Delete Everything", "存入 KeepEssence 2", "存入 KeepEssence 调试版", "<b>x</b>"]) expect(way.shortcutName(other), String(other)).toBe("存入 KeepEssence");
  });

  it("the sentence after \"Allow\", word for word as user experience settled it (web#417 c7792358247, as it was drafted): one more step, the button, the card told by how its name begins, the tap as everywhere else, once, and that the shortcut carries on; nothing about the highest number; the button is \"Open Shortcuts\"", () => {
    const words = read("src/i18n/shortcut.ts");
    const PLAY = "\u25B6\uFE0E";
    const zhAllowed = `已允许，还差一步。点下面的按钮打开「快捷指令」，找到名字以「{name}」开头的那一条（后面可能带个数字），点它右上角的 ${PLAY}；没有 ${PLAY} 就点它本身。点一次就够，它会接着存。`;
    const enAllowed = `Allowed. One more step: tap the button below to open the Shortcuts app, find the shortcut whose name starts with “{name}” (it may end in a number) and tap the ${PLAY} in its top right corner. No ${PLAY} there? Tap the shortcut itself. Once is enough: it will pick up where it left off and finish saving.`;
    expect(words).toContain(`    allowed: "${zhAllowed}",`);
    expect(words).toContain(`    allowed: "${enAllowed}",`);
    // Put together from settled phrases: how the card is told and the tap (`install.connect_run_then`), and that the
    // shortcut carries on with the save (`install.carry_on`).
    expect(zh["install.connect_run_then"]).toContain(`找到名字以「{name}」开头的那一条（后面可能带个数字），点它右上角的 ${PLAY}；没有 ${PLAY} 就点它本身。`);
    expect(zhAllowed).toContain(`找到名字以「{name}」开头的那一条（后面可能带个数字），点它右上角的 ${PLAY}；没有 ${PLAY} 就点它本身。`);
    expect(en["install.connect_run_then"]).toContain(`find the shortcut whose name starts with “{name}” (it may end in a number) and tap the ${PLAY} in its top right corner. No ${PLAY} there? Tap the shortcut itself.`);
    expect(enAllowed).toContain(`find the shortcut whose name starts with “{name}” (it may end in a number) and tap the ${PLAY} in its top right corner. No ${PLAY} there? Tap the shortcut itself.`);
    expect(zh["install.carry_on"].endsWith("它会接着存。")).toBe(true);
    expect(zhAllowed.endsWith("它会接着存。")).toBe(true);
    expect(en["install.carry_on"].endsWith("It will pick up where it left off and finish saving.")).toBe(true);
    expect(enAllowed.endsWith("it will pick up where it left off and finish saving.")).toBe(true);
    // Once: a second tap on the card finds nothing left to finish and saves anew (the screen, by the shortcut's own
    // setting), where the address that ran it back with the short code did nothing the second time.
    expect(zhAllowed).toContain("点一次就够，");
    expect(enAllowed).toContain("Once is enough: ");
    // It no longer says that the page goes back by itself, nor to run it by its exact name.
    for (const text of [zhAllowed, enAllowed]) expect(text).not.toMatch(/正在回到|自动|运行一次|Going back|by itself|run “/);
    // The mark is followed by U+FE0E wherever it is written, and is drawn as on the install page.
    expect(words.split("\u25B6").slice(1).every((after) => after.startsWith("\uFE0E"))).toBe(true);
    expect(page()).toContain('import { SavedAfterAllow, marked } from "../components/InstallEntry";');
    // Not "the one with the highest number", which "Connect" on the install page says: here the card to tap is the
    // older shortcut that kept the save, and the highest number may be a newer one, which would connect instead.
    for (const text of [zhAllowed, enAllowed]) expect(text).not.toMatch(/数字最大|好几条|highest number|several/);
    // The button's words (the same ruling): it is not a way "back", it goes there for one tap.
    expect(words).toContain('    open: "打开快捷指令",');
    expect(words).toContain('    open: "Open Shortcuts",');
    expect(words).not.toMatch(/回到快捷指令|Back to Shortcuts|\bback:/);
  });

  it("allowed and nothing seen to come in after twenty seconds in front: the card that says so keeps the button that opens the Shortcuts app, the same one, and the twenty seconds are as they were", () => {
    const entry = read("src/components/InstallEntry.tsx");
    // The third of the three ways out named in web#417 (user experience, c7792358247): not left as it was, not a longer
    // wait. The sentence after "Allow" is read before anything is tapped now, so a slow reader meets this card with the
    // tap in the Shortcuts app still to do.
    expect(entry).toContain("const ALLOWED_LATE_MS = 20000;");
    expect(entry.split("ALLOWED_LATE_MS").length - 1).toBe(2);
    expect(entry).toContain("const { found, late } = useFirstSave(true, () => since, true, ALLOWED_LATE_MS);");
    const from = entry.indexOf("export function SavedAfterAllow(");
    const part = entry.slice(from, entry.indexOf("\n}\n", from));
    expect(part).toContain("export function SavedAfterAllow({ since, title, way, children }: { since: string; title: ComponentChildren; way: ComponentChildren; children: ComponentChildren }) {");
    // On the late card: the sentence, the two small lines, the button to the Shortcuts app, then the way to Today.
    expect(part).toMatch(/if \(!found && late\) \{\s*return \(\s*\/\/[^\n]*\n\s*<div class="stack" role="status" data-testid="approve-late">\s*<p class="sentence">\{t\("install\.allowed_late"\)\}<\/p>\s*<CarryOn id="approve-late-carry-on" \/>\s*<Several id="approve-late-several" \/>\s*\{way\}\s*<a class="btn install-button" href="\/" data-testid="approve-late-see">\{t\("install\.see"\)\}<\/a>\s*<\/div>/);
    // The same button in both places and nowhere else: under the sentence until then, on the late card after; not
    // once the item is seen to have come in ("saved", or the picture left out).
    expect(part.split("{way}").length - 1).toBe(2);
    expect(part.slice(part.indexOf("if (!found) return")).split("{way}").length - 1).toBe(1);
    expect(part.slice(part.indexOf("if (found.kind")).includes("way")).toBe(false);
    // One button is handed over, by the approval page; the component builds no address of its own.
    expect(page().split("way={").length - 1).toBe(1);
    expect(page().split('data-testid="shortcut-return"').length - 1).toBe(1);
    expect(part).not.toMatch(/SHORTCUTS_APP|shortcuts:|shortcut-return/);
    // The late card's own words are as they were set.
    expect(zh["install.allowed_late"]).toBe("已经允许了。回到刚才的 App 再点一次分享就好。");
    expect(en["install.allowed_late"]).toBe("It’s allowed now. Go back to the app you were in and tap Share again.");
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
    // Set anew by user experience (web#417 c7792358247): "Allow" alone no longer saves it, a tap in the Shortcuts app
    // follows, and the sentence says so before "Allow" is pressed.
    expect(zh["install.approve_note"]).toBe("刚才要存的已经替你留着，还没存进去。点「允许」，再到「快捷指令」里点它一下，就存进你的 KeepEssence。");
    expect(en["install.approve_note"]).toBe("What you were about to save is being kept for you. It isn’t saved yet. Tap “Allow”, then tap the shortcut once in the Shortcuts app, and it is saved to your KeepEssence.");
    for (const text of [zh["install.approve_note"], en["install.approve_note"]]) expect(text).not.toMatch(/点「允许」，就存进|Tap Allow, and it’s saved|数字最大|highest number/);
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
    // The shortcut published today never comes to the approval page: it saves by itself with a save code it takes
    // by itself, from the clipboard, at a run in the Shortcuts app (r8.5, and r8.3 and r8.4 in test windows, `"way": "connect"`); the one that was out for
    // parts of a day took the code pasted when it was added (r8.2, `"way": "paste"`), and the one before saved through
    // the page at /save (r7.8, `"way": "web"`). None of them asks for an approval, so its number (805, 804, 803, 802, 708) is
    // never said in `v`. The last one that does come here is r7.5: 705, below the threshold, and it says no build at all.
    const live = JSON.parse(read("public/ios/latest.json")) as { seq: number; way?: string };
    if (live.way !== "web" && live.way !== "paste" && live.way !== "connect") expect(live.seq).toBeLessThan(way.QUEUES_FROM_BUILD);
    else expect(way.expiredWords(null)).toBe("again");
    // Read where `from` and `name` are read, and handed to the page as a number or nothing.
    expect(read("src/App.tsx")).toContain('shortcut={query.get("from") === "shortcut" ? shortcutName(query.get("name")) : null} build={shortcutBuild(query.get("v"))} />;');
    // It picks the sentence and nothing else: no part of the three conditions, of the tier, or of the way back.
    const src = page();
    for (const line of src.split("\n").filter((l) => /\bbuild\b/.test(l) && !l.trim().startsWith("*") && !l.trim().startsWith("/"))) expect(line).toMatch(/expiredWords\(build\)|build = null|build=\{build\}|build: number \| null/);
    expect(way.simpleApproval.length).toBe(2);
    expect(read("src/shortcut-return.ts")).toContain("export const simpleApproval = (fromShortcut: boolean, asked: Pick<DeviceCodeRequest, \"client\" | \"requested_tier\"> | null | undefined): boolean =>\n  fromShortcut && !!asked && asked.client === \"shortcut\" && asked.requested_tier === \"save\";");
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
    expect(src).toContain("<Decide key={`${code}:${attempt}`} code={code} shortcut={shortcut} build={build} again={() => setAttempt((n) => n + 1)} />");
  });

  it("the full page is as it was: who asks, the short code to compare, the tier to pick", () => {
    const src = page();
    const full = src.slice(src.indexOf(") : (", src.indexOf(") : simple ? (") + 1));
    for (const kept of ['t("approve.wants", { name: r.device_name })', "t(`client.${r.client}`)", 't("approve.check")', 'data-testid="short-code">{code}</code>', 'type="radio"', "ORDER.slice(0, ORDER.indexOf(r.requested_tier) + 1)", "{buttons}"]) expect(full, kept).toContain(kept);
    expect(full).not.toContain("approve.shortcut_ask");
    expect(zh["approve.check"]).toBe("核对这个短码和那台设备上显示的一样");
  });
});
