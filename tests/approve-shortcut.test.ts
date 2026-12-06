// The approval page, reached from the iPhone shortcut (internal-qa#132): it asks "was that you?" and
// shows no short code and no tier to pick, but only when the address AND the core's answer both say it
// is the shortcut's own save-only request. Everything else gets the full page.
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
/** The keys of the short page's refusing side (web#148; their words are in tests/approve-refused.test.ts). */
const REFUSING_SIDE = ["approve.shortcut_allow_note", "approve.shortcut_refuse_note", "approve.shortcut_refuse_note_keep", "approve.shortcut_refused_before", "approve.shortcut_refused", "approve.shortcut_refused_keep"];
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
    expect(zh["approve.shortcut_ask"]).toBe("是你刚点的分享吗？");
    expect(en["approve.shortcut_ask"]).toBe("Did you just share something?");
    // "Tap Allow" is said once, by the sentence under the question, not by the question too.
    for (const text of [zh["approve.shortcut_ask"], en["approve.shortcut_ask"]]) expect(text).not.toMatch(/允许|Allow/);
    // The question is the page's heading on this route.
    expect(part).toContain('<h1 data-testid="approve-ask">{t("approve.shortcut_ask")}</h1>');
    // What Allow does, above the buttons; what is different from then on, under them. Together they stand where one sentence stood.
    expect(zh["install.approve_note"]).toBe("刚才要存的已经替你留着，还没存进去。点「允许」，留着的内容就会存进去。");
    expect(en["install.approve_note"]).toBe("What you were about to save is being kept for you. It isn’t saved yet. Tap “Allow”, and what’s being kept will go in.");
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

  it("a code that was answered or is too old, on the route from the shortcut: one plain sentence, a button to Today and a lighter one to the daily digest, no way to the page that asks for a short code", () => {
    const src = page();
    // User experience's sentence of 2026-12-06 (the hub's letters for web#148; the opening is the one the page had) and
    // KE Market's (web#148 c7451531693). It promises nothing about what is not saved, and says where what is saved is:
    // Today lists only what no daily digest has taken yet (web#148 c7451480536).
    expect(zh["approve.shortcut_expired"]).toBe("这一页用不上了。你要存的如果已经存好，会在「今天」或「每日摘要」里。两边都没有，再回去存一次。");
    expect(en["approve.shortcut_expired"]).toBe("This page can’t be used anymore. If what you were saving is already saved, it’s in Today or in a daily digest. If it’s in neither, go back and save it again.");
    for (const text of [zh["approve.shortcut_expired"], en["approve.shortcut_expired"]]) expect(text).not.toMatch(/没丢|下次|一起存|照样|lost|next time|will go in|later|the same way/i);
    expect(zh["approve.shortcut_expired"].startsWith("这一页用不上了。")).toBe(true);
    expect(zh["approve.shortcut_today"]).toBe("去「今天」看看");
    expect(en["approve.shortcut_today"]).toBe("Go to Today");
    // The button's English is the one already in use for going to Today; its Chinese is a key of its own.
    expect(en["approve.shortcut_today"]).toBe(en["share.go_today"]);
    expect(zh["share.go_today"]).toBe("去今天");
    // For a shortcut that does not queue what is not saved yet (every phone today): a key of its own, with the same
    // words and the same buttons. What is not saved gets in when it is saved again the way it was saved (shared, or
    // the back of the phone tapped), so the sentence names neither.
    for (const text of [zh["approve.shortcut_expired_before"], en["approve.shortcut_expired_before"]]) expect(text).not.toMatch(/分享|share/i);
    expect(zh["approve.shortcut_expired_before"]).toBe(zh["approve.shortcut_expired"]);
    expect(en["approve.shortcut_expired_before"]).toBe(en["approve.shortcut_expired"]);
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
    // The second one is lighter, has the words of the button on Today's empty list, and leads where that one leads:
    // to the newest daily digest, from which each earlier one is reached.
    expect(part).toContain('<a class="btn quiet install-button" href="/digest" data-testid="approve-expired-digest">');
    expect(part).toContain('{t("today.open_digest")}');
    expect(read("src/pages/Today.tsx")).toContain('<a href="/digest">{t("today.open_digest")}</a>');
    expect(zh["today.open_digest"]).toBe("看每日摘要");
    expect(en["today.open_digest"]).toBe("Open the daily digest");
    expect(part.indexOf("approve-expired-see")).toBeLessThan(part.indexOf("approve-expired-digest"));
    expect(part.split("href=").length - 1).toBe(2);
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
    // The build that is live today is below the threshold: r7.5 is 705 and says no build at all.
    const live = JSON.parse(read("public/ios/latest.json")) as { seq: number };
    expect(live.seq).toBeLessThan(way.QUEUES_FROM_BUILD);
    // Read where `from` and `name` are read, and handed to the page as a number or nothing.
    expect(read("src/App.tsx")).toContain('shortcut={query.get("from") === "shortcut" ? shortcutName(query.get("name")) : null} build={shortcutBuild(query.get("v"))} keep={keepsSome(query.get("keep"))} />;');
    // It picks words and nothing else (this sentence, and those of a refusal: web#148, tests/approve-refused.test.ts): no
    // part of the three conditions, of the tier, or of the way back.
    const src = page();
    for (const line of src.split("\n").filter((l) => /\bbuild\b/.test(l) && !l.trim().startsWith("*") && !l.trim().startsWith("/"))) expect(line).toMatch(/expiredWords\(build\)|refusedWords\(build, keep\)|build = null|build=\{build\}|build: number \| null/);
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
    // No key of its own was added for it. (The keys after "today" are web#148's: the three sentences for a press that was not carried out, the two of them short of "still here", then the refusing side's.)
    const UPDATED = ["approve.shortcut_updated", "approve.shortcut_updated_refuse", "approve.shortcut_updated_both", "approve.shortcut_updated_refuse_unsure", "approve.shortcut_updated_both_unsure"];
    expect(Object.keys(zh).filter((k) => k.startsWith("approve.shortcut"))).toEqual(["approve.shortcut_ask", "approve.shortcut_give", "approve.shortcut_expired", "approve.shortcut_expired_before", "approve.shortcut_today", ...UPDATED, ...REFUSING_SIDE]);
    expect(Object.keys(en).filter((k) => k.startsWith("approve.shortcut"))).toEqual(["approve.shortcut_ask", "approve.shortcut_give", "approve.shortcut_expired", "approve.shortcut_expired_before", "approve.shortcut_today", ...UPDATED, ...REFUSING_SIDE]);
    // "Try again" draws the page anew, which asks the core again.
    expect(src).toContain("<Decide key={`${code}:${attempt}`} code={code} shortcut={shortcut} build={build} keep={keep} again={() => setAttempt((n) => n + 1)} />");
  });

  it("one set of words whatever the device: nothing the route from the shortcut says names \"this iPhone\" or \"this phone\", in Chinese or in English; and no Chinese sentence of it sends the reader to tap the shortcut in the Shortcuts app, but for the one that is held back", () => {
    // User experience, 2026-12-06: the page does not say which device it is on, and has no second set of words for
    // another kind of device.
    const shown = Object.entries(zh).filter(([k]) => k.startsWith("approve.") || ["install.approve_note", "install.approve_after", "install.allowed_late", "install.several", "install.saved", "install.saved_known", "install.saved_screen", "install.saved_stay", "install.no_room_title", "install.no_room", "install.no_room_see", "install.see"].includes(k));
    expect(shown.length).toBeGreaterThan(30);
    for (const [key, text] of shown) expect(text, key).not.toMatch(/这部\s*(iPhone|手机)/);
    expect(zh["approve.shortcut_ask"]).not.toMatch(/iPhone|手机/);
    // The English is KE Market's (web#148 c7453404066) and names no device either. Right after "Refuse" on a phone
    // that may not save yet, where the Chinese has no subject, it says "this way" for how the thing came in, so that
    // it does not read as if nothing could be saved to this KeepEssence from anywhere (user experience agreed).
    for (const [key] of shown) expect(en[key as keyof typeof en], key).not.toMatch(/this\s+(iPhone|phone)/i);
    expect(en["approve.shortcut_ask"]).not.toMatch(/iPhone|phone/i);
    expect(en["approve.shortcut_refused_before"].startsWith("Refused. You can’t save to your KeepEssence this way yet. ")).toBe(true);
    // The small line under "Refuse" still says of when it speaks: what waited when the page was opened.
    expect(zh["approve.shortcut_refuse_note"].startsWith("打开这一页时，")).toBe(true);
    // From r7.6 on, the shortcut run from the Shortcuts app with nothing shared saves the screen that is up (cto,
    // web#148 c7452642356). So no sentence of this route says to tap it or run it there ...
    for (const [key, text] of shown) expect(text, key).not.toMatch(/点一下「|运行一次/);
    // ... and the one right after "Allow", which is the shortcut's own words, does not either. cto found that the button
    // under it saves no second screen on r7.6 (the button, the page's own going back and "carry on" all hand the
    // shortcut the approval text, and r7.6 takes no screenshot when it sees that), so the button stays and only the
    // sentence changes: the button first, and if that does not work either, share again from the app.
    // The English of this one sentence is KE Market's (web#148 c7454353437): the same two steps in the same order.
    const own = read("src/i18n/shortcut.ts");
    expect(own).toContain('allowed: "已允许。正在回到「快捷指令」存入刚才的内容。没有自动回去，就点下面的按钮；还不行，就回到刚才的 App 再分享一次。",');
    expect(own).toContain('allowed: "Allowed. Going back to Shortcuts to save what you just shared. If it doesn’t go back by itself, tap the button below. If that doesn’t work, go back to the app you were in and share again.",');
    expect(own.slice(own.indexOf("zh: {"), own.indexOf("en: {"))).not.toMatch(/点一下「|运行一次|\{name\}/);
    expect(own).toContain('back: "回到快捷指令",');
  });

  it("the full page is as it was: who asks, the short code to compare, the tier to pick", () => {
    const src = page();
    const full = src.slice(src.indexOf(") : (", src.indexOf(") : simple ? (") + 1));
    for (const kept of ['t("approve.wants", { name: r.device_name })', "t(`client.${r.client}`)", 't("approve.check")', 'data-testid="short-code">{code}</code>', 'type="radio"', "ORDER.slice(0, ORDER.indexOf(r.requested_tier) + 1)", "{buttons}"]) expect(full, kept).toContain(kept);
    expect(full).not.toContain("approve.shortcut_ask");
    expect(zh["approve.check"]).toBe("核对这个短码和那台设备上显示的一样");
  });
});
