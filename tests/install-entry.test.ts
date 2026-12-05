// The "install on your phone" entry: which device it takes the page for, where its links lead, and when Today shows the card.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { LATEST_PATH, SHORTCUT_FILE, SHORTCUT_NAME, SHORTCUT_PATH, dayOf, hasShortcut, icloudOf, lastUsed, newestSince, platformOf, shortcutSince, showsCard } from "../src/install-entry";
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

  it("reads the site's own latest.json, writes no host, and no longer knows the address that opens the Shortcuts app", () => {
    expect(LATEST_PATH).toBe("/ios/latest.json");
    for (const file of ["src/install-entry.ts", "src/components/InstallEntry.tsx"]) {
      expect(read(file), file).not.toMatch(/keepessence\.app/);
      expect(read(file), file).not.toMatch(/shortcuts:\/\/|import-shortcut/);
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

  it("the card is one sentence and one button: the sentence and the button's words are short", () => {
    expect(zh["install.pitch"].length).toBeLessThanOrEqual(40);
    expect(zh["install.button"].length).toBeLessThanOrEqual(8);
    // What an older version's owner is told does not name a version.
    expect(zh["install.ios_step3"]).toBe("以前装过旧版的，装好后把旧的那条删掉。");
    expect(zh["install.ready_last"]).toBe("已经装好，最近一次存入是{when}。");
  });
});
