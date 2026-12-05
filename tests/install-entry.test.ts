// The "install on your phone" entry: which device it takes the page for, where its links lead, and when Today shows the card.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PRIMARY_WAY, SHORTCUT_FILE, SHORTCUT_NAME, SHORTCUT_PATH, hasShortcut, importHref, otherWay, platformOf, showsCard } from "../src/install-entry";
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

  it("the import address carries the file's absolute address on the page's own origin, and the name, both escaped", () => {
    const href = importHref("https://keepessence.app");
    expect(href.startsWith("shortcuts://import-shortcut?")).toBe(true);
    const q = new URLSearchParams(href.slice(href.indexOf("?") + 1));
    expect([...q.keys()]).toEqual(["url", "name"]);
    expect(q.get("name")).toBe("存入 KeepEssence");
    // What Shortcuts is handed is itself a well-formed address: no bare space, no bare Chinese character.
    const file = q.get("url")!;
    expect(file).toBe("https://keepessence.app/ios/%E5%AD%98%E5%85%A5%20KeepEssence.shortcut");
    expect(decodeURIComponent(new URL(file).pathname)).toBe(SHORTCUT_PATH);
    // Nothing in the outer address is left unescaped.
    expect(href).toMatch(/^shortcuts:\/\/import-shortcut\?url=[A-Za-z0-9%._~-]+&name=[A-Za-z0-9%._~-]+$/);
  });

  it("follows the origin it is given: another host, a port, a trailing slash", () => {
    const file = (origin: string) => new URLSearchParams(importHref(origin).split("?")[1]).get("url")!;
    expect(file("https://staging.example.org:8443")).toBe("https://staging.example.org:8443/ios/%E5%AD%98%E5%85%A5%20KeepEssence.shortcut");
    expect(file("http://127.0.0.1:8803/")).toBe("http://127.0.0.1:8803/ios/%E5%AD%98%E5%85%A5%20KeepEssence.shortcut");
    expect(read("src/install-entry.ts")).not.toMatch(/keepessence\.app/);
    expect(read("src/components/InstallEntry.tsx")).not.toMatch(/keepessence\.app/);
  });

  it("the main way is one of the two, and the other one is the small link", () => {
    expect(["import", "download"]).toContain(PRIMARY_WAY);
    expect(otherWay("import")).toBe("download");
    expect(otherWay("download")).toBe("import");
    // One line to swap them.
    expect(read("src/install-entry.ts").match(/^export const PRIMARY_WAY: Way = "(import|download)";$/gm)).toHaveLength(1);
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

  const base = { dismissed: false, shortcut: false as boolean | null, installed: false };
  it("never on a computer", () => {
    expect(showsCard({ ...base, platform: "desktop" })).toBe(false);
  });
  it("iPhone: shown; gone once closed, gone once the account has a shortcut, and not shown while that is not known yet", () => {
    expect(showsCard({ ...base, platform: "iphone" })).toBe(true);
    expect(showsCard({ ...base, platform: "iphone", dismissed: true })).toBe(false);
    expect(showsCard({ ...base, platform: "iphone", shortcut: true })).toBe(false);
    expect(showsCard({ ...base, platform: "iphone", shortcut: null })).toBe(false);
  });
  it("Android: shown; gone once closed or when the page runs as the installed app; a shortcut on the account does not hide it", () => {
    expect(showsCard({ ...base, platform: "android" })).toBe(true);
    expect(showsCard({ ...base, platform: "android", dismissed: true })).toBe(false);
    expect(showsCard({ ...base, platform: "android", installed: true })).toBe(false);
    expect(showsCard({ ...base, platform: "android", shortcut: true })).toBe(true);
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
});
