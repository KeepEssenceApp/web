// A share that came from the shortcut of November is told so on /share, with the way to the new one.
import { describe, expect, it } from "vitest";
import { fromOldShortcut } from "../src/install-entry";
import { zh } from "../src/i18n/zh";
import { en } from "../src/i18n/en";
import { read } from "./helpers";

describe("/share: a share from the old shortcut", () => {
  it("is known on an iPhone by the address in `url`; not on another device, and not without one", () => {
    expect(fromOldShortcut("?url=https%3A%2F%2Fexample.org%2Fa", "iphone")).toBe(true);
    expect(fromOldShortcut("url=https://example.org/a&title=x", "iphone")).toBe(true);
    expect(fromOldShortcut("?url=https%3A%2F%2Fexample.org%2Fa", "android")).toBe(false);
    expect(fromOldShortcut("?url=https%3A%2F%2Fexample.org%2Fa", "desktop")).toBe(false);
    expect(fromOldShortcut("?text=https%3A%2F%2Fexample.org%2Fa", "iphone")).toBe(false);
    expect(fromOldShortcut("?url=%20", "iphone")).toBe(false);
    expect(fromOldShortcut("", "iphone")).toBe(false);
  });

  it("says it in one sentence, sends nobody to delete or replace anything, and goes by the iPhone entry's switch", () => {
    expect(zh["install.old_shortcut"]).toBe("你用的是旧的那一条。装上新的，以后点分享就直接存好，不用再打开这个网页。");
    expect(en["install.old_shortcut"]).toBe("That was the old shortcut. Install the new one, and sharing saves straight away, without opening this page.");
    for (const v of [zh["install.old_shortcut"], en["install.old_shortcut"]]) expect(v).not.toMatch(/替换|删|replace|delete|remove/i);
    const note = read("src/components/OldShortcut.tsx");
    expect(note).toContain("iphoneEntryOn()");
    expect(note).toContain("notePressed()");
    expect(note).not.toMatch(/shortcuts:\/\/|keepessence\.app\/|icloud\.com/);
  });
});
