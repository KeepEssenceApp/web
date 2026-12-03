// internal-qa#145 (Project's ruling 7379744109 §3): beside the panel the status bar keeps room for the longest sentence its
// "why there is no daily digest today" note can say, so the note changing what it says, or going, does not change the
// bar's height. That only holds while the bar knows every sentence: these are the checks that it does. How high the bar
// is on the screen is checked in a browser (`e2e/qa-145-rows.spec.ts`).
import { describe, expect, it } from "vitest";
import { NO_DIGEST_REASONS, everyNoDigestSaying, noDigestSaying } from "../src/no-digest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { fill } from "../src/i18n/fill";
import type { Status } from "../src/types";
import { read } from "./helpers";

const assistants: Status["assistants"] = [
  { id: "as_builtin", name: "内置助手", state: "recent" },
  { id: "as_adu", name: "阿读", state: "quiet" },
];
const words = (dict: typeof zh, saying: { key: keyof typeof zh; vars?: Record<string, string> }) => fill(dict[saying.key], saying.vars);

describe("internal-qa#145: every sentence the no-digest note can say", () => {
  it("the reasons are the contract's, all of them", () => {
    const line = read("contract/openapi.yaml").split("\n").find((l) => /^\s*no_digest_reason:/.test(l))!;
    const inContract = line.match(/enum: \[([^\]]+)\]/)![1].split(",").map((x) => x.trim()).filter((x) => x !== "null");
    expect([...NO_DIGEST_REASONS].sort()).toEqual(inContract.sort());
  });

  it("each dictionary has a sentence for every reason, and no sentence the bar keeps no room for", () => {
    for (const dict of [zh, en]) {
      const keys = Object.keys(dict).filter((k) => k.startsWith("status.no_digest."));
      expect(keys.sort()).toEqual([...NO_DIGEST_REASONS.map((r) => `status.no_digest.${r}`), "status.no_digest.waiting_for"].sort());
    }
  });

  it("no reason: nothing is said. A reason: its own sentence. The digest is due and its writer is known: the sentence names it", () => {
    expect(noDigestSaying(null, null)).toBeNull();
    expect(noDigestSaying(undefined, assistants[0])).toBeNull();
    for (const reason of NO_DIGEST_REASONS) expect(noDigestSaying(reason, null)).toEqual({ key: `status.no_digest.${reason}` });
    expect(words(zh, noDigestSaying("waiting_for_assistant", assistants[1])!)).toBe("今天的每日摘要该出了：阿读下次来时出");
    expect(words(en, noDigestSaying("waiting_for_assistant", assistants[1])!)).toBe("Today's daily digest is due: 阿读 writes it on its next visit");
    // The writer is only named when the digest is due.
    expect(noDigestSaying("nothing_analysed", assistants[0])).toEqual({ key: "status.no_digest.nothing_analysed" });
  });

  it("whatever the note says, for any reason and whichever assistant writes the digest, is among the sentences room is kept for", () => {
    for (const dict of [zh, en]) {
      const kept = everyNoDigestSaying(assistants).map((s) => words(dict, s));
      expect(kept).toHaveLength(NO_DIGEST_REASONS.length + assistants.length);
      for (const reason of NO_DIGEST_REASONS) for (const writer of [null, ...assistants]) expect(kept).toContain(words(dict, noDigestSaying(reason, writer)!));
    }
    // No assistant at all: the four reasons still.
    expect(everyNoDigestSaying([]).map((s) => s.key)).toEqual(NO_DIGEST_REASONS.map((r) => `status.no_digest.${r}`));
  });
});

describe("internal-qa#145: the room is kept beside the panel and nowhere else", () => {
  const css = read("src/styles/app.css");
  const wideAt = css.indexOf("@media (min-width: 1100px)");
  const [narrow, wide] = [css.slice(0, wideAt), css.slice(wideAt)];

  it("everywhere: the kept room is not laid out, and the wrapper around the notes is as if it were not there", () => {
    expect(wideAt).toBeGreaterThan(0);
    expect(narrow).toMatch(/^\.status-note-room \{ display: none; \}$/m);
    expect(narrow).toMatch(/^\.status-notes-room \{ display: contents; \}$/m);
  });

  it("from 1100 px: only inside the list column, in the notes' second half, not shown, the words from the attribute", () => {
    const rules = wide.split("\n").filter((l) => l.includes("status-note-room") || l.includes("status-notes-room")).filter((l) => l.includes("{"));
    expect(rules.length).toBe(4);
    for (const rule of rules) expect(rule.trim().startsWith(".split-list ")).toBe(true);
    expect(wide).toMatch(/\.split-list \.status-note-room \{ display: block; grid-area: 1 \/ 2; visibility: hidden; \}/);
    expect(wide).toMatch(/\.split-list \.status-note-room::before \{ content: attr\(data-says\); \}/);
  });
});
