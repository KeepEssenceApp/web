// web#608: dev/fake-core-sentences.mjs compares the stand-in's table of sentences (`ERRORS` in dev/fake-core.mjs)
// with the core's (`DEFAULT_TEXTS` in the core's src/errors.ts), and since web#617 the stand-in's older table for
// keys (`KEY_ERRORS`) with it too. That comparison needs a checkout of the core: the night's step against a real
// core runs it (web#617), on a machine and from a script that are not this repository's, and no workflow here does.
// What is held here needs no core: that the script still reads the stand-in's two tables as they are written today,
// that it reads a table written as the core writes its own, that it says every kind of difference and the line each
// is on, and how it ends when it is run as a command (0 the same, 1 a difference, 2 not compared). The core's text
// below is made up in the shape of the core's file; it is not a copy of it.
// Run by the `check` job of ci.yml (`npm test`).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { coreLines, coreSentences, differences, fakeLines, fakeSentences, keyDifferences, keyLines, keySentences } from "../dev/fake-core-sentences.mjs";
import { ROOT, read } from "./helpers";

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
    expect([...table.keys()]).toEqual(["bad_request", "unauthorized", "key_revoked", "forbidden", "not_found", "conflict", "gone", "too_large", "unsupported_type", "rate_limited", "not_invited", "last_manager", "claim_lost", "invalid_result", "idempotency_key_required", "server_error"]);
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

// web#617: the night's step against a real core runs the script as one command, reads how it ends, and keeps what it
// printed. So a difference says which line of dev/fake-core.mjs to go to, and only an end of 0 is the stand-in
// saying what the core says: a table that was not read, or that has no code in it, ends with 2 and prints no
// agreement. The stand-in's older table for keys (`KEY_ERRORS`) is read as well, and a sentence of it that is not
// the core's ends with 1 even when `ERRORS` says the core's.
describe("the script as a step runs it: the line of a difference, the older table for keys, and how it ends (web#617)", () => {
  /** An older table as the stand-in writes `KEY_ERRORS`: some of the codes of `CORE`, saying what it says. */
  const KEYS = `const KEY_PATH = /^\\/v1\\/keys(\\/|$)/;
const KEY_ERRORS = {
  not_found: ["没有这个东西。", "There is no such thing."],
  last_manager: ["最后一台管理档的设备不能降档，也不能撤销。", "The last device with the manage tier cannot be lowered or revoked."],
};
const KEY_SAYS = {
  no_name: ["要给钥匙起个名字。", "A name for the key is required."],
};
`;

  it("with the lines of the two files, a difference starts with the line of dev/fake-core.mjs and names the core's", () => {
    const fakeText = FAKE.replace('"There is no such thing."', '"No such thing."')
      .replace(/^  quoted: .*\n/m, "")
      .replace('["最后一台管理档的设备不能降档，也不能撤销。"', '["最后一台管理档的设备不能降档。"')
      .replace("};\nconst TIERS", '  server_error: ["核心出了问题。", "Something went wrong in the core."],\n};\nconst TIERS');
    const where = { core: coreLines(CORE), fake: fakeLines(fakeText) };
    // The stand-in's table opens on line 4 of its text, the core's on line 5 of its own.
    expect(where.fake.opens).toBe(4);
    expect(where.core.opens).toBe(5);
    expect(differences(coreSentences(CORE), fakeSentences(fakeText), where)).toEqual([
      'dev/fake-core.mjs:5  not_found.en: the core says "There is no such thing." (src/errors.ts:6), the stand-in "No such thing."',
      // A code the stand-in has not: the line its table opens on, which is where the code is to be written.
      "dev/fake-core.mjs:4  quoted: the core has it (src/errors.ts:8), the stand-in has not",
      // A sentence the core writes on several lines: the line that names the code.
      'dev/fake-core.mjs:6  last_manager.zh: the core says "最后一台管理档的设备不能降档，也不能撤销。" (src/errors.ts:9), the stand-in "最后一台管理档的设备不能降档。"',
      "dev/fake-core.mjs:7  server_error: the stand-in has it, the core has not",
    ]);
  });

  it("reads the older table as dev/fake-core.mjs writes it: six codes, both languages", () => {
    const table = keySentences(read("dev/fake-core.mjs"));
    // A code more or less is a change to this table and is to be looked at with the script: it cannot say that a
    // code is missing here, the table never had all of the core's.
    expect([...table.keys()]).toEqual(["bad_request", "unauthorized", "forbidden", "not_found", "conflict", "rate_limited"]);
    for (const [code, says] of table) {
      expect(says.zh, `${code} in Chinese`).toMatch(/[\u4e00-\u9fff]/);
      expect(says.en, `${code} in English`).toMatch(/^[A-Z][^\u4e00-\u9fff]+\.$/);
    }
  });

  it("the older table against the core's: each code it has says the core's sentence, and a code of the core it has not is no difference", () => {
    // `quoted` is the core's and not this table's: none.
    expect(keyDifferences(coreSentences(CORE), keySentences(KEYS))).toEqual([]);
    const broken = KEYS.replace('"没有这个东西。"', '"没有这个。"').replace("};\nconst KEY_SAYS", '  made_up: ["编的。", "Made up."],\n};\nconst KEY_SAYS');
    expect(keyDifferences(coreSentences(CORE), keySentences(broken))).toEqual([
      'not_found.zh: the core says "没有这个东西。", the stand-in\'s `KEY_ERRORS` "没有这个。"',
      "made_up: the stand-in's `KEY_ERRORS` has it, the core has not",
    ]);
    // With the lines: the table opens on line 2 of this text, so its first code is on line 3.
    expect(keyDifferences(coreSentences(CORE), keySentences(broken), { core: coreLines(CORE), keys: keyLines(broken) })).toEqual([
      'dev/fake-core.mjs:3  not_found.zh: the core says "没有这个东西。" (src/errors.ts:6), the stand-in\'s `KEY_ERRORS` "没有这个。"',
      "dev/fake-core.mjs:5  made_up: the stand-in's `KEY_ERRORS` has it, the core has not",
    ]);
    // It is read as `ERRORS` is: not there, not closed, a code on two lines and no code at all are faults.
    expect(() => keySentences(FAKE)).toThrow("the stand-in's `KEY_ERRORS` is not there");
    expect(() => keySentences("const KEY_ERRORS = {\n")).toThrow("is not closed");
    expect(() => keySentences(KEYS.replace('["没有这个东西。", "There is no such thing."],', '["没有这个东西。",\n    "There is no such thing."],'))).toThrow("the stand-in's `KEY_ERRORS`: could not read not_found");
    expect(() => keySentences("const KEY_ERRORS = {\n};\n")).toThrow("the stand-in's `KEY_ERRORS` has no code that could be read");
  });

  it("the lines it names in dev/fake-core.mjs are the lines of the table the code is in, each code on its own", () => {
    const text = read("dev/fake-core.mjs");
    const file = text.split("\n");
    for (const [opens, where, table] of [
      ["const ERRORS = {", fakeLines(text), fakeSentences(text)],
      ["const KEY_ERRORS = {", keyLines(text), keySentences(text)],
    ] as const) {
      expect(file[where.opens - 1]).toBe(opens);
      const closes = file.findIndex((line, i) => i >= where.opens && line === "};") + 1;
      expect([...where.of.keys()], opens).toEqual([...table.keys()]);
      for (const [code, line] of where.of) {
        expect(file[line - 1], `${opens} ${code}`).toMatch(new RegExp(`^  ${code}: \\["`));
        // Inside this table, not on the line of the other table that names the same code.
        expect(line, `${opens} ${code}`).toBeGreaterThan(where.opens);
        expect(line, `${opens} ${code}`).toBeLessThan(closes);
      }
    }
  });

  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ke-fake-core-sentences-"));
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const SCRIPT = path.join(ROOT, "dev/fake-core-sentences.mjs");
  /** A folder that has of a checkout of the core what the script reads: src/errors.ts with this text, or without it. */
  const checkout = (name: string, errorsTs: string | null) => {
    const dir = path.join(tmp, name);
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    if (errorsTs !== null) fs.writeFileSync(path.join(dir, "src/errors.ts"), errorsTs);
    return dir;
  };
  /** The command, as the step gives it: the script, which reads the fake-core.mjs beside it. */
  const run = (script: string, ...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  /** A copy of the script with a stand-in of this text beside it: nothing of this checkout is written to. */
  const scriptBeside = (name: string, fakeText: string) => {
    const dev = path.join(tmp, name, "dev");
    fs.mkdirSync(dev, { recursive: true });
    fs.copyFileSync(SCRIPT, path.join(dev, "fake-core-sentences.mjs"));
    fs.writeFileSync(path.join(dev, "fake-core.mjs"), fakeText);
    return path.join(dev, "fake-core-sentences.mjs");
  };
  const standIn = () => read("dev/fake-core.mjs");
  /** The lines of a core that says what the stand-in of this checkout says: its `ERRORS`, written as the core writes its table. */
  const sameAsTheStandIn = () => [...fakeSentences(standIn())].map(([code, says]) => `  ${code}: { zh: ${JSON.stringify(says.zh)}, en: ${JSON.stringify(says.en)} },`);
  const errorsTs = (lines: string[]) => `export const DEFAULT_TEXTS: Record<ErrorCode, Text> = {\n${lines.join("\n")}\n};\n`;
  /** What the command printed after the lines that count the codes of the three tables. */
  const after = (ran: ReturnType<typeof run>) => ran.stdout.trimEnd().split("\n").slice(3);
  /** The stand-in's text with one line of it, counted from 1, written anew. */
  const withLine = (line: number, text: (was: string) => string) => {
    const file = standIn().split("\n");
    file[line - 1] = text(file[line - 1]!);
    return file.join("\n");
  };

  it("ends with 0 and says so when the core says what the stand-in says: every code of both tables was compared", () => {
    const lines = sameAsTheStandIn();
    const dir = checkout("same", errorsTs(lines));
    const ran = run(SCRIPT, dir);
    expect(ran.stderr).toBe("");
    expect(ran.stdout.trimEnd().split("\n")).toEqual([
      `the core: ${lines.length} codes (${path.join(dir, "src/errors.ts")})`,
      `the stand-in: ${lines.length} codes (${path.join(ROOT, "dev/fake-core.mjs")})`,
      "the stand-in's `KEY_ERRORS`: 6 codes, each against the core's sentence of that code",
      "the same, every code in both languages",
    ]);
    expect(ran.status).toBe(0);
    // None compared is not all the same.
    expect(lines.length).toBeGreaterThan(0);
  });

  it("ends with 1 when one sentence differs, and prints that sentence as one line: where, what the core says, what the stand-in says", () => {
    const lines = sameAsTheStandIn();
    // `gone` is a code of `ERRORS` alone.
    const at = lines.findIndex((line) => line.startsWith("  gone: "));
    const stand = fakeSentences(standIn()).get("gone")!;
    lines[at] = `  gone: { zh: "它已经失效了。", en: ${JSON.stringify(stand.en)} },`;
    const ran = run(SCRIPT, checkout("one-sentence", errorsTs(lines)));
    expect(ran.status).toBe(1);
    // The core's table opens on line 1 of the made-up file, so its code number `at` (from 0) is on line `at + 2`.
    expect(after(ran)).toEqual([
      `DIFFERS  dev/fake-core.mjs:${fakeLines(standIn()).of.get("gone")}  gone.zh: the core says "它已经失效了。" (src/errors.ts:${at + 2}), the stand-in ${JSON.stringify(stand.zh)}`,
      "1 differences",
    ]);
    expect(ran.stdout).not.toContain("the same");
  });

  it("ends with 1 when the core says a sentence anew that both tables have: one line for each table, each with its own line", () => {
    const lines = sameAsTheStandIn();
    const at = lines.findIndex((line) => line.startsWith("  rate_limited: "));
    const stand = fakeSentences(standIn()).get("rate_limited")!;
    lines[at] = `  rate_limited: { zh: ${JSON.stringify(stand.zh)}, en: "Slow down." },`;
    const ran = run(SCRIPT, checkout("one-sentence-of-both", errorsTs(lines)));
    expect(ran.status).toBe(1);
    expect(after(ran)).toEqual([
      `DIFFERS  dev/fake-core.mjs:${fakeLines(standIn()).of.get("rate_limited")}  rate_limited.en: the core says "Slow down." (src/errors.ts:${at + 2}), the stand-in ${JSON.stringify(stand.en)}`,
      `DIFFERS  dev/fake-core.mjs:${keyLines(standIn()).of.get("rate_limited")}  rate_limited.en: the core says "Slow down." (src/errors.ts:${at + 2}), the stand-in's \`KEY_ERRORS\` ${JSON.stringify(stand.en)}`,
      "2 differences",
    ]);
  });

  it("ends with 1 when one of the two has a code the other has not", () => {
    const lines = sameAsTheStandIn();
    lines.splice(lines.findIndex((line) => line.startsWith("  gone: ")), 1);
    const ran = run(SCRIPT, checkout("a-code-less", errorsTs([...lines, '  made_up: { zh: "编的。", en: "Made up." },'])));
    expect(ran.status).toBe(1);
    expect(after(ran)).toEqual([
      `DIFFERS  dev/fake-core.mjs:${fakeLines(standIn()).opens}  made_up: the core has it (src/errors.ts:${lines.length + 2}), the stand-in has not`,
      `DIFFERS  dev/fake-core.mjs:${fakeLines(standIn()).of.get("gone")}  gone: the stand-in has it, the core has not`,
      "2 differences",
    ]);
  });

  it("ends with 1 when a sentence of the older table alone is not the core's, though `ERRORS` says the core's", () => {
    const core = checkout("the-older-table", errorsTs(sameAsTheStandIn()));
    const line = keyLines(standIn()).of.get("rate_limited")!;
    const stand = keySentences(standIn()).get("rate_limited")!;
    // The line is the older table's, and `ERRORS` has the same code on a line of its own that stays as it is.
    expect(line).not.toBe(fakeLines(standIn()).of.get("rate_limited"));
    const ran = run(scriptBeside("keys-one-sentence", withLine(line, () => `  rate_limited: ["请求太多。", ${JSON.stringify(stand.en)}],`)), core);
    expect(ran.status).toBe(1);
    expect(after(ran)).toEqual([
      `DIFFERS  dev/fake-core.mjs:${line}  rate_limited.zh: the core says ${JSON.stringify(stand.zh)} (src/errors.ts:${[...fakeSentences(standIn()).keys()].indexOf("rate_limited") + 2}), the stand-in's \`KEY_ERRORS\` "请求太多。"`,
      "1 differences",
    ]);
    expect(ran.stdout).not.toContain("the same");
    // A code the older table has and the core has not, said as it is for `ERRORS`.
    const more = run(scriptBeside("keys-a-code-more", withLine(line, (was) => `${was}\n  made_up: ["编的。", "Made up."],`)), core);
    expect(more.status).toBe(1);
    expect(after(more)).toEqual([`DIFFERS  dev/fake-core.mjs:${line + 1}  made_up: the stand-in's \`KEY_ERRORS\` has it, the core has not`, "1 differences"]);
    // The copy of the script with the stand-in as it is beside it says what the script of this checkout says.
    expect(run(scriptBeside("keys-as-they-are", standIn()), core).status).toBe(0);
  });

  it("ends with 2, and prints nothing that reads as an agreement, when it could not compare", () => {
    const notCompared = (ran: ReturnType<typeof run>, why: string) => {
      expect(ran.status, why).toBe(2);
      expect(ran.stdout, why).toBe("");
      expect(ran.stderr, why).toContain(why);
    };
    // No src/errors.ts where the checkout is said to be; the folder itself not there.
    notCompared(run(SCRIPT, checkout("no-file", null)), "FAIL: ENOENT");
    notCompared(run(SCRIPT, path.join(tmp, "not-there")), "FAIL: ENOENT");
    // The core's file without its table; with a table that has no code; with a sentence that is no plain string.
    notCompared(run(SCRIPT, checkout("no-table", "export const OTHER = {\n};\n")), "FAIL: the core's `DEFAULT_TEXTS` is not there");
    notCompared(run(SCRIPT, checkout("no-code", errorsTs([]))), "FAIL: the core's `DEFAULT_TEXTS` has no code that could be read");
    notCompared(run(SCRIPT, checkout("not-a-string", errorsTs(["  gone: { zh: GONE_ZH, en: GONE_EN },"]))), "FAIL: the core's `DEFAULT_TEXTS`: could not read gone");
    // No checkout named, or more than one thing named.
    const core = checkout("as-the-stand-in", errorsTs(sameAsTheStandIn()));
    notCompared(run(SCRIPT), "usage: node dev/fake-core-sentences.mjs <a checkout of the core>");
    notCompared(run(SCRIPT, core, core), "usage: node dev/fake-core-sentences.mjs <a checkout of the core>");
    // One of the stand-in's two tables not found, or not read, while the other says the core's: the other one alone
    // is not compared in its place.
    const keys = keyLines(standIn());
    const errors = fakeLines(standIn());
    notCompared(run(scriptBeside("keys-not-there", withLine(keys.opens, () => "const KEY_ERRORS_OLD = {")), core), "FAIL: the stand-in's `KEY_ERRORS` is not there");
    notCompared(run(scriptBeside("keys-two-lines", withLine(keys.of.get("conflict")!, (was) => was.replace('", "', '",\n    "'))), core), "FAIL: the stand-in's `KEY_ERRORS`: could not read conflict");
    notCompared(run(scriptBeside("errors-not-there", withLine(errors.opens, () => "const ERRORS_OLD = {")), core), "FAIL: the stand-in's `ERRORS` is not there");
    notCompared(run(scriptBeside("errors-two-lines", withLine(errors.of.get("conflict")!, (was) => was.replace('", "', '",\n    "'))), core), "FAIL: the stand-in's `ERRORS`: could not read conflict");
    notCompared(run(scriptBeside("no-stand-in", "const OTHER = {\n};\n"), core), "FAIL: the stand-in's `ERRORS` is not there");
  });

  it("a table of the stand-in with no code in it is a fault too: no code compared is not the two saying the same", () => {
    expect(() => fakeSentences("const ERRORS = {\n};\n")).toThrow("the stand-in's `ERRORS` has no code that could be read");
    const core = checkout("as-the-stand-in-again", errorsTs(sameAsTheStandIn()));
    const file = standIn().split("\n");
    const keys = keyLines(standIn());
    const closes = file.findIndex((line, i) => i >= keys.opens && line === "};") + 1;
    const emptied = [...file.slice(0, keys.opens), ...file.slice(closes - 1)].join("\n");
    const ran = run(scriptBeside("keys-no-code", emptied), core);
    expect(ran.status).toBe(2);
    expect(ran.stdout).toBe("");
    expect(ran.stderr).toContain("FAIL: the stand-in's `KEY_ERRORS` has no code that could be read");
  });
});
