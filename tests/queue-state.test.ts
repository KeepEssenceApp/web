// internal-qa#145, part A (Project's ruling: comment 7373661264): what the row of a deep-dive queue entry says about
// its deep read comes from what the core says about that very entry, and a stronger state is not shown without it.
// - nobody is set to do deep reads (the setting is empty, or the assistant that was set is disconnected): "无人精读";
// - somebody is set and this entry has no claim that holds: "等精读";
// - this entry's own claim holds: "精读中", and only then the busy sign;
// - the entry has its deep read: "精读好了".
// The unit tests have no browser, so the decision is in `src/queue-state.ts` and is checked there;
// `e2e/qa-145.spec.ts` checks the same on the page, with the claim made, expired and released in the fake core.
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { anyPending, queueRowHref, queueStateOf } from "../src/queue-state";
import type { QueueEntry } from "../src/types";
import { read, walk } from "./helpers";

const entry = (deep_read: string) => ({ deep_read }) as Pick<QueueEntry, "deep_read">;
const STATES = ["waiting", "reading", "ready", "none"] as const;

describe("the state of one queue entry (internal-qa#145)", () => {
  it("says each state the core gives for the entry in the words of the term table", () => {
    const shown = (s: string, sure = true) => {
      const q = queueStateOf(entry(s), sure);
      return [q.state, zh[q.key], en[q.key]];
    };
    expect(shown("none")).toEqual(["none", "在队列里。无人精读", "Queued. No deep-read assistant"]);
    expect(shown("waiting")).toEqual(["waiting", "在队列里。等精读", "Queued. Waiting for a deep read"]);
    expect(shown("reading")).toEqual(["reading", "在队列里。精读中", "Queued. Being read"]);
    expect(shown("ready")).toEqual(["ready", "精读好了", "Deep read ready"]);
  });

  it("the term table has the four states, and the copy here is the row the spec has", () => {
    const table = read("design/terms.md");
    expect(table).toContain("| 等精读 / 精读中 / 精读好了 | Waiting for a deep read / Being read / Deep read ready |");
    expect(table).toContain("| 无人精读 | No deep-read assistant |");
    expect(zh["queue.none"]).toContain("无人精读");
    expect(en["queue.none"]).toContain("No deep-read assistant");
  });

  it("shows the busy sign for an entry being read, and for nothing else", () => {
    for (const s of STATES) {
      const q = queueStateOf(entry(s), true);
      expect(q.busy, s).toBe(s === "reading");
      expect(q.dot === "busy", s).toBe(s === "reading");
    }
  });

  it("an entry that was being read when an ask failed says no more than that it is in the queue, with no busy sign", () => {
    const q = queueStateOf(entry("reading"), false);
    expect(q).toEqual({ state: "queued", key: "digest.in_queue", dot: "grey", busy: false });
    expect([zh[q.key], en[q.key]]).toEqual(["在深挖队列里", "In the deep-dive queue"]);
  });

  it("the other states are what the core last said, sure or not: none of them claims work is going on", () => {
    for (const s of ["waiting", "ready", "none"] as const) expect(queueStateOf(entry(s), false)).toEqual(queueStateOf(entry(s), true));
  });

  it("a state this build does not know is not printed as a key and is not busy", () => {
    for (const sure of [true, false]) {
      const q = queueStateOf(entry("paused"), sure);
      expect(q).toEqual({ state: "queued", key: "digest.in_queue", dot: "grey", busy: false });
    }
  });

  it("the page keeps asking while an entry waits for a deep read or is being read, and for no other state", () => {
    expect(anyPending(undefined)).toBe(false);
    expect(anyPending([])).toBe(false);
    expect(anyPending([entry("ready"), entry("none")])).toBe(false);
    expect(anyPending([entry("paused")])).toBe(false);
    expect(anyPending([entry("ready"), entry("waiting")])).toBe(true);
    expect(anyPending([entry("none"), entry("reading")])).toBe(true);
  });

  it("the row's address is Notes with the item named", () => {
    expect(queueRowHref("it_1")).toBe("/notes?row=it_1");
    expect(queueRowHref("a b&c")).toBe("/notes?row=a%20b%26c");
  });
});

describe("where the busy sign and an assistant's own state are used (internal-qa#145)", () => {
  const sources = walk("src", [".ts", ".tsx"]).filter((f) => !f.includes("i18n"));

  it("the busy dot is given by the queue's decision only", () => {
    const users = sources.filter((f) => /["']busy["']/.test(read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")));
    expect(users.sort()).toEqual(["src/components/ui.tsx", "src/queue-state.ts"]);
  });

  it("no queue file reads an assistant's working / recent state or when it last came", () => {
    for (const f of ["src/queue-state.ts", "src/queue.ts", "src/queue-watch.ts", "src/pages/NotesPage.tsx"]) {
      const code = read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
      expect(code, f).not.toMatch(/last_seen_at|"working"|"recent"|api\.status\b/);
    }
  });
});

describe("the sentences added for the queue row (internal-qa#145)", () => {
  it("are there in both languages", () => {
    expect([zh["queue.see_row"], en["queue.see_row"]]).toEqual(["在笔记页看", "See it in Notes"]);
    expect([zh["queue.row_gone"], en["queue.row_gone"]]).toEqual(["这一条已经不在深挖队列里了。", "This item is no longer in the deep-dive queue."]);
  });

  it("the sentence that says an item was queued is the one it was", () => {
    expect([zh["today.queued"], en["today.queued"]]).toEqual(["已加入深挖队列。", "Added to the deep-dive queue."]);
  });
});
