#!/usr/bin/env node
// What the release would write as "closes" for the commits of a pull request (ticket 831).
//
// The notes of a version are written by semantic-release from the commit messages. For a commit that is in the
// notes (`fix:`, `feat:`, `perf:`, `revert:`), every ticket number its generator can read in the body is printed at
// the end of the commit's line after the word "closes", whether or not a word of closing stands before it:
// "the first head of the fix was red on two cases of web#717" put "closes web#717" into the notes of v1.75.22, and
// nobody had written "closes". Nothing looked before the merge. This does, in the checks of a pull request: the
// generator itself writes the notes of every commit of the branch, one by one, and a ticket that the notes say is
// closed may only be the one the branch is named after (`fix/second-press-other-mark-824`: 824). Anything else is
// red, with the commit and the line of its message.
//
// What the generator does not print is left alone: the body of a commit that is not in the notes (`test:`, `ci:`,
// `docs:`, `chore:`), and a ticket written so that it is not read as one ("ticket 717").
//
// The generator, not a copy of its rules: the packages are the ones `release.yml` runs (installed where `--with`
// says; tests/commit-refs.test.ts holds the two workflows to the same packages), and what it is given is its own
// entry of `.releaserc.json`.
//
//   node dev/commit-refs.mjs --with <dir> --ticket <n> --range <base>..<head>
//   node dev/commit-refs.mjs --with <dir> --branch <name> --range <base>..<head>
//   node dev/commit-refs.mjs --with <dir> --ticket <n> --message <file>      one message, from a file
//   node dev/commit-refs.mjs --with <dir> --drill                            the messages of the ticket
//
// Exit 0: nothing but the branch's ticket would be written as closed. 1: something else would. 2: it could not
// be read, or the generator does not read the messages of the ticket as it did.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const GENERATOR = "@semantic-release/release-notes-generator";

/** The ticket a branch is named after: the number it ends with. None: null. */
export const ticketOf = (branch) => branch?.match(/(?:^|[-/_])(\d+)$/)?.[1] ?? null;

/** The generator's entry in `.releaserc.json`: what the release gives it. */
export function generatorConfig(releaserc) {
  const entry = (releaserc.plugins ?? []).find((p) => (Array.isArray(p) ? p[0] : p) === GENERATOR);
  if (!entry) throw new Error(`.releaserc.json has no ${GENERATOR}`);
  return Array.isArray(entry) ? (entry[1] ?? {}) : {};
}

/** owner/name of a repository, from its address. */
export const repoOf = (url) => url?.match(/[/:]([^/:]+\/[^/]+?)(?:\.git)?$/)?.[1] ?? null;

/**
 * The tickets a version's notes say are closed: what stands after ", closes" on the lines of the commits.
 * Each is { written, repo, issue }: `written` as the notes have it (`web#717`), `repo` and `issue` from its link.
 */
export function closedIn(notes) {
  const out = [];
  for (const line of notes.split("\n")) {
    const at = line.indexOf(", closes ");
    if (!line.startsWith("* ") || at < 0) continue;
    for (const m of line.slice(at).matchAll(/\[([^\]]+)\]\(https?:\/\/[^/]+\/([^/]+\/[^/]+)\/issues\/([^)\s/]+)\)/g)) out.push({ written: m[1], repo: m[2], issue: m[3] });
  }
  return out;
}

/** Of the tickets the notes say are closed, the ones that are not the branch's ticket in this repository. */
export const strays = (closed, ticket, repo) => closed.filter((c) => !(ticket && c.issue === ticket && c.repo.toLowerCase() === repo.toLowerCase()));

/** The lines of the message (1 is the first) on which the ticket is written as the notes have it. */
export function linesOf(message, written) {
  const found = [];
  message.split("\n").forEach((line, at) => {
    // `#71` is not written where `#717` is, nor where `web#71` is.
    for (let i = line.indexOf(written); i >= 0; i = line.indexOf(written, i + 1)) {
      if (/[\w-]/.test(line[i + written.length] ?? "") || /[\w./-]/.test(line[i - 1] ?? "")) continue;
      found.push({ n: at + 1, line });
      break;
    }
  });
  return found;
}

/** What is said of one message: nothing when it is clean. */
export function report(name, message, closed, ticket, repo) {
  return strays(closed, ticket, repo).flatMap((c) => {
    const head = `${name}: the version's notes would say "closes ${c.written}"${ticket ? `, and the branch's ticket is #${ticket}` : ", and the branch is named after no ticket"}`;
    // The first line is the commit's own: a ticket there is printed in it, and not after "closes".
    const where = linesOf(message, c.written).filter((w) => w.n > 1);
    return where.length ? where.map((w) => `${head}\n    line ${w.n}: ${w.line}`) : [`${head}\n    (the line is not found as it is printed: look for ${c.written} in the message)`];
  });
}

/** How it is mended: said once, under what is red. */
export const MEND =
  'In the body of a commit that is in the notes (fix:, feat:, perf:, revert:) every ticket number is printed after "closes", with or without a word of closing before it. Move the reference into a commit that is not in the notes (test:, ci:, docs:, chore:) or into the pull request, or write it so that the generator does not read it: "ticket 717".';

/** The release's generator of notes, from the packages installed in `dir`: gives what one message closes. */
export async function releaseNotes(dir, repo, root = ROOT) {
  const at = join(resolve(dir), "node_modules", GENERATOR);
  if (!existsSync(at)) throw new Error(`${GENERATOR} is not installed in ${dir}`);
  const { generateNotes } = await import(pathToFileURL(join(at, "index.js")).href);
  const config = generatorConfig(JSON.parse(readFileSync(join(root, ".releaserc.json"), "utf8")));
  return async (message) => {
    const notes = await generateNotes(config, {
      cwd: resolve(dir),
      commits: [{ hash: "0000000000000000000000000000000000000000", message, committerDate: new Date() }],
      lastRelease: { gitTag: "v0.0.0" },
      nextRelease: { gitTag: "v0.0.1", version: "0.0.1" },
      options: { repositoryUrl: `https://github.com/${repo}` },
    });
    return closedIn(notes);
  };
}

const BODY_OF_58BAE27 = [
  "",
  "The first head of the fix was red in CI on two cases of web#717 (ci run 52541484965): each marks an item and at",
  'once presses another mark that is where the first one was (the other mark of the same item on a desk; "Seen" of',
  "the next item on a phone). A script does that within half a second, a person aiming at the new mark does not, and",
  "the page cannot tell the script from a double press. The two cases now wait 600 ms before the second press, as a",
  "hand would; what they assert is as it was.",
  "",
  "The half second is counted on the events' `timeStamp`, not on `performance.now()`, so it is the time between the",
  "presses themselves and a page whose clock is held still does not stretch it.",
  "",
  "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>",
];
/** The sentence of the ticket (its comment 8193603542, the third row): other tickets, and no word of closing. */
const MENTIONS = ["", "See #717 and web#816: as in web#717 the cases press at once, and core#52 is not touched."];
const ALL_THREE = [
  { what: "#717", line: 3 },
  { what: "web#717", line: 3 },
  { what: "core#52", line: 3 },
];
// The messages of the ticket, each with what is red in it. The first is commit 58bae27 of main, as it was written.
export const DRILL = [
  { name: "the message of 58bae27", ticket: "824", red: [{ what: "web#717", line: 3 }], message: ["fix: the half second is counted on the presses' own times, and two older cases wait it out (#824)", ...BODY_OF_58BAE27].join("\n") },
  { name: "a fix that closes only the branch's ticket", ticket: "824", red: [], message: ["fix: a mark pressed twice marks one item once (#824)", "", "The second press landed on the mark that had come to that place.", "", "Closes #824"].join("\n") },
  { name: "a fix that mentions other tickets with no word of closing", ticket: "824", red: ALL_THREE, message: ["fix: two older cases wait out the half second (#824)", ...MENTIONS].join("\n") },
  { name: "a fix that says only: See #717", ticket: "824", red: [{ what: "#717", line: 3 }], message: ["fix: two older cases wait out the half second (#824)", "", "See #717"].join("\n") },
  { name: "a fix that names another ticket without its number sign", ticket: "824", red: [], message: ["fix: two older cases wait out the half second (#824)", "", "As in ticket 717 the cases press at once; ticket 793 is where the keyboard was settled."].join("\n") },
  ...["test", "ci", "docs", "chore"].map((type) => ({ name: `a ${type}: commit that mentions other tickets`, ticket: "824", red: [], message: [`${type}: two older cases wait out the half second (#824)`, ...MENTIONS].join("\n") })),
];

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--drill") out.drill = true;
    else if (a.startsWith("--")) out[a.slice(2)] = argv[++i];
    else throw new Error(`what is ${a}?`);
  }
  return out;
}

async function main() {
  const o = args(process.argv.slice(2));
  if (!o.with) throw new Error("--with <dir>: where semantic-release and its preset are installed");
  const repo = o.repo ?? repoOf(execFileSync("git", ["remote", "get-url", "origin"], { cwd: ROOT, encoding: "utf8" }).trim());
  if (!repo) throw new Error("--repo <owner/name>: this repository");
  const closes = await releaseNotes(o.with, repo);

  if (o.drill) {
    let bad = 0;
    for (const d of DRILL) {
      const closed = await closes(d.message);
      const got = strays(closed, d.ticket, repo).map((c) => ({ what: c.written, line: linesOf(d.message, c.written).find((w) => w.n > 1)?.n }));
      const ok = JSON.stringify(got) === JSON.stringify(d.red);
      if (!ok) bad++;
      console.log(`${ok ? "as expected" : "NOT AS EXPECTED"}: ${d.name}: ${got.length ? "red" : "green"}${got.map((g) => `, ${g.what} on line ${g.line}`).join("")}`);
      for (const line of report(d.name, d.message, closed, d.ticket, repo)) console.log(`  ${line}`);
    }
    return bad ? 2 : 0;
  }

  const ticket = o.ticket ?? ticketOf(o.branch);
  const messages = [];
  if (o.message) messages.push({ name: o.message, message: readFileSync(o.message, "utf8") });
  if (o.range) {
    const out = execFileSync("git", ["log", "--reverse", "--format=%H%x00%B%x01", o.range], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    for (const part of out.split("\x01")) {
      const [hash, body] = part.replace(/^\n+/, "").split("\x00");
      if (hash && body !== undefined) messages.push({ name: `commit ${hash.slice(0, 8)}`, message: body.trimEnd() });
    }
  }
  if (messages.length === 0) throw new Error("nothing to read: --range or --message");

  const said = [];
  for (const m of messages) said.push(...report(m.name, m.message, await closes(m.message), ticket, repo));
  console.log(`${messages.length} message${messages.length === 1 ? "" : "s"} written into notes as the release writes them; the branch's ticket: ${ticket ? `#${ticket}` : "none"}.`);
  if (said.length === 0) {
    console.log("The notes would say of no other ticket that it is closed.");
    return 0;
  }
  for (const line of said) console.log(`::error::${line.split("\n")[0]}\n${line}`);
  console.log(`\n${MEND}`);
  return 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => process.exit(code),
    (err) => {
      console.error(`commit-refs: ${err.message}`);
      process.exit(2);
    },
  );
}
