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
    // The build that is live today is below the threshold: r7.5 is 705 and says no build at all.
    const live = JSON.parse(read("public/ios/latest.json")) as { seq: number };
    expect(live.seq).toBeLessThan(way.QUEUES_FROM_BUILD);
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
    expect(Object.keys(zh).filter((k) => k.startsWith("approve.shortcut"))).toEqual(["approve.shortcut_ask", "approve.shortcut_give", "approve.shortcut_expired", "approve.shortcut_expired_before", "approve.shortcut_today", "approve.shortcut_unseen_title", "approve.shortcut_unseen", "approve.shortcut_unseen_again"]);
    expect(Object.keys(en).filter((k) => k.startsWith("approve.shortcut"))).toEqual(["approve.shortcut_ask", "approve.shortcut_give", "approve.shortcut_expired", "approve.shortcut_expired_before", "approve.shortcut_today", "approve.shortcut_unseen_title", "approve.shortcut_unseen", "approve.shortcut_unseen_again"]);
    // "Try again" draws the page anew, which asks the core again.
    expect(src).toContain("<Decide key={`${code}:${attempt}`} code={code} shortcut={shortcut} build={build} again={() => setAttempt((n) => n + 1)} />");
  });

  it("after Allow, the shortcut reached the core and nothing new came in: words that hold whether the item was there already or the save broke off, a button to Today, no \"saved\" (web#118)", () => {
    // Set by the UX review on 2026-12-05; the English is KE Market's (web#118, comment 7433686645; the second half of
    // the body, web#120, comment 7434365512). An item saved on an earlier day is in that day's digest, not in Today:
    // the words do not say where it is.
    expect(zh["approve.shortcut_unseen_title"]).toBe("已经允许了");
    expect(zh["approve.shortcut_unseen"]).toBe("这一条没看到新存进来。以前存过的话，它已经在你的 KeepEssence 里；没存过的话，请再存一次。");
    expect(zh["approve.shortcut_unseen_again"]).toBe("拿不准的话，回到刚才的地方，照样再存一次。");
    expect(en["approve.shortcut_unseen_title"]).toBe("It’s allowed now");
    expect(en["approve.shortcut_unseen"]).toBe("This one didn’t show up as newly saved. If you saved it before, it’s already in your KeepEssence; if not, please save it again.");
    expect(en["approve.shortcut_unseen_again"]).toBe("If you’re not sure, go back to where you were and save it again the same way.");
    for (const d of [zh, en] as Record<string, string>[]) {
      for (const k of Object.keys(d).filter((k) => k.startsWith("approve.shortcut_unseen"))) expect(d[k], k).not.toMatch(/✓|存好了|之前就在|接着存完|快捷指令|今天|Saved|already here|Finish saving|Shortcuts|Today/);
      // "Saved before? Then there is no second copy" holds for a link or a piece of text, not for a picture or a file,
      // and this page does not know which it was (user experience, 2026-12-05): not said, and nothing in its place.
      for (const k of Object.keys(d).filter((k) => k.startsWith("approve.shortcut_unseen"))) expect(d[k], k).not.toMatch(/多存|一份|second copy|duplicate|twice/i);
      // "Not saved? Then it is still on the phone" is untrue for a save the core refused: the shortcuts out today
      // clear what they kept at a refusal (user experience, 2026-12-05). Not said until a refused save is kept too.
      for (const k of Object.keys(d).filter((k) => k.startsWith("approve.shortcut_unseen"))) expect(d[k], k).not.toMatch(/没丢|留在手机|still on your phone|lost/i);
    }
    const src = page();
    // The button is the one of the expired page, to Today.
    expect(src).toContain('<a class="btn install-button" href="/" data-testid="approve-unseen-see">\n        {t("approve.shortcut_today")}');
    // 706: the same sentence as every other build. The last sentence stands under the button whatever build the
    // address says, so the page reads the same with `v=706` and without: nothing of it hangs on the build.
    expect(src).toContain('      </a>\n      <p class="sentence" data-testid="approve-unseen-then">\n        {t("approve.shortcut_unseen_again")}\n      </p>\n    </>');
    const unseen = src.slice(src.indexOf("const unseen = ("), src.indexOf("  return (\n    <Standalone>"));
    expect(unseen).not.toMatch(/\bwords\b|\bbuild\b|queued|&&|\?/);
    expect(unseen.match(/\{t\("[^"]+"\)\}/g)).toEqual(['{t("approve.shortcut_unseen_title")}', '{t("approve.shortcut_unseen")}', '{t("approve.shortcut_today")}', '{t("approve.shortcut_unseen_again")}']);
    // What was taken out is "it will go in with the next thing you save" and that alone (user experience, 2026-12-05):
    // its key is out of both word lists, and no word of this page says it.
    for (const d of [zh, en] as Record<string, string>[]) {
      expect(d["approve.shortcut_unseen_queued"]).toBeUndefined();
      for (const k of Object.keys(d).filter((k) => k.startsWith("approve.shortcut_unseen"))) expect(d[k], k).not.toMatch(/下次存|一起存进去|next thing you save/);
    }
    expect(src).toContain("<SavedAfterAllow since={allowedAt} title={title} unseen={unseen}>");
    // No way to run the shortcut again in it: the only address is Today.
    expect(unseen).not.toMatch(/back\b|shortcutReturnUrl|shortcuts:/);
    expect(unseen.match(/href=/g)).toHaveLength(1);
    // Only an item that came in is "saved": that the shortcut was used is never read as "it was here before", and one
    // look that sees the use is not enough.
    const card = read("src/components/InstallEntry.tsx");
    expect(card).toContain("const { found, late, reached } = useFirstSave(true, () => since, true, ALLOWED_LATE_MS);");
    expect(card).toContain('if (!found && reached) return <div class="stack" role="status" data-testid="approve-unseen">{unseen}</div>;');
    expect(card).toContain('if (what.kind === "known") {');
    expect(card).toContain("if (++usedOnly >= 2) setReached(true);\n          } else usedOnly = 0;\n          return;");
    expect(card).toContain("const [found, setFound] = useState<Saved | null>(null);");
    // It is asked before "nothing has come in after a while": a page that already says that changes to this one once
    // the use is seen, and either of them gives way to "saved" when an item comes in.
    const after = card.slice(card.indexOf("export function SavedAfterAllow("));
    expect(after.indexOf("if (!found && reached)")).toBeGreaterThan(-1);
    expect(after.indexOf("if (!found && reached)")).toBeLessThan(after.indexOf("if (!found && late)"));
    expect(after.indexOf("if (!found && late)")).toBeLessThan(after.indexOf("if (!found) return <>{title}{children}</>;"));
  });

  it("no page says \"saved, this one was already here\": neither the approval page nor the card on Today (web#118)", () => {
    const card = read("src/components/InstallEntry.tsx");
    expect(card).not.toContain("install.saved_known");
    for (const f of ["src/pages/Approve.tsx", "src/pages/Today.tsx"]) expect(read(f), f).not.toContain("install.saved_known");
    // The card on Today, after "save your first one": the words user experience set, and KE Market's English (web#118,
    // comment 7433686645). No tick, no "saved"; the button is "save your first one" again.
    expect(zh["install.trial_unseen"]).toBe("试存的这一条没看到新存进来。以前存过的话，它已经在你的 KeepEssence 里；没存过的话，再点一次试试。");
    expect(en["install.trial_unseen"]).toBe("Your test save didn’t show up as newly saved. If you saved it before, it’s already in your KeepEssence; if not, try tapping again.");
    for (const d of [zh, en] as Record<string, string>[]) expect(d["install.trial_unseen"]).not.toMatch(/✓|存好了|之前就在|今天|Saved|already here|Today/);
    const unseen = card.slice(card.indexOf("function Unseen()"), card.indexOf("export function InstallCard()"));
    expect(unseen).toContain('<p class="install-pitch">{t("install.trial_unseen")}</p>');
    expect(unseen.match(/\{t\("install\.try"\)\}/g)).toHaveLength(2);
    expect(unseen).not.toMatch(/✓|install\.saved/);
    // It counts a use from the press of "save your first one", not from the press of the install button.
    expect(card).toContain("useFirstSave(shows && iphone, waitingSince, false, LOOK_FOR_MS, triedAt);");
    expect(card).toContain("if (iphone && reached) return <Unseen />;");
  });

  it("the full page is as it was: who asks, the short code to compare, the tier to pick", () => {
    const src = page();
    const full = src.slice(src.indexOf(") : (", src.indexOf(") : simple ? (") + 1));
    for (const kept of ['t("approve.wants", { name: r.device_name })', "t(`client.${r.client}`)", 't("approve.check")', 'data-testid="short-code">{code}</code>', 'type="radio"', "ORDER.slice(0, ORDER.indexOf(r.requested_tier) + 1)", "{buttons}"]) expect(full, kept).toContain(kept);
    expect(full).not.toContain("approve.shortcut_ask");
    expect(zh["approve.check"]).toBe("核对这个短码和那台设备上显示的一样");
  });
});
