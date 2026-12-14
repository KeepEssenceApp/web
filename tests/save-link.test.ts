// The page at `/save` (`src/save-link/`): what the address asks for, and the record that keeps one opening to one save.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveLinkEn, saveLinkZh } from "../src/i18n/save-link";
import { notePressed, pressedBefore, showsCard, stillToSay } from "../src/install-entry";
import { codeDevices, noteCodeDevice, noteSaved, noteSavedByPage, noteSavedWithCode, savedOnce, savedWithCode, unsaidSince } from "../src/install-saved";
import { codeShortcutUsed, hasPublished, shortcutUsedSince } from "../src/install-entry";
import { answered, byShortcut, cameEmpty, copiedOf, entryOf, fromClipboard, HOLD_AFTER, hostOf, lastSent, LEAVE_AFTER, leaveByItself, markOf, markSent, nameOf, OWN_HOSTS, ownAddress, ownPage, readLink, readRecord, recordFor, RECORD_KEY, released, resultOf, savedBack, SENT_KEY, sentOrHeld, shownAddress, TEXT_MAX, textCut, TOUCHES, webAddress, writeRecord, type Keep, type Record } from "../src/save-link/link";
import { read } from "./helpers";

const e = encodeURIComponent;

/** A tab's storage, in memory. */
function tab(refuses = false): Keep & { held: Map<string, string> } {
  const held = new Map<string, string>();
  return {
    held,
    getItem: (k) => held.get(k) ?? null,
    setItem: (k, v) => {
      if (refuses) throw new Error("refused");
      held.set(k, v);
    },
    removeItem: (k) => void held.delete(k),
  };
}

describe("save by link: what the address asks for", () => {
  it("an address in u is a link, with the title and the text that came with it, counted as the shortcut's when s=sc", () => {
    const hash = `#u=${e("https://example.com/a?b=1&c=2#part")}&t=${e("标题 & more")}&x=${e("选中的一段")}&s=sc`;
    expect(readLink(hash)).toEqual({ kind: "link", url: "https://example.com/a?b=1&c=2#part", title: "标题 & more", text: "选中的一段", entry: "save-link-sc" });
  });

  it("the title and the text may be missing", () => {
    expect(readLink(`#u=${e("https://example.com/")}`)).toEqual({ kind: "link", url: "https://example.com/", title: undefined, text: undefined, entry: "save-link" });
  });

  it("an x that is the address in u over again goes without text; one that differs by a character is kept", () => {
    const u = "https://example.com/a?b=1&c=2#part";
    const link = { kind: "link", url: u, title: undefined, text: undefined, entry: "save-link-sc" };
    expect(readLink(`#u=${e(u)}&x=${e(u)}&s=sc`)).toEqual(link);
    // the spaces around either are not part of them
    expect(readLink(`#u=${e(` ${u}`)}&x=${e(`${u}\n`)}&s=sc`)).toEqual(link);
    expect(readLink(`#u=${e(u)}&t=T&x=${e(u)}`)).toEqual({ ...link, title: "T", entry: "save-link" });
    for (const x of [`${u}/`, u.toUpperCase(), `see ${u}`, u.slice(0, -1)]) expect(readLink(`#u=${e(u)}&x=${e(x)}&s=sc`), x).toEqual({ ...link, text: x });
    // the same thing sent with and without the repeated x is one save, not two
    expect(markOf(readLink(`#u=${e(u)}&x=${e(u)}`)!)).toBe(markOf(readLink(`#u=${e(u)}`)!));
    // an x alone that is an address is still a piece of text
    expect(readLink(`#x=${e(u)}`)).toEqual({ kind: "text", text: u, title: undefined, entry: "save-link" });
  });

  it("x without u is a piece of text", () => {
    expect(readLink(`#x=${e("一段话\n第二行")}&s=sc`)).toEqual({ kind: "text", text: "一段话\n第二行", title: undefined, entry: "save-link-sc" });
  });

  it("neither u nor x is nothing to save, whatever else is there", () => {
    for (const hash of ["", "#", "#s=sc", `#t=${e("only a title")}`, "#u=&x=", "#u=%20&x=%20"]) expect(readLink(hash), hash).toBeNull();
  });

  it("u is taken only when it is an http or https address", () => {
    for (const u of ["javascript:alert(1)", "data:text/html,<script>1</script>", "file:///etc/passwd", "shortcuts://run-shortcut?name=x", "ftp://example.com/a", "//example.com/a", "example.com/a", "https://", "https://exa mple.com/"]) {
      expect(readLink(`#u=${e(u)}`), u).toBeNull();
      // with a text beside it, the text is what is saved, and the address is not passed on
      expect(readLink(`#u=${e(u)}&x=hello`), u).toEqual({ kind: "text", text: "hello", title: undefined, entry: "save-link" });
    }
    // The scheme and the host are case-blind, and are sent as the browser reads them; the path is kept as it came.
    expect(readLink(`#u=${e("HTTPS://Example.com/A")}`)?.url).toBe("https://example.com/A");
    expect(readLink(`#u=${e("http://example.com/a")}`)?.kind).toBe("link");
  });

  it("the text is cut at 2000 characters, counted after decoding; the title at the contract's 300", () => {
    const long = "字".repeat(TEXT_MAX + 500);
    const got = readLink(`#x=${e(long)}&t=${e("t".repeat(400))}`)!;
    expect(got.text).toBe("字".repeat(TEXT_MAX));
    expect(got.title).toHaveLength(300);
    expect(readLink(`#u=${e("https://example.com/")}&x=${e(long)}`)!.text).toHaveLength(TEXT_MAX);
    // the cut is known, so that the page can say so; a text of exactly the limit is whole
    expect(textCut(`#x=${e(long)}`)).toBe(true);
    expect(textCut(`#u=${e("https://example.com/")}&x=${e(long)}`)).toBe(true);
    expect(textCut(`#x=${e("字".repeat(TEXT_MAX))}`)).toBe(false);
    expect(textCut(`#u=${e("https://example.com/")}`)).toBe(false);
    const cut = recordFor(readLink(`#x=${e(long)}`), null, () => "k", true)!;
    expect(cut.cut).toBe(true);
    expect(readRecord({ getItem: () => JSON.stringify(cut), setItem: () => undefined, removeItem: () => undefined })!.cut).toBe(true);
    // an address longer than the contract takes is not an address to save
    expect(readLink(`#u=${e(`https://example.com/${"a".repeat(2000)}`)}`)).toBeNull();
  });

  it("a plus sign is a plus sign, a part that does not decode is taken as it came, and the first of a name counts", () => {
    expect(readLink("#x=1+1%3D2")!.text).toBe("1+1=2");
    expect(readLink("#x=100%25%20sure%")!.text).toBe("100%25%20sure%");
    expect(readLink(`#u=${e("https://one.example/")}&u=${e("https://two.example/")}`)!.url).toBe("https://one.example/");
  });

  it("only sc is passed on from s: any other value is counted as the plain entry", () => {
    expect(entryOf("sc")).toBe("save-link-sc");
    for (const s of ["", "SC", "share", "inbox", "x".repeat(60), "../admin"]) expect(entryOf(s), s).toBe("save-link");
    // what the core keeps of an entry: letters, digits, `_`, `.`, `-`, at most 40
    for (const entry of [entryOf("sc"), entryOf("")]) expect(entry).toMatch(/^[\w.-]{1,40}$/);
  });

  it("the line under the sentence: the title, else the address without its scheme, else the first line of the text", () => {
    expect(nameOf({ kind: "link", url: "https://example.com/a/", title: "A page", entry: "save-link" })).toBe("A page");
    expect(nameOf({ kind: "link", url: "https://example.com/a/", entry: "save-link" })).toBe("example.com/a");
    expect(nameOf({ kind: "text", text: "\n  first line  \nsecond", entry: "save-link" })).toBe("first line");
    expect(nameOf({ kind: "text", text: "长".repeat(200), entry: "save-link" })).toBe(`${"长".repeat(80)}…`);
  });
});

describe("save by link: one opening saves once", () => {
  const asked = readLink(`#u=${e("https://example.com/one")}&t=One&s=sc`)!;
  const other = readLink(`#u=${e("https://example.com/two")}&s=sc`)!;
  let n = 0;
  const key = () => `key-${++n}`;

  it("a first opening is a new save under a new key, and the tab keeps it", () => {
    const keep = tab();
    const r = recordFor(asked, readRecord(keep), key)!;
    expect(r).toEqual({ v: 1, mark: markOf(asked), key: r.key, body: asked });
    expect(writeRecord(keep, r)).toBe(true);
    expect(readRecord(keep)).toEqual(r);
  });

  it("a reload before the answer, with or without the address still carrying it, goes on under the same key", () => {
    const keep = tab();
    const first = recordFor(asked, null, key)!;
    writeRecord(keep, first);
    expect(recordFor(null, readRecord(keep), key)).toEqual(first);
    expect(recordFor(asked, readRecord(keep), key)).toEqual(first);
  });

  it("once the core has answered, what was to be saved is let go and a reload or the way back only shows what happened", () => {
    const keep = tab();
    const first = recordFor(asked, null, key)!;
    const done = answered(first, { status: "saved", item_id: "it_1", message: "已存入。", name: "One" });
    writeRecord(keep, done);
    expect(keep.held.get(RECORD_KEY)).not.toContain("example.com");
    for (const again of [null, asked]) {
      const r = recordFor(again, readRecord(keep), key)!;
      expect(r.body).toBeUndefined();
      expect(r.result).toEqual({ status: "saved", item_id: "it_1", message: "已存入。", name: "One" });
      expect(r.key).toBe(first.key);
    }
  });

  it("a save this opening made keeps what it was beside what happened, so that it can be saved back; a reload still sends nothing", () => {
    const keep = tab();
    const first = recordFor(asked, null, key)!;
    const done = answered(first, { status: "saved", item_id: "it_1", message: "已存入。", name: "One", url: asked.url }, asked);
    writeRecord(keep, done);
    for (const again of [null, asked]) {
      const r = recordFor(again, readRecord(keep), key)!;
      expect(r.result!.status).toBe("saved");
      expect(r.body).toEqual(asked);
      expect(r.key).toBe(first.key);
    }
    // not undone: there is nothing to save back
    expect(savedBack(done, key)).toBeNull();
  });

  it("saved back after Undo is a new save of the same thing under a new key; without what it was, there is nothing to save back", () => {
    const first = recordFor(asked, null, key)!;
    const undone = answered(first, { status: "saved", item_id: "it_1", message: "已存入。", name: "One", cut: true, undone: true }, asked);
    const back = savedBack(undone, key)!;
    expect(back).toEqual({ v: 1, mark: first.mark, key: back.key, body: asked, cut: true });
    expect(back.key).not.toBe(first.key);
    expect(savedBack(answered(first, { status: "saved", item_id: "it_1", message: "已存入。", name: "One", undone: true }), key)).toBeNull();
  });

  it("the way back goes only to an http or https address", () => {
    expect(webAddress("https://example.com/a")).toBe("https://example.com/a");
    for (const u of ["", "javascript:alert(1)", "data:text/html,x", "shortcuts://x", "/save", "example.com"]) expect(webAddress(u), u).toBe("");
  });

  it("an address is taken as the browser reads it, never as its characters came", () => {
    expect(webAddress("https:evil.example")).toBe("https://evil.example/");
    expect(webAddress("\u0001\u0002https://evil.example/a")).toBe("https://evil.example/a");
    expect(webAddress("HTTPS://Example.COM")).toBe("https://example.com/");
    expect(webAddress("https://example.com/a?b=1&c=2#part")).toBe("https://example.com/a?b=1&c=2#part");
    // Read once more, it is the same address: what was saved is where "Go back" goes.
    for (const u of ["https:evil.example", "https://keepessence.app@evil.example/", "https://example.com/文章?q=字"]) expect(webAddress(webAddress(u)), u).toBe(webAddress(u));
    expect(readLink(`#u=${e("https:evil.example")}`)!.url).toBe("https://evil.example/");
    // The shortcut's `x` that is `u` over again is still not a text of its own when `u` is read into another spelling.
    expect(readLink(`#u=${e("https://Example.com")}&x=${e("https://Example.com")}`)!.text).toBeUndefined();
  });

  it("the host shown is the one the address goes to, not what stands before @", () => {
    expect(hostOf("https://keepessence.app@evil.example/")).toBe("evil.example");
    expect(hostOf("https://keepessence.app:pw@evil.example:8443/login")).toBe("evil.example:8443");
    expect(hostOf("https://evil.example/login?next=1")).toBe("evil.example");
    expect(hostOf("not an address")).toBe("");
    expect(shownAddress("https://keepessence.app@evil.example/")).toBe("evil.example");
    expect(shownAddress("https://user:pw@example.com/a/?b=1#c")).toBe("example.com/a/?b=1#c");
    expect(nameOf(readLink(`#u=${e("https://keepessence.app@evil.example/")}`)!)).toBe("evil.example");
  });

  it("an undone save stays undone: opening the same address again in the tab does not save it back", () => {
    const first = recordFor(asked, null, key)!;
    const undone = answered(first, { status: "saved", item_id: "it_1", message: "已存入。", name: "One", undone: true });
    expect(recordFor(asked, undone, key)!.result!.undone).toBe(true);
  });

  it("something else asked in the same tab is another save, under another key", () => {
    const first = recordFor(asked, null, key)!;
    const next = recordFor(other, answered(first, { status: "saved", item_id: "it_1", message: "已存入。", name: "One" }), key)!;
    expect(next.key).not.toBe(first.key);
    expect(next.body).toEqual(other);
    expect(next.result).toBeUndefined();
  });

  describe("what comes after the tab's first save", () => {
    const T = 1_800_000_000_000;
    const first = () => recordFor(asked, null, key)!;
    const saved = () => answered(first(), { status: "saved", item_id: "it_1", message: "已存入。", name: "One" });
    const next = (kept: Record | null, sent: number, now: number) => sentOrHeld(recordFor(other, kept, key)!, kept, sent, now);

    it("the tab's first is sent as it is, and the tab keeps when it went out", () => {
      const keep = tab();
      expect(lastSent(keep)).toBe(0);
      const r = first();
      expect(sentOrHeld(r, null, lastSent(keep), T)).toBe(r);
      markSent(keep, T);
      expect(keep.held.get(SENT_KEY)).toBe(String(T));
      expect(lastSent(keep)).toBe(T);
      // A tab that keeps nothing, or keeps something else there, does not fail on it.
      expect(() => markSent(tab(true), T)).not.toThrow();
      expect(lastSent(null)).toBe(0);
      keep.held.set(SENT_KEY, "soon");
      expect(lastSent(keep)).toBe(0);
    });

    it("the first is answered and its going out is 3 seconds back: the next one is saved by itself, as the first was", () => {
      const made = next(saved(), T, T + HOLD_AFTER);
      expect(made.held).toBeUndefined();
      expect(made).toMatchObject({ body: other });
      expect(made.key).not.toBe(first().key);
      expect(HOLD_AFTER).toBe(3000);
      // So is one that comes after one saved before, after an undone one, and after "Don't save" (no record left).
      expect(next(answered(first(), { status: "duplicate", message: "", name: "One" }), T, T + HOLD_AFTER).held).toBeUndefined();
      expect(next(answered(first(), { status: "saved", item_id: "it_1", message: "", name: "One", undone: true }, asked), T, T + HOLD_AFTER).held).toBeUndefined();
      expect(next(null, T, T + HOLD_AFTER).held).toBeUndefined();
    });

    it("less than 3 seconds after the tab's last save went out: held, whatever became of that save", () => {
      for (const kept of [saved(), null]) {
        expect(next(kept, T, T + HOLD_AFTER - 1)).toMatchObject({ held: true, body: other });
        expect(next(kept, T, T).held).toBe(true);
        // A clock that went backwards is too soon.
        expect(next(kept, T, T - 60_000).held).toBe(true);
      }
    });

    it("the one before it has no answer of the core's (on its way, or sent and nothing came back): held, however long ago it went out", () => {
      const open: Record = { ...first(), open: true };
      expect(next(open, T, T + 75_000)).toMatchObject({ held: true, body: other });
      // One the core refused, one never sent (not signed in, asked about first) and one that is itself held are not on their way.
      expect(next(first(), T, T + HOLD_AFTER).held).toBeUndefined();
      expect(next({ ...first(), held: true }, T, T + HOLD_AFTER).held).toBeUndefined();
    });

    it("the same one again is the save in hand, answered or not, and is not saved once more; a held one stays held until pressed", () => {
      const r = first();
      expect(sentOrHeld(recordFor(asked, r, key)!, r, T, T)).toBe(r);
      const done = saved();
      expect(sentOrHeld(recordFor(asked, done, key)!, done, T, T + 60_000)).toBe(done);
      const keep = tab();
      const held = next(done, T, T + 1);
      writeRecord(keep, held);
      const again = readRecord(keep)!;
      expect(sentOrHeld(recordFor(other, again, key)!, again, T, T + 60_000).held).toBe(true);
      // Pressed: the same record, the same key, and nothing holds it.
      expect(released(held)).toEqual({ v: 1, mark: held.mark, key: held.key, body: other });
    });

    it("the page: a save is marked open and its time kept before it leaves, and the mark goes when the core says no", () => {
      const code = read("src/save-link/Page.tsx");
      expect(code).toContain("sentOrHeld(made, kept, Math.max(sentAt.current, lastSent(keep())), Date.now())");
      expect(code).toMatch(/markSent\(keep\(\), sentAt\.current\);\s*return api\.save\(body, r\.key\);/);
      expect(code).toMatch(/r\.open = true;\s*writeRecord\(keep\(\), r\);/);
      expect(code).toMatch(/if \(known\) delete r\.open;/);
      // The sentence that was not true is gone.
      expect(read("src/save-link/link.ts")).not.toContain("so it does not come here");
    });
  });

  it("an address sent with nothing in it says so; one with no `#`, or with something to save, does not", () => {
    for (const hash of ["#u=&t=&x=&s=sc", "#u=&t=&x=&s=sc&c=1", "#u=", "#x=%20%20", "#s=sc", "#t=Only%20a%20title&s=sc", "#u=javascript%3Aalert(1)", "u=&x="])
      expect(cameEmpty(hash), hash).toBe(true);
    for (const hash of ["", "#", "#top", "#other=1", `#u=${e("https://example.com/one")}`, "#u=&x=words", "#&&"])
      expect(cameEmpty(hash), hash).toBe(false);
  });

  it("sent with nothing in it after a save the core answered: nothing to go on with, and the tab keeps its record", () => {
    const keep = tab();
    const done = answered(recordFor(asked, null, key)!, { status: "saved", item_id: "it_1", message: "已存入。", name: "One" }, asked);
    writeRecord(keep, done);
    // A new coming with empty hands is not the last save over again.
    expect(recordFor(null, readRecord(keep), key, false, false, true)).toBeNull();
    expect(readRecord(keep)).toEqual(done);
    // No `#`: a reload or the way back shows it as before.
    expect(recordFor(null, readRecord(keep), key)).toEqual(done);
    expect(recordFor(null, readRecord(keep), key, false, false, false)).toEqual(done);
    // One that was there before, and one that was taken back, are answered too.
    const dup = answered(done, { status: "duplicate", message: "已经存过。", name: "One" });
    expect(recordFor(null, dup, key, false, false, true)).toBeNull();
    expect(recordFor(null, answered(done, { ...done.result!, undone: true }, asked), key, false, false, true)).toBeNull();
    // Nothing kept is nothing either way.
    expect(recordFor(null, null, key, false, false, true)).toBeNull();
  });

  it("sent with nothing in it while a save has no answer yet: that save is still owed and goes on", () => {
    const first = recordFor(asked, null, key)!;
    expect(recordFor(null, first, key, false, false, true)).toBe(first);
    const open = { ...first, open: true };
    expect(recordFor(null, open, key, false, false, true)).toBe(open);
    const held = { ...first, held: true };
    expect(recordFor(null, held, key, false, false, true)).toBe(held);
  });

  it("the page hands `cameEmpty` of the address to `recordFor`, and leaves the tab's record where it is when nothing came", () => {
    const code = read("src/save-link/Page.tsx");
    expect(code).toContain("recordFor(asked, kept, () => crypto.randomUUID(), textCut(location.hash), copiedOf(location.hash), cameEmpty(location.hash))");
    expect(code).toMatch(/if \(!r\) return setView\(\{ at: "nothing" \}\);\s*(\/\/[^\n]*\s*)*writeRecord\(keep\(\), r\);/);
  });

  it("nothing asked and nothing kept is nothing", () => {
    expect(recordFor(null, readRecord(tab()), key)).toBeNull();
  });

  it("a tab that keeps nothing says so, and what it holds that is not a record is not read as one", () => {
    const r = recordFor(asked, null, key)!;
    expect(writeRecord(tab(true), r)).toBe(false);
    expect(writeRecord(null, r)).toBe(false);
    expect(readRecord(null)).toBeNull();
    for (const junk of ["{ not json", "null", "[]", '{"v":2}', '{"v":1,"mark":"m","key":"k"}', '{"v":1,"mark":"m","key":"k","result":{"status":"deleted","message":"x"}}', '{"v":1,"mark":"m","key":"k","body":{"kind":"file"}}']) {
      const keep = tab();
      keep.held.set(RECORD_KEY, junk);
      expect(readRecord(keep), junk).toBeNull();
    }
  });

  it("the mark tells two things asked apart, and is the same for the same thing", () => {
    expect(markOf(asked)).toBe(markOf({ ...asked }));
    const marks = [asked, other, { ...asked, title: "Two" }, { ...asked, entry: "save-link" }, { ...asked, text: "x" }, { kind: "text", text: "https://example.com/one", entry: "save-link-sc" } as Record["body"] & object].map(markOf);
    expect(new Set(marks).size).toBe(marks.length);
  });
});

/** A document, as far as the clock looks at it: what listens to it, and whether the tab is in front. */
function screen() {
  const heard = new Map<string, Set<() => void>>();
  const front = {
    visibilityState: "visible",
    addEventListener: (type: string, f: () => void) => void (heard.get(type) ?? heard.set(type, new Set()).get(type)!).add(f),
    removeEventListener: (type: string, f: () => void) => void heard.get(type)?.delete(f),
  };
  return {
    front,
    fire: (type: string) => [...(heard.get(type) ?? [])].forEach((f) => f()),
    show: (state: "visible" | "hidden") => ((front.visibilityState = state), [...(heard.get("visibilitychange") ?? [])].forEach((f) => f())),
    listening: () => [...heard.values()].reduce((n, set) => n + set.size, 0),
  };
}

describe("save by link: the saved screen leaves by itself", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("is 5 seconds", () => expect(LEAVE_AFTER).toBe(5000));

  it("untouched: leaves once, at 5 seconds and not before, and listens to nothing after", () => {
    const s = screen();
    const leave = vi.fn();
    leaveByItself(s.front, leave);
    vi.advanceTimersByTime(4999);
    expect(leave).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(leave).toHaveBeenCalledTimes(1);
    expect(s.listening()).toBe(0);
    s.show("hidden");
    s.show("visible");
    vi.advanceTimersByTime(60000);
    expect(leave).toHaveBeenCalledTimes(1);
  });

  for (const touch of TOUCHES) {
    it(`touched (${touch}) within the 5 seconds: never leaves, not even after the tab comes to the front again`, () => {
      const s = screen();
      const leave = vi.fn();
      leaveByItself(s.front, leave);
      vi.advanceTimersByTime(4000);
      s.fire(touch);
      expect(s.listening()).toBe(0);
      s.show("hidden");
      s.show("visible");
      vi.advanceTimersByTime(60000);
      expect(leave).not.toHaveBeenCalled();
    });
  }

  it("time in the background is not counted: the clock stops there and goes on from where it was", () => {
    const s = screen();
    const leave = vi.fn();
    leaveByItself(s.front, leave);
    vi.advanceTimersByTime(3000);
    s.show("hidden");
    vi.advanceTimersByTime(600000);
    expect(leave).not.toHaveBeenCalled();
    s.show("visible");
    vi.advanceTimersByTime(1999);
    expect(leave).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it("a tab that is in the background when the screen comes up starts counting only once it is in front", () => {
    const s = screen();
    s.front.visibilityState = "hidden";
    const leave = vi.fn();
    leaveByItself(s.front, leave);
    vi.advanceTimersByTime(60000);
    expect(leave).not.toHaveBeenCalled();
    s.show("visible");
    vi.advanceTimersByTime(5000);
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it("stopped (the screen went away): nothing leaves and nothing listens", () => {
    const s = screen();
    const leave = vi.fn();
    const stop = leaveByItself(s.front, leave);
    vi.advanceTimersByTime(2000);
    stop();
    vi.advanceTimersByTime(60000);
    expect(leave).not.toHaveBeenCalled();
    expect(s.listening()).toBe(0);
  });

  it("the page: only the saved screen starts it, it only closes, and Go back alone goes on to the saved address", () => {
    const code = read("src/save-link/Page.tsx");
    expect(code).toContain("leaveByItself(document, () => window.close())");
    // From the moment the screen is in the page: a touch before it is drawn counts.
    expect(code).toMatch(/useLayoutEffect\(\(\) => \{\s*if \(settled\) return leaveByItself\(/);
    expect(code.match(/leaveByItself\(/g)).toHaveLength(1);
    expect(code.match(/location\.replace\(/g)).toHaveLength(1);
    expect(code).toMatch(/const goBack = \(url: string\) => \{\s*window\.close\(\);\s*setTimeout\(\(\) => location\.replace\(url\), 300\);/);
  });

  it("an Undo that failed is said in the ordinary colour", () => {
    expect(read("src/save-link/Page.tsx")).toContain('<p class="small" role="alert" data-testid="save-link-undo-failed">');
  });
});

describe("save by link: a page of this site itself is not saved", () => {
  const here = "keepessence.app";

  it("the address the page is on, and the site's names, whatever the path, the port and the capitals", () => {
    expect(OWN_HOSTS).toEqual(["keepessence.app", "www.keepessence.app"]);
    for (const u of [
      "https://keepessence.app/save#u=&t=&x=&s=sc",
      "https://keepessence.app/today",
      "https://keepessence.app",
      "http://keepessence.app/",
      "https://www.keepessence.app/account",
      "https://keepessence.app:443/today",
      "https://keepessence.app:8443/today",
      "HTTPS://KeepEssence.APP/Save#u=&s=sc",
      "https://WWW.KEEPESSENCE.APP:8443/",
      "https://keepessence.app./today",
      "https://someone@keepessence.app/today",
      " https://keepessence.app/today ",
    ])
      expect(ownAddress(u, here), u).toBe(true);
  });

  it("the host the page is on counts with its port: a self-hosted site, the machine it is built on", () => {
    expect(ownAddress("http://127.0.0.1:8803/save#u=&s=sc", "127.0.0.1:8803")).toBe(true);
    expect(ownAddress("http://127.0.0.1:8804/save", "127.0.0.1:8803")).toBe(false);
    expect(ownAddress("https://KE.example.org/today", "ke.example.org")).toBe(true);
    expect(ownAddress("https://ke.example.org:443/today", "ke.example.org")).toBe(true);
    expect(ownAddress("http://ke.example.org:80/today", "KE.example.org:80")).toBe(true);
    expect(ownAddress("https://ke.example.org:8443/today", "ke.example.org")).toBe(false);
    expect(ownAddress("https://example.com/", "")).toBe(false);
  });

  it("any other site is not this one, however it is written", () => {
    for (const u of [
      "https://example.com/save#u=&s=sc",
      "https://keepessence.app.evil.example/save",
      "https://evil.example/keepessence.app/save",
      "https://keepessence.app@evil.example/save",
      "https://notkeepessence.app/",
      "https://blog.keepessence.app/",
      "https://example.com/?to=https://keepessence.app/save",
      "shortcuts://keepessence.app/save",
      "keepessence.app/save",
      "",
    ])
      expect(ownAddress(u, here), u).toBe(false);
  });

  it("a link to it, or a text whose first address is its own, is this site's page; a text whose first address is another's is not", () => {
    const own = "https://keepessence.app/save#u=&t=&x=&s=sc";
    expect(ownPage(readLink(`#u=${e(own)}&t=KeepEssence&x=${e(own)}&s=sc`), here)).toBe(true);
    expect(ownPage(readLink(`#u=${e("https://KEEPESSENCE.APP:8443/today")}`), here)).toBe(true);
    expect(ownPage(readLink(`#x=${e(own)}&s=sc`), here)).toBe(true);
    // A few words and the address, as the shortcut hands over a page's name with it.
    expect(ownPage(readLink(`#x=${e(`KeepEssence ${own}`)}&s=sc`), here)).toBe(true);
    expect(ownPage(readLink(`#u=&t=&x=${e(`看这个 https://${here}/today。`)}&s=sc`), here)).toBe(true);
    // The first address counts, as it does for the clipboard: one of another site before it is what is meant.
    expect(ownPage(readLink(`#x=${e(`https://example.com/a and ${own}`)}`), here)).toBe(false);
    expect(ownPage(readLink(`#x=${e("KeepEssence keepessence.app is a good name")}`), here)).toBe(false);
    expect(ownPage(readLink(`#x=${e("words only")}`), here)).toBe(false);
    expect(ownPage(readLink(`#u=${e("https://example.com/")}&x=${e(own)}`), here)).toBe(false);
    expect(ownPage(readLink("#u=&t=&x=&s=sc"), here)).toBe(false);
    expect(ownPage(null, here)).toBe(false);
  });
});

describe("save by link: what the clipboard holds", () => {
  it("an address is a link, without text of its own", () => {
    expect(fromClipboard(" https://mp.weixin.qq.com/s/AbC_123?x=1#rd\n", "save-link-sc")).toEqual({ body: { kind: "link", url: "https://mp.weixin.qq.com/s/AbC_123?x=1#rd", title: undefined, text: undefined, entry: "save-link-sc" }, cut: false });
  });

  it("the first address in a piece of text is the link, and the text goes with it", () => {
    const clip = "3.89 复制打开看看 https://v.example.com/aBc/，还有 https://second.example/ 这一条";
    expect(fromClipboard(clip, "save-link")).toEqual({ body: { kind: "link", url: "https://v.example.com/aBc/", title: undefined, text: clip, entry: "save-link" }, cut: false });
    // What ends a sentence after the address is not part of it; what is not an address is passed over.
    expect(fromClipboard("Read this (https://example.com/a?b=1).", "save-link")!.body.url).toBe("https://example.com/a?b=1");
    expect(fromClipboard("http:// nothing, then https://example.com/x", "save-link")!.body.url).toBe("https://example.com/x");
    expect(fromClipboard(`${"字".repeat(2500)} https://example.com/x`, "save-link")!.body.text).toHaveLength(TEXT_MAX);
  });

  it("anything else is a piece of text, cut at 2000 characters", () => {
    expect(fromClipboard("  一段拷下来的字\n第二行 ", "save-link-sc")).toEqual({ body: { kind: "text", text: "一段拷下来的字\n第二行", title: undefined, entry: "save-link-sc" }, cut: false });
    const long = fromClipboard("字".repeat(2500), "save-link")!;
    expect(long.cut).toBe(true);
    expect(long.body.text).toHaveLength(TEXT_MAX);
    for (const other of ["ftp://example.com/a", "javascript:alert(1)", "example.com/a"]) expect(fromClipboard(other, "save-link")!.body, other).toMatchObject({ kind: "text", text: other });
  });

  it("an empty clipboard, or one with only spaces, holds nothing", () => {
    for (const clip of ["", " ", "\n\t "]) expect(fromClipboard(clip, "save-link")).toBeNull();
  });
});

describe("save by link: what was read from the clipboard is said to be copied", () => {
  const key = () => "k";

  it("c=1 says so; anything else, or no c, does not", () => {
    expect(copiedOf(`#u=${e("https://example.com/")}&s=sc&c=1`)).toBe(true);
    for (const hash of ["", "#s=sc", "#c=", "#c=0", "#c=true", "#c=11", "#x=c%3D1", "#c=0&c=1"]) expect(copiedOf(hash), hash).toBe(false);
    // It is no part of what is saved, and the same thing with and without it is the same save.
    expect(readLink(`#u=${e("https://example.com/")}&s=sc&c=1`)).toEqual(readLink(`#u=${e("https://example.com/")}&s=sc`));
  });

  it("the record keeps it through the answer, the undo and the save back; without it nothing is added to the record", () => {
    const asked = readLink(`#u=${e("https://example.com/")}&s=sc`)!;
    expect(recordFor(asked, null, key)).toEqual({ v: 1, mark: markOf(asked), key: "k", body: asked });
    const r = recordFor(asked, null, key, false, true)!;
    expect(r.copied).toBe(true);
    const undone = answered(r, { status: "saved", kind: "link", copied: true, item_id: "it_1", message: "已存入。", name: "example.com", undone: true }, asked);
    expect(readRecord({ getItem: () => JSON.stringify(undone), setItem: () => undefined, removeItem: () => undefined })!.result!.copied).toBe(true);
    expect(savedBack(undone, key)!.copied).toBe(true);
    const plain = answered(r, { status: "saved", kind: "link", item_id: "it_1", message: "已存入。", name: "example.com", undone: true }, asked);
    expect(savedBack(plain, key)).not.toHaveProperty("copied");
  });
});

// "Go back" only closes this page. It is offered for what was shared from a page being read, which is what comes with
// a title; for the rest the page says it can be closed.
describe("save by link: a result says whether what was saved came with a title", () => {
  const key = () => "k";
  const saved = { status: "saved" as const, item_id: "it_1", message: "已存入。" };

  it("titled follows the title: there with one, absent without, for a link and for a text, saved or saved before", () => {
    const withTitle = readLink(`#u=${e("https://example.com/a")}&t=${e("A page")}&s=sc`)!;
    expect(resultOf(recordFor(withTitle, null, key)!, withTitle, saved)).toEqual({ status: "saved", kind: "link", item_id: "it_1", message: "已存入。", name: "A page", url: "https://example.com/a", titled: true });
    expect(resultOf({}, withTitle, { status: "duplicate", message: "之前存过。" }).titled).toBe(true);
    expect(resultOf({}, readLink(`#x=${e("a line")}&t=${e("A page")}&s=sc`)!, saved).titled).toBe(true);
    for (const hash of [`#u=${e("https://example.com/a")}&s=sc`, `#u=${e("https://example.com/a")}&t=&s=sc`, `#u=${e("https://example.com/a")}&t=${e("  ")}&s=sc`, `#x=${e("a line")}&s=sc`]) {
      const body = readLink(hash)!;
      expect(resultOf({}, body, saved), hash).not.toHaveProperty("titled");
      expect(resultOf({}, body, { status: "duplicate", message: "之前存过。" }), hash).not.toHaveProperty("titled");
    }
    // The rest of the result is as it was: cut and copied come from the record.
    expect(resultOf({ cut: true, copied: true }, readLink(`#x=${e("a line")}&s=sc`)!, saved)).toEqual({ status: "saved", kind: "text", cut: true, copied: true, item_id: "it_1", message: "已存入。", name: "a line" });
  });

  it("what the page pasted itself has no title, so it is not titled", () => {
    for (const clip of ["https://example.com/pasted", "看看这个 https://example.com/pasted", "只是一句话"]) {
      const got = fromClipboard(clip, "save-link-sc")!;
      expect(got.body.title, clip).toBeUndefined();
      expect(resultOf({ copied: true }, got.body, saved), clip).not.toHaveProperty("titled");
    }
  });

  it("a record a tab kept from before has no such field, and is read as not titled", () => {
    const old = { v: 1, mark: "m", key: "k", result: { status: "saved", kind: "link", item_id: "it_1", message: "已存入。", name: "A page", url: "https://example.com/a" } };
    const r = readRecord({ getItem: () => JSON.stringify(old), setItem: () => undefined, removeItem: () => undefined })!;
    expect(r.result!.titled).toBeUndefined();
  });

  it("it is kept through the tab's storage and the undo, and is there again after Save it back", () => {
    const body = readLink(`#u=${e("https://example.com/a")}&t=${e("A page")}&s=sc`)!;
    const r = recordFor(body, null, key)!;
    const done = answered(r, resultOf(r, body, saved), body);
    const kept = tab();
    writeRecord(kept, done);
    expect(readRecord(kept)!.result!.titled).toBe(true);
    const undone = answered(done, { ...done.result!, undone: true }, done.body);
    expect(undone.result!.titled).toBe(true);
    const back = savedBack(undone, () => "k2")!;
    expect(resultOf(back, back.body!, { ...saved, item_id: "it_2" }).titled).toBe(true);
    // Without a title it is absent all the way.
    const plain = readLink(`#u=${e("https://example.com/a")}&s=sc`)!;
    const p = recordFor(plain, null, key)!;
    const again = savedBack(answered(p, { ...resultOf(p, plain, saved), undone: true }, plain), () => "k2")!;
    expect(resultOf(again, again.body!, saved)).not.toHaveProperty("titled");
  });
});

// web#170: someone who installs from Account is not shown the card on Today, so the page the shortcut opens is what
// sees their first save. Once the core has answered it, this browser keeps that this phone has the shortcut.
describe("save by link: a save the shortcut handed over says this phone has it", () => {
  const held = new Map<string, string>();
  beforeEach(() => {
    held.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => void held.set(k, v) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("only an address the shortcut made counts: `s=sc`, and nothing that merely looks like it", () => {
    expect(byShortcut(readLink(`#u=${e("https://example.com/a")}&s=sc`)!)).toBe(true);
    expect(byShortcut(readLink(`#x=${e("some text")}&s=sc`)!)).toBe(true);
    for (const s of ["", "&s=", "&s=SC", "&s=web", "&s=sc2", "&s=%20sc"]) expect(byShortcut(readLink(`#u=${e("https://example.com/a")}${s}`)!), s).toBe(false);
  });

  it("what \"Paste and save\" took from the clipboard on a page the shortcut opened with empty hands counts too: the shortcut is on this phone; on a page opened without `s` it does not", () => {
    const s = (hash: string) => entryOf(new URLSearchParams(hash.slice(1)).get("s") ?? "");
    for (const clip of ["https://example.com/a", "some words https://example.com/a", "only words"]) {
      expect(byShortcut(fromClipboard(clip, s("#u=&t=&x=&s=sc"))!.body), clip).toBe(true);
      for (const hash of ["", "#u=&t=&x=", "#s=web", "#s=SC"]) expect(byShortcut(fromClipboard(clip, s(hash))!.body), `${clip} ${hash}`).toBe(false);
    }
    // Handed over by the shortcut from the clipboard (`c=1`): `c` changes nothing of whose address it is.
    expect(byShortcut(readLink(`#u=${e("https://example.com/a")}&s=sc&c=1`)!)).toBe(true);
    expect(byShortcut(readLink(`#u=${e("https://example.com/a")}&c=1`)!)).toBe(false);
    // The one place the page keeps it is after the core's answer, whichever way the save began: the address, or the press.
    const page = read("src/save-link/Page.tsx");
    expect(page).toContain('fromClipboard(clip, entryOf(new URLSearchParams(location.hash.slice(1)).get("s") ?? ""))');
  });

  it("the page keeps it under the key the app reads; the first time, Today has not said so yet, and when that was is kept; once Today has, nothing is left to say", () => {
    const lit = new Date("2026-12-06T02:00:00.000Z");
    expect([savedOnce(), unsaidSince()]).toEqual([false, null]);
    noteSavedByPage(lit);
    expect(held.get("ke.install.saved")).toBe("1");
    expect([savedOnce(), unsaidSince()]).toEqual([true, lit.toISOString()]);
    // Today saw it and said so.
    noteSaved();
    expect([savedOnce(), unsaidSince()]).toEqual([true, null]);
    // A later save through the page says nothing new: Today does not say "saved" a second time.
    noteSavedByPage();
    expect([savedOnce(), unsaidSince()]).toEqual([true, null]);
  });

  it("where the published shortcut is given a save code, a phone has it only once a shortcut of the account was seen to save; what an older one did counts where the older ways are published", () => {
    // Saved by the older one, through the page it opens.
    noteSavedByPage();
    expect([savedOnce(), savedWithCode()]).toEqual([true, false]);
    expect([hasPublished("web"), hasPublished("device"), hasPublished("paste"), hasPublished("connect")]).toEqual([true, true, false, false]);
    // Today sees an item come in that no shortcut of the account brought: still the older one.
    noteSaved();
    expect(hasPublished("paste")).toBe(false);
    noteSaved(true);
    expect([hasPublished("web"), hasPublished("paste"), hasPublished("connect")]).toEqual([true, true, true]);
    // Seen once, it stays seen.
    noteSaved();
    expect(hasPublished("paste")).toBe(true);
    // The mark alone, without the phone having been seen to save, is nothing.
    held.delete("ke.install.saved");
    expect(savedWithCode()).toBe(false);
    const d = (last_used_at: string | null) => ({ id: "d", name: "n", category: "client", client: "shortcut", tier: "save", created_at: "2026-12-01T00:00:00.000Z", last_used_at }) as never;
    expect(shortcutUsedSince([d("2026-12-13T10:00:03.000Z")], "2026-12-13T10:00:05.000Z")).toBe(true);
    expect(shortcutUsedSince([d("2026-12-13T09:00:00.000Z")], "2026-12-13T10:00:05.000Z")).toBe(false);
    expect(shortcutUsedSince([d(null)], "2026-12-13T10:00:05.000Z")).toBe(false);
  });

  it("the ids of the devices this browser was handed a save code of are kept by account, the newest eight, each once; what else is kept there is as nothing (web#297)", () => {
    expect(codeDevices("u1")).toEqual([]);
    noteCodeDevice("u1", "dev_a");
    noteCodeDevice("u2", "dev_b");
    noteCodeDevice("u1", "dev_c");
    noteCodeDevice("u1", "dev_a");
    expect(codeDevices("u1")).toEqual(["dev_c", "dev_a"]);
    expect(codeDevices("u2")).toEqual(["dev_b"]);
    expect(codeDevices("")).toEqual([]);
    // Nothing that could be a credential is kept: ids and account ids only.
    expect(held.get("ke.install.code.devices")).toBe('[["u2","dev_b"],["u1","dev_c"],["u1","dev_a"]]');
    noteCodeDevice("", "dev_x");
    noteCodeDevice("u1", "");
    expect(codeDevices("u1")).toEqual(["dev_c", "dev_a"]);
    for (let n = 0; n < 10; n++) noteCodeDevice("u3", `dev_${n}`);
    expect(codeDevices("u3")).toEqual(["dev_2", "dev_3", "dev_4", "dev_5", "dev_6", "dev_7", "dev_8", "dev_9"]);
    expect(codeDevices("u1")).toEqual([]);
    for (const kept of ["", "1", "{}", '[["u1"]]', '[["u1",7]]', "[[", '["u1","dev_a"]']) {
      held.set("ke.install.code.devices", kept);
      expect(codeDevices("u1"), kept).toEqual([]);
    }
    held.set("ke.install.code.devices", '[["u1","dev_a"],null,["u1",""]]');
    expect(codeDevices("u1")).toEqual(["dev_a"]);
  });

  it("whether the shortcut given a save code was used from this phone: by the device the code belongs to, with no time limit, where this browser keeps it; else by the press, as before (web#297)", () => {
    const d = (id: string, last_used_at: string | null) => ({ id, name: "n", category: "client", client: "shortcut", tier: "save", created_at: "2026-12-01T00:00:00.000Z", last_used_at }) as never;
    const press = "2026-12-13T10:00:00.000Z";
    // The code's own device was used: it counts without a press, and however long before or after one.
    expect(codeShortcutUsed([d("dev_a", "2026-12-13T15:00:00.000Z")], ["dev_a"], null)).toBe(true);
    expect(codeShortcutUsed([d("dev_a", "2026-12-01T00:00:00.000Z")], ["dev_a"], press)).toBe(true);
    // Made and never used.
    expect(codeShortcutUsed([d("dev_a", null)], ["dev_a"], press)).toBe(false);
    // Another phone of the account saved with its own, inside the half hour: not this phone.
    expect(codeShortcutUsed([d("dev_a", null), d("dev_other", "2026-12-13T10:01:00.000Z")], ["dev_a"], press)).toBe(false);
    // Any of the codes this browser was handed.
    expect(codeShortcutUsed([d("dev_a", null), d("dev_b", "2026-12-13T10:01:00.000Z")], ["dev_a", "dev_b"], null)).toBe(true);
    // The device was removed from the account.
    expect(codeShortcutUsed([], ["dev_a"], press)).toBe(false);
    // No device kept here: the press, as before, and nothing without one.
    expect(codeShortcutUsed([d("dev_other", "2026-12-13T10:01:00.000Z")], [], press)).toBe(true);
    expect(codeShortcutUsed([d("dev_other", "2026-12-13T09:00:00.000Z")], [], press)).toBe(false);
    expect(codeShortcutUsed([d("dev_other", "2026-12-13T10:01:00.000Z")], [], null)).toBe(false);
  });

  it("Account's part saw a shortcut of the account used since the press: this phone has the one given a save code, and Today has still to say so once; seen again, nothing changes", () => {
    // A phone that saved with the older one, and one that never saved: the same after it.
    for (const before of [true, false]) {
      held.clear();
      if (before) noteSavedByPage(new Date("2026-12-01T00:00:00.000Z")), noteSaved();
      expect(hasPublished("paste")).toBe(false);
      noteSavedWithCode(new Date("2026-12-13T10:00:00.000Z"));
      expect([savedOnce(), savedWithCode(), hasPublished("paste"), unsaidSince()]).toEqual([true, true, true, "2026-12-13T10:00:00.000Z"]);
      // Today said it.
      noteSaved(true);
      expect(unsaidSince()).toBeNull();
      noteSavedWithCode(new Date("2026-12-13T11:00:00.000Z"));
      expect([hasPublished("paste"), unsaidSince()]).toEqual([true, null]);
    }
  });

  it("a phone Today already saw working: the page leaves it as it is", () => {
    held.set("ke.install.saved", "1");
    noteSavedByPage();
    expect(unsaidSince()).toBeNull();
  });

  it("what is kept there is a time or nothing: anything else is as nothing left to say", () => {
    for (const kept of ["1", "soon", ""]) {
      held.set("ke.install.unsaid", kept);
      expect(unsaidSince(), kept).toBeNull();
    }
  });

  // The card on Today, as InstallCard decides it on an iPhone that was told to have it and where nothing was closed.
  const cardAt = (now: number) => showsCard({ platform: "iphone", dismissed: false, saved: savedOnce() && !stillToSay(now), installed: false });
  const MIN = 60 * 1000;
  const DAY = 24 * 60 * MIN;

  it("nobody was waiting when the page saw the first item in; installing again later, from the fold in Account, does not bring the card on Today back (web#142)", () => {
    const lit = Date.parse("2026-12-06T02:00:00.000Z");
    noteSavedByPage(new Date(lit));
    expect([stillToSay(lit), cardAt(lit)]).toEqual([false, false]);
    // Ten days on, and one minute on: "install it again" is pressed. The press is kept, as every press is.
    for (const later of [lit + 10 * DAY, lit + 10 * DAY + 20 * MIN, lit + MIN]) {
      held.set("ke.install.pressed", "");
      notePressed(new Date(later));
      expect(held.get("ke.install.pressed"), String(later)).toBe(new Date(later).toISOString());
      expect([stillToSay(later + 1000), cardAt(later + 1000)], String(later)).toEqual([false, false]);
    }
  });

  it("someone who pressed, and whom the card is still waiting with when the page sees the first item in, is told once; a press after that moment is not waited on", () => {
    const pressed = Date.parse("2026-12-06T02:00:00.000Z");
    notePressed(new Date(pressed));
    const lit = pressed + 3 * MIN;
    noteSavedByPage(new Date(lit));
    expect([stillToSay(lit + MIN), cardAt(lit + MIN)]).toEqual([true, true]);
    // Pressing again while that one is waited on keeps the first press: still told.
    notePressed(new Date(lit + 2 * MIN));
    expect(stillToSay(lit + 3 * MIN)).toBe(true);
    // Never came to Today while the press counted: nothing is said, and a new press, after the moment, brings nothing back.
    expect([stillToSay(pressed + 31 * MIN), cardAt(pressed + 31 * MIN)]).toEqual([false, false]);
    notePressed(new Date(pressed + 40 * MIN));
    expect([stillToSay(pressed + 41 * MIN), cardAt(pressed + 41 * MIN)]).toEqual([false, false]);
    // Today said it: nothing is left, whatever is pressed.
    held.set("ke.install.pressed", new Date(pressed).toISOString());
    noteSaved();
    expect(stillToSay(lit + MIN)).toBe(false);
  });

  it("before or after is told by the two times alone; the same moment counts as before", () => {
    const at = "2026-12-06T02:00:00.000Z";
    expect(pressedBefore(at, at)).toBe(true);
    expect(pressedBefore(at, "2026-12-06T02:00:00.001Z")).toBe(true);
    expect(pressedBefore("2026-12-06T02:00:00.001Z", at)).toBe(false);
    expect(pressedBefore(null, at)).toBe(false);
    expect(pressedBefore(at, null)).toBe(false);
  });

  it("a browser that keeps nothing: nothing is thrown, and nothing is known", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("refused"); }, setItem: () => { throw new Error("refused"); } });
    expect(() => noteSavedByPage()).not.toThrow();
    expect(savedOnce()).toBe(false);
  });

  it("it is kept once the core has answered, saved or there already, and not before; the page does not bring the app's install entry along for it", () => {
    const page = read("src/save-link/Page.tsx");
    const answer = page.indexOf("if (res && byShortcut(body)) noteSavedByPage();");
    expect(answer).toBeGreaterThan(page.indexOf("const res = await save()"));
    expect(answer).toBeLessThan(page.indexOf("if (!res || left()) return;"));
    // The one place.
    expect(page.split("noteSavedByPage(").length).toBe(2);
    // What is shared is a file with nothing imported; the page takes it from there and not from the app's entry.
    expect(read("src/install-saved.ts")).not.toMatch(/^import |\bfrom "/m);
    for (const f of ["src/save-link/Page.tsx", "src/save-link/link.ts", "src/save-link/main.tsx"]) expect(read(f), f).not.toMatch(/install-entry|components\/InstallEntry/);
  });
});

describe("save by link: the page and its words", () => {
  it("has both languages for every sentence, none empty", () => {
    expect(Object.keys(saveLinkEn).sort()).toEqual(Object.keys(saveLinkZh).sort());
    for (const [k, v] of [...Object.entries(saveLinkZh), ...Object.entries(saveLinkEn)]) expect(v.trim(), k).not.toBe("");
  });

  it("says the sentences of the table, word for word", () => {
    expect(saveLinkZh).toMatchObject({
      saving: "正在存…",
      saved_link: "链接存好了",
      saved_text: "文字存好了",
      saved_link_copied: "剪贴板里的链接已存入",
      saved_text_copied: "剪贴板里的文字已存入",
      paste: "粘贴并存",
      paste_empty: "剪贴板里是空的，这次没有存。先拷好链接或文字，再按一次。",
      paste_unread: "没读到剪贴板。再点一次「粘贴并存」，看到「粘贴」时点它一下。",
      own: "这一页是 KeepEssence 自己的，这次没有存。",
      own_way: "或者回到你要存的内容，再按一次。",
      undo: "撤销",
      undone: "已撤销，这一条没有存。",
      save_back: "存回来",
      back: "回去接着看",
      stay: "这一页可以关掉了。",
      unsure: "没等到回音，不确定存上没有。再试一次就好，不会存两份。",
      unsupported_way: "去你想存的网页，或选中一段文字，打开分享菜单，往下找「存入 KeepEssence」。",
      unsupported_also: "也可以：去你想存的网页，或选中一段文字，打开分享菜单，往下找「存入 KeepEssence」。",
      duplicate: "这个之前已经存过了。",
      signin: "先登录一下。登录完会自动帮你存好，内容没丢。",
      signin_go: "登录",
      failed: "这次没存上，内容还在。",
      again: "再试一次",
      unsupported: "没收到要存的东西。",
      cut: "文字比较长，只存了前 2000 字。",
    });
  });

  it("says the English that was settled", () => {
    expect(saveLinkEn).toMatchObject({
      undo: "Undo",
      undone: "Undone. This wasn’t saved.",
      again: "Try again",
      back: "Go back",
      stay: "You can close this page.",
      saved_link: "Link saved",
      saved_text: "Text saved",
      saved_link_copied: "Link from the clipboard saved",
      saved_text_copied: "Text from the clipboard saved",
      paste: "Paste and save",
      paste_empty: "The clipboard is empty, so nothing was saved this time. Copy a link or some text first, then press again.",
      paste_unread: "Couldn’t read the clipboard. Tap “Paste and save” again, and tap “Paste” when it shows up.",
      own: "This is a KeepEssence page. Nothing was saved this time.",
      own_way: "Or go back to what you want to save and press again.",
      signin: "Sign in and we’ll save this right away.",
      unsure: "We didn’t hear back, so we can’t tell if it saved. Try again — it won’t save twice.",
      unsupported: "Nothing came through to save.",
      unsupported_way: "Go to the page you want to save, or select some text, open the share menu, then scroll down to “存入 KeepEssence”.",
      unsupported_also: "You can also: go to the page you want to save, or select some text, open the share menu, then scroll down to “存入 KeepEssence”.",
    });
  });

  // No sentence of a failure is in the colour of danger, and none is the core's own sentence about what went wrong.
  it("a save that failed is said in the page's own words and in the ordinary colour", () => {
    const code = read("src/save-link/Page.tsx");
    expect(code).not.toContain("errText");
    expect(code).not.toMatch(/class="sentence bad"/);
  });

  it("what was to be saved stays in the address until the core has answered: only then is it taken out", () => {
    const code = read("src/save-link/Page.tsx");
    expect(code).toContain("if (r.result) clearAddress();");
    expect(code).not.toMatch(/writeRecord\([^)]*\)\s*(\|\||&&)\s*[^;]*clearAddress/);
  });

  // W9, for this page's own dictionary: the words the term table says are not used.
  it("uses none of the words that are not used", () => {
    const line = read("design/terms.md").split("\n").find((l) => l.startsWith("不用的词"))!;
    const words = line.replace(/^不用的词（[^）]*）：/, "").replace(/，以及任何比喻。?$/, "").split("、").flatMap((part) => part.replace(/（[^）]*）/g, "").split(/\s*\/\s*|\s+(?=[A-Za-z])/)).map((x) => x.trim().toLowerCase()).filter(Boolean);
    expect(words).toContain("书签");
    expect(words).toContain("bookmark");
    const hits: string[] = [];
    for (const [k, v] of [...Object.entries(saveLinkZh), ...Object.entries(saveLinkEn)]) for (const word of words) if (v.toLowerCase().includes(word)) hits.push(`${k}: ${word}`);
    expect(hits).toEqual([]);
  });

  it("the page is built apart from the app: its own entry, no manifest, and the server is asked not to pass the address on", () => {
    const page = read("save.html");
    expect(page).toContain('src="/src/save-link/main.tsx"');
    expect(page).not.toContain("/src/main.tsx");
    expect(page).not.toContain("manifest.webmanifest");
    expect(page).toContain('<meta name="referrer" content="no-referrer" />');
    expect(read("vite.config.ts")).toContain('save: "save.html"');
  });

  it("the page does nothing but save and take its own save back: these are its only calls to the core", () => {
    const code = read("src/save-link/Page.tsx");
    const calls = [...code.matchAll(/\bapi\.(\w+)\(/g)].map((m) => m[1]).sort();
    expect([...new Set(calls)]).toEqual(["deleteItem", "me", "meta", "save"]);
    // what the address carried is never set as markup and never becomes a link
    expect(code).not.toMatch(/dangerouslySetInnerHTML|innerHTML|href=\{/);
    expect(read("src/save-link/link.ts")).not.toMatch(/\b(document|window|location|fetch)\b\s*[.(]/);
  });
});
