// Which browser-case files name the clipboard, and whether a run takes them (web#197).
//
// A case that copies or pastes may reach the clipboard of the machine it runs on. On a Mac that can be the
// clipboard of the person at its desk, so playwright.config.ts leaves these files out there unless it is asked
// to take them. Nothing is listed anywhere: the files are worked out each time the configuration is loaded, by
// one rule - the file's text has the word "clipboard", in any case. The rule is wide on purpose: a file that
// only speaks of the clipboard, or puts a stand-in in its place, is left out with the ones that really touch it.

import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

/** The rule. */
export const namesClipboard = (text: string) => /clipboard/i.test(text);

/** What Playwright takes for a case file (its default `testMatch`). */
const CASE_FILE = /\.(?:spec|test)\.[cm]?[jt]sx?$/;

/** Every case file under `dir`, as its path from `dir` with `/` between the parts, in order. */
export function caseFiles(dir: string): string[] {
  const found: string[] = [];
  const look = (under: string) => {
    for (const entry of readdirSync(join(dir, under), { withFileTypes: true })) {
      const path = under ? `${under}/${entry.name}` : entry.name;
      if (entry.isDirectory()) look(path);
      else if (CASE_FILE.test(entry.name)) found.push(path);
    }
  };
  look("");
  return found.sort();
}

/** The case files under `dir` whose text names the clipboard. */
export const clipboardFiles = (dir: string) => caseFiles(dir).filter((file) => namesClipboard(readFileSync(join(dir, file), "utf8")));

/**
 * Does a run take the files that name the clipboard? `KE_E2E_CLIPBOARD=1` takes them anywhere and `=0` nowhere.
 * With anything else, or nothing, it goes by the machine: not on a Mac, and everywhere else yes.
 */
export function takesClipboardFiles(platform: string, value: string | undefined) {
  if (value === "1") return true;
  if (value === "0") return false;
  return platform !== "darwin";
}

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export type ClipboardGuard = {
  /** Every case file under the folder. */
  all: string[];
  /** Those that name the clipboard. */
  named: string[];
  /** Whether this run takes them. */
  taken: boolean;
  /** For `testIgnore`: one pattern for each file that is left out, on the end of its whole path. */
  ignore: RegExp[];
  /** One line that says what this run takes, what it leaves out and why. */
  line: string;
};

/** What a run in `dir` takes, on `platform`, with `value` for `KE_E2E_CLIPBOARD`. */
export function clipboardGuard(dir: string, platform: string, value: string | undefined): ClipboardGuard {
  const all = caseFiles(dir);
  const named = clipboardFiles(dir);
  const taken = takesClipboardFiles(platform, value);
  const folder = basename(dir);
  const ignore = taken ? [] : named.map((file) => new RegExp(`[\\\\/]${literal(folder)}[\\\\/]${file.split("/").map(literal).join("[\\\\/]")}$`));
  const count = `${named.length} ${named.length === 1 ? "names" : "name"} the clipboard`;
  let line: string;
  if (!named.length) line = `${folder}: ${all.length} case files, none names the clipboard`;
  else if (taken) line = `${folder}: all ${all.length} case files are taken, the ${count} too (${value === "1" ? "KE_E2E_CLIPBOARD=1" : "this is not a Mac"})`;
  else {
    const why = value === "0" ? "KE_E2E_CLIPBOARD=0" : "this is a Mac, where the clipboard may be a person's; KE_E2E_CLIPBOARD=1 takes them";
    line = `${folder}: ${all.length - named.length} of ${all.length} case files are taken; ${count} and ${named.length === 1 ? "is" : "are"} left out (${why}): ${named.join(", ")}`;
  }
  return { all, named, taken, ignore, line };
}
