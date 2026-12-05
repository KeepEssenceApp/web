// A share that came from the shortcut of November is told so on /share, with the way to the new one.
import { describe, expect, it } from "vitest";
import { OLD_NOTE_TIMES, fromOldShortcut, oldNoteShows } from "../src/install-entry";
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

  it("is not said every time: never after \"not now\", and three times at most without it", () => {
    expect(OLD_NOTE_TIMES).toBe(3);
    expect([0, 1, 2, 3, 4].map((shown) => oldNoteShows(false, shown))).toEqual([true, true, true, false, false]);
    expect(oldNoteShows(true, 0)).toBe(false);
    expect(oldNoteShows(false, Number.NaN)).toBe(true);
    const note = read("src/components/OldShortcut.tsx");
    for (const used of ["oldNoteDue()", "noteOldShown()", "closeOldNote()", 't("install.close")']) expect(note).toContain(used);
    expect(zh["install.close"]).toBe("以后再说");
  });

  it("says it in words a reader knows (not \"the old one\"), sends nobody to delete or replace anything, and goes by the iPhone entry's switch", () => {
    expect(zh["install.old_shortcut"]).toBe("有更省事的存法了。装上它，以后点分享就直接存好，不用再打开这个网页。");
    expect(en["install.old_shortcut"]).toBe("There's a quicker way to save now. Install it, and sharing saves right away. No need to open this page.");
    for (const v of [zh["install.old_shortcut"], en["install.old_shortcut"]]) expect(v).not.toMatch(/替换|删|旧|那一条|replace|delete|remove|\bold\b/i);
    const note = read("src/components/OldShortcut.tsx");
    expect(note).toContain("iphoneEntryOn()");
    expect(note).toContain("notePressed()");
    expect(note).not.toMatch(/shortcuts:\/\/|keepessence\.app\/|icloud\.com/);
  });
});
