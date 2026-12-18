// The "install on your phone" entry: which device it takes the page for, where its links lead, and when Today shows the card.
import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { UNREAD, lateFor, oldNoteFor, publishedOf, showsTry, type Published, type SavesBy, HELP_SHARE_MENU, TRIAL_URL, FIRST_SAVE_WAY, canShare, isTrial, sameAddress, CLOCK_SLACK_MS, PRESS_TTL_MS, foundSince, nameOf, pressCounts, GATE_PARAM, IPHONE_ENTRY_DEFAULT, IPHONE_SECTION_DEFAULT, LATEST_PATH, SHORTCUT_FILE, SHORTCUT_NAME, SHORTCUT_PATH, SHORTCUTS_APP, givenCode, dayOf, gateOf, hasShortcut, icloudOf, wayOf, iphoneEntryOn, iphoneSectionOn, lastUsed, newestSince, platformOf, savedScreen, pictureLeftOut, shortcutSince, showsCard } from "../src/install-entry";
import { zh } from "../src/i18n/zh";
import { en } from "../src/i18n/en";
import type { Device } from "../src/types";
import { ROOT, read } from "./helpers";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";
const PIXEL = "Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const MAC = IPAD;
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const entry = () => read("src/components/InstallEntry.tsx");
/** A stretch of the component's file: from where `from` begins to where `to` begins after it. */
const stretch = (from: string, to: string) => {
  const all = entry();
  const at = all.indexOf(from);
  const end = all.indexOf(to, at + 1);
  expect(at, from).toBeGreaterThan(-1);
  expect(end, to).toBeGreaterThan(at);
  return all.slice(at, end);
};
const IPHONE_PART = ["function IPhone(", "/** The Android phone's part"] as const;
const CARD_PART = ["export function InstallCard(", "/**\n * The same entry as a standing part"] as const;
const SECTION_PART = ["export function InstallSection(", "/** On the approval page: how long"] as const;

describe("install entry: which device", () => {
  it("an iPhone, and an iPad that says it is a Mac but has touch points, take the iPhone's way", () => {
    expect(platformOf(IPHONE, 5)).toBe("iphone");
    expect(platformOf(IPAD, 5)).toBe("iphone");
    expect(platformOf("Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X)", 5)).toBe("iphone");
  });
  it("an Android phone takes Android's; a Mac without touch and a Windows computer are computers", () => {
    expect(platformOf(PIXEL, 5)).toBe("android");
    expect(platformOf(MAC, 0)).toBe("desktop");
    expect(platformOf(MAC)).toBe("desktop");
    expect(platformOf(WINDOWS, 10)).toBe("desktop");
  });
});

describe("install entry: the two links", () => {
  it("the published file is in the site's /ios/ under the name the links use", () => {
    expect(SHORTCUT_PATH).toBe("/ios/存入 KeepEssence.shortcut");
    expect(SHORTCUT_FILE).toBe("存入 KeepEssence.shortcut");
    expect(fs.existsSync(path.join(ROOT, "public", SHORTCUT_PATH))).toBe(true);
    // The same name the approval page says the card's name begins with.
    expect(read("src/i18n/shortcut.ts")).toContain(`export const SHORTCUT_NAME = "${SHORTCUT_NAME}";`);
  });

  it("how the published shortcut saves is \"web\" only when what the site published says exactly that in `way`; with no `way`, or anything else there, it is the shortcut that saves by itself", () => {
    expect(wayOf({ schema: 1, way: "web" })).toBe("web");
    // No field: as it has always been. So is a file that could not be read.
    expect(wayOf({ schema: 1 })).toBe("device");
    expect(wayOf(null)).toBe("device");
    expect(wayOf(undefined)).toBe("device");
    expect(wayOf("web")).toBe("device");
    for (const other of ["Web", "WEB", " web", "web ", "", "device", "code", 1, true, null, ["web"], { web: true }]) expect(wayOf({ way: other })).toBe("device");
    // internal-qa#196: the shortcut that is given a save code when it is added says exactly "paste".
    expect(wayOf({ schema: 1, way: "paste" })).toBe("paste");
    for (const other of ["Paste", "PASTE", " paste", "paste ", ["paste"], { paste: true }]) expect(wayOf({ way: other })).toBe("device");
    // internal-qa#196: the shortcut that takes its save code by itself, from the clipboard, says exactly "connect".
    expect(wayOf({ schema: 1, way: "connect" })).toBe("connect");
    for (const other of ["Connect", "CONNECT", " connect", "connect ", "file", "cloud", ["connect"], { connect: true }]) expect(wayOf({ way: other })).toBe("device");
    // Both are given a save code on the install page; the two older ways are not.
    expect([givenCode("paste"), givenCode("connect"), givenCode("web"), givenCode("device")]).toEqual([true, true, false, false]);
    // Where it takes the code by itself, the page runs it by no name (the card may be named otherwise than the file
    // was published: a second download gets a number, internal-qa#196 c7787813767): "Connect" opens the Shortcuts
    // app, and the address names no shortcut, no `input`, no `text`.
    expect(SHORTCUTS_APP).toBe("shortcuts://");
    // It is the one address of the Shortcuts app the site knows: none runs or opens a shortcut by a name any more
    // (web#417: "save your first one" hands its address to the Share sheet, and the approval page opens the app).
    const mod = read("src/install-entry.ts");
    expect(mod.match(/shortcuts:\/\//g)).toHaveLength(1);
    for (const gone of ["SHORTCUT_RUN", "firstSaveUrl", "run-shortcut", "open-shortcut"]) expect(mod, gone).not.toContain(gone);
    // The sentence about what the phone asks the first time has one for the other kind, in both languages.
    for (const file of ["src/i18n/zh.ts", "src/i18n/en.ts"]) {
      expect(read(file)).toContain('"install.first_asks": ');
      expect(read(file)).toContain('"install.first_asks_web": ');
      // The other is not said at all for that kind: it has no second sentence.
      expect(read(file)).not.toContain('"install.carry_on_web"');
    }
  });

  it("Apple's share link is taken from what the site published only when it is one: https, www.icloud.com, under /shortcuts/", () => {
    const real = "https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef";
    expect(icloudOf({ schema: 1, icloud: real })).toBe(real);
    // The field is optional: without it, or with the file unreadable, there is none.
    expect(icloudOf(JSON.parse(read("public/ios/latest.json")))).toBeNull();
    expect(icloudOf({ schema: 1 })).toBeNull();
    expect(icloudOf(null)).toBeNull();
    expect(icloudOf("https://www.icloud.com/shortcuts/abc")).toBeNull();
    for (const bad of [
      "", 7, null, {}, "not an address",
      "http://www.icloud.com/shortcuts/abc",
      "https://icloud.com.example.org/shortcuts/abc",
      "https://www.icloud.com.example.org/shortcuts/abc",
      "https://example.org/?https://www.icloud.com/shortcuts/abc",
      "https://www.icloud.com/shortcuts/",
      "https://www.icloud.com/notes/abc",
      "https://www.icloud.com/shortcuts/abc/../../notes",
      "https://user@www.icloud.com/shortcuts/abc",
      "https://www.icloud.com:8443/shortcuts/abc",
      "javascript:alert(1)//https://www.icloud.com/shortcuts/abc",
      "shortcuts://import-shortcut?url=x",
    ]) expect(icloudOf({ icloud: bad }), String(bad)).toBeNull();
  });

  it("reads the site's own latest.json, writes no host for what it installs, and no longer knows the address that imports into the Shortcuts app", () => {
    expect(LATEST_PATH).toBe("/ios/latest.json");
    for (const file of ["src/install-entry.ts", "src/components/InstallEntry.tsx"]) {
      // The one host written is the address "save your first one" saves; the one Shortcuts address is the one that
      // opens the app, written once.
      const text = read(file).replace('export const TRIAL_URL = "https://www.keepessence.app/";', "").replace('export const SHORTCUTS_APP = "shortcuts://";', "");
      expect(text, file).not.toMatch(/keepessence\.app/);
      expect(text, file).not.toMatch(/shortcuts:\/\/|import-shortcut/);
    }
    // The share link is not written here: it comes with what the site published.
    expect(read("src/components/InstallEntry.tsx")).not.toMatch(/icloud\.com/);
  });
});

const device = (over: Partial<Device>): Device => ({ id: "d", name: "n", category: "client", created_at: "2026-12-01T00:00:00Z", ...over });

describe("install entry: when Today shows the card", () => {
  it("knows a shortcut among the account's devices", () => {
    expect(hasShortcut([])).toBe(false);
    expect(hasShortcut([device({ client: "web" }), device({ client: "extension" })])).toBe(false);
    expect(hasShortcut([device({ client: "web" }), device({ client: "shortcut" })])).toBe(true);
    expect(hasShortcut([device({ category: "assistant" })])).toBe(false);
  });

  const base = { dismissed: false, saved: false, installed: false };
  it("never on a computer", () => {
    expect(showsCard({ ...base, platform: "desktop" })).toBe(false);
  });
  it("iPhone: shown; gone once closed on this device, and once this device has seen the first item come in", () => {
    expect(showsCard({ ...base, platform: "iphone" })).toBe(true);
    expect(showsCard({ ...base, platform: "iphone", dismissed: true })).toBe(false);
    expect(showsCard({ ...base, platform: "iphone", saved: true })).toBe(false);
  });
  it("Android: shown; gone once closed, once seen to work, or when the page runs as the installed app", () => {
    expect(showsCard({ ...base, platform: "android" })).toBe(true);
    expect(showsCard({ ...base, platform: "android", dismissed: true })).toBe(false);
    expect(showsCard({ ...base, platform: "android", saved: true })).toBe(false);
    expect(showsCard({ ...base, platform: "android", installed: true })).toBe(false);
  });
  it("what the account has among its devices is not asked: it is not one of the things the card goes by", () => {
    expect(read("src/install-entry.ts")).toMatch(/export function showsCard\(o: \{ platform: Platform; dismissed: boolean; saved: boolean; installed: boolean \}\)/);
  });
});

describe("install entry: what it says once installed", () => {
  it("takes the newest use among the account's shortcuts, and only theirs", () => {
    expect(lastUsed([])).toBeNull();
    expect(lastUsed([device({ client: "shortcut" })])).toBeNull();
    expect(lastUsed([device({ client: "web", last_used_at: "2026-12-05T09:00:00Z" })])).toBeNull();
    expect(
      lastUsed([
        device({ id: "a", client: "shortcut", last_used_at: "2026-12-03T01:00:00Z" }),
        device({ id: "b", client: "shortcut", last_used_at: "2026-12-05T02:32:00Z" }),
        device({ id: "c", client: "web", last_used_at: "2026-12-05T08:00:00Z" }),
      ]),
    ).toBe("2026-12-05T02:32:00Z");
  });

  it("names the day by the calendar of the account's time zone, not by hours passed", () => {
    const now = new Date("2026-12-05T02:00:00Z"); // 10:00 on the 5th in Shanghai
    expect(dayOf("2026-12-04T16:30:00Z", now, "Asia/Shanghai")).toBe("today"); // 00:30 on the 5th
    expect(dayOf("2026-12-04T15:30:00Z", now, "Asia/Shanghai")).toBe("yesterday"); // 23:30 on the 4th
    expect(dayOf("2026-12-03T15:30:00Z", now, "Asia/Shanghai")).toBe("earlier");
    // The same moments in another zone fall on other days.
    expect(dayOf("2026-12-04T16:30:00Z", now, "UTC")).toBe("yesterday");
    // A zone the browser does not know does not break the sentence.
    expect(["today", "yesterday", "earlier"]).toContain(dayOf("2026-12-05T01:00:00Z", now, "Not/AZone"));
  });
});

describe("install entry: what happened since the button was pressed", () => {
  const web = device({ id: "w", client: "web", created_at: "2026-12-05T02:00:30Z", last_used_at: "2026-12-05T02:00:40Z" });
  const sc = (over: Partial<Device> = {}) => device({ id: "s", client: "shortcut", created_at: "2026-12-01T00:00:00Z", last_used_at: null, ...over });
  const pressed = "2026-12-05T02:00:00.000Z";
  it("a shortcut used since then is used, whether it is new or was there before (an update)", () => {
    expect(shortcutSince([sc({ created_at: "2026-12-05T02:01:00.000Z", last_used_at: "2026-12-05T02:02:00.000Z" })], pressed)).toBe("used");
    expect(shortcutSince([sc({ last_used_at: "2026-12-05T02:02:00.000Z" })], pressed)).toBe("used");
  });
  it("one added since then that has not been used is new", () => {
    expect(shortcutSince([sc({ created_at: "2026-12-05T02:01:00.000Z" })], pressed)).toBe("new");
  });
  it("nothing: no shortcut, one from before that was last used before, or another kind of device added and used since", () => {
    expect(shortcutSince([], pressed)).toBeNull();
    expect(shortcutSince([sc({ last_used_at: "2026-12-05T01:59:00.000Z" })], pressed)).toBeNull();
    expect(shortcutSince([web], pressed)).toBeNull();
  });
  it("the item shown is the newest that came in since the last look, or none", () => {
    const items = [
      { id: "old", created_at: "2026-12-05T01:00:00.000Z" },
      { id: "a", created_at: "2026-12-05T02:00:05.000Z" },
      { id: "b", created_at: "2026-12-05T02:00:09.000Z" },
    ];
    expect(newestSince(items, "2026-12-05T02:00:00.000Z")?.id).toBe("b");
    expect(newestSince(items, "2026-12-05T02:00:06.000Z")?.id).toBe("b");
    expect(newestSince(items, "2026-12-05T02:01:00.000Z")).toBeNull();
    expect(newestSince([], "2026-12-05T02:00:00.000Z")).toBeNull();
  });
});

describe("install entry: the first save after the button was pressed", () => {
  const at = "2026-12-05T02:00:00.000Z";
  const item = (id: string, created_at: string) => ({ id, created_at, title: id });
  const before = item("before", "2026-12-05T01:00:00.000Z");
  const after = item("after", "2026-12-05T02:03:00.000Z");
  const used = device({ id: "s", client: "shortcut", last_used_at: "2026-12-05T02:03:00.000Z" });
  const stale = device({ id: "s", client: "shortcut", last_used_at: "2026-12-05T01:00:00.000Z" });

  it("an item that came in since the press is the first save, with no device list at all (any tier sees it)", () => {
    expect(foundSince([before, after], null, at)).toEqual({ kind: "saved", item: after });
    expect(foundSince([before, after], [], at)).toEqual({ kind: "saved", item: after });
    // The newest one, when several came in.
    expect(foundSince([after, item("later", "2026-12-05T02:04:00.000Z")], null, at)).toMatchObject({ item: { id: "later" } });
  });
  it("the clocks may differ by a few seconds, not more", () => {
    expect(foundSince([item("near", new Date(Date.parse(at) - CLOCK_SLACK_MS + 1).toISOString())], null, at)?.kind).toBe("saved");
    expect(foundSince([item("far", new Date(Date.parse(at) - CLOCK_SLACK_MS - 1000).toISOString())], null, at)).toBeNull();
  });
  it("nothing new, but the account's shortcut ran since: it saved something that was already there", () => {
    expect(foundSince([before], [used], at)).toEqual({ kind: "known" });
    expect(foundSince([before], [stale], at)).toBeNull();
    // A device that is not shown the list goes by new items alone.
    expect(foundSince([before], null, at)).toBeNull();
  });
  it("an item this page saved itself did not come through the Share menu", () => {
    expect(foundSince([before, after], null, at, ["after"])).toBeNull();
    expect(foundSince([before, after, item("shared", "2026-12-05T02:02:00.000Z")], null, at, ["after"])).toMatchObject({ item: { id: "shared" } });
  });
  it("a press is waited on for half an hour, then no longer", () => {
    const now = Date.parse(at);
    expect(PRESS_TTL_MS).toBe(30 * 60 * 1000);
    expect(pressCounts(at, now)).toBe(true);
    expect(pressCounts(at, now + PRESS_TTL_MS)).toBe(true);
    expect(pressCounts(at, now + PRESS_TTL_MS + 1)).toBe(false);
    expect(pressCounts(null, now)).toBe(false);
    expect(pressCounts("not a time", now)).toBe(false);
    // A time far in the future (a clock that was wrong) does not count either.
    expect(pressCounts(at, now - 60000)).toBe(false);
  });
  it("the item is called by its title, else its site, else the host of its address", () => {
    expect(nameOf({ title: " A title ", site: "example.org", url: "https://example.org/a" })).toBe("A title");
    expect(nameOf({ title: "", site: "example.org", url: "https://example.org/a" })).toBe("example.org");
    expect(nameOf({ title: "", site: null, url: "https://www.example.org/a?b=1" })).toBe("www.example.org");
    expect(nameOf({ title: "", url: null })).toBe("");
  });
  it("the press is kept on the device, not in the page, and Today looks when it is loaded and when it comes back to the front", () => {
    const entry = read("src/install-entry.ts");
    expect(entry).toMatch(/const PRESSED = "ke\.install\.pressed";/);
    // Kept in a file of its own, which the page at `/save` shares (web#170).
    expect(read("src/install-saved.ts")).toMatch(/const SAVED = "ke\.install\.saved";/);
    expect(entry).toContain('import { codeDevices, keep, keptText, noteSaved, noteSavedWithCode, savedOnce, savedWithCode, unsaidSince } from "./install-saved";');
    const card = read("src/components/InstallEntry.tsx");
    expect(card).toContain('document.addEventListener("visibilitychange", front)');
    expect(card).toContain('window.addEventListener("pageshow", front)');
  });
});

describe("install entry: the words", () => {
  it("has the same install entries in both languages, none empty, and the host is filled in, not written", () => {
    const keys = (d: Record<string, string>) => Object.keys(d).filter((k) => k.startsWith("install.")).sort();
    expect(keys(zh).length).toBeGreaterThan(10);
    expect(keys(en)).toEqual(keys(zh));
    for (const k of keys(zh)) {
      expect((zh as Record<string, string>)[k].trim(), k).not.toBe("");
      expect((en as Record<string, string>)[k].trim(), k).not.toBe("");
    }
    expect(zh["install.desktop"]).toContain("{host}");
    expect(en["install.desktop"]).toContain("{host}");
  });
  it("says nothing technical: no revision, no file ending, no signing, no PR or repository", () => {
    for (const d of [zh, en] as Record<string, string>[]) {
      for (const [k, v] of Object.entries(d).filter(([k]) => k.startsWith("install."))) {
        expect(v, k).not.toMatch(/\br\d+(\.\d+)*\b|\.shortcut|shortcuts:\/\/|签名|\bsign(ed|ing|ature)?\b|\bPR\b|#\d+|KeepEssenceApp|github|\bURL\b|\bscheme\b|PWA/i);
      }
    }
  });

  // The one sentence that does say to share again: on the approval page, when "Allow" was pressed
  // and what was shared did not come in. Set word for word by the UX review (batch fifteen, B2).
  const ALLOWED_LATE = "install.allowed_late";
  // No sentence says to press the downloaded file again: where Shortcuts opened and did not ask to add anything, a
  // phone without it gets no question from a second press either (seen on a 12 Pro; web#170). What to say to someone
  // who does not find it in the list is still to be written.
  it("allowed, and nothing came in: the one place where sharing again is what to do, in the words that were set; and the words of batches fourteen and fifteen", () => {
    expect(zh[ALLOWED_LATE]).toBe("已经允许了。回到刚才的 App 再点一次分享就好。");
    expect(en[ALLOWED_LATE]).toBe("It’s allowed now. Go back to the app you were in and tap Share again.");
    expect(zh["install.wait_title"]).toBe("装好后，去存第一条");
    expect(en["install.wait_title"]).toBe("Once it’s installed, save your first one");
    expect(zh["install.late_close"]).toBe("知道了");
    expect(en["install.late_close"]).toBe("Got it");
    expect(zh["install.trial_away"]).toBe("好，记下了。以后在哪儿看到想留的，点分享就行。");
    expect(en["install.trial_away"]).toBe("OK, noted. From now on, wherever you find something worth keeping, just share it.");
    const card = read("src/components/InstallEntry.tsx");
    // "Got it" only on the late card; the system's "marked not interested" is no longer said here.
    expect(card).toContain('t(late ? "install.late_close" : "install.close")');
    expect(card).not.toContain("today.not_interested_done");
    // Saved on the approval page: "saved" is the heading, and the page's own title is not drawn with it.
    expect(card).toMatch(/<h1 class="install-saved">/);
    expect(read("src/pages/Approve.tsx")).toContain("{!after && title}");
  });

  it("saved on the approval page: one sentence says that from now on saving stays where it was done and that what is saved is in Today, above the way out, whether the item is new or was there before", () => {
    // The words are user experience's (internal-qa#155, web#146); they take the place of the shortcut's own sentence.
    // The English is KE Market's (web#146 c7441005231); Today has no quotation marks, as elsewhere in en.ts.
    expect(zh["install.saved_stay"]).toBe("以后在哪儿存，就留在哪儿，不打断你。存好的都在「今天」里。");
    expect(en["install.saved_stay"]).toBe("From now on, when you save, you’ll stay right where you are and we won’t interrupt you. Everything you save is in Today.");
    const card = read("src/components/InstallEntry.tsx");
    const line = '<p class="sentence" data-testid="approve-saved-stay">{t("install.saved_stay")}</p>';
    expect(card.split(line).length).toBe(2);
    // Under the item's name and the line about the screen, above the button; not on the page that says a picture was left out.
    expect(card.indexOf(line)).toBeGreaterThan(card.indexOf('data-testid="approve-saved-screen"'));
    expect(card.indexOf(line)).toBeLessThan(card.indexOf('data-testid="approve-see"'));
    expect(card.indexOf(line)).toBeGreaterThan(card.indexOf('data-testid="approve-no-room-see"'));
  });

  it("saved on the approval page, and what came in is a picture: one small line says the screen was saved, by the item's own kind, in the words that were set", () => {
    // UX review, 2026-12-05 (internal-qa#132, #155); the English is KE Market's (web#116).
    expect(zh["install.saved_screen"]).toBe("这次没收到链接，存的是当前画面。");
    expect(en["install.saved_screen"]).toBe("No link came through this time, so what was saved is a screenshot.");
    expect(read("src/components/InstallEntry.tsx")).toContain('{found.kind === "saved" && savedScreen(found.item) && <p class="quiet small" data-testid="approve-saved-screen">{t("install.saved_screen")}</p>}');
    expect(savedScreen({ kind: "image" })).toBe(true);
    expect(savedScreen({ kind: "image", content_unavailable: false })).toBe(true);
    // A link, a piece of text or a file is not the screen; neither is a picture whose bytes the account had no room for.
    for (const kind of ["link", "text", "file"]) expect(savedScreen({ kind })).toBe(false);
    expect(savedScreen({ kind: "image", content_unavailable: true })).toBe(false);
    expect(savedScreen({})).toBe(false);
  });

  it("what came in on the approval page is a picture without its bytes (no room): not \"saved\" and not the entry's name, but what happened, what to do, and the way to Today; nothing about the empty entry", () => {
    // User experience, 2026-12-05; the English is KE Market's (web#119, comment 7433686853). The small line about the
    // empty entry in Today was taken out again the same day (user experience, by way of KE 排期中枢). The sentence was
    // then set again, also that day and by the same way: 「一些…的条目」 where it said 「几条…的」, "some" where it said
    // "a few", and "save again" where it said "save it again".
    expect(zh["install.no_room_title"]).toBe("这张图片没存进去");
    expect(zh["install.no_room"]).toBe("空间满了。删掉一些带图片或文件的条目，再回到刚才的地方重新存一次。");
    expect(zh["install.no_room_see"]).toBe("去「今天」看看");
    expect(en["install.no_room_title"]).toBe("This image wasn’t saved");
    expect(en["install.no_room"]).toBe("Your storage is full. Delete some items with images or files, then go back to where you were and save again.");
    expect(en["install.no_room_see"]).toBe("Go to Today");
    // Three keys and no more: the page says nothing of the empty entry, by its name or otherwise.
    const named = /^\s*content_unavailable: \{ zh: "([^"]+)", en: "([^"]+)" \}/m.exec(read("contract/openapi.yaml"))!;
    for (const d of [zh, en] as Record<string, string>[]) {
      const keys = Object.keys(d).filter((k) => k.startsWith("install.no_room"));
      expect(keys).toEqual(["install.no_room_title", "install.no_room", "install.no_room_see"]);
      for (const k of keys) {
        expect(d[k], k).not.toMatch(/✓|存好了|Saved\b|配额|额度|quota|allowance/);
        expect(d[k], k).not.toContain(named[1]);
        expect(d[k], k).not.toContain(named[2]);
      }
    }
    expect(pictureLeftOut({ kind: "image", content_unavailable: true })).toBe(true);
    expect(pictureLeftOut({ kind: "image", content_unavailable: false })).toBe(false);
    expect(pictureLeftOut({ kind: "image" })).toBe(false);
    // A file, a link or a piece of text may have nothing to read for other reasons.
    for (const kind of ["link", "text", "file"]) expect(pictureLeftOut({ kind, content_unavailable: true })).toBe(false);
    expect(pictureLeftOut({})).toBe(false);
    // Drawn in place of "saved", the entry's name and the line about the screen; its only address is Today.
    const card = read("src/components/InstallEntry.tsx");
    const part = card.slice(card.indexOf('if (found.kind === "saved" && pictureLeftOut(found.item)) {'), card.indexOf('<div class="stack" role="status" data-testid="approve-saved"'));
    expect(part).toContain('<h1>{t("install.no_room_title")}</h1>');
    expect(part).toContain('<p class="sentence">{t("install.no_room")}</p>');
    expect(part).toContain('<a class="btn install-button" href="/" data-testid="approve-no-room-see">{t("install.no_room_see")}</a>');
    expect(part).not.toMatch(/✓|install\.saved|nameOf|no_room_entry|class="quiet small"/);
    expect(part.match(/href=/g)).toHaveLength(1);
  });

  it("the card is a heading, one sentence and one button, in the words that were settled", () => {
    expect(zh["install.card_title"]).toBe("在任何 App 里，点一下就存进来");
    expect(zh["install.pitch"]).toBe("装到分享菜单里，以后看到想留的，点一下就好。");
    expect(zh["install.button"]).toBe("安装到 iPhone");
    expect(zh["install.button_android"]).toBe("安装到这部手机");
    expect(zh["install.close"]).toBe("以后再说");
    expect(en["install.card_title"]).toBe("Save from any app, in one tap");
    expect(en["install.button"]).toBe("Install on iPhone");
    expect(en["install.button_android"]).toBe("Install on this phone");
    expect(en["install.close"]).toBe("Not now");
  });

  it("after the button was pressed the card says what comes next; someone who came back is not told that nothing was seen, that nothing is lost, or to press again", () => {
    expect(zh["install.late_title"]).toBe("装好了吗？现在去存第一条");
    expect(zh["install.next"]).toBe("在任何 App 里打开分享菜单，选「存入 KeepEssence」。存好后，这一页会告诉你。");
    expect(en["install.next"]).toBe("In any app, open the share menu and choose “存入 KeepEssence”. Once it’s saved, this page will tell you.");
    expect(en["install.late_title"]).toBe("Installed? Now save your first one");
    // The Share menu shows the shortcut under its one name, in either language.
    expect(zh["install.next"]).toContain(`「${SHORTCUT_NAME}」`);
    expect(en["install.next"]).toContain(`“${SHORTCUT_NAME}”`);
    expect("install.late" in zh).toBe(false);
    expect("install.late" in en).toBe(false);
    for (const d of [zh, en] as Record<string, string>[]) {
      // Nor is anyone told to press the install button once more: each press is one more copy (web#136). What says to
      // press again is about the file that is already downloaded. Where the Shortcuts app has several copies, the
      // English says "once more" of the one install that comes after "Delete them all" (KE Market's words, web#143):
      // that one phrase is let through, nothing else of the sentence.
      // Nor the two lines that say to press "Copy save code" again (web#289 c7671470051): that button is not the one
      // that installs. Pressed again it copies the code already held, or asks for the one that did not come.
      const COPY_AGAIN = ["install.code_retap", "install.code_failed"];
      // Nor, where the shortcut takes its save code by itself (`way` "connect", internal-qa#196), the lines of a press
      // that makes no further copy. Of the button that adds it: the press that only got the code ready, or got none
      // (nothing was downloaded yet), and the line for a download that did not begin. Of "Connect", which installs
      // nothing: it puts the code on the clipboard and runs the shortcut that is there (the sentence after a press
      // is user experience's, internal-qa#196 c7689046822).
      const CONNECT_AGAIN = ["install.connect_retap", "install.connect_failed", "install.connect_again", "install.connect_run_sent", "install.connect_run_retap", "install.connect_run_failed"];
      // Nor the one sentence of the part in Account where what the site published could not be read (web#429): it is
      // said where nothing can be pressed to install, to someone who did nothing yet, and its words are user
      // experience's of 2026-12-17, to the letter ("it's nothing you did"). Every other line is held as before.
      // Why this one key and no other, in user experience's own words (2026-12-17, as quoted in the body of web#436):
      // 「旧规矩管的是「按过安装回来的人」那张卡，那里说「不是你做错了」等于暗示出了错；「账户」读不到这一块是真的没读到，
      // 先说一句不怪他是对的，两处不矛盾。」
      const NOT_READ = "install.unread";
      for (const [k, v] of Object.entries(d).filter(([k]) => k.startsWith("install.") && !k.startsWith("install.android") && k !== ALLOWED_LATE && k !== NOT_READ && !COPY_AGAIN.includes(k) && !CONNECT_AGAIN.includes(k))) {
        expect(k === "install.several" ? v.replace("Delete them all, then install it once more", "") : v, k).not.toMatch(/还没看到|不会丢|做错|再点一次|nothing is lost|nothing you did|once more/i);
      }
    }
    // The late card has no large button, and installing again is not in view on it: it is inside the fold. (A phone
    // that has it was dealt with before: it never gets the late card.)
    const card = read("src/components/InstallEntry.tsx");
    expect(card).toMatch(/if \(late\) \{/);
    expect(card.indexOf("if (ready) {")).toBeGreaterThan(-1);
    expect(card.indexOf("if (ready) {")).toBeLessThan(card.indexOf("if (late) {"));
    expect(card).not.toMatch(/install\.late"/);
    expect(card).not.toContain("install-late-foot");
  });

  // ------------------------------------------------------------ web#136: nobody who has it is sent to download it once more
  it("installing again is said to be for someone whose Shortcuts app does not have it, and is inside the fold; \"not installed yet?\" asks the same thing", () => {
    expect(zh["install.again"]).toBe("快捷指令里确实没有它，再装一次。");
    expect(en["install.again"]).toBe("If it really isn’t in Shortcuts, install it again.");
    expect(zh["install.try_back"]).toBe("快捷指令里还没有它？");
    expect(en["install.try_back"]).toBe("Not in Shortcuts yet?");
    const late = stretch(...IPHONE_PART);
    expect(late).toMatch(/<HaveIt \/>\s*<Help key="late" close=\{close\}>\s*\{link \? \(\s*<a \{\.\.\.again\} href=\{link\} data-way="icloud" onClick=\{after\(press\)\} \/>\s*\) : \(\s*<a \{\.\.\.again\} href=\{SHORTCUT_PATH\} download=\{SHORTCUT_FILE\} data-way="download" onClick=\{after\(download\)\} \/>\s*\)\}\s*<\/Help>/);
    expect(entry().match(/\{\.\.\.again\}/g)).toHaveLength(2);
    // The press redraws the card without this line. It is heard after the browser has acted on the tap, and the line has
    // a key of its own: otherwise the tap would follow whichever link of the fold the line had been made over into.
    expect(late).toContain("const after = (act: () => void) => () => void window.setTimeout(act);");
    expect(late).toContain('const again = { key: "again", class: "link small install-again", "data-testid": "install-again", children: t("install.again") };');
  });

  it("someone who has it already is told, small and under the button, not to install it: until the button was pressed, in the standing part until this phone has seen it work, and on the late card where installing again was", () => {
    const HAVE_IT = "install.have_it" as const;
    expect(zh[HAVE_IT]).toBe("已经装过了？不用再装，在分享菜单里选「存入 KeepEssence」就行。");
    expect(en[HAVE_IT]).toBe("Already installed? No need to install it again. Just choose “存入 KeepEssence” in the share menu.");
    expect(zh[HAVE_IT]).toContain(`「${SHORTCUT_NAME}」`);
    expect(en[HAVE_IT]).toContain(`“${SHORTCUT_NAME}”`);
    expect(entry()).toContain('const HaveIt = () => <p class="small" data-testid="install-have-it">{t("install.have_it")}</p>;');
    // Under the button: not once it was pressed (the card then says what comes next). A phone that has it has no button and no such line.
    expect(stretch(...IPHONE_PART)).toMatch(/<div class="row wrap">\{main\}<\/div>\s*\{!waits && <HaveIt \/>\}/);
    expect(entry().match(/<HaveIt \/>/g)).toHaveLength(2);
    // The standing part is never told that the button was pressed, so it has the line until this phone has seen it work.
    expect(stretch(...SECTION_PART)).not.toContain("waits");
  });

  // The next three were set word for word by user experience (web#136); the English of these, and of the line for someone
  // who has it, is KE Market's (web#136 comment 7438875965, web#143). The first of the three was set anew on 2026-12-06.
  const FIRST_ASKS = "install.first_asks" as const;
  const CARRY_ON = "install.carry_on" as const;
  const SEVERAL = "install.several" as const;

  it("an iPhone that has not seen it work is told that the phone asks a few times at the first save after installing, and which button to tap: \"Always Allow\" where there is one, else \"Allow\" or \"OK\"", () => {
    // The words of 2026-12-06, in place of the web#136 sentence: the Chinese is user experience's, the English KE Market's
    // (web#148 comment 7452420602). They are held to four rules, each checked below.
    expect(zh[FIRST_ASKS]).toBe("装好后第一次存东西，iPhone 会问你几次。有「始终允许」就点它；没有，就点「允许」或「好」。");
    expect(en[FIRST_ASKS]).toBe("After it’s installed, the first time you save something, your iPhone will ask you a few times. If there’s “Always Allow”, tap it. If not, tap “Allow” or “OK”.");
    // 1. It is the first save that asks: not the install, not a first opening.
    expect(zh[FIRST_ASKS]).toContain("第一次存");
    expect(en[FIRST_ASKS]).toContain("the first time you save");
    // 2. How many boxes is not said: no number, "a few times".
    expect(zh[FIRST_ASKS]).toContain("几次");
    expect(en[FIRST_ASKS]).toContain("a few times");
    for (const words of [zh[FIRST_ASKS], en[FIRST_ASKS]]) expect(words).not.toMatch(/\d/);
    // 3. Nothing says that the phone will not ask again.
    expect(zh[FIRST_ASKS]).not.toMatch(/不再|以后/);
    expect(en[FIRST_ASKS]).not.toMatch(/\b(again|anymore|any more|never|from then on)\b/i);
    // 4. Only how to tap, by the buttons' own names, "Always Allow" first. Not "say yes", and nothing about what is new.
    expect(zh[FIRST_ASKS]).toMatch(/有「始终允许」就点它；没有，就点「允许」或「好」。$/);
    expect(en[FIRST_ASKS]).toMatch(/If there’s “Always Allow”, tap it\. If not, tap “Allow” or “OK”\.$/);
    expect(zh[FIRST_ASKS]).not.toMatch(/新做好|同意/);
    expect(en[FIRST_ASKS]).not.toMatch(/\bnew\b|say yes/i);
    // On the page the marks are 「」; 『』 is only for a quotation inside another.
    for (const k of [FIRST_ASKS, CARRY_ON, SEVERAL, "install.have_it"] as const) expect(zh[k], k).not.toMatch(/[『』]/);
  });

  it("that line is small, under the button of the standing part in Account and nowhere else: not once this phone has it, not in the card on Today, not on an Android phone", () => {
    expect(entry()).toContain('const Asks = () => <p class="small" data-testid="install-asks">{t("install.first_asks")}</p>;');
    // Under the button and the line for someone who has it, above "can't install it?".
    expect(stretch(...IPHONE_PART)).toMatch(/\{!waits && <HaveIt \/>\}\s*\{asks && \(way === "web" \? <AsksWeb \/> : <Asks \/>\)\}\s*<Help open=\{downloaded \|\| back\} still=\{back && !downloaded\} close=\{close\}>/);
    // Where the published shortcut saves through the web page, the line in its place is drawn there and nowhere else.
    expect(entry()).toContain('const AsksWeb = () => <p class="small" data-testid="install-asks" data-saves="web">{t("install.first_asks_web")}</p>;');
    expect(entry().match(/<AsksWeb \/>/g)).toHaveLength(1);
    expect(entry().match(/<Asks \/>/g)).toHaveLength(1);
    // The standing part asks for it; the card on Today draws the same piece without, in each of its looks.
    expect(stretch(...SECTION_PART)).toContain("<IPhone link={site.icloud} way={site.way} ready={here ? readyText(devices, web) : undefined} asks />");
    expect(stretch(...CARD_PART)).toContain("<IPhone link={site!.icloud} way={site!.way} waits={waits} late={isLate} back={iphone && first} close={<Close late={isLate} />} />");
    expect(entry().match(/<IPhone /g)).toHaveLength(2);
    for (const [from, to] of [["function Android(", "/** Puts the card away on this device"], ["function TryFirst(", "/** How the question about the trial item ended"], ["export function SavedAfterAllow(", "\n}\n"]] as const) {
      expect(stretch(from, to), from).not.toMatch(/Asks|first_asks/);
    }
  });

  it("shared and nothing came in: under the sentence, small, that running the shortcut from the Shortcuts app carries on with the save, and then what to do when that app has several copies; on the late card and on the approval page, and nowhere else", () => {
    // What to tap there was set anew on 2026-12-15 (user experience, internal-qa#196 c7718267798): on iOS 27.0 a tap on
    // the card opens the shortcut, and what runs it is the button in the card's corner.
    expect(zh[CARRY_ON]).toBe("没存进去？打开「快捷指令」，找到「存入 KeepEssence」，点它右上角的 ▶︎（没有 ▶︎ 就点它本身），它会接着存。");
    expect(en[CARRY_ON]).toBe("Not saved? Open the Shortcuts app, find “存入 KeepEssence” and tap the ▶︎ in its top right corner (no ▶︎ there? tap the shortcut itself). It will pick up where it left off and finish saving.");
    // The one place that says to delete: all the copies, so that the one installed after is the only one.
    expect(zh[SEVERAL]).toBe("「快捷指令」里有不止一条「存入 KeepEssence」？全部删掉，再装一次，只留一条。");
    expect(en[SEVERAL]).toBe("More than one “存入 KeepEssence” in Shortcuts? Delete them all, then install it once more so there’s just one.");
    // The shortcut is under its one name in the Shortcuts app, in either language.
    for (const k of [CARRY_ON, SEVERAL] as const) {
      expect(zh[k], k).toContain(`「${SHORTCUT_NAME}」`);
      expect(en[k], k).toContain(`“${SHORTCUT_NAME}”`);
    }
    expect(entry()).toContain('const CarryOn = ({ id }: { id: string }) => <p class="small" data-testid={id}>{marked(t("install.carry_on"))}</p>;');
    expect(entry()).toContain('const Several = ({ id }: { id: string }) => <p class="small" data-testid={id}>{t("install.several")}</p>;');
    // The late card: right under what comes next, one after the other, and then the line for someone who has it.
    expect(stretch(...IPHONE_PART)).toMatch(/data-testid="install-late">\{t\("install\.next"\)\}<\/p>\s*\{way !== "web" && <CarryOn id="install-late-carry-on" \/>\}\s*<Several id="install-late-several" \/>\s*<HaveIt \/>/);
    // The approval page, allowed and nothing came in: under its sentence, above the button to the Shortcuts app that
    // the page had before (kept there since web#417, the third round) and the way to Today.
    expect(entry()).toMatch(/<p class="sentence">\{t\("install\.allowed_late"\)\}<\/p>\s*<CarryOn id="approve-late-carry-on" \/>\s*<Several id="approve-late-several" \/>\s*\{way\}\s*<a class="btn install-button" href="\/" data-testid="approve-late-see">/);
    expect(entry().match(/<CarryOn /g)).toHaveLength(2);
    expect(entry().match(/<Several /g)).toHaveLength(2);
    // Sentences, not buttons: the two lines hand nothing over to the Shortcuts app (the approval page's own button,
    // which opens the app and names no shortcut, stands under them on its late card). "Save your first one" goes
    // through the system's Share sheet (web#417), and the fold has no part about the Share menu, as before.
    expect(FIRST_SAVE_WAY).toBe("share");
    expect(HELP_SHARE_MENU).toBe(false);
  });

  // The one line that says to delete the old one: inside the fold of a phone that has it, for someone who needs to
  // install it again. Set word for word by user experience (web#142).
  const READY_AGAIN = "install.ready_again" as const;
  it("nobody is sent looking for a Replace button, told to share a second time, or told to delete an older one; but for the one line for installing again on a phone that has it", () => {
    for (const d of [zh, en] as Record<string, string>[]) {
      for (const [k, v] of Object.entries(d).filter(([k]) => k.startsWith("install.") && k !== ALLOWED_LATE && k !== READY_AGAIN)) {
        expect(v, k).not.toMatch(/替换|再分享一次|旧版|旧的那条|\breplace\b|share once more|older version/i);
      }
    }
    // The numbered steps are gone from the iPhone's fold.
    expect(Object.keys(zh).filter((k) => k.startsWith("install.ios_step"))).toEqual([]);
  });

  it("what is installed is said of this phone, never of the account", () => {
    // web#170: and that there is no need to install it again, in the same sentence (the English after `install.have_it`).
    expect(zh["install.ready_here"]).toBe("这部手机已经装好，不用再装。");
    expect(en["install.ready_here"]).toBe("This phone has it installed. No need to install it again.");
    expect(en["install.ready_here_last"]).toBe("This phone has it installed. No need to install it again. Last saved {when}.");
    expect(zh["install.ready_here_last"]).toBe("这部手机已经装好，不用再装。最近一次存入是{when}。");
  });

  // ------------------------------------------------------------ web#142: a phone that has it is not shown a button that installs once more
  it("this phone has it: no button; the fold asks \"having trouble?\" and holds one line for installing again, which says to delete the old one first, and at its end the way to tell us", () => {
    expect(zh["install.ready_help"]).toBe("遇到问题？");
    // web#170: which ones to delete is said by name. The name is put in from the one the links use, so the sentence
    // cannot name another; a second download gets a number after it, which "begins with" covers.
    const named = (d: Record<string, string>) => d[READY_AGAIN].replace("{name}", SHORTCUT_NAME);
    expect(zh[READY_AGAIN]).toBe("需要重装？先打开「快捷指令」，把名字以「{name}」开头的都删掉（带数字的也删），再装一次。");
    expect(named(zh)).toBe("需要重装？先打开「快捷指令」，把名字以「存入 KeepEssence」开头的都删掉（带数字的也删），再装一次。");
    expect(SHORTCUT_NAME).toBe("存入 KeepEssence");
    // KE Market's English (web#142 comment 7439616618).
    expect(en["install.ready_help"]).toBe("Having trouble?");
    expect(en[READY_AGAIN]).toBe("Need to reinstall? First open the Shortcuts app and delete every shortcut whose name starts with “{name}” (the numbered ones too), then install it again.");
    expect(named(en)).toBe("Need to reinstall? First open the Shortcuts app and delete every shortcut whose name starts with “存入 KeepEssence” (the numbered ones too), then install it again.");
    // The button's words went with the button.
    expect("install.update" in zh).toBe(false);
    expect("install.update" in en).toBe(false);
    for (const d of [zh, en] as Record<string, string>[]) for (const v of Object.values(d)) expect(v).not.toMatch(/^(重新安装|Install again)$/);
    // Decided before anything else is drawn: the sentence and the fold, and nothing that is a button.
    const part = stretch(...IPHONE_PART);
    const from = part.indexOf("if (ready) {");
    const to = part.indexOf("const main = ");
    expect(from).toBeGreaterThan(-1);
    expect(to).toBeGreaterThan(from);
    const ready = part.slice(from, to);
    expect(ready).not.toMatch(/install-main|class="btn|<Download |install\.button|<HaveIt|<Asks/);
    expect(ready).toMatch(/<p class="small install-ready" data-testid="install-ready">\{ready\}<\/p>\s*<Help title=\{t\("install\.ready_help"\)\} open=\{downloaded\} close=\{close\}>/);
    // Only a press of the line installs: by Apple's link where the site has one, by the file otherwise. The press is
    // heard after the browser has acted on the tap, and the line has a key of its own, as the late card's line has.
    expect(ready).toContain('const reinstall = { key: "reinstall", class: "link small install-again", "data-testid": "install-reinstall", children: t("install.ready_again", { name: SHORTCUT_NAME }) };');
    expect(ready).toMatch(/\{link \? \(\s*<a \{\.\.\.reinstall\} href=\{link\} data-way="icloud" onClick=\{after\(press\)\} \/>\s*\) : \(\s*<a \{\.\.\.reinstall\} href=\{SHORTCUT_PATH\} download=\{SHORTCUT_FILE\} data-way="download" onClick=\{after\(download\)\} \/>\s*\)\}/);
    expect(entry().match(/\{\.\.\.reinstall\}/g)).toHaveLength(2);
    // Where the downloaded file is, is said once it was downloaded and not before; it is the sentence that sends nobody to a second download.
    expect(ready).toMatch(/\{downloaded && \(\s*<>\s*<p class="small" data-testid="install-reinstall-file">\{t\("install\.help_tap_only"\)\}<\/p>/);
    expect(ready).not.toMatch(/install\.help_tap"|install\.help_tap_title|install-alt/);
    // The fold's last line is the way to tell us, the same before a press and after it (user experience, web#142
    // comment 7440314852; English KE Market, comment 7440341368). Its own words: a phone that has it is not asked
    // "still can't install it?". It is drawn after what a download adds, not inside it, and has a key of its own.
    expect(zh["install.ready_more"]).toBe("没解决？告诉我们");
    expect(en["install.ready_more"]).toBe("Still stuck? Tell us.");
    expect(ready).toMatch(/<HelpPart id="empty" title=\{t\("install\.help_empty_title"\)\}>\{t\("install\.help_empty", \{ name: SHORTCUT_NAME \}\)\}<\/HelpPart>\s*<\/>\s*\)\}\s*\{\/\*.*?\*\/\}\s*<a key="more" class="link small install-help-more" href="\/feedback" data-testid="install-ready-more">\{t\("install\.ready_more"\)\}<\/a>\s*<\/Help>/);
    // Drawn once more, by the part in Account, in the fold of a phone that has it where what the site published could
    // not be read (web#429): the same line, under the sentence and "try again" that stand where the line that installs was.
    expect(entry().match(/t\("install\.ready_more"\)/g)).toHaveLength(2);
    // The other looks' line ("still can't install it?") is not drawn on a phone that has it, and is where it was elsewhere.
    expect(ready).not.toMatch(/install\.help_more|data-testid="install-help-more"/);
    expect(entry().match(/t\("install\.help_more"\)/g)).toHaveLength(1);
    expect(zh["install.help_more"]).toBe("还是装不上？告诉我们");
    expect(en["install.help_more"]).toBe(en["install.ready_more"]);
    // Every other look of the fold asks "can't install it?", as it did.
    expect(entry().match(/<Help title=/g)).toHaveLength(2);
    expect(entry().match(/<Help title=\{t\("install\.ready_help"\)\}/g)).toHaveLength(2);
    expect(entry()).toContain('<summary class="quiet small">{title ?? t("install.help")}</summary>');
    expect(zh["install.help"]).toBe("装不上？");
    expect(en["install.help"]).toBe("Can’t install it?");
  });

  it("the approval page's sentence is among the install words, in both languages", () => {
    expect(zh["install.approve_note"]).toBe("刚才要存的已经替你留着，还没存进去。点「允许」，再到「快捷指令」里点它一下，就存进你的 KeepEssence。");
    expect(en["install.approve_note"]).toBe("What you were about to save is being kept for you. It isn’t saved yet. Tap “Allow”, then tap the shortcut once in the Shortcuts app, and it is saved to your KeepEssence.");
    // What is different from then on is said apart, in small print under the buttons.
    expect(zh["install.approve_after"]).toBe("以后在任何 App 里点分享就能存，不用再来这一页。");
    expect(read("src/pages/Approve.tsx")).toContain('{back && <p class="quiet small" data-testid="approve-after">{t("install.approve_after")}</p>}');
    expect(read("src/pages/Approve.tsx")).toContain('{back && <p data-testid="approve-note">{t("install.approve_note")}</p>}');
    // It is not among the shortcut's own words (the sentence after "Allow" and the button that opens the Shortcuts app).
    expect(read("src/i18n/shortcut.ts")).not.toContain("approve_note");
  });
});

describe("install entry: the iPhone's card is on Today only where a device was told to have it; the part in Account is there unless a device was told off", () => {
  it("the card is off for a device that was told nothing", () => {
    expect(IPHONE_ENTRY_DEFAULT).toBe(false);
    expect(gateOf("", null)).toEqual({ on: false, keep: null });
    expect(gateOf("?code=ABC", null)).toEqual({ on: false, keep: null });
  });
  it("the address turns it on, and the device keeps that", () => {
    expect(GATE_PARAM).toBe("install-entry");
    expect(gateOf("?install-entry=on", null)).toEqual({ on: true, keep: "1" });
    expect(gateOf("", "1")).toEqual({ on: true, keep: null });
  });
  it("the address turns it off again, whatever was kept", () => {
    expect(gateOf("?install-entry=off", "1")).toEqual({ on: false, keep: "0" });
    expect(gateOf("", "0")).toEqual({ on: false, keep: null });
    expect(gateOf("?install-entry=on", "0")).toEqual({ on: true, keep: "1" });
  });
  it("any other value says nothing; once it is out by default, only a device told off is without it", () => {
    expect(gateOf("?install-entry=yes", null)).toEqual({ on: false, keep: null });
    expect(gateOf("?install-entry=", "1")).toEqual({ on: true, keep: null });
    expect(gateOf("", null, true)).toEqual({ on: true, keep: null });
    expect(gateOf("", "0", true)).toEqual({ on: false, keep: null });
  });
  it("the standing part in Account goes by the same address and the same kept value, with a default of its own: there unless the device was told off", () => {
    expect(IPHONE_SECTION_DEFAULT).toBe(true);
    expect(gateOf("", null, IPHONE_SECTION_DEFAULT)).toEqual({ on: true, keep: null });
    expect(gateOf("", "1", IPHONE_SECTION_DEFAULT)).toEqual({ on: true, keep: null });
    expect(gateOf("", "0", IPHONE_SECTION_DEFAULT)).toEqual({ on: false, keep: null });
    expect(gateOf("?install-entry=off", null, IPHONE_SECTION_DEFAULT)).toEqual({ on: false, keep: "0" });
    expect(gateOf("?install-entry=off", "1", IPHONE_SECTION_DEFAULT)).toEqual({ on: false, keep: "0" });
    expect(gateOf("?install-entry=on", "0", IPHONE_SECTION_DEFAULT)).toEqual({ on: true, keep: "1" });
    // So, of what a device can have been told: nothing, the part alone; on, the card too; off, neither.
    for (const [kept, card, part] of [[null, false, true], ["1", true, true], ["0", false, false]] as const) {
      expect(gateOf("", kept).on, String(kept)).toBe(card);
      expect(gateOf("", kept, IPHONE_SECTION_DEFAULT).on, String(kept)).toBe(part);
    }
    // One reading of the address and of what was kept gives both; where there is no page at all, the defaults.
    expect(read("src/install-entry.ts")).toContain("return (gate = { card: on, section: gateOf(location.search, before, IPHONE_SECTION_DEFAULT).on });");
    expect(iphoneEntryOn()).toBe(false);
    expect(iphoneSectionOn()).toBe(true);
  });
  it("the card on Today and the note under an old shortcut's share go by the card's reading; the standing part by its own", () => {
    expect(stretch(...CARD_PART)).toContain('const out = where !== "iphone" || iphoneEntryOn();');
    expect(stretch(...SECTION_PART)).toContain('const out = where !== "iphone" || iphoneSectionOn();');
    expect(stretch(...SECTION_PART)).not.toContain("iphoneEntryOn");
    expect(entry().match(/iphoneEntryOn\(\)/g)).toHaveLength(1);
    expect(entry().match(/iphoneSectionOn\(\)/g)).toHaveLength(1);
    const note = read("src/components/OldShortcut.tsx");
    expect(note).toContain("iphoneEntryOn()");
    expect(note).not.toContain("iphoneSectionOn");
  });
  it("what a device was told is kept under a new name: what was kept under the old one is neither read nor carried over", () => {
    const source = read("src/install-entry.ts");
    expect(source).toContain('const GATE = "ke.install.entry";');
    // The old name is written nowhere under src/, not even in a comment: nothing reads it, writes it or takes it away.
    const OLD = "ke.install.iphone";
    const under = (dir: string): string[] => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? under(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
    const files = under("src");
    expect(files.length).toBeGreaterThan(20);
    for (const f of files) expect(fs.readFileSync(path.join(ROOT, f), "utf8"), f).not.toContain(OLD);
    expect(source.match(/localStorage\.(getItem|setItem)\(GATE/g)).toHaveLength(2);
  });
  it("has no word of its own in the interface", () => {
    for (const d of [zh, en] as Record<string, string>[]) for (const v of Object.values(d)) expect(v).not.toContain("install-entry");
  });
});

describe("install entry: what is inside \"can't install it?\" on an iPhone", () => {
  const fill = (s: string, values: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => values[k]);
  const card = read("src/components/InstallEntry.tsx");
  const HELP = Object.keys(zh).filter((k) => k.startsWith("install.help_"));

  it("three parts, each a small heading and a sentence or two, in the words that were settled; the names of the buttons are the ones on the page", () => {
    const z = { button: zh["install.button"], download: zh["install.ios_download"], name: SHORTCUT_NAME };
    const e = { button: en["install.button"], download: en["install.ios_download"], name: SHORTCUT_NAME };
    expect(z.download).toBe("下载安装文件");
    expect(e.download).toBe("Download the install file");
    expect(fill(zh["install.help_tap_title"], z)).toBe("点了「安装到 iPhone」没反应");
    expect(fill(zh["install.help_tap"], z)).toBe("没反应？点下面的「下载安装文件」，然后点地址栏旁的下载箭头，再点刚下载的那一个。");
    expect(zh["install.help_empty_title"]).toBe("打开了「快捷指令」，却没问你要不要添加");
    // First look for it in the list: there, it is installed, and sharing is what to do. Nothing yet for someone who does not find it there.
    expect(fill(zh["install.help_empty"], z)).toBe("先在列表里找一下名字以「存入 KeepEssence」开头的（后面可能带个数字）。有，就是已经装好了，不用再装，在任何 App 里点分享、选它就行。");
    expect(fill(zh["install.help_share_title"], z)).toBe("装好了，分享时却找不到「存入 KeepEssence」");
    expect(fill(zh["install.help_share"], z)).toBe("在分享菜单里滑到最底，点「编辑操作」，把「存入 KeepEssence」加上。");
    expect(fill(en["install.help_tap_title"], e)).toBe("Tapped “Install on iPhone” and nothing happened");
    expect(fill(en["install.help_tap"], e)).toBe("Nothing happened? Tap “Download the install file” below, then tap the download arrow next to the address bar and open the file you just downloaded.");
    expect(en["install.help_empty_title"]).toBe("Shortcuts opened, but didn’t ask to add anything");
    expect(fill(en["install.help_empty"], e)).toBe("First look in the list for a shortcut whose name starts with “存入 KeepEssence” (it may end in a number). If it’s there, it’s already installed, and there’s nothing more to do here. In any app, tap Share and choose it.");
    // The Share menu shows the shortcut under its one name, in either language.
    expect(fill(en["install.help_share_title"], e)).toBe("Installed, but “存入 KeepEssence” isn’t in the share menu");
    expect(fill(en["install.help_share"], e)).toBe("Scroll to the bottom of the share menu, tap “Edit Actions”, and add “存入 KeepEssence”.");
    // The button's name is what the button says, not a word of its own.
    expect(card).toContain('t("install.help_tap_title", { button: label })');
    expect(card.split('<HelpPart id="empty" title={t("install.help_empty_title")}>{t("install.help_empty", { name: SHORTCUT_NAME })}</HelpPart>').length).toBe(3);
    // The name is the one in the code, never typed into the sentence.
    for (const d of [zh, en] as Record<string, string>[]) {
      expect(d["install.help_empty"]).toContain("{name}");
      expect(d["install.help_empty"]).not.toContain(SHORTCUT_NAME);
    }
    expect(card).toContain('download: t("install.ios_download")');
  });

  it("where the large button is itself the download, the first part does not send anyone to a second download", () => {
    // Someone who pressed the button has the file in the download list already: the sentence only says where to press (web#136).
    expect(zh["install.help_tap_only"]).toBe("点地址栏旁的下载箭头，再点刚下载的那一个。");
    expect(en["install.help_tap_only"]).toBe("Tap the download arrow next to the address bar, then open the file you just downloaded.");
    expect(card).toContain('{link ? t("install.help_tap", { button: label, download: t("install.ios_download") }) : t("install.help_tap_only")}');
    // The second download is drawn, and named, only where the large button is Apple's link.
    expect(card).toMatch(/\{link && \(\s*<div class="row wrap install-alt-row">\s*<Download cls="btn quiet small" id="install-alt" label=\{t\("install\.ios_download"\)\} onPress=\{download\} \/>\s*<\/div>\s*\)\}/);
    expect(card.match(/id="install-alt"/g)).toHaveLength(1);
    for (const d of [zh, en] as Record<string, string>[]) expect(d["install.help_tap_only"]).not.toContain("{");
  });

  it("the part about the Share menu is not shown until it is switched on", () => {
    expect(HELP_SHARE_MENU).toBe(false);
    expect(card).toMatch(/\{HELP_SHARE_MENU && \(\s*<HelpPart id="share"/);
  });

  it("under the parts, one small line leads to the feedback page", () => {
    expect(zh["install.help_more"]).toBe("还是装不上？告诉我们");
    expect(en["install.help_more"]).toBe("Still stuck? Tell us.");
    expect(card).toContain('href="/feedback" data-testid="install-help-more"');
  });

  it("what was in the fold before is gone, and it names no iCloud link, no file ending, no Files app, and no second download", () => {
    for (const d of [zh, en] as Record<string, string>[]) {
      expect("install.ios_first_open" in d).toBe(false);
      expect("install.ios_allow_note" in d).toBe(false);
      for (const k of [...HELP, "install.ios_download"]) expect(d[k], k).not.toMatch(/icloud|\.shortcut|文件\s*App|Files app|「文件」|再下载|download (it )?again|添加快捷指令|Add Shortcut|允许|Allow|继续|Continue/i);
    }
    expect(HELP.sort()).toEqual(["install.help_empty", "install.help_empty_title", "install.help_more", "install.help_share", "install.help_share_title", "install.help_tap", "install.help_tap_only", "install.help_tap_title"]);
    for (const gone of ["install.ios_download_hint", "install.ios_first_open", "install.ios_allow_note"]) expect(card, gone).not.toContain(gone);
  });
});

describe("install entry: the first save by a button, and the item it puts in", () => {
  it("the button hands the address to the system's Share sheet, where its owner picks the shortcut under whatever name it has: no address runs a shortcut by a name, and there is no other way to fall back on", () => {
    expect(TRIAL_URL).toBe("https://www.keepessence.app/");
    // The one way. It was "run": `shortcuts://run-shortcut?name=<the published name>&input=text&text=<the address>`,
    // which finds no card that is named otherwise (a second download gets a number; internal-qa#196 c7787813767).
    expect(FIRST_SAVE_WAY).toBe("share");
    expect(read("src/install-entry.ts")).toContain('export type FirstSaveWay = "share";');
    const step = stretch("function TryFirst(", "/**\n * For a press that makes the card taller");
    // One button, no link: nothing in the step has an address to go to.
    expect(step).toContain('<button class="btn install-button" type="button" data-testid="install-try" data-way={FIRST_SAVE_WAY} onClick={share}>{t("install.try")}</button>');
    expect(step).not.toMatch(/<a |href=|location\.|shortcuts:|SHORTCUTS_APP/);
    // What is shared is the address alone, and the moment is kept first, as it was at a press of the link.
    expect(step).toMatch(/const share = \(\) => \{\n {4}noteTried\(\);\n {4}setShared\(true\);/);
    expect(step).toContain(".share?.({ url: TRIAL_URL })");
    // The sheet closed without a choice (AbortError) is no failure and nothing is said of it; where the sheet could
    // not be opened, the line about its menu goes again. Neither tries anything else.
    expect(step).toContain('if ((err as { name?: string } | null)?.name !== "AbortError") setShared(false);');
    expect(step.match(/\.catch\(/g)).toHaveLength(1);
    // Whether the browser can share at all is asked before the step is drawn (below); the answer is a plain one.
    expect(canShare()).toBe(false); // no browser here
    expect(read("src/install-entry.ts")).toContain('export const canShare = (): boolean => typeof navigator !== "undefined" && typeof (navigator as Navigator & { share?: unknown }).share === "function";');
    // Under the button once it was pressed: which line of the menu. Settled by user experience as it was drafted
    // (web#417 c7792358247); it tells the card as the other settled sentences do, by how its name begins, since the
    // menu shows the name the card has on this phone.
    expect(step).toContain('{shared && <p class="small" data-testid="install-try-hint">{t("install.try_share_hint", { name: SHORTCUT_NAME })}</p>}');
    expect(zh["install.try_share_hint"]).toBe("在菜单里点名字以「{name}」开头的那一条（后面可能带个数字）。");
    expect(en["install.try_share_hint"]).toBe("In the menu, tap the shortcut whose name starts with “{name}” (it may end in a number).");
    expect(zh["install.connect_run_then"]).toContain("名字以「{name}」开头的那一条（后面可能带个数字）");
    expect(en["install.connect_run_then"]).toContain("the shortcut whose name starts with “{name}” (it may end in a number)");
    // Nor does the approval page build one: it opens the Shortcuts app, by the same address as "Connect".
    for (const file of ["src/shortcut-return.ts", "src/pages/Approve.tsx"]) expect(read(file), file).not.toMatch(/shortcuts:|run-shortcut|open-shortcut|input=|keepessence-approve/);
  });

  it("where the published shortcut saves through the web page the card has no such step, nor where it takes its save code by itself, nor in a browser that cannot open the Share sheet; and nothing else on Today or in Account hands anything to the Shortcuts app", () => {
    // How the shortcut saves is read as the standing part reads it: only the exact word "web" in what the site published.
    expect(showsTry({ icloud: null, way: "web", unread: false })).toBe(false);
    expect(stretch(...SECTION_PART)).toContain('const web = site?.way === "web";');
    // The step is drawn in one place, and not there when it is "web"; nor when it is "connect" (internal-qa#196: a
    // shortcut that takes its save code by its own first run saves nothing before that run, so a save begun from the
    // card would only be told that it is not connected). With no `way`, or any other, as it was; but only where the
    // browser has the Share sheet to open: without it the card goes on to say "share from any app", as it does where
    // the step is not drawn. Whether what the site published has the step at all is one question, asked in one place
    // (`showsTry`; what it answers where the file could not be read is held further down, web#418).
    expect(showsTry({ icloud: null, way: "connect", unread: false })).toBe(false);
    expect(showsTry({ icloud: null, way: "device", unread: false })).toBe(true);
    expect(stretch(...CARD_PART)).toContain("const second = !!site && showsTry(site);");
    expect(stretch(...CARD_PART)).toContain('const connect = site?.way === "connect";');
    expect(stretch(...CARD_PART)).toContain("if (iphone && came && !late && !first && second && canShare() && waitingSince()) return <TryFirst card={card} onBack={() => { keepInPlace(); setFirst(true); }} />;");
    expect(entry().match(/<TryFirst /g)).toHaveLength(1);
    // The Share sheet is opened by that step alone.
    expect(entry().match(/\.share\?\.\(/g)).toHaveLength(1);
    expect(entry()).not.toContain("shortcuts:");
  });

  it("the step is for a page that came (back) with a press waited on: a page that has the card and no press begins as not come back, and nothing makes it so while nothing is waited on (web#482)", () => {
    // Held where it is drawn by e2e/install-entry.spec.ts (the press made in another tab, this page drawn again by
    // Today's clock: still the first step). Here, the three lines that make it so. `came` begins as what the look
    // that starts with the first drawing would find, which is nothing where nothing was pressed; were it to begin as
    // `on`, a press that reaches the page some other way than its own button would find it already "come back".
    const hook = stretch("function useFirstSave(", "// ---------------------------------------------------------------- what is known of the account's shortcuts");
    expect(hook).toContain("const [came, setCame] = useState(() => on && !!waitedOn(since, again));");
    expect(entry()).toContain("const waitedOn = (since: () => string | null, again: boolean) => (again || !hasIt() || stillToSay() ? since() : null);");
    // It is set in one place, the beginning of a look, and a look does not begin while nothing is waited on.
    expect(hook.match(/setCame\(/g)).toHaveLength(1);
    expect(hook).toMatch(/const begin = \(back: boolean\) => \{\s*window\.clearInterval\(timer\);\s*if \(done \|\| !waits\(\)\) return;\s*arrived = back;\s*setCame\(back\);/);
  });

  it("two addresses are the same page whatever the slash at the end and the case of the host; another path, query or host is another page", () => {
    expect(sameAddress("https://www.keepessence.app", TRIAL_URL)).toBe(true);
    expect(sameAddress("https://WWW.KeepEssence.app/", TRIAL_URL)).toBe(true);
    expect(sameAddress("http://www.keepessence.app/", TRIAL_URL)).toBe(true);
    for (const other of ["https://www.keepessence.app/install", "https://www.keepessence.app/?a=1", "https://keepessence.app/", "https://example.org/", "", null, undefined, "not an address"]) {
      expect(sameAddress(other, TRIAL_URL), String(other)).toBe(false);
    }
  });

  it("an item is the trial only when the button was pressed on this device, the item came in after that, and its address is the one the button saves", () => {
    const at = "2026-12-05T02:00:00.000Z";
    const item = (url: string | null, created_at: string) => ({ url, created_at });
    expect(isTrial(item(TRIAL_URL, "2026-12-05T02:00:20.000Z"), at)).toBe(true);
    // The core's clock a little behind the page's.
    expect(isTrial(item(TRIAL_URL, new Date(Date.parse(at) - CLOCK_SLACK_MS + 1).toISOString()), at)).toBe(true);
    expect(isTrial(item(TRIAL_URL, "2026-12-05T01:00:00.000Z"), at)).toBe(false);
    expect(isTrial(item("https://example.org/", "2026-12-05T02:00:20.000Z"), at)).toBe(false);
    expect(isTrial(item(null, "2026-12-05T02:00:20.000Z"), at)).toBe(false);
    expect(isTrial(item(TRIAL_URL, "2026-12-05T02:00:20.000Z"), null)).toBe(false);
  });
});

// web#418. Where what the site published could not be read, which shortcut is out is not known: it may be one that the
// second step's button cannot save with ("connect" saves nothing before it is connected). Until this, such a visit
// was taken for a file that names the shortcut that saves by itself, and the step was drawn. Now the card has no
// second step there and goes on saying what it says once the install button was pressed (`install.next`); what was
// read is as it was: no step for "web" and "connect", the step for anything else.
describe("install entry: what the site published could not be read", () => {
  /** The site's one answer to the page asking what it published. */
  type Answer = () => Promise<Response>;
  const file = (body: unknown, status = 200): Answer => () => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
  const text = (body: string, status = 200, type = "text/html"): Answer => () => Promise.resolve(new Response(body, { status, headers: { "content-type": type } }));
  /** A page opened anew (what was read is kept for the visit), which asks the site once and is answered as given. */
  const visit = async (answer: Answer) => {
    const asked: unknown[] = [];
    vi.stubGlobal("fetch", (at: unknown) => (asked.push(at), answer()));
    vi.resetModules();
    const fresh = await import("../src/install-entry");
    return { fresh, site: await fresh.published(), asked };
  };
  /** A page opened anew that asks nothing yet; the site answers each asking in turn as given, and the last answer from then on. */
  const opened = async (...answers: Answer[]) => {
    const asked: unknown[] = [];
    vi.stubGlobal("fetch", (at: unknown) => (asked.push(at), answers[Math.min(asked.length, answers.length) - 1]()));
    vi.resetModules();
    return { fresh: await import("../src/install-entry"), asked };
  };
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  // The three kinds of the issue, each by more than one face.
  const REQUEST_FAILS: [string, Answer][] = [
    ["no network", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["the request is given up", () => Promise.reject(new DOMException("aborted", "AbortError"))],
  ];
  const NOT_200: [string, Answer][] = [
    ["404", text("no", 404, "text/plain")],
    ["500", text("", 500, "text/plain")],
    // What the answer carries is not looked at: a file that names "web" under a 503 is not a file that was read.
    ["503 that carries a whole file", file({ schema: 1, way: "web" }, 503)],
  ];
  const NOT_THE_FILE: [string, Answer][] = [
    ["a page of the site in its place", text("<!doctype html><p>the page")],
    ["nothing", text("", 200, "application/json")],
    ["a file cut short", text('{"schema": 1, "way": "conn', 200, "application/json")],
    ["JSON that says nothing", file(null)],
    ["JSON that is a list", file([{ way: "connect" }])],
    ["JSON that is a bare word", file("connect")],
    ["JSON that is a number", file(804)],
  ];
  for (const [kind, faces] of [["the request fails", REQUEST_FAILS], ["the answer is not 200", NOT_200], ["what comes cannot be read as the file", NOT_THE_FILE]] as const) {
    it.each(faces)(`${kind} (%s): it counts as not read, and the card has no second step`, async (_face, answer) => {
      const { fresh, site, asked } = await visit(answer);
      expect(asked).toEqual([LATEST_PATH]);
      expect(site.unread).toBe(true);
      expect(fresh.showsTry(site)).toBe(false);
      // Nothing else is taken from it: it is the stand-in, and the visit keeps nothing of it (web#428, further down).
      expect(site).toEqual({ icloud: null, way: "device", unread: true });
      expect(fresh.publishedNow()).toBeNull();
    });
  }

  // The committed file, whichever shortcut it names at the time: it is read, and its step goes by its `way` alone.
  const NOW: unknown = JSON.parse(read("public/ios/latest.json"));
  const READ: [string, unknown, SavesBy, boolean][] = [
    ["a file with no `way` (the shortcut that saves by itself)", { schema: 1, revision: "r7.5", seq: 705 }, "device", true],
    ["a file with a `way` the page does not know", { schema: 1, way: "later" }, "device", true],
    ["a file that says nothing at all", {}, "device", true],
    ["a file that says \"paste\"", { schema: 1, way: "paste" }, "paste", true],
    ["a file that says \"web\"", { schema: 1, way: "web" }, "web", false],
    ["a file that says \"connect\"", { schema: 1, way: "connect" }, "connect", false],
    ["the file the site has now", NOW, wayOf(NOW), !["web", "connect"].includes(wayOf(NOW))],
  ];
  it.each(READ)("read, %s: it counts as read, and the second step is as it was", async (_what, body, way, step) => {
    const { fresh, site } = await visit(file(body));
    expect(site).toEqual({ icloud: null, way, unread: false });
    expect(fresh.showsTry(site)).toBe(step);
  });

  it("the second step goes by whether the file was read before it goes by what the file says; not read, no word in `way` brings the step back", () => {
    const site = (way: SavesBy, unread: boolean): Published => ({ icloud: null, way, unread });
    for (const way of ["device", "paste"] as const) expect(showsTry(site(way, false)), way).toBe(true);
    for (const way of ["web", "connect"] as const) expect(showsTry(site(way, false)), way).toBe(false);
    for (const way of ["device", "paste", "web", "connect"] as const) expect(showsTry(site(way, true)), way).toBe(false);
    // What stands in where nothing was read, and what is made of a file that came: only an object with fields is the file.
    expect(UNREAD).toEqual({ icloud: null, way: "device", unread: true });
    expect(showsTry(UNREAD)).toBe(false);
    for (const none of [null, undefined, [], [{ way: "connect" }], "connect", 804, true]) expect(publishedOf(none), JSON.stringify(none)).toBe(UNREAD);
    expect(publishedOf({ way: "connect", icloud: "https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef" })).toEqual({ icloud: "https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef", way: "connect", unread: false });
  });

  it("the page asks once and makes the three kinds one: a failed request, an answer that is not 200 and what cannot be read all end as the same stand-in", () => {
    const source = read("src/install-entry.ts");
    expect(source).toContain("      .then((res) => (res.ok ? res.json() : null))\n      .then(publishedOf, () => UNREAD);\n");
    expect(source).toContain('export const UNREAD: Published = { icloud: null, way: "device", unread: true };');
    expect(source).toContain('export const showsTry = (site: Published): boolean => !site.unread && site.way !== "web" && site.way !== "connect";');
  });

  it("the card draws the second step only where `showsTry` says so, and without it says the sentence it says once the install button was pressed; nothing new is said", () => {
    // One place draws the step, and it asks; a card not asked for (not an iPhone, or not shown) starts from the stand-in.
    expect(stretch(...CARD_PART)).toContain("const second = !!site && showsTry(site);");
    expect(stretch(...CARD_PART)).toContain("if (iphone && came && !late && !first && second && canShare() && waitingSince()) return <TryFirst card={card} onBack={() => { keepInPlace(); setFirst(true); }} />;");
    expect(entry().match(/showsTry\(/g)).toHaveLength(1);
    expect(entry()).toContain("const [known, setKnown] = useState<Published | undefined>(() => (on ? publishedNow() ?? undefined : UNREAD));");
    // Past that line the card is its first step with a press waited on: `install.next`, and after a minute the same sentence.
    expect(stretch(...CARD_PART)).toContain("const waits = iphone && !!pressedAt() && !first;");
    expect(stretch(...IPHONE_PART)).toContain('<p class="install-pitch" data-testid="install-next">{t("install.next")}</p>');
    expect(stretch(...IPHONE_PART)).toContain('<p class="install-pitch" role="status" data-testid="install-late">{t("install.next")}</p>');
  });

  // web#428. Until this, what the first asking of a visit came to was kept to the visit's end, the stand-in of a file
  // that could not be read too: someone whose network was away for that one moment was "not read" until the page was
  // loaded anew, however long it stayed open (an installed web app can stay open for days). Now only a file that was
  // read is kept. One that was not is handed to whoever asked and forgotten, so the next asking goes to the site; and
  // the parts that draw by it ask again when the page comes back to the front, never while it stays where it is.
  const WEB = { schema: 1, revision: "r7.8", seq: 708, way: "web" };
  const CONNECT = { schema: 1, revision: "r8.4", seq: 804, way: "connect" };
  for (const [kind, faces] of [["the request fails", REQUEST_FAILS], ["the answer is not 200", NOT_200], ["what comes cannot be read as the file", NOT_THE_FILE]] as const) {
    it.each(faces)(`${kind} (%s): it is not kept; the next asking goes to the site again, and what is read then is kept`, async (_face, answer) => {
      const { fresh, asked } = await opened(answer, file(CONNECT));
      expect((await fresh.published()).unread).toBe(true);
      expect(asked).toHaveLength(1);
      // Nothing of the failed asking stays: neither what the visit "has read", nor the asking itself.
      expect(fresh.publishedNow()).toBeNull();
      const second = await fresh.published();
      expect(asked).toEqual([LATEST_PATH, LATEST_PATH]);
      expect(second).toEqual({ icloud: null, way: "connect", unread: false });
      expect(fresh.publishedNow()).toBe(second);
      // Read once, the site is not asked again, however often the page asks.
      for (let n = 0; n < 5; n++) expect(await fresh.published()).toBe(second);
      expect(asked).toHaveLength(2);
    });
  }

  it("a file that was read is kept for the visit, as it was: the site is asked once however often the page asks, and a later failure of the site changes nothing", async () => {
    const { fresh, asked } = await opened(file(WEB), text("no", 404, "text/plain"));
    const first = await fresh.published();
    expect(first).toEqual({ icloud: null, way: "web", unread: false });
    for (let n = 0; n < 5; n++) expect(await fresh.published()).toBe(first);
    expect(fresh.publishedNow()).toBe(first);
    expect(asked).toEqual([LATEST_PATH]);
  });

  it("not read a second time: still not kept; each asking after it goes to the site, one request for one asking", async () => {
    const { fresh, asked } = await opened(text("no", 404, "text/plain"), () => Promise.reject(new TypeError("Failed to fetch")), text("<!doctype html><p>the page"), file(WEB));
    for (const n of [1, 2, 3]) {
      expect((await fresh.published()).unread, String(n)).toBe(true);
      expect(asked, String(n)).toHaveLength(n);
      expect(fresh.publishedNow(), String(n)).toBeNull();
    }
    expect((await fresh.published()).way).toBe("web");
    expect(asked).toHaveLength(4);
    await fresh.published();
    expect(asked).toHaveLength(4);
  });

  it("askings made while one is on its way share it: one request, one answer for all of them; only after it failed does the next asking send another", async () => {
    let answer!: (r: Response) => void;
    const held: Answer = () => new Promise<Response>((done) => void (answer = done));
    const { fresh, asked } = await opened(held, file(CONNECT));
    const three = [fresh.published(), fresh.published(), fresh.published()];
    expect(asked).toHaveLength(1);
    answer(new Response("no", { status: 404 }));
    const got = await Promise.all(three);
    expect(got.map((p) => p.unread)).toEqual([true, true, true]);
    expect(asked).toHaveLength(1);
    // The failed one is gone: two askings now are one new request, and both are handed what it read.
    const [a, b] = await Promise.all([fresh.published(), fresh.published()]);
    expect(asked).toHaveLength(2);
    expect(a).toBe(b);
    expect(a.way).toBe("connect");
  });

  it("nothing asks by itself: after a file that could not be read, an hour goes by with no asking and no request is sent", async () => {
    vi.useFakeTimers();
    const { fresh, asked } = await opened(text("no", 404, "text/plain"), file(WEB));
    expect((await fresh.published()).unread).toBe(true);
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(asked).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(fresh.publishedNow()).toBeNull();
  });

  it("the three places that go by what the site published all ask through the one function, and the two that draw ask again only when the page comes back to the front", () => {
    const source = read("src/install-entry.ts");
    // Kept only when read. Every asking takes itself away when it ends, so the next one goes to the site; one that
    // could not read the file leaves nothing kept where nothing was (web#428), and what was kept where something was
    // (web#444, tests/install-reread.test.ts).
    expect(source).toContain("    asked = null;\n");
    expect(source).toContain("    const now = p.unread ? (kept ?? p) : kept && sameFile(kept, p) ? kept : p;\n    read = now.unread ? null : now;\n");
    expect(source).toContain("  return (asked = asking);\n");
    // Handed out without asking once read; shared while one is on its way.
    expect(source).toContain("  return asked ?? (read ? Promise.resolve(read) : ask());\n");
    expect(source).not.toContain("asked ??=");
    // 1. The card on Today and the part in Account: one hook, which asks when it comes onto the page with nothing
    // read, and at every coming back (since web#444 also where a file was read). No timer in it.
    const hook = stretch("export function usePublished<", "/**\n * The folded part under the button.");
    expect(hook).toContain("  useFront(on, () => {\n    setLate(null);\n    again();\n  });");
    // When it comes onto the page: asked only where this visit has not read the file.
    expect(hook).toContain("    const now = publishedNow();\n    setKnown(now ?? undefined);\n    first.current = !now;\n    if (!now) void published();\n");
    expect(hook.match(/published\(\)/g)).toHaveLength(1);
    expect(hook).not.toMatch(/setInterval|setTimeout|useWatch/);
    expect(stretch(...CARD_PART)).toContain("usePublished(shows && iphone");
    expect(stretch(...SECTION_PART)).toContain('usePublished(where === "iphone" && out)');
    // 2. The look for the first save asks at the moment something came in: the function itself, so a file not read
    // before is asked for then.
    expect(stretch("function useFirstSave(", "// ---------------------------------------------------------------- what is known of the account's shortcuts")).toContain("if (givenCode((await published()).way) && canManage()) {");
    // 3. The note under an old shortcut's share: the same hook, and no asking of its own.
    const note = read("src/components/OldShortcut.tsx");
    expect(note).toContain("usePublished(old)");
    expect(note).not.toContain("published()");
    // And nowhere else in the app is the file asked for.
    const callers = fs.readdirSync(path.join(ROOT, "src"), { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && /(?<![A-Za-z])published\(\)/.test(read(path.join("src", f))))
      .map((f) => f.split(path.sep).join("/"))
      .sort();
    expect(callers).toEqual(["components/InstallEntry.tsx", "install-entry.ts"]);
    expect(read("src/components/InstallEntry.tsx").match(/(?<![A-Za-z])published\(\)/g)).toHaveLength(2);
  });
});

// web#429. Where what the site published could not be read, which shortcut is out is not known. Until this the entry
// took such a visit for the shortcut that saves by itself and drew its install button, which downloads the file at
// once: on a site that publishes the one that takes a save code, the shortcut installed so was never handed its code
// and could only say that it is not connected. Now nothing that would put a shortcut on the phone is drawn there. The
// words and where they stand are user experience's (web#429, the comment of 2026-12-17 17:02 AEDT, and its answer to
// three questions the same evening).
describe("install entry: what the site published could not be read, nothing installs", () => {
  const SENTENCE_ZH = "安装这一步现在打不开，不是你哪里做错了。过一会儿点「再试一次」。";
  const SENTENCE_EN = "Installing isn’t available right now. It’s nothing you did. Tap “Try again” in a moment.";
  const card = () => stretch(...CARD_PART);
  const section = () => stretch(...SECTION_PART);
  /** The card's drawing where the file was not read: from where it is asked to where the second step begins. */
  const unreadCard = () => {
    const all = card();
    const from = all.indexOf("if (iphone && site!.unread) {");
    const to = all.indexOf("// Pressed the install button and came back: the second step");
    expect(from).toBeGreaterThan(-1);
    expect(to).toBeGreaterThan(from);
    return all.slice(from, to);
  };

  it("the sentence and the button's word are the settled ones, to the letter, in both languages", () => {
    expect(zh["install.unread"]).toBe(SENTENCE_ZH);
    expect(en["install.unread"]).toBe(SENTENCE_EN);
    expect(zh["install.unread_retry"]).toBe("再试一次");
    expect(en["install.unread_retry"]).toBe("Try again");
    // The button says what "try again" says elsewhere, under a key of its own.
    expect(zh["install.unread_retry"]).toBe(zh["install.trial_retry"]);
    expect(en["install.unread_retry"]).toBe(en["install.trial_retry"]);
    // No cause is named: two of the three ways of not being read are not the owner's network.
    for (const said of [SENTENCE_ZH, SENTENCE_EN]) expect(said).not.toMatch(/网络|联网|network|offline|connection|internet/i);
  });

  it("no other line of the entry says \"you did nothing wrong\": the guard on those words lets this one key through and no other", () => {
    for (const [lang, d] of [["zh", zh], ["en", en]] as const) {
      // (The Android phone's lines were never under that guard: one of them, about the browser's own prompt, says it.)
      const saying = Object.entries(d).filter(([k, v]) => k.startsWith("install.") && !k.startsWith("install.android") && /做错|nothing you did/i.test(v)).map(([k]) => k);
      expect(saying, lang).toEqual(["install.unread"]);
    }
    // The guard itself still names both phrases, and lets the key through by its name alone.
    const guard = read("tests/install-entry.test.ts");
    expect(guard).toContain('const NOT_READ = "install.unread";');
    expect(guard).toContain("k !== NOT_READ &&");
    expect(guard).toContain(".not.toMatch(/还没看到|不会丢|做错|再点一次|nothing is lost|nothing you did|once more/i);");
  });

  it("the sentence and the button are drawn by one piece and nowhere else; the button asks the site again, is greyed while it is asked and says the same word", () => {
    const piece = stretch("function Unread(", "/** The published file, as a link that downloads it under its name. */");
    expect(piece).toContain('<p class={small ? "small" : "install-pitch"} data-testid="install-unread-say">{t("install.unread")}</p>');
    expect(piece).toContain('<button class={small ? "btn quiet small" : "btn install-button"} type="button" disabled={busy} data-testid="install-unread-retry" onClick={again}>{t("install.unread_retry")}</button>');
    // One sentence and one button: nothing red, no notice, nothing that leads anywhere.
    expect(piece.match(/<p /g)).toHaveLength(1);
    expect(piece.match(/<button /g)).toHaveLength(1);
    expect(piece).not.toMatch(/<a |href|role="alert"|class="bad|Download|SHORTCUT_PATH/);
    expect(entry().match(/t\("install\.unread"\)/g)).toHaveLength(1);
    expect(entry().match(/t\("install\.unread_retry"\)/g)).toHaveLength(1);
    for (const file of ["src/components/InstallPaste.tsx", "src/components/OldShortcut.tsx", "src/pages/Today.tsx", "src/pages/AccountPage.tsx"]) expect(read(file), file).not.toContain("install.unread");
    // "Asks the site again" is the hook's own asking, which is greyed for as long as it is on its way.
    const hook = stretch("export function usePublished<", "/**\n * The folded part under the button.");
    expect(hook).toContain("  const again = () => {\n    if (!publishedNow()) setBusy(true);\n    void publishedAgain();\n  };\n");
    expect(hook).toContain("      setBusy(false);\n      setKnown(v);\n");
    expect(hook).toContain("return { site: known, busy, late, again, settle: () => setLate(null) };");
  });

  it("Account, the site still being asked: the heading and the room of one button, kept empty; no sentence, no greyed button", () => {
    expect(section()).toMatch(/\{where === "iphone" \? \(\s*!site \? \(\s*(?:\/\/.*\s*)*<div class="install-room" data-testid="install-reading" aria-hidden="true" \/>\s*\) : site\.unread \? \(/);
    // The room is as high as the button that comes into it: the install button, or "try again", which is drawn as one.
    const css = read("src/styles/app.css");
    expect(css).toContain(".install-room { height: 52px; }");
    expect(css).toMatch(/\.install-button \{[^}]*min-height: 52px;/);
  });

  it("Account, not read: the sentence and \"try again\" stand where the button and the fold were, with none of the lines about installing (confirmed by user experience: neither `install.have_it` nor `install.first_asks`)", () => {
    const all = section();
    const from = all.indexOf(") : site.unread ? (");
    const to = all.indexOf("<IPhone link={site.icloud}");
    expect(from).toBeGreaterThan(-1);
    expect(to).toBeGreaterThan(from);
    const unread = all.slice(from, to);
    // A phone that has not seen it work: the piece alone.
    expect(unread).toMatch(/\) : \(\s*<Unread busy=\{busy\} again=\{again\} \/>\s*\)\s*\) : \(\s*$/);
    // Nothing of the iPhone's part is drawn in this state: it is the part that has the button, the fold "can't
    // install it?", the two pitches, the download and the small lines about installing.
    expect(unread).not.toMatch(/<IPhone|<IPhonePaste|install-main|<Download|install\.pitch|code_pitch|ios_download|<HaveIt|<Asks|install\.help"|SHORTCUT_PATH/);
    expect(all.match(/<IPhone /g)).toHaveLength(1);
  });

  it("Account, not read, on a phone that has it: it is told so as ever, and inside \"having trouble?\" the sentence and \"try again\" stand where the line that installs again was; the way to tell us stays", () => {
    expect(section()).toMatch(/here \? \(\s*<>\s*<p class="small install-ready" data-testid="install-ready">\{readyText\(devices\)\}<\/p>\s*<Help title=\{t\("install\.ready_help"\)\}>\s*<Unread small busy=\{busy\} again=\{again\} \/>\s*<a class="link small install-help-more" href="\/feedback" data-testid="install-ready-more">\{t\("install\.ready_more"\)\}<\/a>\s*<\/Help>\s*<\/>\s*\) : \(/);
    // The line that installs again (`install.ready_again`, a link that downloads) is drawn by the iPhone's part alone.
    expect(section()).not.toMatch(/ready_again|install-reinstall|download=/);
  });

  it("Today, not read: nothing is drawn and no room is kept; someone who pressed the install button and is back has the heading, what to do next and the way to put the card away, and nothing that installs", () => {
    // Until the site has answered nothing is drawn, as before; and nothing of an answer that is not a file read.
    expect(card()).toContain('if (iphone && (!site || answer === "holds")) return null;');
    const drawn = unreadCard();
    expect(drawn).toContain("if (!pressedAt()) return null;");
    expect(drawn).toContain("<Title late={isLate} waits />");
    expect(drawn).toContain('<p class="install-pitch" role="status" data-testid="install-late">{t("install.next")}</p>');
    expect(drawn).toContain('<p class="install-pitch" data-testid="install-next">{t("install.next")}</p>');
    expect(drawn).toContain('<div class="row install-foot"><Close late={isLate} /></div>');
    // Only those three: no button, no fold, no line that installs again, no second step, none of the small lines.
    expect(drawn.match(/\{t\("[a-z_.]+"\)\}/g)).toEqual(['{t("install.next")}', '{t("install.next")}']);
    expect(drawn).not.toMatch(/<IPhone|<TryFirst|<Help|<Download|install-main|install\.again|install\.try|<HaveIt|<CarryOn|<Several|<Asks|href=|SHORTCUT_PATH/);
    // It is asked before the second step and before the card with the button: neither is reached without a file read.
    const all = card();
    const at = all.indexOf("if (iphone && site!.unread) {");
    expect(at).toBeLessThan(all.indexOf("<TryFirst "));
    expect(at).toBeLessThan(all.indexOf("<IPhone "));
    expect(all.match(/site!\.unread/g)).toHaveLength(1);
  });

  it("an answer that comes after Today's list: the card that asks to install is held back, the card of someone who pressed the install button is drawn and comes in as a list's rows do (confirmed by user experience: \"holds\" only for the one that asks)", () => {
    expect(lateFor(false)).toBe("holds");
    expect(lateFor(true)).toBe("fades");
    expect(read("src/install-entry.ts")).toContain('export const lateFor = (pressed: boolean): "holds" | "fades" => (pressed ? "fades" : "holds");');
    // Asked at the moment the answer to the first asking comes, with what Today says of its list at that moment.
    expect(card()).toContain("const { site, late: answer, settle } = usePublished(shows && iphone, () => onPage.current && lateFor(!!waitingSince()));");
    expect(card()).toContain("  const onPage = useRef(listed);\n  onPage.current = listed;\n");
    expect(read("src/pages/Today.tsx")).toContain("<InstallCard listed={!!items.data} />");
    const hook = stretch("export function usePublished<", "/**\n * The folded part under the button.");
    expect(hook).toContain("      if (first.current) setLate(lateNow.current?.() || null);\n");
    // A visit that has read the file knows it at the first drawing: Today come to again draws the card at once.
    expect(hook).toContain("useState<Published | undefined>(() => (on ? publishedNow() ?? undefined : UNREAD));");
    // Coming in: the mark the rows of a list have, and their place in the row of them; taken off when it is over.
    expect(card()).toContain('const card = { class: `card install-card stack tight${answer === "fades" ? " enters" : ""}`, style: answer === "fades" ? "--i: 0" : undefined, "data-testid": "install-card" };');
    expect(card().match(/<section \{\.\.\.card\} /g)).toHaveLength(2);
    expect(stretch("function TryFirst(", "/**\n * For a press that makes the card taller")).toContain('<section {...card} data-platform="iphone" data-step="try">');
    expect(card()).toContain('    if (answer !== "fades") return;\n    const over = window.setTimeout(settle, OVER_MS);\n');
    // The motion is the one there is: `ke-enter` by the tokens, and only where less motion is not asked for.
    const css = read("src/styles/app.css");
    expect(css).toContain("  .enters { animation: ke-enter var(--ke-dur-base) var(--ke-ease-out) min(calc(var(--i) * var(--ke-stagger)), calc(var(--ke-stagger-max) - var(--ke-dur-base))) backwards; }");
    expect(css.match(/\.enters/g)).toHaveLength(1);
    expect(css).not.toMatch(/install-card[^{]*\{[^}]*animation/);
    const noPreference = css.indexOf("@media (prefers-reduced-motion: no-preference)");
    expect(noPreference).toBeGreaterThan(-1);
    expect(css.lastIndexOf("@media", css.indexOf("  .enters {"))).toBe(css.lastIndexOf("@media (prefers-reduced-motion: no-preference)", css.indexOf("  .enters {")));
  });

  it("the site is asked as the app starts, on an iPhone that has the card on Today, so that the answer is most often there before the list", () => {
    const main = read("src/main.tsx");
    expect(main.indexOf("askAtStart();")).toBeGreaterThan(-1);
    expect(main.indexOf("askAtStart();")).toBeLessThan(main.indexOf("render(<App />"));
    expect(read("src/install-entry.ts")).toContain('export function askAtStart(): void {\n  if (platformOf(navigator.userAgent, navigator.maxTouchPoints) === "iphone" && iphoneEntryOn()) void published();\n}');
  });

  it("the note under an old shortcut's share is not drawn where the file was not read: its button installs (confirmed by user experience: the whole note is left out)", () => {
    // What the note is, is one judgment since web#438 (`oldNoteFor`). Not read comes first in it: nothing the stand-in
    // holds is looked at, and no device is led anywhere by it.
    expect(read("src/install-entry.ts")).toContain('  if (!site || site.unread || site.way === "web") return "none";\n  if (!givenCode(site.way)) return "installs";\n  return manages ? "leads" : "none";\n');
    for (const manages of [true, false]) {
      expect(oldNoteFor(UNREAD, manages)).toBe("none");
      for (const way of ["device", "connect", "paste", "web"] as const) expect(oldNoteFor({ icloud: "https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef", way, unread: true }, manages), way).toBe("none");
    }
    const note = read("src/components/OldShortcut.tsx");
    expect(note).toContain('const kind = old ? oldNoteFor(site, canManage()) : "none";');
    expect(note).toContain('const shown = kind !== "none";');
    expect(note).toContain("if (!shown || closed) return null;");
  });
});
