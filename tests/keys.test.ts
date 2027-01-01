// web#434: what "Settings › Devices" works out about fixed keys, and the notes given to an assistant, to the letter.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { KEY_NOTES, NOTE_ADDRESS } from "../src/i18n/key-note";
import { zh } from "../src/i18n/zh";
import { DEVICE_NAME_MAX, KEY_NAME_MAX, aroundWho, daysBack, defaultKey, drawnLines, lastUseOf, listedKeys, nameMaxOf, nameTaken, nameUnusable, noteKindOf, noteOf, revokeAskOf, standingOf, stillListed, workingKeys } from "../src/keys";
import type { Key } from "../src/types";

const key = (id: string, more: Partial<Key> = {}): Key => ({ id, name: id, kind: "writer", masked: "kw_FAKE…MPLE", source: "key", created_at: "2026-12-17T00:00:00Z", last_used_at: null, last_used_by: null, last_action: null, can_copy: true, assistant_id: null, expired: false, revoked_at: null, ...more });

describe("the notes for an assistant", () => {
  // The design's `instructions.md` (project `design/static-key-1217`, 64c1d8b), each block as it stands there. A
  // character changed, added or dropped in any of them changes its digest.
  const DIGESTS = {
    writer: { zh: "77faca5f2471d60cdf442cd68a552b548210a801bbef454d9bc94b9f86c97d27", en: "a181ba7d6314601d0623d2a1b0054d3afdf144720f7e0041f19c27aa02741d33" },
    analyzer: { zh: "bccf1ed1869eef523edbf2714910763de43cbca14d04ae7dc064a77cb0bdc1bd", en: "7b430e5b03bfc583bbe260149b3bf086f8bf4c508790461007db74e852a8a306" },
    analyzer_no_delete: { zh: "6a2bca50001400b95ef24cfa89e9e789f05d8ec6b01848f90a09e828e3c55a13", en: "59ed5c2d8a979e2720f8a911f3c8dc39a0c77ced84343d269db9477a2774b357" },
  } as const;
  const digest = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

  it("are the design's, to the character", () => {
    for (const kind of ["writer", "analyzer", "analyzer_no_delete"] as const) for (const lang of ["zh", "en"] as const) expect(digest(KEY_NOTES[kind][lang]), `${kind} ${lang}`).toBe(DIGESTS[kind][lang]);
  });

  it("hold no key, and say how the key is carried", () => {
    for (const notes of Object.values(KEY_NOTES)) for (const text of Object.values(notes)) {
      expect(text).not.toMatch(/k[awd]_[A-Za-z0-9]/);
      expect(text).toMatch(/Authorization: Bearer <(钥匙|key)>/);
      expect(text.split("\n")).toHaveLength(8);
      expect(text.split(NOTE_ADDRESS)).toHaveLength(2);
    }
  });

  it("differ, with and without deleting, in their second sentence only", () => {
    for (const lang of ["zh", "en"] as const) {
      const a = KEY_NOTES.analyzer[lang].split("\n"), b = KEY_NOTES.analyzer_no_delete[lang].split("\n");
      expect(a.map((line, i) => line === b[i])).toEqual([true, false, true, true, true, true, true, true]);
    }
    expect(KEY_NOTES.analyzer_no_delete.zh).toContain("删不了条目");
    expect(KEY_NOTES.analyzer_no_delete.en).toContain("It can't delete items");
  });

  it("go by the kind of the key and, for an analyzer key, by the deployment's switch", () => {
    expect(noteKindOf("writer", { analyzer_key_delete: true })).toBe("writer");
    expect(noteKindOf("writer", { analyzer_key_delete: false })).toBe("writer");
    expect(noteKindOf("analyzer", { analyzer_key_delete: true })).toBe("analyzer");
    expect(noteKindOf("analyzer", { analyzer_key_delete: false })).toBe("analyzer_no_delete");
  });

  it("carry this deployment's address: the one they were written with on keepessence.app, the page's own elsewhere", () => {
    expect(noteOf("writer", "zh", "https://keepessence.app")).toBe(KEY_NOTES.writer.zh);
    const own = noteOf("analyzer", "en", "https://read.example.org");
    expect(own).toContain("MCP address: https://read.example.org/mcp\n");
    expect(own).not.toContain("keepessence.app");
    expect(own.replace("https://read.example.org/mcp", NOTE_ADDRESS)).toBe(KEY_NOTES.analyzer.en);
  });
});

describe("the keys of the block", () => {
  it("offers the keys that open something: not a revoked one, not a device whose credential ran out", () => {
    const keys = [key("a"), key("b", { revoked_at: "2026-12-17T01:00:00Z" }), key("c", { expired: true }), key("d")];
    expect(workingKeys(keys).map((k) => k.id)).toEqual(["a", "d"]);
  });

  it("picks the key used last; with none used, the first listed; none with no key that works", () => {
    const used = (at: string) => ({ last_used_at: at });
    expect(defaultKey([key("a"), key("b", used("2026-12-16T00:00:00Z")), key("c", used("2026-12-17T00:00:00Z")), key("d", used("2026-12-15T00:00:00Z"))])?.id).toBe("c");
    expect(defaultKey([key("a"), key("b")])?.id).toBe("a");
    expect(defaultKey([key("gone", { ...used("2026-12-18T00:00:00Z"), revoked_at: "2026-12-18T01:00:00Z" }), key("b", used("2026-12-01T00:00:00Z"))])?.id).toBe("b");
    expect(defaultKey([key("gone", { revoked_at: "2026-12-18T01:00:00Z" })])).toBeNull();
    expect(defaultKey([])).toBeNull();
  });

  it("says who came last, what they did and when; leaves out what the core does not say or the page has no words for", () => {
    const at = "2026-12-17T06:02:00Z";
    expect(lastUseOf(key("a"))).toBeNull();
    expect(lastUseOf(key("a", { last_used_at: at, last_used_by: "Claude Code", last_action: "edit" }))).toEqual({ by: "Claude Code", did: "edit", at });
    // An action added later has no words yet.
    for (const action of ["copy", "something_new"]) expect(lastUseOf(key("a", { last_used_at: at, last_used_by: "Cursor", last_action: action }))).toEqual({ by: "Cursor", did: null, at });
    // A copy of the key is not a use: the core never gives it as the last action, and the page would not say it.
    expect(lastUseOf(key("a", { last_used_at: at, last_action: "copy" }))?.did).toBeNull();
    expect(lastUseOf(key("a", { last_used_at: at, last_used_by: "  ", last_action: null }))).toEqual({ by: null, did: null, at });
    for (const action of ["read", "analyze", "save", "edit", "delete", "mark", "clear_thread", "attach"]) expect(lastUseOf(key("a", { last_used_at: at, last_action: action }))?.did).toBe(action);
  });

  it("tells a name a working key already has, trimmed, and never an empty one or a revoked key's", () => {
    const keys = [key("a", { name: "只管收集的" }), key("b", { name: "撤掉的", revoked_at: "2026-12-17T01:00:00Z" })];
    expect(nameTaken(keys, " 只管收集的  ")).toBe(true);
    expect(nameTaken(keys, "只管收集")).toBe(false);
    expect(nameTaken(keys, "撤掉的")).toBe(false);
    expect(nameTaken(keys, "  ")).toBe(false);
  });

  it("holds back a name the core refuses for a character in it: a control character or half a surrogate pair, once the blanks at the ends are off (web#572)", () => {
    for (const bad of ["ab\tcd", "ab\ncd", "ab\u0000cd", "ab\u007fcd", "ab\u0085cd", "ab\u001bcd", "ab\ud83dcd", "\udc00", " a\tb "]) expect(nameUnusable(bad), JSON.stringify(bad)).toBe(true);
    // At the ends a tab or a newline is a blank and goes with them; what the core does not refuse is not held back
    // here: format characters (the zero width space, a direction mark), a whole emoji, any letters.
    for (const fine of ["书房的电脑", "\tab\n", " ab ", "a\u200bb", "a\u200fb", "a\u2028b", "😀 phone", "👨‍👩‍👧", "é", ""]) expect(nameUnusable(fine), JSON.stringify(fine)).toBe(false);
  });
});

describe("the list of keys", () => {
  it("has those that work or ran out first, as the core gives them, and the revoked ones last", () => {
    const keys = [key("a", { revoked_at: "2026-12-18T00:00:00Z" }), key("b"), key("c", { expired: true }), key("d", { revoked_at: "2026-12-19T00:00:00Z" }), key("e")];
    expect(listedKeys(keys).map((k) => k.id)).toEqual(["b", "c", "e", "a", "d"]);
  });

  it("says how a key stands: revoked before run out, else it works", () => {
    expect(standingOf(key("a"))).toBe("works");
    expect(standingOf(key("a", { expired: true }))).toBe("expired");
    expect(standingOf(key("a", { expired: true, revoked_at: "2026-12-18T00:00:00Z" }))).toBe("revoked");
  });

  it("lets a key made here have a name of 40 characters, a device connected earlier one of 60", () => {
    expect([KEY_NAME_MAX, DEVICE_NAME_MAX]).toEqual([40, 60]);
    expect(nameMaxOf(key("a"))).toBe(40);
    expect(nameMaxOf(key("a", { source: "extension" }))).toBe(60);
    expect(nameMaxOf(key("a", { source: "shortcut" }))).toBe(60);
  });

  it("asks, before revoking, by who used the key last, that it was used, or that it never was", () => {
    expect(revokeAskOf(key("a"))).toEqual({ is: "never" });
    expect(revokeAskOf(key("a", { last_used_by: "Hermes" }))).toEqual({ is: "never" });
    expect(revokeAskOf(key("a", { last_used_at: "2026-12-19T03:00:00Z" }))).toEqual({ is: "used" });
    expect(revokeAskOf(key("a", { last_used_at: "2026-12-19T03:00:00Z", last_used_by: "  " }))).toEqual({ is: "used" });
    expect(revokeAskOf(key("a", { last_used_at: "2026-12-19T03:00:00Z", last_used_by: " Hermes " }))).toEqual({ is: "used_by", who: "Hermes", at: "2026-12-19T03:00:00Z" });
  });

  it("draws only the lines of a record it has words for", () => {
    const lines = ["read", "analyze", "save", "mark", "edit", "clear_thread", "attach", "delete", "copy", "blocked", "tried_after_revoke", "later_action"].map((action) => ({ action }));
    expect(drawnLines(lines).map((l) => l.action)).toEqual(["read", "analyze", "save", "mark", "edit", "clear_thread", "attach", "delete", "copy", "blocked", "tried_after_revoke"]);
  });

  it("puts who came where a sentence has a place for it, and says the sentence without that place when no one is named", () => {
    expect(aroundWho("{who} was blocked 3 times", "Claude Code")).toEqual({ before: "", who: "Claude Code", after: " was blocked 3 times" });
    expect(aroundWho("After it was revoked, {who} tried 2 more times", "Cursor")).toEqual({ before: "After it was revoked, ", who: "Cursor", after: " tried 2 more times" });
    expect(aroundWho("撤掉之后，{who} 还来连过 2 次", "Cursor")).toEqual({ before: "撤掉之后，", who: "Cursor", after: " 还来连过 2 次" });
    // No one to name: the place and the space after it go; a sentence that then begins with what was done has a capital.
    expect(aroundWho("{who} was blocked 3 times", null)).toEqual({ before: "", who: null, after: "Was blocked 3 times" });
    expect(aroundWho("{who} 被挡住 3 次", undefined)).toEqual({ before: "", who: null, after: "被挡住 3 次" });
    expect(aroundWho("After it was revoked, {who} tried 2 more times", null)).toEqual({ before: "After it was revoked, ", who: null, after: "tried 2 more times" });
    expect(aroundWho("撤掉之后，{who} 还来连过 2 次", "")).toEqual({ before: "撤掉之后，", who: null, after: "还来连过 2 次" });
    expect(aroundWho("nothing to name here", "x")).toEqual({ before: "", who: null, after: "nothing to name here" });
  });

  it("has the two sentences of ticket 919 to the letter, in both languages, up to the part every merged line ends with", () => {
    const dict = { zh, en };
    const whole = (lang: "zh" | "en", key: "keys.log.blocked" | "keys.log.tried_after_revoke") => `${dict[lang][key]} · ${dict[lang]["keys.log.last"]}`;
    expect(whole("zh", "keys.log.blocked")).toBe("{who} 被挡住 {n} 次 · 最后一次 {time}");
    expect(whole("zh", "keys.log.tried_after_revoke")).toBe("撤掉之后，{who} 还来连过 {n} 次 · 最后一次 {time}");
    expect(whole("en", "keys.log.blocked").replace("time{s:n}", "times")).toBe("{who} was blocked {n} times · last at {time}");
    expect(whole("en", "keys.log.tried_after_revoke").replace("time{s:n}", "times")).toBe("After it was revoked, {who} tried {n} more times · last at {time}");
    // With no one to name, as settled on the pull request: English has a subject, Chinese only drops the name.
    expect(en["keys.log.tried_after_revoke_unnamed"]).toBe("After it was revoked, it was tried {n} more time{s:n}");
    expect(zh["keys.log.tried_after_revoke_unnamed"]).toBe(zh["keys.log.tried_after_revoke"].replace("{who} ", ""));
    // The sentence itself, whole (ticket 962): the line above is right for any two sentences that differ by the name.
    expect(zh["keys.log.tried_after_revoke_unnamed"]).toBe("撤掉之后，还来连过 {n} 次");
  });

  it("counts the days back from today, over a month's and a year's end", () => {
    expect(daysBack("2026-12-20", "2026-12-20")).toBe(0);
    expect(daysBack("2026-12-19", "2026-12-20")).toBe(1);
    expect(daysBack("2026-11-30", "2026-12-01")).toBe(1);
    expect(daysBack("2026-12-31", "2027-01-02")).toBe(2);
  });
});

describe("a key after a request to revoke it that got no answer", () => {
  it("was not revoked only when the list has it and has it as not revoked", () => {
    const list = [{ id: "a", revoked_at: null }, { id: "b", revoked_at: "2026-12-16T04:00:00.000Z" }];
    expect(stillListed(list, "a")).toBe(true);
    expect(stillListed(list, "b")).toBe(false);
    expect(stillListed(list, "c")).toBe(false);
    expect(stillListed([], "a")).toBe(false);
  });
});
