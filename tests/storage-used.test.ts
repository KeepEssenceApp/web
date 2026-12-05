// core#97: the account page's line for how much of the storage is used. The rules are KE v2 用户体验's and
// KE Market's (comments on core#97, then web#124): whole MB under 1 GB, GB with one decimal from 1 GB on,
// "less than 1 MB" instead of 0, no percentage, none of the words for a limit; a small line from nine tenths on.
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { storageUsed } from "../src/storage-used";

const MB = 1024 * 1024;
const GB = 1024 * MB;
const of = (used_bytes: number, quota_bytes = GB) => ({ used_bytes, quota_bytes });
/** The whole line, as the page puts it together. */
const line = (lang: "zh" | "en", used: number, quota = GB) => {
  const said = storageUsed(of(used, quota), lang)!;
  const words = lang === "zh" ? zh : en;
  return words["account.storage_used"].replace("{used}", said.under ? words["account.storage_under"] : said.used).replace("{total}", said.total);
};

describe("core#97: how much storage is used, as one line", () => {
  it("the three cases, word for word, in both languages", () => {
    expect(line("zh", 320 * MB)).toBe("已用 320 MB / 1 GB");
    expect(line("en", 320 * MB)).toBe("320 MB of 1 GB used");
    expect(line("zh", 0)).toBe("已用 不到 1 MB / 1 GB");
    expect(line("en", 0)).toBe("Less than 1 MB of 1 GB used");
    expect(line("zh", MB - 1)).toBe("已用 不到 1 MB / 1 GB");
    expect(line("en", MB - 1)).toBe("Less than 1 MB of 1 GB used");
    expect(line("zh", GB)).toBe("已用 1.0 GB / 1 GB");
    expect(line("en", GB)).toBe("1.0 GB of 1 GB used");
  });

  it("counts by 1024, and cuts what is used instead of rounding it up", () => {
    expect(line("zh", MB)).toBe("已用 1 MB / 1 GB");
    expect(line("zh", 1000 * 1000)).toBe("已用 不到 1 MB / 1 GB"); // a decimal megabyte is under 1 MB here
    expect(line("zh", 320 * MB + MB - 1)).toBe("已用 320 MB / 1 GB");
    // One byte short of full is not "1 GB", and "1.0 GB" is not written before a whole GB is in use.
    expect(line("zh", GB - 1)).toBe("已用 1023 MB / 1 GB");
    expect(line("en", GB - 1)).toBe("1,023 MB of 1 GB used");
    expect(line("zh", 1.19 * GB)).toBe("已用 1.1 GB / 1 GB");
  });

  it("under 1 GB it stays in MB, so the number never goes down as more is stored; English has the comma", () => {
    expect(line("zh", 999 * MB)).toBe("已用 999 MB / 1 GB");
    expect(line("zh", 1000 * MB)).toBe("已用 1000 MB / 1 GB");
    expect(line("en", 1000 * MB)).toBe("1,000 MB of 1 GB used");
    expect(line("en", 1023 * MB, 5 * GB)).toBe("1,023 MB of 5 GB used");
    expect(line("zh", 1024 * MB, 5 * GB)).toBe("已用 1.0 GB / 5 GB");
  });

  it("the small line: none under nine tenths, 'near' from nine tenths, 'full' from the total on, counted on the bytes", () => {
    const level = (used: number, quota = GB) => storageUsed(of(used, quota), "zh")!.level;
    expect(level(0)).toBe("room");
    expect(level(GB * 0.9 - 1)).toBe("room");
    expect(level(GB * 0.9)).toBe("near");
    expect(level(GB - 1)).toBe("near");
    expect(level(GB)).toBe("full");
    expect(level(GB + 200 * MB)).toBe("full");
    expect(level(4.5 * GB - 1, 5 * GB)).toBe("room");
    expect(level(4.5 * GB, 5 * GB)).toBe("near");
    // A total that nine tenths does not divide: the comparison is on whole bytes.
    expect(level(8, 9)).toBe("room");
    expect(level(9, 10)).toBe("near");
  });

  it("the small line, word for word (用户体验 and Market, web#124, third version; the last sentence of the full line is true by core#101, confirmed by the cto)", () => {
    expect(zh["account.storage_near"]).toBe("快满了。满了以后，新的图片和文件存不进来。");
    expect(zh["account.storage_full"]).toBe("空间满了，新的图片和文件存不进来。文字和链接照常能存。删掉一些带图片或文件的条目，腾出空间就能再存。");
    expect(en["account.storage_near"]).toBe("Your storage is almost full. Once it’s full, new images and files can’t be saved.");
    expect(en["account.storage_full"]).toBe("Your storage is full, so new images and files can’t be saved. Text and links can still be saved. Delete some items with images or files to make room for new ones.");
  });

  it("the full line where items cannot be deleted (the small account page; 用户体验, web#124): it says where to delete; English by Market, c7435228961", () => {
    expect(zh["account.storage_full_elsewhere"]).toBe("空间满了，新的图片和文件存不进来。文字和链接照常能存。要腾出空间，得在管理档的设备上删掉一些带图片或文件的条目。");
    expect(en["account.storage_full_elsewhere"]).toBe("Your storage is full, so new images and files can’t be saved. Text and links can still be saved. To make room, you need a device with the manage tier to delete some items with images or files.");
  });

  it("what is used is not capped at the total", () => {
    expect(line("zh", 2.5 * GB)).toBe("已用 2.5 GB / 1 GB");
    expect(line("en", 12 * GB + 300 * MB)).toBe("12.2 GB of 1 GB used");
  });

  it("the total is the core's number, not one written here", () => {
    expect(line("zh", 320 * MB, 5 * GB)).toBe("已用 320 MB / 5 GB");
    expect(line("en", 320 * MB, 1.5 * GB)).toBe("320 MB of 1.5 GB used");
    expect(line("zh", 20 * MB, 500 * MB)).toBe("已用 20 MB / 500 MB");
    expect(line("en", 20 * MB, 2000 * GB)).toBe("20 MB of 2,000 GB used");
  });

  it("no numbers from the core, or numbers that are not amounts: no line", () => {
    expect(storageUsed(undefined, "zh")).toBeNull();
    expect(storageUsed(null, "en")).toBeNull();
    expect(storageUsed({} as never, "zh")).toBeNull();
    expect(storageUsed({ used_bytes: "12" as never, quota_bytes: GB }, "zh")).toBeNull();
    expect(storageUsed(of(-1), "zh")).toBeNull();
    expect(storageUsed(of(5, 0), "zh")).toBeNull();
    expect(storageUsed(of(Number.NaN), "en")).toBeNull();
  });

  it("the sentences have no percentage and no word for a limit", () => {
    for (const words of [zh, en]) {
      const text = ["account.storage_used", "account.storage_under", "account.storage_near", "account.storage_full", "account.storage_full_elsewhere"].map((k) => words[k as keyof typeof zh]).join(" ");
      expect(text).not.toMatch(/%|配额|额度|上限|quota|limit|allowance|plan/i);
    }
  });
});
