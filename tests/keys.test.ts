// web#434: what "Settings › Devices" works out about fixed keys, and the notes given to an assistant, to the letter.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { KEY_NOTES, NOTE_ADDRESS } from "../src/i18n/key-note";
import { defaultKey, lastUseOf, nameTaken, noteKindOf, noteOf, workingKeys } from "../src/keys";
import type { Key } from "../src/types";

const key = (id: string, more: Partial<Key> = {}): Key => ({ id, name: id, kind: "writer", masked: "kw_FAKE…MPLE", source: "key", created_at: "2026-12-17T00:00:00Z", last_used_at: null, last_used_by: null, last_action: null, can_copy: true, assistant_id: null, expired: false, revoked_at: null, ...more });

describe("the notes for an assistant", () => {
  // The design's `instructions.md` (project `design/static-key-1217`, c013a8b), each block as it stands there. A
  // character changed, added or dropped in any of them changes its digest.
  const DIGESTS = {
    writer: { zh: "77faca5f2471d60cdf442cd68a552b548210a801bbef454d9bc94b9f86c97d27", en: "a181ba7d6314601d0623d2a1b0054d3afdf144720f7e0041f19c27aa02741d33" },
    analyzer: { zh: "caecca06b76398a6c4ec9c9fa6db788cc79d917339dbbf34f910244928f1c401", en: "0b0deda0621dada4084a92ae1af0ed68938ef7e0842772b22b422cafd5061c9d" },
    analyzer_no_delete: { zh: "d62d080a8717f58b309641043fa15992ff94a7f76513ecb753e833b0d3972b16", en: "a2db139f196cc6d8f7b6fc9b48e675f5ee7a9bfa2460db079828b3023b284354" },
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
    // Reading and working have no words without a count; an action added later has none yet.
    for (const action of ["read", "analyze", "something_new"]) expect(lastUseOf(key("a", { last_used_at: at, last_used_by: "Cursor", last_action: action }))).toEqual({ by: "Cursor", did: null, at });
    // A copy of the key is not a use: the core never gives it as the last action, and the page would not say it.
    expect(lastUseOf(key("a", { last_used_at: at, last_action: "copy" }))?.did).toBeNull();
    expect(lastUseOf(key("a", { last_used_at: at, last_used_by: "  ", last_action: null }))).toEqual({ by: null, did: null, at });
    for (const action of ["save", "edit", "delete", "mark", "clear_thread", "attach"]) expect(lastUseOf(key("a", { last_used_at: at, last_action: action }))?.did).toBe(action);
  });

  it("tells a name a working key already has, trimmed, and never an empty one or a revoked key's", () => {
    const keys = [key("a", { name: "只管收集的" }), key("b", { name: "撤掉的", revoked_at: "2026-12-17T01:00:00Z" })];
    expect(nameTaken(keys, " 只管收集的  ")).toBe(true);
    expect(nameTaken(keys, "只管收集")).toBe(false);
    expect(nameTaken(keys, "撤掉的")).toBe(false);
    expect(nameTaken(keys, "  ")).toBe(false);
  });
});
