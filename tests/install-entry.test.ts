// The "install on your phone" entry: which device it takes the page for, where its links lead, and when Today shows the card.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { HELP_SHARE_MENU, TRIAL_URL, FIRST_SAVE_WAY, otherWay, wayOf, WAY_PARAM, TRY_OTHER_MS, firstSaveUrl, isTrial, sameAddress, CLOCK_SLACK_MS, PRESS_TTL_MS, foundSince, nameOf, pressCounts, GATE_PARAM, IPHONE_ENTRY_DEFAULT, LATEST_PATH, SHORTCUT_FILE, SHORTCUT_NAME, SHORTCUT_PATH, dayOf, gateOf, hasShortcut, icloudOf, lastUsed, newestSince, platformOf, shortcutSince, showsCard } from "../src/install-entry";
import { zh } from "../src/i18n/zh";
import { en } from "../src/i18n/en";
import type { Device } from "../src/types";
import { ROOT, read } from "./helpers";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";
const PIXEL = "Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const MAC = IPAD;
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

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
    // The same name the approval page runs the shortcut back by.
    expect(read("src/i18n/shortcut.ts")).toContain(`export const SHORTCUT_NAME = "${SHORTCUT_NAME}";`);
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
      // The one host written is the address "save your first one" saves; the one Shortcuts address is the one that runs the shortcut.
      const text = read(file).replace('export const TRIAL_URL = "https://www.keepessence.app/";', "").replace("`shortcuts://run-shortcut?name=", "");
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
    expect(entry).toMatch(/const SAVED = "ke\.install\.saved";/);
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

  // The one place that does say to save again: on the approval page, when "Allow" was pressed and
  // what was to be saved did not come in. Its four pieces are set word for word by the UX review.
  const ALLOWED_LATE = ["install.allowed_late_title", "install.finish", "install.finish_note", "install.allowed_late_then"];
  const HELP_TAP = ["install.help_tap", "install.help_tap_only"];
  it("allowed, and nothing came in: a heading, a button that runs the shortcut with the approval's code, what it does, and where to look, in the words that were set; and the words of batches fourteen and fifteen", () => {
    // Set by the UX review on 2026-12-05 (internal-qa#132): "open Shortcuts and tap it" is not said, since
    // with nothing left to finish that saves the screen. The English is KE Market's, the same day (web#116).
    const words = (d: Record<string, string>) => ALLOWED_LATE.map((k) => d[k]);
    expect(words(zh)).toEqual([
      "还没等到存好的消息",
      "接着存完",
      "刚才那条没存完的话，点一下会接着存完；已经存好了，也不会多存一份。",
      "存好后在「今天」里能看到。要是「今天」里没有，回到刚才的地方，照样再存一次。",
    ]);
    expect(words(en)).toEqual([
      "No word yet that it’s saved",
      "Finish saving",
      "If the one you were just saving isn’t saved yet, tapping this finishes saving it; if it’s already saved, you won’t get a second copy.",
      "Once it’s saved, you’ll see it in Today. If it isn’t there, go back to where you were and save it again the same way.",
    ]);
    // The sentences these replaced are gone from both dictionaries, and nothing on this page sends anyone to tap the shortcut in the Shortcuts app.
    for (const d of [zh, en] as Record<string, string>[]) {
      expect(d["install.allowed_late"]).toBeUndefined();
      for (const k of ALLOWED_LATE) expect(d[k], k).not.toMatch(/快捷指令|Shortcuts/);
    }
    // The button is the address the page ran the shortcut back with (it carries the approval's code), never a run without it.
    const late = read("src/components/InstallEntry.tsx");
    expect(late).toContain('<a class="btn install-button" href={back} data-testid="approve-late-finish">{t("install.finish")}</a>');
    expect(read("src/pages/Approve.tsx")).toContain("<SavedAfterAllow since={allowedAt} title={title} back={back}>");
    expect(read("src/shortcut-return.ts")).toContain("&input=text&text=${encodeURIComponent(`keepessence-approve:${code}`)}`");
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
    expect(zh["install.next"]).toBe("在任何 App 里点分享，选「存入 KeepEssence」。存好了这里会告诉你。");
    expect(zh["install.again"]).toBe("还没装上？再装一次");
    expect(en["install.late_title"]).toBe("Installed? Now save your first one");
    expect(en["install.again"]).toBe("Not installed yet? Install again");
    // The Share menu shows the shortcut under its one name, in either language.
    expect(zh["install.next"]).toContain(`「${SHORTCUT_NAME}」`);
    expect(en["install.next"]).toContain(`“${SHORTCUT_NAME}”`);
    expect("install.late" in zh).toBe(false);
    expect("install.late" in en).toBe(false);
    for (const d of [zh, en] as Record<string, string>[]) {
      // The fold's first part is about a button that did nothing, not about a save that was not seen: it says to press once more, by decision (batch seventeen).
      for (const [k, v] of Object.entries(d).filter(([k]) => k.startsWith("install.") && !k.startsWith("install.android") && !ALLOWED_LATE.includes(k) && !HELP_TAP.includes(k))) {
        expect(v, k).not.toMatch(/还没看到|不会丢|做错|再点一次|nothing is lost|nothing you did|once more/i);
      }
    }
    // The late card has no large button: the component draws the small line in its place.
    const card = read("src/components/InstallEntry.tsx");
    expect(card).toMatch(/if \(late && !ready\) \{/);
    expect(card).not.toMatch(/install\.late"/);
  });

  it("nobody is sent looking for a Replace button, told to share a second time, or told to delete an older one", () => {
    for (const d of [zh, en] as Record<string, string>[]) {
      for (const [k, v] of Object.entries(d).filter(([k]) => k.startsWith("install.") && !ALLOWED_LATE.includes(k))) {
        expect(v, k).not.toMatch(/替换|再分享一次|旧版|旧的那条|\breplace\b|share once more|older version/i);
      }
    }
    // The numbered steps are gone from the iPhone's fold.
    expect(Object.keys(zh).filter((k) => k.startsWith("install.ios_step"))).toEqual([]);
  });

  it("what is installed is said of this phone, never of the account", () => {
    expect(zh["install.ready_here"]).toBe("这部手机已经装好。");
    expect(zh["install.ready_here_last"]).toBe("这部手机已经装好，最近一次存入是{when}。");
    expect(zh["install.update"]).toBe("重新安装");
  });

  it("the approval page's sentence is among the install words, in both languages", () => {
    expect(zh["install.approve_note"]).toBe("点「允许」，刚才分享的那条就会存进你的 KeepEssence；以后在任何 App 里点分享都能直接存，不用再来这一页。");
    expect(read("src/pages/Approve.tsx")).toContain('{back && <p data-testid="approve-note">{t("install.approve_note")}</p>}');
    // The shortcut's own words and the way back are left as they were.
    expect(read("src/i18n/shortcut.ts")).not.toContain("approve_note");
  });
});

describe("install entry: the iPhone's entry is not out until it is let out", () => {
  it("is off for a device that was told nothing", () => {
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
    expect(fill(zh["install.help_tap"], z)).toBe("再点一次。还是不行，就点下面的「下载安装文件」，下载完点地址栏旁的下载箭头，再点刚下载的那一个。");
    expect(zh["install.help_empty_title"]).toBe("打开后只看到空的「快捷指令」列表");
    expect(fill(zh["install.help_empty"], z)).toBe("没装上，不是你点错了。回到这一页，点上面的「安装到 iPhone」就好。");
    expect(fill(zh["install.help_share_title"], z)).toBe("装好了，分享时却找不到「存入 KeepEssence」");
    expect(fill(zh["install.help_share"], z)).toBe("在分享菜单里滑到最底，点「编辑操作」，把「存入 KeepEssence」加上。");
    expect(fill(en["install.help_tap_title"], e)).toBe("Tapped “Install on iPhone” and nothing happened");
    expect(fill(en["install.help_tap"], e)).toBe("Tap it once more. Still nothing? Tap “Download the install file” below, then tap the download arrow next to the address bar and open the file you just downloaded.");
    expect(en["install.help_empty_title"]).toBe("It opened to an empty Shortcuts list");
    expect(fill(en["install.help_empty"], e)).toBe("It didn’t install, and you did nothing wrong. Come back to this page and tap “Install on iPhone” above.");
    // The Share menu shows the shortcut under its one name, in either language.
    expect(fill(en["install.help_share_title"], e)).toBe("Installed, but “存入 KeepEssence” isn’t in the share menu");
    expect(fill(en["install.help_share"], e)).toBe("Scroll to the bottom of the share menu, tap “Edit Actions”, and add “存入 KeepEssence”.");
    // The button's name is whatever the button says where the fold is drawn ("install again" in Account), not a word of its own.
    expect(card).toContain('t("install.help_tap_title", { button: label })');
    expect(card).toContain('t("install.help_empty", { button: label })');
    expect(card).toContain('download: t("install.ios_download")');
  });

  it("where the large button is itself the download, the first part does not send anyone to a second download", () => {
    expect(zh["install.help_tap_only"]).toBe("再点一次。下载完点地址栏旁的下载箭头，再点刚下载的那一个。");
    expect(en["install.help_tap_only"]).toBe("Tap it once more. Then tap the download arrow next to the address bar and open the file you just downloaded.");
    expect(card).toContain('{link ? t("install.help_tap", { button: label, download: t("install.ios_download") }) : t("install.help_tap_only")}');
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
  it("the button runs the shortcut by its name with the address as what was shared to it, each escaped once", () => {
    expect(TRIAL_URL).toBe("https://www.keepessence.app/");
    expect(FIRST_SAVE_WAY).toBe("run");
    expect(firstSaveUrl()).toBe("shortcuts://run-shortcut?name=%E5%AD%98%E5%85%A5%20KeepEssence&input=text&text=https%3A%2F%2Fwww.keepessence.app%2F");
    const at = new URL(firstSaveUrl("https://example.org/a b?x=1&y=2"));
    expect(at.searchParams.get("name")).toBe(SHORTCUT_NAME);
    expect(at.searchParams.get("input")).toBe("text");
    expect(at.searchParams.get("text")).toBe("https://example.org/a b?x=1&y=2");
    // The same shape the approval page runs the shortcut back by.
    expect(read("src/shortcut-return.ts")).toContain("shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=");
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

describe("install entry: \"save your first one\" was pressed and nothing came in: the other way", () => {
  it("there are two ways and each has the other", () => {
    expect(otherWay("run")).toBe("share");
    expect(otherWay("share")).toBe("run");
    expect(otherWay(otherWay(FIRST_SAVE_WAY))).toBe(FIRST_SAVE_WAY);
  });
  it("the way is the constant unless the address or the device says otherwise; the address is kept, and wins over what was kept", () => {
    expect(WAY_PARAM).toBe("first-save");
    expect(wayOf("", null)).toEqual({ way: FIRST_SAVE_WAY, keep: null });
    expect(wayOf("?code=ABC", null)).toEqual({ way: FIRST_SAVE_WAY, keep: null });
    expect(wayOf("?first-save=share", null)).toEqual({ way: "share", keep: "share" });
    expect(wayOf("", "share")).toEqual({ way: "share", keep: null });
    expect(wayOf("?first-save=run", "share")).toEqual({ way: "run", keep: "run" });
    expect(wayOf("?first-save=share", "run")).toEqual({ way: "share", keep: "share" });
    // Anything else says nothing, in the address or on the device.
    expect(wayOf("?first-save=both", "share")).toEqual({ way: "share", keep: null });
    expect(wayOf("?first-save=", null)).toEqual({ way: FIRST_SAVE_WAY, keep: null });
    expect(wayOf("", "1")).toEqual({ way: FIRST_SAVE_WAY, keep: null });
    // Whichever the constant is, both are reachable.
    for (const byDefault of ["run", "share"] as const) {
      expect(wayOf("", null, byDefault).way).toBe(byDefault);
      expect(wayOf(`?first-save=${otherWay(byDefault)}`, null, byDefault).way).toBe(otherWay(byDefault));
    }
  });
  it("the wait is long enough for two looks at Today and far short of the minute after which the card changes", () => {
    expect(TRY_OTHER_MS).toBeGreaterThanOrEqual(5000);
    expect(TRY_OTHER_MS).toBeLessThanOrEqual(15000);
  });
  it("each way has its sentence and its button in both languages, the shortcut is named as the Share menu names it, and the switch has no word in the interface", () => {
    for (const d of [zh, en] as Record<string, string>[]) {
      for (const k of ["install.try_other_share", "install.try_other_share_button", "install.try_other_run", "install.try_other_run_button"]) expect(d[k], k).toBeTruthy();
      expect(d["install.try_other_share"]).toContain(SHORTCUT_NAME);
      for (const v of Object.values(d)) expect(v).not.toContain("first-save");
    }
    // the user-experience reading of #116 (c7431375733): the button says what pressing it does, and neither sentence guesses why
    expect(zh["install.try_other_share"]).toBe("没存进来？换个办法：点下面，在弹出的菜单里往下找「存入 KeepEssence」。");
    expect(zh["install.try_other_share_button"]).toBe("打开分享菜单");
    expect(zh["install.try_other_run"]).toBe("没存进来？换个办法：点下面直接存。");
    expect(zh["install.try_other_run_button"]).toBe("直接存");
    expect(en["install.try_other_share"]).toBe("Not saved? Try another way: tap below, then find “存入 KeepEssence” further down the menu.");
    expect(en["install.try_other_share_button"]).toBe("Open the Share menu");
    expect(en["install.try_other_run"]).toBe("Not saved? Try another way: tap below to save directly.");
    expect(en["install.try_other_run_button"]).toBe("Save directly");
  });
  it("the card draws the way it is given first and the other one second, by the same two buttons", () => {
    const card = read("src/components/InstallEntry.tsx");
    expect(card).toContain("{button(way, true)}");
    expect(card).toContain("{button(otherWay(way), false)}");
    expect(card).toContain('t(way === "run" ? "install.try_other_share" : "install.try_other_run")');
    // The way comes from the device's reading, not from the constant directly.
    expect(card).not.toContain("FIRST_SAVE_WAY");
  });
});
