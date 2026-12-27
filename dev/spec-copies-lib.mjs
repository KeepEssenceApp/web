// The files of this repository that are copies of a file of the spec repository, and the comparison that holds
// them to it, byte for byte (web#648; the same way as core's scripts/spec-copies-lib.mjs, core#252).
// dev/spec-copies.mjs is the command; tests/spec-copies.test.ts tries the comparison on made-up directories and
// holds this list to the one dev/sync-spec.mjs copies by.
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The list the comparison goes by. Which files are copies is said by dev/sync-spec.mjs (`npm run sync:spec`), which
// reads them from a checkout beside this one; a test holds the two lists to each other, so a file added there and
// not here is red in `npm test`.
// Each line: [the file in spec, the file here], both written from the root of their repository.
export const COPIES = [
  ["contract/openapi.yaml", "contract/openapi.yaml"],
  ["design/tokens.css", "design/tokens.css"],
  ["design/terms.md", "design/terms.md"],
  ["product/glossary.md", "design/glossary.md"],
];

/** The bytes of a file, or null when no file is there. */
function bytesOf(path) {
  try {
    return readFileSync(path);
  } catch (e) {
    if (e.code === "ENOENT" || e.code === "ENOTDIR" || e.code === "EISDIR") return null;
    throw e;
  }
}

/** Where two different runs of bytes first part, counted from 0; the shorter one's length when it starts the longer. */
function firstDifference(a, b) {
  const shorter = Math.min(a.length, b.length);
  for (let i = 0; i < shorter; i++) if (a[i] !== b[i]) return i;
  return shorter;
}

/**
 * One line for each copy that is not, byte for byte, the file of the spec checkout at `specDir`, and one for each
 * file that is not there, on either side. No line: every copy is the same. `hereDir` is the root of this repository.
 * @param {string} specDir
 * @param {string} hereDir
 * @param {string[][]} [pairs]
 * @returns {{ file: string, line: string }[]}
 */
export function differences(specDir, hereDir, pairs = COPIES) {
  const lines = [];
  for (const [inSpec, here] of pairs) {
    const theirs = bytesOf(join(specDir, inSpec));
    const ours = bytesOf(join(hereDir, here));
    if (theirs === null) lines.push({ file: here, line: `missing in spec: ${inSpec} (its copy here is ${here})` });
    if (ours === null) lines.push({ file: here, line: `missing here: ${here} (the copy of spec's ${inSpec})` });
    if (theirs !== null && ours !== null && !theirs.equals(ours)) {
      const at = firstDifference(ours, theirs);
      lines.push({
        file: here,
        line: `differs from spec: ${here} (spec's ${inSpec}; first different byte at ${at}, counted from 0; size here ${ours.length}, in spec ${theirs.length})`,
      });
    }
  }
  return lines;
}
