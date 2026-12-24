// Whether the stand-in of the core says, for a code that has no sentence of its own, what the core says (web#608):
// the `ERRORS` of dev/fake-core.mjs against the `DEFAULT_TEXTS` of a checkout of the core (its src/errors.ts), code
// by code and in both languages. The case "the sentence of a code alone" in e2e/real-core.spec.ts asks both for
// three of these sentences; the others are reached by no request both can be sent, and this is what holds them.
// The stand-in has a second, older table of such sentences, `KEY_ERRORS`, for what is under `/v1/keys`: it has some
// of the core's codes, and each of them is compared with the core's sentence of that code too (web#617). The two
// tables of the stand-in are not compared with each other, and neither stands for the other: a table that is not
// found or not read is a fault, whatever the other one says.
//
//   node dev/fake-core-sentences.mjs <a checkout of the core>
//
// web#617 has the night's step against a real core (web#543) run this, against the checkout that step builds its
// core from; whoever changes one of these tables runs it by hand first. That step is on another machine and its
// script is not in this repository: whether a night ran this, and what it read, is the line of it in that night's
// receipt (internal-qa#195), and a receipt without that line is a night that did not run it. It is in no workflow
// here: a merge here does not wait for the core, and the core's repository is not checked out by this one's CI.
// tests/fake-core-sentences.test.ts holds, with no core beside it, that this file still reads the stand-in's two
// tables as they are written, that the lines it names are the lines, and how it ends.
//
// It reads two files as text and nothing else: no browser, no network, no secret, nothing written, and neither
// repository has to be installed or built.
//
// Prints every difference, one a line, starting with the line of dev/fake-core.mjs to go to; a sentence of the
// older table says so where the first says `the stand-in`:
//
//   DIFFERS  dev/fake-core.mjs:<line>  <code>.<zh or en>: the core says "…" (src/errors.ts:<line>), the stand-in "…"
//   DIFFERS  dev/fake-core.mjs:<line>  <code>.<zh or en>: the core says "…" (src/errors.ts:<line>), the stand-in's `KEY_ERRORS` "…"
//
// Ends with 0 when the stand-in says what the core says, with 1 when they differ (a sentence; a code the core has
// and `ERRORS` has not; a code one of the stand-in's tables has and the core has not), with 2 when a table could
// not be read: a table that is not found is not a table that agrees, and neither is one with no code in it. Only 0
// is the two saying the same: a caller takes every other end as red.
import { readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** A string as it is written between double quotes in a source file, read as JSON reads it. */
const STRING = String.raw`"((?:[^"\\]|\\.)*)"`;
const unquote = (s) => JSON.parse(`"${s}"`);

/**
 * The lines of one table of a source file: from the line that opens it to the first line that is `};`.
 * @param {string} source the file's text
 * @param {RegExp} opens what the opening line looks like
 * @param {string} what the table's name, for the fault
 */
function block(source, opens, what) {
  const at = source.search(opens);
  if (at < 0) throw new Error(`${what} is not there`);
  const end = source.indexOf("\n};", at);
  if (end < 0) throw new Error(`${what} is not closed with a line that is \`};\``);
  return source.slice(at, end);
}

/** How each table opens, and what it is called in a fault. */
const CORE_OPENS = /^export const DEFAULT_TEXTS\b[^\n]*=\s*\{$/m;
const CORE_TABLE = "the core's `DEFAULT_TEXTS`";
const FAKE_OPENS = /^const ERRORS = \{$/m;
const FAKE_TABLE = "the stand-in's `ERRORS`";
const KEYS_OPENS = /^const KEY_ERRORS = \{$/m;
const KEYS_TABLE = "the stand-in's `KEY_ERRORS`";
/** The two files as a difference names them: each from the top of its own repository. */
const CORE_FILE = "src/errors.ts";
const FAKE_FILE = "dev/fake-core.mjs";

/**
 * Where a table is in its file, in lines counted from 1: the line it opens on, and the line each code is named on.
 * @param {string} source the file's text
 * @param {RegExp} opens
 * @param {string} what
 * @returns {{ opens: number, of: Map<string, number> }}
 */
function linesOf(source, opens, what) {
  const lines = block(source, opens, what);
  const first = source.slice(0, source.search(opens)).split("\n").length;
  const of = new Map();
  for (const m of lines.matchAll(/^  (\w+):/gm)) of.set(m[1], first + lines.slice(0, m.index).split("\n").length - 1);
  return { opens: first, of };
}
/** Where the core's table is in the text of its src/errors.ts. @param {string} source */
export const coreLines = (source) => linesOf(source, CORE_OPENS, CORE_TABLE);
/** Where the stand-in's table is in the text of dev/fake-core.mjs. @param {string} source */
export const fakeLines = (source) => linesOf(source, FAKE_OPENS, FAKE_TABLE);
/** Where the stand-in's older table for keys is in the text of dev/fake-core.mjs. @param {string} source */
export const keyLines = (source) => linesOf(source, KEYS_OPENS, KEYS_TABLE);

/**
 * The core's table, from the text of its src/errors.ts: `code: { zh: "…", en: "…" }`, on one line or on several.
 * @param {string} source
 * @returns {Map<string, { zh: string, en: string }>}
 */
export function coreSentences(source) {
  const lines = block(source, CORE_OPENS, CORE_TABLE);
  const table = new Map();
  for (const m of lines.matchAll(new RegExp(String.raw`^\s*(\w+):\s*\{\s*zh:\s*${STRING},\s*en:\s*${STRING},?\s*\}`, "gm"))) table.set(m[1], { zh: unquote(m[2]), en: unquote(m[3]) });
  // Every line that names a code has to have been read: a sentence written in a way this does not know is a fault,
  // not a code the core does not have.
  const named = [...lines.matchAll(/^  (\w+):/gm)].map((m) => m[1]);
  const unread = named.filter((code) => !table.has(code));
  if (unread.length) throw new Error(`the core's \`DEFAULT_TEXTS\`: could not read ${unread.join(", ")}`);
  if (!table.size) throw new Error("the core's `DEFAULT_TEXTS` has no code that could be read");
  return table;
}

/**
 * One table of the stand-in, from the text of dev/fake-core.mjs: `code: ["zh", "en"],`, one code a line.
 * @param {string} source
 * @param {RegExp} opens
 * @param {string} what
 * @returns {Map<string, { zh: string, en: string }>}
 */
function standInSentences(source, opens, what) {
  const lines = block(source, opens, what);
  const table = new Map();
  for (const m of lines.matchAll(new RegExp(String.raw`^  (\w+): \[${STRING}, ${STRING}\],$`, "gm"))) table.set(m[1], { zh: unquote(m[2]), en: unquote(m[3]) });
  const named = [...lines.matchAll(/^  (\w+):/gm)].map((m) => m[1]);
  const unread = named.filter((code) => !table.has(code));
  if (unread.length) throw new Error(`${what}: could not read ${unread.join(", ")}`);
  if (!table.size) throw new Error(`${what} has no code that could be read`);
  return table;
}

/**
 * The stand-in's table, from the text of dev/fake-core.mjs: `code: ["zh", "en"],`, one code a line.
 * @param {string} source
 * @returns {Map<string, { zh: string, en: string }>}
 */
export function fakeSentences(source) {
  return standInSentences(source, FAKE_OPENS, FAKE_TABLE);
}

/**
 * The stand-in's older table for what is under `/v1/keys` (`KEY_ERRORS`), written as `ERRORS` is.
 * @param {string} source
 * @returns {Map<string, { zh: string, en: string }>}
 */
export function keySentences(source) {
  return standInSentences(source, KEYS_OPENS, KEYS_TABLE);
}

/**
 * Where the two tables differ, one line a difference; none when they are the same.
 * With `where` (what `coreLines` and `fakeLines` read of the same two texts) each line starts with the line of
 * dev/fake-core.mjs to go to, and names the core's line: the line of the code in the stand-in's table, or, for a
 * code the stand-in has not, the line its table opens on.
 * @param {Map<string, { zh: string, en: string }>} core
 * @param {Map<string, { zh: string, en: string }>} fake
 * @param {{ core: { opens: number, of: Map<string, number> }, fake: { opens: number, of: Map<string, number> } }} [where]
 * @returns {string[]}
 */
export function differences(core, fake, where) {
  const out = [];
  const at = (code) => (where ? `${FAKE_FILE}:${where.fake.of.get(code) ?? where.fake.opens}  ` : "");
  const inCore = (code) => (where ? ` (${CORE_FILE}:${where.core.of.get(code)})` : "");
  for (const [code, says] of core) {
    const stand = fake.get(code);
    if (!stand) {
      out.push(`${at(code)}${code}: the core has it${inCore(code)}, the stand-in has not`);
      continue;
    }
    for (const lang of /** @type {const} */ (["zh", "en"])) {
      if (stand[lang] !== says[lang]) out.push(`${at(code)}${code}.${lang}: the core says ${JSON.stringify(says[lang])}${inCore(code)}, the stand-in ${JSON.stringify(stand[lang])}`);
    }
  }
  for (const code of fake.keys()) if (!core.has(code)) out.push(`${at(code)}${code}: the stand-in has it, the core has not`);
  return out;
}

/**
 * Where the stand-in's older table for keys differs from the core's, one line a difference. The table has some of
 * the core's codes and each is to say the core's sentence of that code; a code it has and the core has not is a
 * difference, as it is for `ERRORS`. A code of the core it has not is none: it is not the whole of the core's table.
 * With `where`, each line starts with the line of dev/fake-core.mjs the code is on in `KEY_ERRORS`.
 * @param {Map<string, { zh: string, en: string }>} core
 * @param {Map<string, { zh: string, en: string }>} keys
 * @param {{ core: { opens: number, of: Map<string, number> }, keys: { opens: number, of: Map<string, number> } }} [where]
 * @returns {string[]}
 */
export function keyDifferences(core, keys, where) {
  const out = [];
  const at = (code) => (where ? `${FAKE_FILE}:${where.keys.of.get(code)}  ` : "");
  const inCore = (code) => (where ? ` (${CORE_FILE}:${where.core.of.get(code)})` : "");
  for (const [code, stand] of keys) {
    const says = core.get(code);
    if (!says) {
      out.push(`${at(code)}${code}: the stand-in's \`KEY_ERRORS\` has it, the core has not`);
      continue;
    }
    for (const lang of /** @type {const} */ (["zh", "en"])) {
      if (stand[lang] !== says[lang]) out.push(`${at(code)}${code}.${lang}: the core says ${JSON.stringify(says[lang])}${inCore(code)}, the stand-in's \`KEY_ERRORS\` ${JSON.stringify(stand[lang])}`);
    }
  }
  return out;
}

const main = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (main) {
  const [checkout, ...more] = process.argv.slice(2);
  if (!checkout || more.length) {
    console.error("usage: node dev/fake-core-sentences.mjs <a checkout of the core>");
    process.exit(2);
  }
  const coreFile = join(resolve(checkout), CORE_FILE);
  const fakeFile = join(dirname(fileURLToPath(import.meta.url)), "fake-core.mjs");
  let core, fake, keys, where;
  try {
    const coreText = readFileSync(coreFile, "utf8");
    const fakeText = readFileSync(fakeFile, "utf8");
    core = coreSentences(coreText);
    fake = fakeSentences(fakeText);
    keys = keySentences(fakeText);
    where = { core: coreLines(coreText), fake: fakeLines(fakeText), keys: keyLines(fakeText) };
  } catch (e) {
    console.error(`FAIL: ${e.message}`);
    process.exit(2);
  }
  const found = [...differences(core, fake, where), ...keyDifferences(core, keys, where)];
  console.log(`the core: ${core.size} codes (${coreFile})`);
  console.log(`the stand-in: ${fake.size} codes (${fakeFile})`);
  console.log(`the stand-in's \`KEY_ERRORS\`: ${keys.size} codes, each against the core's sentence of that code`);
  for (const line of found) console.log(`DIFFERS  ${line}`);
  console.log(found.length ? `${found.length} differences` : "the same, every code in both languages");
  process.exit(found.length ? 1 : 0);
}
