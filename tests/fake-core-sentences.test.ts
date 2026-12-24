// web#608: dev/fake-core-sentences.mjs compares the stand-in's table of sentences (`ERRORS` in dev/fake-core.mjs)
// with the core's (`DEFAULT_TEXTS` in the core's src/errors.ts). That comparison is run by hand, with a checkout of
// the core, and is in no workflow. What is held here needs no core: that the script still reads the stand-in's table
// as it is written today, that it reads a table written as the core writes its own, and that it says every kind of
// difference. The core's text below is made up in the shape of the core's file; it is not a copy of it.
// Run by the `check` job of ci.yml (`npm test`).
import { describe, expect, it } from "vitest";
import { coreSentences, differences, fakeSentences } from "../dev/fake-core-sentences.mjs";
import { read } from "./helpers";

const CORE = `export type ErrorCode =
  | "not_found"
  | "last_manager";

export const DEFAULT_TEXTS: Record<ErrorCode, Text> = {
  not_found: { zh: "没有这个东西。", en: "There is no such thing." },
  // A comment between two codes, as the core has them.
  quoted: { zh: "带「引号」和 \\"转义\\" 的一句。", en: "A sentence with an \\"escape\\" in it." },
  last_manager: {
    zh: "最后一台管理档的设备不能降档，也不能撤销。",
    en: "The last device with the manage tier cannot be lowered or revoked.",
  },
};

const STATUS: Record<ErrorCode, number> = {
  not_found: 404,
};
`;
const FAKE = `const OTHER = {
  not_a_code: ["不是这张表里的", "Not of this table"],
};
const ERRORS = {
  not_found: ["没有这个东西。", "There is no such thing."],
  quoted: ["带「引号」和 \\"转义\\" 的一句。", "A sentence with an \\"escape\\" in it."],
  last_manager: ["最后一台管理档的设备不能降档，也不能撤销。", "The last device with the manage tier cannot be lowered or revoked."],
};
const TIERS = ["save", "read", "manage"];
`;

describe("the stand-in's sentences against the core's (dev/fake-core-sentences.mjs)", () => {
  it("reads the stand-in's table as dev/fake-core.mjs writes it: every code, both languages", () => {
    const table = fakeSentences(read("dev/fake-core.mjs"));
    // The codes of the contract's `x-error-codes` that the core has a sentence for; a code more or less is a change
    // to this table and is to be looked at with the script.
    expect([...table.keys()]).toEqual(["bad_request", "unauthorized", "forbidden", "not_found", "conflict", "gone", "too_large", "unsupported_type", "rate_limited", "not_invited", "last_manager", "claim_lost", "invalid_result", "idempotency_key_required", "server_error"]);
    for (const [code, says] of table) {
      expect(says.zh, `${code} in Chinese`).toMatch(/[\u4e00-\u9fff]/);
      expect(says.en, `${code} in English`).toMatch(/^[A-Z][^\u4e00-\u9fff]+\.$/);
    }
  });

  it("reads a table written as the core writes its own: on one line, on several, with comments between", () => {
    const table = coreSentences(CORE);
    expect([...table.keys()]).toEqual(["not_found", "quoted", "last_manager"]);
    expect(table.get("last_manager")).toEqual({ zh: "最后一台管理档的设备不能降档，也不能撤销。", en: "The last device with the manage tier cannot be lowered or revoked." });
    // What is escaped in the source is read as the sentence that is said.
    expect(table.get("quoted")).toEqual({ zh: '带「引号」和 "转义" 的一句。', en: 'A sentence with an "escape" in it.' });
    // The table ends where it is closed: the table after it is not read into it.
    expect(table.has("STATUS")).toBe(false);
  });

  it("two tables that say the same have no difference", () => {
    expect(differences(coreSentences(CORE), fakeSentences(FAKE))).toEqual([]);
  });

  it("says a sentence that differs in one language, and a code only one of the two has", () => {
    const fake = fakeSentences(FAKE.replace('"There is no such thing."', '"No such thing."').replace(/^  quoted: .*\n/m, "").replace("};\nconst TIERS", '  server_error: ["核心出了问题。", "Something went wrong in the core."],\n};\nconst TIERS'));
    expect(differences(coreSentences(CORE), fake)).toEqual([
      'not_found.en: the core says "There is no such thing.", the stand-in "No such thing."',
      "quoted: the core has it, the stand-in has not",
      "server_error: the stand-in has it, the core has not",
    ]);
  });

  it("a table that is not there, or a code written in a way it does not read, is a fault and not an agreement", () => {
    expect(() => coreSentences("export const OTHER = {\n};\n")).toThrow("the core's `DEFAULT_TEXTS` is not there");
    expect(() => fakeSentences("const OTHER = {\n};\n")).toThrow("the stand-in's `ERRORS` is not there");
    expect(() => fakeSentences("const ERRORS = {\n")).toThrow("is not closed");
    // The stand-in's line written on two lines: the script does not read it, and says which code.
    expect(() => fakeSentences(FAKE.replace('  not_found: ["没有这个东西。", "There is no such thing."],', '  not_found: ["没有这个东西。",\n    "There is no such thing."],'))).toThrow("could not read not_found");
    // The core's sentence given as something that is no plain string.
    expect(() => coreSentences(CORE.replace('en: "There is no such thing." }', "en: NOT_THERE }"))).toThrow("could not read not_found");
    expect(() => coreSentences("export const DEFAULT_TEXTS: Record<ErrorCode, Text> = {\n};\n")).toThrow("has no code that could be read");
  });
});
