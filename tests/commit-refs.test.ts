// Ticket 831: dev/commit-refs.mjs, which has the release's own generator write the notes of each commit of a pull
// request and is red when the notes would say of a ticket other than the branch's that it is closed. What is held
// here is what it does with the notes the generator gives, and the words of the two workflows that make it the same
// generator. The generator itself is not among this repository's packages (the release fetches it when it runs):
// the step of ci.yml has it write the messages of the ticket before it reads the pull request (`--drill`).
import { describe, expect, it } from "vitest";
import { DRILL, MEND, closedIn, generatorConfig, linesOf, repoOf, report, strays, ticketOf } from "../dev/commit-refs.mjs";
import { read } from "./helpers";

const REPO = "KeepEssenceApp/web";
const issue = (repo: string, n: string) => `https://github.com/${repo}/issues/${n}`;
// As the generator wrote them for these messages (14.1.1, the preset 8, read on 2026-12-30).
const NOTES_58 = `## 0.0.1 (2026-12-29)\n\n### Bug Fixes\n\n* the half second is counted on the presses' own times, and two older cases wait it out ([#824](${issue(REPO, "824")})) ([0000000](https://github.com/${REPO}/commit/0000000000000000000000000000000000000000)), closes [web#717](${issue(REPO, "717")})\n`;
const NOTES_THREE = `### Bug Fixes\n\n* two older cases wait out the half second ([#824](${issue(REPO, "824")})) ([0000000](https://github.com/${REPO}/commit/0)), closes [#717](${issue(REPO, "717")}) [web#717](${issue(REPO, "717")}) [core#52](${issue("KeepEssenceApp/core", "52")})\n`;
const NOTES_OWN = `### Bug Fixes\n\n* a mark pressed twice marks one item once ([#824](${issue(REPO, "824")})) ([0000000](https://github.com/${REPO}/commit/0)), closes [#824](${issue(REPO, "824")})\n`;

describe("dev/commit-refs.mjs", () => {
  it("takes the branch's ticket from the number the branch ends with", () => {
    expect(ticketOf("fix/second-press-other-mark-824")).toBe("824");
    expect(ticketOf("ci/commit-refs-831")).toBe("831");
    expect(ticketOf("fix/web-824")).toBe("824");
    expect(ticketOf("827")).toBe("827");
    expect(ticketOf("fix/824-second-press")).toBe(null);
    expect(ticketOf("fix/v2")).toBe(null);
    expect(ticketOf("main")).toBe(null);
    expect(ticketOf(undefined)).toBe(null);
  });

  it("reads in the notes what stands after closes, and not the ticket in the commit's own line", () => {
    expect(closedIn(NOTES_58)).toEqual([{ written: "web#717", repo: REPO, issue: "717" }]);
    expect(closedIn(NOTES_THREE).map((c: { written: string }) => c.written)).toEqual(["#717", "web#717", "core#52"]);
    expect(closedIn(NOTES_OWN)).toEqual([{ written: "#824", repo: REPO, issue: "824" }]);
    // A line with no closes, and notes with no line (a commit that is not in the notes).
    expect(closedIn(NOTES_OWN.replace(/, closes .*/, ""))).toEqual([]);
    expect(closedIn("## 0.0.1 (2026-12-29)\n\n")).toEqual([]);
  });

  it("lets the branch's own ticket in this repository be closed, and nothing else", () => {
    expect(strays(closedIn(NOTES_OWN), "824", REPO)).toEqual([]);
    expect(strays(closedIn(NOTES_58), "824", REPO)).toHaveLength(1);
    expect(strays(closedIn(NOTES_THREE), "717", REPO).map((c: { written: string }) => c.written)).toEqual(["core#52"]);
    // The same number in another repository is another ticket; a branch named after no ticket closes none.
    expect(strays([{ written: "core#824", repo: "KeepEssenceApp/core", issue: "824" }], "824", REPO)).toHaveLength(1);
    expect(strays(closedIn(NOTES_OWN), null, REPO)).toHaveLength(1);
    expect(strays([{ written: "#82", repo: REPO, issue: "82" }], "824", REPO)).toHaveLength(1);
  });

  it("names the commit, what the notes would say, and the line of the message", () => {
    const d = DRILL[0];
    expect(report("commit 58bae27d", d.message, closedIn(NOTES_58), "824", REPO)).toEqual([
      'commit 58bae27d: the version\'s notes would say "closes web#717", and the branch\'s ticket is #824\n    line 3: The first head of the fix was red in CI on two cases of web#717 (ci run 52541484965): each marks an item and at',
    ]);
    expect(report("commit 0", "fix: a (#71)\n\nas in #7170 and #71", [{ written: "#71", repo: REPO, issue: "71" }], null, REPO)).toEqual([
      'commit 0: the version\'s notes would say "closes #71", and the branch is named after no ticket\n    line 3: as in #7170 and #71',
    ]);
    expect(linesOf("a #717\nb #71\nc web#71", "#71").map((l: { n: number }) => l.n)).toEqual([2]);
    expect(linesOf("a #717\nb #71\nc web#71", "web#71").map((l: { n: number }) => l.n)).toEqual([3]);
    expect(report("commit 1", "fix: a", [{ written: "#9", repo: REPO, issue: "9" }], "8", REPO)[0]).toContain("look for #9 in the message");
    expect(report("commit 2", d.message, closedIn(NOTES_OWN), "824", REPO)).toEqual([]);
    // How it is mended is said: another kind of commit, or a way of writing that is not read.
    expect(MEND).toContain("test:, ci:, docs:, chore:");
    expect(MEND).toContain('"ticket 717"');
  });

  it("has the messages of the ticket: 58bae27 red on its third line, a fix with plain mentions red, the others green", () => {
    const red = Object.fromEntries(DRILL.map((d: { name: string; red: { what: string }[] }) => [d.name, d.red.map((r) => r.what)]));
    expect(red).toEqual({
      "the message of 58bae27": ["web#717"],
      "a fix that closes only the branch's ticket": [],
      "a fix that mentions other tickets with no word of closing": ["#717", "web#717", "core#52"],
      "a fix that says only: See #717": ["#717"],
      "a fix that names another ticket without its number sign": [],
      "a test: commit that mentions other tickets": [],
      "a ci: commit that mentions other tickets": [],
      "a docs: commit that mentions other tickets": [],
      "a chore: commit that mentions other tickets": [],
    });
    expect(DRILL[0].message.split("\n")[2]).toBe("The first head of the fix was red in CI on two cases of web#717 (ci run 52541484965): each marks an item and at");
    // The sentence of the ticket's comment, word for word, in the fix and in the four kinds that are not in the notes.
    for (const d of [DRILL[2], ...DRILL.slice(5)]) expect(d.message.split("\n")[2]).toBe("See #717 and web#816: as in web#717 the cases press at once, and core#52 is not touched.");
  });

  it("reads the generator's entry of .releaserc.json, as the release does, and this repository's name from an address", () => {
    expect(generatorConfig(JSON.parse(read(".releaserc.json")))).toEqual({ preset: "conventionalcommits" });
    expect(generatorConfig({ plugins: ["@semantic-release/release-notes-generator"] })).toEqual({});
    expect(() => generatorConfig({ plugins: ["@semantic-release/github"] })).toThrow(/has no @semantic-release\/release-notes-generator/);
    expect(repoOf("https://github.com/KeepEssenceApp/web.git")).toBe(REPO);
    expect(repoOf("git@github.com:KeepEssenceApp/web.git")).toBe(REPO);
    expect(repoOf("https://github.com/KeepEssenceApp/web")).toBe(REPO);
  });
});

describe("ci.yml and release.yml: the same generator", () => {
  const ci = read(".github/workflows/ci.yml");
  const release = read(".github/workflows/release.yml");
  const packages = (line: string | undefined) => [...(line ?? "").matchAll(/(?:^|\s)((?:semantic-release|conventional-changelog-[a-z]+)@[^\s]+)/g)].map((m) => m[1]).sort();

  it("installs for the check the packages the release runs, at the same versions", () => {
    const released = packages(release.match(/^ +run: npx --yes (.*) semantic-release$/m)?.[1].replaceAll("-p ", ""));
    expect(released).toEqual(["conventional-changelog-conventionalcommits@8", "semantic-release@24"]);
    expect(packages(ci.match(/^ +npm install .*--prefix "\$RUNNER_TEMP\/release-tools" (.*)$/m)?.[1])).toEqual(released);
  });

  it("is a step of `check`, on a pull request only, after the messages of the ticket, and no job of its own", () => {
    const check = ci.slice(ci.indexOf("\n  check:\n"), ci.indexOf("\n  e2e-install:\n"));
    const step = check.slice(check.indexOf("      - name: what the release would write as closed, in this pull request's commits\n"));
    expect(step.startsWith("      - name: what the release would write as closed")).toBe(true);
    expect(step).toContain("        if: github.event_name == 'pull_request'\n");
    const drill = step.indexOf('node dev/commit-refs.mjs --with "$RUNNER_TEMP/release-tools" --repo "$REPO" --drill\n');
    const reads = step.indexOf('node dev/commit-refs.mjs --with "$RUNNER_TEMP/release-tools" --repo "$REPO" --branch "$BRANCH" --range "$BASE..$HEAD"\n');
    expect(drill).toBeGreaterThan(0);
    expect(reads).toBeGreaterThan(drill);
    // What a person wrote (the branch's name) goes in through the environment, never into the command's words.
    expect(step.slice(step.indexOf("        run: |"), reads + 150)).not.toContain("${{");
    // The jobs are the ones there were.
    expect(ci.slice(ci.indexOf("\njobs:\n")).match(/^ {2}[a-z0-9-]+:$/gm)).toEqual(["  check:", "  e2e-install:", "  e2e-install-keys:", "  e2e-today:", "  playwright-version:", "  e2e-webkit-leg:", "  e2e-webkit:", "  e2e-unanswered:", "  install-e2e:"]);
  });
});
