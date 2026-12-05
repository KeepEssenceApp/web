// The "Install and upgrade" page: which guide a device gets, what the two small files beside the
// app may say, and when the account counts as having a shortcut connected.
import { describe, expect, it } from "vitest";
import { inAppBrowser, jsonOf, latestOf, platformOf, shortcutState, webVersionOf } from "../src/install";
import { zh } from "../src/i18n/zh";
import { en } from "../src/i18n/en";
import type { Device } from "../src/types";
import { read } from "./helpers";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";
const MAC = IPAD;
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
const WECHAT_IOS = `${IPHONE.replace(" Version/18.5", "").replace(" Safari/604.1", "")} MicroMessenger/8.0.54(0x18003637) NetType/WIFI Language/zh_CN`;
const WECHAT_ANDROID = `${ANDROID} MicroMessenger/8.0.54.2760(0x28003637) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN`;

const LATEST = {
  schema: 1,
  revision: "r7.4",
  seq: 704,
  released: "2026-12-05",
  release: { path: "/ios/存入 KeepEssence.shortcut", bytes: 76751, sha256: "0".repeat(64) },
  debug: { path: "/ios/存入 KeepEssence 调试.shortcut", bytes: 81799, sha256: "1".repeat(64) },
  notes: { zh: ["上次结果的记录又带时间了。"], en: ["The last-result record keeps the time again."] },
};

describe("which guide a device gets", () => {
  it("tells the two phones from everything else", () => {
    expect(platformOf(IPHONE, 5)).toBe("iphone");
    expect(platformOf(ANDROID, 5)).toBe("android");
    expect(platformOf(WINDOWS, 0)).toBe("desktop");
    expect(platformOf(MAC, 0)).toBe("desktop");
    expect(platformOf("", 0)).toBe("desktop");
  });

  it("gives an iPad, which says it is a Mac, the iPhone guide", () => {
    expect(platformOf(IPAD, 5)).toBe("iphone");
  });

  it("knows a browser inside another app, on either phone", () => {
    expect(inAppBrowser(WECHAT_IOS)).toBe(true);
    expect(inAppBrowser(WECHAT_ANDROID)).toBe(true);
    expect(platformOf(WECHAT_IOS, 5)).toBe("iphone");
    expect(platformOf(WECHAT_ANDROID, 5)).toBe("android");
    for (const ua of [IPHONE, ANDROID, WINDOWS, MAC]) expect(inAppBrowser(ua), ua).toBe(false);
  });
});

describe("/ios/latest.json", () => {
  it("is read when it is JSON of schema 1 with every field", () => {
    expect(latestOf(jsonOf("application/json", JSON.stringify(LATEST)))).toEqual({
      revision: "r7.4",
      seq: 704,
      released: "2026-12-05",
      notes: LATEST.notes,
    });
    expect(latestOf(jsonOf("application/json; charset=utf-8", JSON.stringify(LATEST)))?.revision).toBe("r7.4");
  });

  // A file that is not there is answered with the app's own page: 200, text/html.
  it("is not there when the answer is the app's page, whatever the body", () => {
    expect(jsonOf("text/html; charset=utf-8", "<!doctype html><html></html>")).toBeNull();
    expect(jsonOf("text/html", JSON.stringify(LATEST))).toBeNull();
    expect(jsonOf("text/plain; charset=UTF-8", JSON.stringify(LATEST))).toBeNull();
    expect(jsonOf(null, JSON.stringify(LATEST))).toBeNull();
    expect(latestOf(null)).toBeNull();
  });

  it("is not there when the body is not JSON although the type says so", () => {
    expect(jsonOf("application/json", "<!doctype html>")).toBeNull();
    expect(jsonOf("application/json", "")).toBeNull();
    expect(jsonOf("application/json", '{"schema":1,')).toBeNull();
  });

  it("is not used with another schema, or with a field missing or of another kind", () => {
    const without = (key: string) => Object.fromEntries(Object.entries(LATEST).filter(([k]) => k !== key));
    for (const key of ["schema", "revision", "seq", "released", "notes"]) expect(latestOf(without(key)), key).toBeNull();
    for (const bad of [
      { schema: 2 },
      { schema: "1" },
      { revision: "" },
      { revision: 74 },
      { revision: "<b>r7</b>" },
      { seq: "704" },
      { seq: 7.4 },
      { seq: -1 },
      { released: "5 December 2026" },
      { released: "2026-13-45" },
      { released: 20261205 },
      { notes: [] },
      { notes: { zh: ["改了"] } },
      { notes: { zh: "改了", en: "changed" } },
      { notes: { zh: [1], en: ["changed"] } },
    ])
      expect(latestOf({ ...LATEST, ...bad }), JSON.stringify(bad)).toBeNull();
    for (const notJson of [[], "r7.4", 704, true]) expect(latestOf(notJson)).toBeNull();
  });

  it("needs nothing about the two files: the install button has its own fixed address", () => {
    const { release, debug, ...rest } = LATEST;
    void release;
    void debug;
    expect(latestOf(rest)?.seq).toBe(704);
    expect(latestOf({ ...LATEST, notes: { zh: [], en: [] } })?.notes).toEqual({ zh: [], en: [] });
  });
});

describe("/version.json", () => {
  it("gives the web app's version, or nothing", () => {
    expect(webVersionOf({ name: "keepessence-web", version: "1.12.16", commit: "5".repeat(40) })).toBe("1.12.16");
    expect(webVersionOf(jsonOf("text/html", "<!doctype html>"))).toBeNull();
    for (const bad of [{}, { version: 1 }, { version: "" }, { version: "<i>1</i>" }, null, "1.12.16"]) expect(webVersionOf(bad)).toBeNull();
  });
});

describe("whether a shortcut is connected", () => {
  const device = (over: Partial<Device>): Device => ({ id: "d", name: "n", category: "client", client: "web", created_at: "2026-12-01T00:00:00Z", ...over });

  it("is not, with no device whose client is the shortcut", () => {
    expect(shortcutState([])).toEqual({ connected: false, lastUsedAt: null });
    expect(shortcutState([device({}), device({ client: "extension", last_used_at: "2026-12-05T00:00:00Z" }), device({ category: "assistant", client: undefined })])).toEqual({
      connected: false,
      lastUsedAt: null,
    });
  });

  it("is, and says when the one used last was used", () => {
    expect(
      shortcutState([
        device({ client: "shortcut", last_used_at: "2026-12-03T08:00:00Z" }),
        device({ client: "shortcut", last_used_at: "2026-12-05T01:30:00Z" }),
        device({ client: "shortcut", last_used_at: null }),
        device({ client: "web", last_used_at: "2026-12-05T09:00:00Z" }),
      ]),
    ).toEqual({ connected: true, lastUsedAt: "2026-12-05T01:30:00Z" });
  });

  it("is, with no time, when it was allowed and never used", () => {
    expect(shortcutState([device({ client: "shortcut" })])).toEqual({ connected: true, lastUsedAt: null });
    expect(shortcutState([device({ client: "shortcut", last_used_at: "not a time" })])).toEqual({ connected: true, lastUsedAt: null });
  });
});

describe("the page's words", () => {
  const mine = (dict: Record<string, string>) => Object.entries(dict).filter(([k]) => k.startsWith("install."));

  it("write no revision number: the newest one is read from /ios/latest.json", () => {
    for (const [key, value] of [...mine(zh), ...mine(en)]) {
      if (key === "install.ios_upgrade3") continue; // names the old build people still have by what its name carries
      expect(value, key).not.toMatch(/\br\d/i);
    }
    expect(read("src/pages/InstallPage.tsx")).not.toMatch(/\br\d+(\.\d+)?\b/);
  });

  it("call it 快捷指令, the app's own name", () => {
    expect(zh["install.ios_step1"]).toContain("添加快捷指令");
    for (const [key, value] of mine(zh)) expect(value, key).not.toMatch(/捷径|快捷方式/);
  });

  it("say what upgrading keeps, and what to do with an old one", () => {
    expect(zh["install.ios_upgrade1"]).toMatch(/替换/);
    expect(zh["install.ios_upgrade1"]).toMatch(/授权会保留/);
    expect(zh["install.ios_upgrade3"]).toMatch(/r2/);
    expect(en["install.ios_upgrade1"]).toMatch(/Replace/);
  });
});
