// Whether the stand-in of the core says, for a code that has no sentence of its own, what the core says (web#608):
// the `ERRORS` of dev/fake-core.mjs against the `DEFAULT_TEXTS` of a checkout of the core (its src/errors.ts), code
// by code and in both languages. The case "the sentence of a code alone" in e2e/real-core.spec.ts asks both for
// three of these sentences; the others are reached by no request both can be sent, and this is what holds them.
//
//   node dev/fake-core-sentences.mjs <a checkout of the core>
//
// Run by hand, by whoever changes one of the two tables. It is in no workflow: a merge here does not wait for the
// core, and the core's repository is not checked out by this one's CI. tests/fake-core-sentences.test.ts holds only
// that this file still reads the stand-in's table as it is written, with no core beside it.
//
// Prints every difference. Ends with 0 when the two tables are the same, with 1 when they differ (a sentence, or a
// code one has and the other has not), with 2 when a table could not be read: a table that is not found is not a
// table that agrees.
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

/**
 * The core's table, from the text of its src/errors.ts: `code: { zh: "…", en: "…" }`, on one line or on several.
 * @param {string} source
 * @returns {Map<string, { zh: string, en: string }>}
 */
export function coreSentences(source) {
  const lines = block(source, /^export const DEFAULT_TEXTS\b[^\n]*=\s*\{$/m, "the core's `DEFAULT_TEXTS`");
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
 * The stand-in's table, from the text of dev/fake-core.mjs: `code: ["zh", "en"],`, one code a line.
 * @param {string} source
 * @returns {Map<string, { zh: string, en: string }>}
 */
export function fakeSentences(source) {
  const lines = block(source, /^const ERRORS = \{$/m, "the stand-in's `ERRORS`");
  const table = new Map();
  for (const m of lines.matchAll(new RegExp(String.raw`^  (\w+): \[${STRING}, ${STRING}\],$`, "gm"))) table.set(m[1], { zh: unquote(m[2]), en: unquote(m[3]) });
  const named = [...lines.matchAll(/^  (\w+):/gm)].map((m) => m[1]);
  const unread = named.filter((code) => !table.has(code));
  if (unread.length) throw new Error(`the stand-in's \`ERRORS\`: could not read ${unread.join(", ")}`);
  if (!table.size) throw new Error("the stand-in's `ERRORS` has no code that could be read");
  return table;
}

/**
 * Where the two tables differ, one line a difference; none when they are the same.
 * @param {Map<string, { zh: string, en: string }>} core
 * @param {Map<string, { zh: string, en: string }>} fake
 * @returns {string[]}
 */
export function differences(core, fake) {
  const out = [];
  for (const [code, says] of core) {
    const stand = fake.get(code);
    if (!stand) {
      out.push(`${code}: the core has it, the stand-in has not`);
      continue;
    }
    for (const lang of /** @type {const} */ (["zh", "en"])) {
      if (stand[lang] !== says[lang]) out.push(`${code}.${lang}: the core says ${JSON.stringify(says[lang])}, the stand-in ${JSON.stringify(stand[lang])}`);
    }
  }
  for (const code of fake.keys()) if (!core.has(code)) out.push(`${code}: the stand-in has it, the core has not`);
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
  const coreFile = join(resolve(checkout), "src/errors.ts");
  const fakeFile = join(dirname(fileURLToPath(import.meta.url)), "fake-core.mjs");
  let core, fake;
  try {
    core = coreSentences(readFileSync(coreFile, "utf8"));
    fake = fakeSentences(readFileSync(fakeFile, "utf8"));
  } catch (e) {
    console.error(`FAIL: ${e.message}`);
    process.exit(2);
  }
  const found = differences(core, fake);
  console.log(`the core: ${core.size} codes (${coreFile})`);
  console.log(`the stand-in: ${fake.size} codes (${fakeFile})`);
  for (const line of found) console.log(`DIFFERS  ${line}`);
  console.log(found.length ? `${found.length} differences` : "the same, every code in both languages");
  process.exit(found.length ? 1 : 0);
}
