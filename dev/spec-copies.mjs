// Holds the files here that are copies of spec files against a checkout of the spec repository, byte for byte
// (web#648). Which files: the list in dev/spec-copies-lib.mjs.
//
//   node dev/spec-copies.mjs <directory of a spec checkout> [<root of this repository>]
//
// Prints one line for each copy that differs from the file of that checkout, and one for each file that is not
// there (in spec, or here), then one line with the count. It ends with:
//   0 every copy is the same; 1 at least one is not; 2 there was nothing to compare with (no directory given, or
//   it is not there), which is never to be read as "a copy differs".
// Under GitHub Actions each line about a copy is an error annotation on the file, so the run's summary names it.
// Who runs it: .github/workflows/spec-copies.yml every night on main, against spec main (cto on core#252, taken
// over for web: only the nightly run is red; `ci` does not run it and no required check waits for it). By hand,
// against any checkout of spec:
//   git clone --depth 1 https://github.com/KeepEssenceApp/spec.git /tmp/spec && node dev/spec-copies.mjs /tmp/spec
// It reads files and writes none; it needs no network and no credential. The second argument is for the tests.
import { statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { COPIES, differences } from "./spec-copies-lib.mjs";

const USAGE = "usage: node dev/spec-copies.mjs <directory of a spec checkout> [<root of this repository>]";
const given = process.argv.slice(2);
const onCi = process.env.GITHUB_ACTIONS === "true";

/** There was nothing to compare with: said, and ended with 2. */
function nothingCompared(why) {
  if (onCi) console.log(`::error title=The copies of spec files were not compared::${why}`);
  else console.error(why);
  process.exit(2);
}

try {
  if (given.length < 1 || given.length > 2 || given.some((a) => a.startsWith("--"))) nothingCompared(USAGE);
  const specDir = given[0];
  if (!statSync(specDir, { throwIfNoEntry: false })?.isDirectory()) nothingCompared(`nothing was compared: ${specDir} is not a directory`);

  const root = given[1] ?? join(dirname(fileURLToPath(import.meta.url)), "..");
  const found = differences(specDir, root);
  for (const { file, line } of found) console.log(onCi ? `::error file=${file},title=A copy of a spec file is not spec's::${line}` : line);
  const files = new Set(found.map((f) => f.file)).size;
  console.log(`${COPIES.length} copies of spec files held against ${specDir}: ${files === 0 ? "all the same" : `${files} not the same`}`);
  process.exit(found.length === 0 ? 0 : 1);
} catch (e) {
  // What went wrong is not a difference either.
  nothingCompared(`nothing was compared: ${e instanceof Error ? e.message : String(e)}`);
}
