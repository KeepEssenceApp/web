// web#224: the line at the top of Today about what became of the account's last save (`Device.last_save`, spec#43).
// Which device it reads, when the line shows and when it is put away, and the settled words (web#224 for the Chinese,
// web#224 c7500808218 for the English and for `unsupported`; web#234 c7509664129 for `attached`). What the page draws
// is in `e2e/web-224.spec.ts`.
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { DONE_FOR_MS, REFUSED_FOR_MS, lastSaveElsewhere, lastSaveLine, sayLastSave, type LastSaveLine } from "../src/last-save";
import type { Device, LastSave } from "../src/types";
import { read } from "./helpers";

const NOW = Date.parse("2026-12-08T03:00:00.000Z");
const MIN = 60000, HOUR = 3600000;
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const device = (id: string, last_save?: LastSave | null, more: Partial<Device> = {}): Device => ({ id, name: id, category: "client", created_at: ago(9 * 24 * HOUR), ...(last_save === undefined ? {} : { last_save }), ...more });
const save = (result: string, msAgo: number, more: Partial<LastSave> = {}): LastSave => ({ at: ago(msAgo), result, kind: "link", ...more });
const line = (s: LastSave | null | undefined, handled: string | null = null) => lastSaveLine([device("phone", s)], NOW, handled);

describe("which device the line reads", () => {
  it("the latest `at` among the devices, whatever their order", () => {
    const older = save("saved", 5 * MIN), newer = save("refused", MIN, { reason: "no_room", kind: "image" });
    expect(lastSaveElsewhere([device("a", older), device("b", newer)])).toBe(newer);
    expect(lastSaveElsewhere([device("b", newer), device("a", older)])).toBe(newer);
  });

  it("not this browser's own device, even when its save is the latest", () => {
    const own = save("saved", 0), other = save("refused", HOUR, { reason: "bad_address" });
    const devices = [device("here", own, { this_device: true }), device("phone", other)];
    expect(lastSaveElsewhere(devices)).toBe(other);
    expect(lastSaveLine(devices, NOW, null)).toMatchObject({ says: "refused", why: "bad_address", at: other.at });
    // Only this browser has ever saved: nothing to say.
    expect(lastSaveLine([device("here", own, { this_device: true }), device("phone", null)], NOW, null)).toBeNull();
  });

  it("no `last_save`: null, absent (a core without it), no devices, no answer yet, an `at` that is no time: no line", () => {
    expect(line(null)).toBeNull();
    expect(line(undefined)).toBeNull();
    expect(lastSaveLine([], NOW, null)).toBeNull();
    expect(lastSaveLine(undefined, NOW, null)).toBeNull();
    expect(line({ at: "soon", result: "saved", kind: "link" })).toBeNull();
    // An assistant has none.
    expect(lastSaveLine([device("adu", undefined, { category: "assistant" })], NOW, null)).toBeNull();
  });
});

describe("saved and duplicate: within 10 minutes, once", () => {
  for (const result of ["saved", "duplicate"] as const) {
    it(`${result}: shown at 9 minutes and at exactly 10, not after; not again once it was shown`, () => {
      expect(line(save(result, 9 * MIN, { kind: "image" }))).toEqual({ at: ago(9 * MIN), says: result, kind: "image" });
      expect(line(save(result, DONE_FOR_MS))).toMatchObject({ says: result });
      expect(line(save(result, DONE_FOR_MS + 1))).toBeNull();
      expect(line(save(result, 11 * MIN))).toBeNull();
      expect(line(save(result, MIN), ago(MIN))).toBeNull();
      // A newer one is shown.
      expect(line(save(result, MIN), ago(5 * MIN))).toMatchObject({ says: result });
    });
  }

  // web#234: a picture was added to the item saved last (spec#44). Held to the rule of `saved`, and its sentence names
  // no kind: whatever `kind` comes with it, one the page knows or not, the line is the same.
  it("attached: shown at 9 minutes and at exactly 10, not after; not again once it was shown; whatever the kind", () => {
    expect(line(save("attached", 9 * MIN, { kind: "image", item_id: "it_x" }))).toEqual({ at: ago(9 * MIN), says: "attached" });
    expect(line(save("attached", DONE_FOR_MS))).toEqual({ at: ago(DONE_FOR_MS), says: "attached" });
    expect(line(save("attached", DONE_FOR_MS + 1))).toBeNull();
    expect(line(save("attached", 11 * MIN))).toBeNull();
    expect(line(save("attached", MIN), ago(MIN))).toBeNull();
    expect(line(save("attached", MIN), ago(5 * MIN))).toEqual({ at: ago(MIN), says: "attached" });
    for (const kind of ["link", "text", "image", "file", "video"]) expect(line(save("attached", MIN, { kind })), kind).toEqual({ at: ago(MIN), says: "attached" });
  });

  it("attached takes the place of the saved it follows, and a later save takes its place", () => {
    const first = save("saved", 3 * MIN, { item_id: "it_x" }), added = save("attached", 2 * MIN, { item_id: "it_x" }), next = save("saved", MIN, { item_id: "it_y" });
    // The same device: the core keeps only the latest. `saved` was shown, the page is still open, the picture arrives.
    expect(lastSaveLine([device("phone", added)], NOW, first.at, first.at)).toEqual({ at: added.at, says: "attached" });
    expect(lastSaveLine([device("phone", next)], NOW, added.at, added.at)).toMatchObject({ says: "saved", at: next.at });
    // The line on the page stays while the page does, as `saved` does.
    expect(lastSaveLine([device("phone", added)], NOW + 20 * MIN, added.at, added.at)).toEqual({ at: added.at, says: "attached" });
  });

  it("the line on the page stays while the page does, though it is recorded as shown and though 10 minutes pass", () => {
    const s = save("saved", 2 * MIN);
    expect(lastSaveLine([device("phone", s)], NOW, s.at, s.at)).toMatchObject({ says: "saved" });
    expect(lastSaveLine([device("phone", s)], NOW + 20 * MIN, s.at, s.at)).toMatchObject({ says: "saved" });
    expect(lastSaveLine([device("phone", s)], NOW, s.at, null)).toBeNull();
  });

  it("a clock of this browser that is behind the core's does not hide it", () => {
    expect(line(save("saved", -3 * MIN))).toMatchObject({ says: "saved" });
  });
});

describe("refused: within 24 hours, until “Got it”", () => {
  const WHY = { no_room: "no_room", too_large: "too_large", bad_address: "bad_address", file_gone: "upload", file_pending: "upload", wrong_type: "upload", invalid: "invalid", unsupported: "unsupported" } as const;
  for (const [reason, why] of Object.entries(WHY)) {
    it(`${reason} says ${why}`, () => {
      expect(line(save("refused", 23 * HOUR, { reason, kind: "file" }))).toEqual({ at: ago(23 * HOUR), says: "refused", kind: "file", why });
    });
  }

  it("shown at 11 minutes, at 23 hours and at exactly 24, not after", () => {
    for (const ms of [11 * MIN, 23 * HOUR, REFUSED_FOR_MS]) expect(line(save("refused", ms, { reason: "invalid" })), String(ms)).toMatchObject({ says: "refused" });
    expect(line(save("refused", REFUSED_FOR_MS + 1, { reason: "invalid" }))).toBeNull();
    expect(line(save("refused", 25 * HOUR, { reason: "invalid" }))).toBeNull();
  });

  it("after “Got it” the same `at` is not shown, with or without the page still open; a new `at` is", () => {
    const s = save("refused", HOUR, { reason: "too_large", kind: "image" });
    expect(lastSaveLine([device("phone", s)], NOW, s.at)).toBeNull();
    expect(lastSaveLine([device("phone", s)], NOW, s.at, s.at)).toBeNull();
    expect(lastSaveLine([device("phone", save("refused", MIN, { reason: "too_large", kind: "image" }))], NOW, s.at)).toMatchObject({ says: "refused", why: "too_large" });
  });

  it("`unsupported` does not fall to the sentence about an image that did not finish uploading, nor to “save it again”", () => {
    const got = line(save("refused", HOUR, { reason: "unsupported", kind: "file" }));
    expect(got).toMatchObject({ why: "unsupported" });
    for (const table of [zh, en] as Record<string, string>[]) {
      expect(table["today.last.why.unsupported"]).not.toBe(table["today.last.why.upload"]);
      expect(table["today.last.why.unsupported"]).not.toBe(table["today.last.why.invalid"]);
    }
  });
});

describe("a value this page does not know: the one sentence that claims nothing, held to the rule of refused", () => {
  const cases: [string, LastSave][] = [
    ["result", save("held", HOUR)],
    ["result near one it knows", save("Attached", MIN)],
    ["reason", save("refused", HOUR, { reason: "moon_phase" })],
    ["refused without a reason", save("refused", HOUR)],
    ["kind", save("saved", MIN, { kind: "video" })],
    ["kind of a refusal", save("refused", HOUR, { kind: "video", reason: "no_room" })],
    ["a reason named like something every object has", save("refused", HOUR, { reason: "toString" })],
  ];
  for (const [what, s] of cases) {
    it(what, () => {
      expect(line(s)).toEqual({ at: s.at, says: "unknown" });
      expect(line(s, s.at)).toBeNull();
    });
  }
  it("within 24 hours, not after", () => {
    expect(line(save("held", 23 * HOUR))).toMatchObject({ says: "unknown" });
    expect(line(save("held", 25 * HOUR))).toBeNull();
  });
});

// web#282 (KE v2 用户体验, c7676979305): while the assistants are in trouble the sentence that says "saved" is not put
// on the page, and counts as shown. What the page draws is in `e2e/web-282.spec.ts`.
describe("web#282: while the assistants are in trouble, `saved` is left unsaid and every other line is said", () => {
  const at = ago(2 * MIN);
  const others: LastSaveLine[] = [
    { at, says: "duplicate", kind: "link" },
    { at, says: "attached" },
    { at, says: "refused", kind: "image", why: "no_room" },
    { at, says: "refused", kind: "link", why: "bad_address" },
    { at, says: "unknown" },
  ];

  it("saved: unsaid in trouble, said without it, and it waits while no status has answered", () => {
    for (const kind of ["link", "text", "image", "file"] as const) {
      expect(sayLastSave({ at, says: "saved", kind }, true), kind).toBe("unsaid");
      expect(sayLastSave({ at, says: "saved", kind }, false), kind).toBe("say");
      expect(sayLastSave({ at, says: "saved", kind }, null), kind).toBe("wait");
    }
  });

  it("already saved, a picture added, every refusal and the sentence that claims nothing: said, in trouble or not, status or none", () => {
    for (const line of others) for (const trouble of [true, false, null]) expect(sayLastSave(line, trouble), `${line.says} ${trouble}`).toBe("say");
  });

  it("left unsaid, it was shown: it does not come once the trouble is over, and a later save is its own", () => {
    const s = save("saved", 2 * MIN);
    // The page recorded its `at` and has no line on it: nothing to say, whatever the assistants do afterwards.
    expect(lastSaveLine([device("phone", s)], NOW, s.at, null)).toBeNull();
    // A picture added to that item afterwards is news the list does not show: its sentence comes, in trouble too.
    const added = lastSaveLine([device("phone", save("attached", MIN))], NOW, s.at, null)!;
    expect(added).toEqual({ at: ago(MIN), says: "attached" });
    expect(sayLastSave(added, true)).toBe("say");
  });
});

describe("the words", () => {
  const KEYS = ["saved", "duplicate", "attached", "refused", "why.no_room", "why.too_large", "why.bad_address", "why.upload", "why.invalid", "why.unsupported", "unknown", "free_space", "got_it", "kind.link", "kind.text", "kind.image", "kind.file"];
  const of = (table: object) => KEYS.map((k) => (table as Record<string, string>)[`today.last.${k}`]);

  it("Chinese: as settled in web#224, `unsupported` as in its comment, `attached` as in web#234's", () => {
    expect(of(zh)).toEqual([
      "上次存入的{kind}已存好。",
      "上次那个{kind}之前已经存过，没有重复存。",
      "上次存的那一条，截屏也补进去了。",
      "上次的{kind}没存成：{why}",
      "空间满了，放不下。删掉一些带图片或文件的条目，再回到原来的地方存一次。",
      "这张图太大了。可以改成存链接，或者截小一点再存。",
      "这个链接的地址认不出来。回到原来的地方核对一下，再存一次。",
      "图片没传完。如果还需要，回到原来的画面再存一次。",
      "如果还需要，回到原来的地方再存一次。",
      "这种文件现在还收不了，再存一次也一样。如果它有链接，可以改存链接；或者截个屏再存。",
      "上次有一次存入，结果没拿到。看看下面有没有那一条，没有就再存一次。",
      "去清理空间",
      "知道了",
      "链接", "文字", "图片", "文件",
    ]);
  });

  it("English: as given in web#224's comment, `attached` as in web#234's", () => {
    expect(of(en)).toEqual([
      "The {kind} you last sent is saved.",
      "The {kind} you last sent was already here, so it wasn't saved twice.",
      "A screenshot was added to the item you last saved.",
      "The {kind} you last sent wasn't saved: {why}",
      "You're out of space. Delete some items with images or files, then go back and save it again.",
      "That image is too large. Save the link instead, or crop it smaller and save again.",
      "That link's address doesn't look right. Go back, check it, and save it again.",
      "The image didn't finish uploading. If you still need it, go back to that screen and save it again.",
      "If you still need it, go back and save it again.",
      "We can't take this kind of file yet, and trying again won't change that. If it has a link, save the link instead, or save a screenshot of it.",
      "Something was sent last time, but we didn't get the result. Check below for it. If it's not there, save it again.",
      "Free up space",
      "Got it",
      "link", "text", "image", "file",
    ]);
  });

  it("nothing in the line offers to try again, and the line calls no operation that saves", () => {
    for (const table of [zh, en] as Record<string, string>[]) {
      const keys = Object.keys(table).filter((k) => k.startsWith("today.last."));
      expect(keys.length).toBe(KEYS.length);
      for (const k of ["today.last.free_space", "today.last.got_it"]) expect(table[k], k).not.toMatch(/再试|重试|再存|retry|try again|save/i);
    }
    const part = read("src/components/LastSaveLine.tsx");
    expect(part).toContain("api.devices()");
    expect(part.match(/api\.\w+/g)).toEqual(["api.devices"]);
    expect(part.match(/<button/g)?.length).toBe(1);
  });
});
