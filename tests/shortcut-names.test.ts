// The approval page runs a shortcut back by the name it was given, and only if that name is one of
// ours (internal-qa#132). From r7.5 the debug build is 「存入 KeepEssence（显示每一步）」; a phone that
// still holds an r7–r7.4 debug build gives 「存入 KeepEssence 调试」, and that one is run back too.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

type Names = typeof import("../src/i18n/shortcut");
type Return = typeof import("../src/shortcut-return");
let names: Names;
let back: Return;

beforeAll(async () => {
  // The dictionaries set the page's language when they load: there is no page here, so one stands in.
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  names = await import("../src/i18n/shortcut");
  back = await import("../src/shortcut-return");
});
afterAll(() => vi.unstubAllGlobals());

describe("the iPhone shortcut's names the approval page runs back", () => {
  it("the published name is unchanged, the debug build has its new name, and the name it had before is kept", () => {
    expect(names.SHORTCUT_NAME).toBe("存入 KeepEssence");
    expect(names.SHORTCUT_DEBUG_NAME).toBe("存入 KeepEssence（显示每一步）");
    expect(names.SHORTCUT_DEBUG_NAME_BEFORE).toBe("存入 KeepEssence 调试");
  });

  it("each of ours is run back by the name it gave: published, numbered test builds, and both debug names", () => {
    for (const ours of [names.SHORTCUT_NAME, "存入 KeepEssence r5", "存入 KeepEssence r12", names.SHORTCUT_DEBUG_NAME, names.SHORTCUT_DEBUG_NAME_BEFORE]) {
      expect(names.SHORTCUT_NAMES.test(ours), ours).toBe(true);
      expect(back.shortcutName(ours), ours).toBe(ours);
    }
  });

  it("a name that only looks like one of ours, or no name, is run back as the published one", () => {
    const near = [
      "存入 KeepEssence(显示每一步)", // half-width brackets
      "存入 KeepEssence （显示每一步）", // a space before the bracket
      "存入 KeepEssence（显示每一步） ",
      " 存入 KeepEssence（显示每一步）",
      "存入 KeepEssence（显示每一步）2",
      "存入 KeepEssence（显示每一步） 2",
      "存入 KeepEssence 显示每一步",
      "存入 KeepEssence（显示每一步",
      "存入 KeepEssence（显示每一步）\n存入 KeepEssence",
      "存入 KeepEssence 调试版",
      "存入 KeepEssence（调试）",
      "存入 KeepEssence 调试 ",
      "存入 KeepEssence Debug",
      "存入 KeepEssence 2",
      "存入 KeepEssence r123",
      "存入 keepessence",
      "Delete Everything",
      "",
    ];
    for (const other of near) {
      expect(names.SHORTCUT_NAMES.test(other), JSON.stringify(other)).toBe(false);
      expect(back.shortcutName(other), JSON.stringify(other)).toBe(names.SHORTCUT_NAME);
    }
    expect(back.shortcutName(null)).toBe(names.SHORTCUT_NAME);
    expect(back.shortcutName(undefined)).toBe(names.SHORTCUT_NAME);
  });

  it("the address that runs the new debug name back carries the name whole, brackets included, and only the short code", () => {
    const url = back.shortcutReturnUrl(names.SHORTCUT_DEBUG_NAME, "ABCD2345");
    const at = new URL(url);
    expect(at.protocol).toBe("shortcuts:");
    expect(at.searchParams.get("name")).toBe("存入 KeepEssence（显示每一步）");
    expect(at.searchParams.get("input")).toBe("text");
    expect(at.searchParams.get("text")).toBe("keepessence-approve:ABCD2345");
    expect(url).toBe(
      "shortcuts://run-shortcut?name=%E5%AD%98%E5%85%A5%20KeepEssence%EF%BC%88%E6%98%BE%E7%A4%BA%E6%AF%8F%E4%B8%80%E6%AD%A5%EF%BC%89&input=text&text=keepessence-approve%3AABCD2345",
    );
  });
});
