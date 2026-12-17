// web#444. What the site published (`/ios/latest.json`) was read once and kept to the visit's end. A page opened while
// the site published the shortcut that saves through the web page went on drawing that one's plain download after the
// site had changed to the shortcut that takes a save code, and the download then fetched the new shortcut with no code
// handed over. Now the site is asked once more each time the page comes back to the front, also where a reading is
// kept (`publishedAgain`; `usePublished` calls it from `useFront`, never from a timer).
//   - Read: the answer is what is kept from then on, and every part that draws by it is told.
//   - The same file again: the reading that was kept is handed out, the very same one, so nothing is drawn anew.
//   - Not read while a reading is kept (the request failed, the answer was not a 200, what came is not the file, or no
//     answer within five seconds): the reading stays, nothing changes, and the next coming back asks again (KE v2 cto,
//     2026-12-17: someone comes back to the page at every step of installing, and a moment without the network is not
//     to take the steps away).
//   - A request that itself failed, while a reading is kept, is sent once more inside the same five seconds before the
//     asking counts as not read (the last describe here).
//   - Not read with nothing kept: as it was (web#428, web#429; tests/install-entry.test.ts).
// What is drawn is held in a browser (e2e/install-entry.spec.ts, e2e/install-connect.spec.ts).
import { afterEach, describe, expect, it, vi } from "vitest";
import { LATEST_PATH, UNREAD, type Published } from "../src/install-entry";
import { read } from "./helpers";

/** The site's answer to one request: handed the signal the page sent with it, when it sent one. */
type Answer = (signal?: AbortSignal) => Promise<Response>;
const file = (body: unknown, status = 200): Answer => () => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
const text = (body: string, status = 200, type = "text/html"): Answer => () => Promise.resolve(new Response(body, { status, headers: { "content-type": type } }));
/**
 * An answer that does not come until it is given. `deaf` or not, it is given what the page sent with the request; one
 * that is not deaf fails the moment the page gives the request up, as a browser's does.
 */
const held = (deaf = false) => {
  let give!: (r: Response) => void;
  const signals: (AbortSignal | undefined)[] = [];
  const answer: Answer = (signal) =>
    new Promise<Response>((done, fail) => {
      give = done;
      signals.push(signal);
      if (!deaf) signal?.addEventListener("abort", () => fail(new DOMException("The operation was aborted.", "AbortError")));
    });
  return { answer, give: (body: unknown, status = 200) => give(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })), signals };
};
/** A page opened anew that has asked nothing yet; the site answers each request in turn as given, and the last answer from then on. */
const opened = async (...answers: Answer[]) => {
  const asked: unknown[] = [];
  vi.stubGlobal("fetch", (at: unknown, init?: RequestInit) => {
    asked.push(at);
    return answers[Math.min(asked.length, answers.length) - 1](init?.signal ?? undefined);
  });
  vi.resetModules();
  return { fresh: await import("../src/install-entry"), asked };
};
/** What every part that draws by the reading was told, in order. */
const hears = (fresh: { onPublished(tell: (site: Published) => void): () => void }) => {
  const heard: Published[] = [];
  return { heard, stop: fresh.onPublished((site) => void heard.push(site)) };
};

const ICLOUD = "https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef";
const WEB = { schema: 1, revision: "r7.8", seq: 708, way: "web" };
const CONNECT = { schema: 1, revision: "r8.5", seq: 805, way: "connect" };
const READ_WEB: Published = { icloud: null, way: "web", unread: false };
const READ_CONNECT: Published = { icloud: null, way: "connect", unread: false };

// The ways of not being read, each by more than one face. `sent`: how many requests one asking makes of it while a
// reading is kept.
const NOT_READ: [kind: string, face: string, answer: Answer, sent: number][] = [
  ["the request fails", "no network", () => Promise.reject(new TypeError("Failed to fetch")), 2],
  ["the request fails", "the connection is lost (Safari's word)", () => Promise.reject(new TypeError("Load failed")), 2],
  ["the answer is not 200", "404", text("no", 404, "text/plain"), 1],
  ["the answer is not 200", "500", text("", 500, "text/plain"), 1],
  ["the answer is not 200", "503 that carries a whole file", file(CONNECT, 503), 1],
  ["what comes is not the file", "a page of the site in its place", text("<!doctype html><p>the page"), 1],
  ["what comes is not the file", "nothing", text("", 200, "application/json"), 1],
  ["what comes is not the file", "a file cut short", text('{"schema": 1, "way": "conn', 200, "application/json"), 1],
  ["what comes is not the file", "JSON that says nothing", file(null), 1],
  ["what comes is not the file", "JSON that is a list", file([{ way: "connect" }]), 1],
  ["what comes is not the file", "JSON that is a bare word", file("connect"), 1],
];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("install entry: the site is asked again at a coming back, also where a file was read (web#444)", () => {
  it("a reading that is kept is handed out without asking, as it was; asked again, one request goes to the site, and the answer is what is kept from then on", async () => {
    const { fresh, asked } = await opened(file(WEB), file(CONNECT));
    const first = await fresh.published();
    expect(first).toEqual(READ_WEB);
    for (let n = 0; n < 3; n++) expect(await fresh.published()).toBe(first);
    expect(asked).toEqual([LATEST_PATH]);
    const { heard } = hears(fresh);
    const second = await fresh.publishedAgain();
    expect(asked).toEqual([LATEST_PATH, LATEST_PATH]);
    expect(second).toEqual(READ_CONNECT);
    // Kept, told once to whoever draws by it, and handed out from now on with no further request.
    expect(fresh.publishedNow()).toBe(second);
    expect(heard).toEqual([second]);
    expect(heard[0]).toBe(second);
    for (let n = 0; n < 3; n++) expect(await fresh.published()).toBe(second);
    expect(await fresh.icloudLink()).toBeNull();
    expect(asked).toHaveLength(2);
  });

  it("each asking again is one request, in the order the site answers: web, the share link added, connect, back to web", async () => {
    const { fresh, asked } = await opened(file(WEB), file({ ...WEB, icloud: ICLOUD }), file(CONNECT), file(WEB));
    await fresh.published();
    const { heard } = hears(fresh);
    expect(await fresh.publishedAgain()).toEqual({ icloud: ICLOUD, way: "web", unread: false });
    expect(await fresh.icloudLink()).toBe(ICLOUD);
    expect(await fresh.publishedAgain()).toEqual(READ_CONNECT);
    expect(await fresh.publishedAgain()).toEqual(READ_WEB);
    expect(asked).toHaveLength(4);
    expect(heard.map((p) => `${p.way}${p.icloud ? "+link" : ""}`)).toEqual(["web+link", "connect", "web"]);
    expect(fresh.publishedNow()).toBe(heard[2]);
  });

  it("the same file again changes nothing: the reading that was kept is handed out, the very same one, to whoever asked and to whoever draws by it", async () => {
    // What the page reads of the file is the same though the file is not, byte for byte: only `way` and `icloud` count.
    const { fresh, asked } = await opened(file({ ...WEB, icloud: ICLOUD }), file({ icloud: ICLOUD, way: "web", schema: 1, revision: "r7.9", seq: 709, released: "2026-12-18" }));
    const kept = await fresh.published();
    const a = hears(fresh);
    const b = hears(fresh);
    for (let n = 0; n < 4; n++) {
      expect(await fresh.publishedAgain()).toBe(kept);
      expect(fresh.publishedNow()).toBe(kept);
    }
    expect(asked).toHaveLength(5);
    // A part that sets what it was told as its state sets the value it already has: it is not drawn anew.
    for (const { heard } of [a, b]) {
      expect(heard).toHaveLength(4);
      for (const told of heard) expect(told).toBe(kept);
    }
  });

  it.each(NOT_READ)("%s (%s) while a reading is kept: the reading stays as it was, nobody is handed the stand-in, and the next asking goes to the site again", async (_kind, _face, answer, sent) => {
    const { fresh, asked } = await opened(file(WEB), ...Array<Answer>(sent).fill(answer), file(CONNECT));
    const kept = await fresh.published();
    const { heard } = hears(fresh);
    const got = await fresh.publishedAgain();
    expect(got).toBe(kept);
    expect(got.unread).toBe(false);
    expect(fresh.publishedNow()).toBe(kept);
    expect(heard).toEqual([kept]);
    expect(heard[0]).toBe(kept);
    expect(asked).toHaveLength(1 + sent);
    // Handed out as before, with no request: what could not be read is not asked for again until the next coming back.
    expect(await fresh.published()).toBe(kept);
    expect(asked).toHaveLength(1 + sent);
    // The next coming back: asked again, and what is read then is kept.
    expect(await fresh.publishedAgain()).toEqual(READ_CONNECT);
    expect(asked).toHaveLength(2 + sent);
    expect(fresh.publishedNow()).toEqual(READ_CONNECT);
  });

  it.each(NOT_READ)("%s (%s) with nothing kept: not read, as it was; asked again and still so, it is the stand-in each time and nothing is kept", async (_kind, _face, answer) => {
    const { fresh, asked } = await opened(answer, answer, file(CONNECT));
    const { heard } = hears(fresh);
    expect(await fresh.published()).toBe(UNREAD_OF(fresh));
    expect(fresh.publishedNow()).toBeNull();
    // By "try again", or at a coming back: one request, with nothing in it that waits or tries a second time.
    expect(await fresh.publishedAgain()).toBe(UNREAD_OF(fresh));
    expect(fresh.publishedNow()).toBeNull();
    expect(asked).toHaveLength(2);
    expect(heard.map((p) => p.unread)).toEqual([true, true]);
    expect(await fresh.publishedAgain()).toEqual(READ_CONNECT);
    expect(asked).toHaveLength(3);
  });

  it("no answer within five seconds while a reading is kept: the asking is given up and its request dropped, the reading stays, and an answer that comes after all changes nothing", async () => {
    vi.useFakeTimers();
    const slow = held();
    const { fresh, asked } = await opened(file(WEB), slow.answer, file(CONNECT));
    expect(fresh.REREAD_MS).toBe(5000);
    const kept = await fresh.published();
    const { heard } = hears(fresh);
    let got: Published | undefined;
    void fresh.publishedAgain().then((p) => void (got = p));
    await vi.advanceTimersByTimeAsync(4999);
    // Still waited for: nothing handed out, nothing told, and what is drawn is drawn by the reading that is kept.
    expect(got).toBeUndefined();
    expect(heard).toEqual([]);
    expect(fresh.publishedNow()).toBe(kept);
    expect(slow.signals[0]!.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(got).toBe(kept);
    expect(heard).toEqual([kept]);
    expect(fresh.publishedNow()).toBe(kept);
    expect(slow.signals[0]!.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    // The site answers after all: nobody is waiting for it.
    slow.give(CONNECT);
    await vi.advanceTimersByTimeAsync(60000);
    expect(fresh.publishedNow()).toBe(kept);
    expect(heard).toHaveLength(1);
    expect(asked).toHaveLength(2);
    // The next coming back sends a request of its own, and does not wait behind the one that never ended.
    expect(await fresh.publishedAgain()).toEqual(READ_CONNECT);
    expect(asked).toHaveLength(3);
  });

  it("five seconds is the page's own count: a request the browser does not drop is given up all the same, and the file it brings later is not taken", async () => {
    vi.useFakeTimers();
    const slow = held(true);
    const { fresh } = await opened(file(WEB), slow.answer, file(WEB));
    const kept = await fresh.published();
    const { heard } = hears(fresh);
    let got: Published | undefined;
    void fresh.publishedAgain().then((p) => void (got = p));
    await vi.advanceTimersByTimeAsync(5000);
    expect(got).toBe(kept);
    slow.give(CONNECT);
    await vi.advanceTimersByTimeAsync(0);
    expect(fresh.publishedNow()).toBe(kept);
    expect(heard).toEqual([kept]);
    // And an asking begun after that is not ended by it either.
    expect(await fresh.publishedAgain()).toBe(kept);
  });

  it("an answer just inside five seconds is read, and the count is taken away with it: nothing is left that would fire later", async () => {
    vi.useFakeTimers();
    const slow = held();
    const { fresh } = await opened(file(WEB), slow.answer);
    await fresh.published();
    let got: Published | undefined;
    void fresh.publishedAgain().then((p) => void (got = p));
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(4999);
    slow.give(CONNECT);
    await vi.advanceTimersByTimeAsync(0);
    expect(got).toEqual(READ_CONNECT);
    expect(slow.signals[0]!.aborted).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(fresh.publishedNow()).toBe(got);
  });

  it("with nothing kept an asking is waited for as long as it takes, as it was: no count of five seconds, nothing sent with the request that could drop it", async () => {
    vi.useFakeTimers();
    for (const ask of ["published", "publishedAgain"] as const) {
      const slow = held();
      const { fresh, asked } = await opened(slow.answer);
      let got: Published | undefined;
      void fresh[ask]().then((p) => void (got = p));
      expect(vi.getTimerCount(), ask).toBe(0);
      await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
      expect(got, ask).toBeUndefined();
      expect(slow.signals, ask).toEqual([undefined]);
      slow.give(WEB);
      await vi.advanceTimersByTimeAsync(0);
      expect(got, ask).toEqual(READ_WEB);
      expect(asked, ask).toHaveLength(1);
    }
  });

  it("several parts on one page, each back at the front: one request for all of them, and all are told the one new reading; whoever asks meanwhile is handed it too, not the reading before it", async () => {
    const slow = held();
    const { fresh, asked } = await opened(file(WEB), slow.answer);
    const kept = await fresh.published();
    const parts = [hears(fresh), hears(fresh), hears(fresh)];
    const back = [fresh.publishedAgain(), fresh.publishedAgain(), fresh.publishedAgain()];
    // The look for the first save, and the share link, asked for while the answer is on its way.
    const meanwhile = fresh.published();
    const link = fresh.icloudLink();
    expect(asked).toHaveLength(2);
    // Until the answer is in, what is drawn is drawn by the reading that is kept, and nobody was told anything.
    expect(fresh.publishedNow()).toBe(kept);
    for (const { heard } of parts) expect(heard).toEqual([]);
    slow.give({ ...CONNECT, icloud: ICLOUD });
    const got = await Promise.all([...back, meanwhile]);
    expect(got[0]).toEqual({ icloud: ICLOUD, way: "connect", unread: false });
    for (const p of got) expect(p).toBe(got[0]);
    expect(await link).toBe(ICLOUD);
    for (const { heard } of parts) {
      expect(heard).toHaveLength(1);
      expect(heard[0]).toBe(got[0]);
    }
    expect(asked).toHaveLength(2);
    // Once it is in, nothing goes by the old reading: every way of asking gives the new one, with no request.
    expect(fresh.publishedNow()).toBe(got[0]);
    expect(await fresh.published()).toBe(got[0]);
    expect(asked).toHaveLength(2);
  });

  it("whoever asks while an asking that cannot read the file is on its way is handed the reading that is kept, never the stand-in", async () => {
    const slow = held();
    const { fresh, asked } = await opened(file(CONNECT), slow.answer);
    const kept = await fresh.published();
    const back = fresh.publishedAgain();
    const meanwhile = fresh.published();
    slow.give("no", 404);
    expect(await back).toBe(kept);
    expect(await meanwhile).toBe(kept);
    expect(asked).toHaveLength(2);
  });

  it("a part that left the page is told nothing more; the others still are", async () => {
    const { fresh } = await opened(file(WEB), file(CONNECT), file(WEB));
    await fresh.published();
    const stays = hears(fresh);
    const leaves = hears(fresh);
    await fresh.publishedAgain();
    leaves.stop();
    await fresh.publishedAgain();
    expect(leaves.heard.map((p) => p.way)).toEqual(["connect"]);
    expect(stays.heard.map((p) => p.way)).toEqual(["connect", "web"]);
  });

  it("nothing asks by itself: with a reading kept an hour goes by, before an asking again and after it, with no request and no timer", async () => {
    vi.useFakeTimers();
    const { fresh, asked } = await opened(file(WEB), file(CONNECT));
    await fresh.published();
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(asked).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
    await fresh.publishedAgain();
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(asked).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
    const source = read("src/install-entry.ts");
    expect(source).not.toMatch(/setInterval/);
    // The one `setTimeout` of the file's asking is the request's own five seconds.
    const asking = source.slice(source.indexOf("export const REREAD_MS"), source.indexOf("export const icloudLink"));
    expect(asking.match(/setTimeout\(/g)).toHaveLength(1);
    expect(asking).toContain("    const over = setTimeout(() => {\n      stop.abort();\n      done(UNREAD);\n    }, within);\n");
    expect(asking).toContain("      clearTimeout(over);\n");
    expect(asking).toContain("  const asking: Promise<Published> = request(kept ? REREAD_MS : undefined).then((p) => {\n");
  });
});

/** The stand-in of the module loaded for this case (each case loads the module anew). */
function UNREAD_OF(fresh: { UNREAD: Published }): Published {
  expect(fresh.UNREAD).toEqual(UNREAD);
  return fresh.UNREAD;
}

describe("install entry: the parts that draw by what the site published, at a coming back (web#444)", () => {
  const entry = () => read("src/components/InstallEntry.tsx");
  const stretch = (from: string, to: string) => {
    const all = entry();
    const at = all.indexOf(from);
    const end = all.indexOf(to, at + 1);
    expect(at, from).toBeGreaterThan(-1);
    expect(end, to).toBeGreaterThan(at);
    return all.slice(at, end);
  };
  const hook = () => stretch("export function usePublished<", "/**\n * The folded part under the button.");
  const card = () => stretch("export function InstallCard(", "/**\n * The same entry as a standing part");
  const section = () => stretch("export function InstallSection(", "/** On the approval page: how long");

  it("every coming back asks the site again, whether or not a file was read; it is the one hook's, by `useFront`, and nothing in it asks by a timer", () => {
    expect(hook()).toContain("  useFront(on, () => {\n    setLate(null);\n    again();\n  });");
    expect(hook()).toContain("    void publishedAgain();\n");
    // Not only where nothing was read: that was the rule before, and is what left an open page with the old file.
    expect(hook()).not.toMatch(/if \(!publishedNow\(\)\) (ask|again)\(/);
    expect(hook().match(/publishedAgain\(\)/g)).toHaveLength(1);
    expect(hook().match(/useFront\(/g)).toHaveLength(1);
    expect(hook()).not.toMatch(/setInterval|setTimeout|useWatch/);
    // `useFront` is what it was: this change asks through it and does not touch it.
    expect(read("src/lib.ts")).toContain("export function useFront(on: boolean, ask: () => void) {");
    // Nowhere else in the app is the site asked again.
    for (const file of ["src/components/OldShortcut.tsx", "src/components/InstallPaste.tsx", "src/pages/Today.tsx", "src/pages/AccountPage.tsx", "src/main.tsx"]) expect(read(file), file).not.toContain("publishedAgain");
    expect(entry().match(/publishedAgain\(\)/g)).toHaveLength(1);
  });

  it("while the answer is on its way nothing that is drawn changes: the part is not made busy where a file was read, and `busy` is drawn by nothing but the button of `Unread`", () => {
    expect(hook()).toContain("  const again = () => {\n    if (!publishedNow()) setBusy(true);\n    void publishedAgain();\n  };\n");
    expect(hook().match(/setBusy\(true\)/g)).toHaveLength(1);
    // What the part knows is set in one place after it came onto the page: when an answer is told. Not when it is asked.
    expect(hook().match(/setKnown\(/g)).toHaveLength(2);
    expect(hook()).toContain("    const now = publishedNow();\n    setKnown(now ?? undefined);\n");
    // Who takes `busy`: the part in Account alone, and it hands it to `Unread` and to nothing else.
    expect(card()).toContain("const { site, late: answer, settle } = usePublished(");
    expect(section()).toContain('const { site, busy, again } = usePublished(where === "iphone" && out);');
    expect(read("src/components/OldShortcut.tsx")).toContain("const { site } = usePublished(old);");
    expect(section().match(/\bbusy\b/g)).toHaveLength(5);
    expect(section().match(/<Unread (small )?busy=\{busy\} again=\{again\} \/>/g)).toHaveLength(2);
    const unread = stretch("function Unread(", "/** The published file, as a link that downloads it under its name. */");
    expect(unread.match(/\bbusy\b/g)).toHaveLength(3);
    expect(unread).toContain("disabled={busy}");
  });

  it("every part is told every answer, whichever part asked, and takes it in one go: what a late answer does to the card is set with the reading, not after it", () => {
    expect(hook()).toContain("    return onPublished((v) => {\n      if (first.current) setLate(lateNow.current?.() || null);\n      first.current = false;\n      setBusy(false);\n      setKnown(v);\n    });\n  }, [on]);\n");
    // Nothing waits on the asking's own promise: a part that did not ask would hear nothing that way.
    expect(hook()).not.toMatch(/\.then\(/);
    const source = read("src/install-entry.ts");
    expect(source).toContain("    for (const tell of [...told]) tell(now);\n    return now;\n");
    expect(source).toContain("export function onPublished(tell: (site: Published) => void): () => void {\n  told.add(tell);\n  return () => void told.delete(tell);\n}");
  });

  it("the links that fetch the shortcut are plain links as they were: no press is taken from the browser, and nothing is asked at a press", () => {
    const all = entry();
    expect(all).toContain('return <a class={cls} href={SHORTCUT_PATH} download={SHORTCUT_FILE} data-testid={id} data-way="download" onClick={onPress}>{label}</a>;');
    expect(all.match(/href=\{SHORTCUT_PATH\} download=\{SHORTCUT_FILE\}/g)).toHaveLength(3);
    const iphone = stretch("function IPhone(", "/** The Android phone's part");
    expect(iphone).not.toMatch(/preventDefault|published\(|publishedAgain|publishedNow/);
  });
});

// One more try inside the five seconds (web#444). The moment a phone's browser is back in front is the moment a request
// most often fails for want of the network. While a reading is kept, a request that itself failed is sent once more,
// at once, before the asking counts as not read. Only such a one: not an answer of any kind, not a request given up
// when the five seconds ran out, and nothing where no reading is kept.
describe("install entry: a request that itself failed is sent once more inside the five seconds (web#444)", () => {
  const fails: Answer = () => Promise.reject(new TypeError("Load failed"));
  /** A request that fails when it is told to. */
  const failing = () => {
    let fail!: (why: unknown) => void;
    const answer: Answer = () => new Promise<Response>((_done, failed) => void (fail = failed));
    return { answer, fail: () => fail(new TypeError("Load failed")) };
  };

  it("the request fails and the second one brings another file: it is read, as if nothing had failed; two requests for the one asking, and everyone is told once", async () => {
    const { fresh, asked } = await opened(file(WEB), fails, file(CONNECT));
    await fresh.published();
    const { heard } = hears(fresh);
    const got = await fresh.publishedAgain();
    expect(got).toEqual(READ_CONNECT);
    expect(asked).toEqual([LATEST_PATH, LATEST_PATH, LATEST_PATH]);
    expect(fresh.publishedNow()).toBe(got);
    expect(heard).toEqual([got]);
  });

  it("the request fails and the second one brings the same file: the reading that was kept, the very same one", async () => {
    const { fresh, asked } = await opened(file(WEB), fails, file(WEB));
    const kept = await fresh.published();
    expect(await fresh.publishedAgain()).toBe(kept);
    expect(asked).toHaveLength(3);
  });

  it("it fails twice: not read, the reading stays; one more try and no third, and the file the site would have had for a third request is not asked for until the next coming back", async () => {
    const { fresh, asked } = await opened(file(WEB), fails, fails, file(CONNECT));
    const kept = await fresh.published();
    expect(await fresh.publishedAgain()).toBe(kept);
    expect(asked).toHaveLength(3);
    expect(fresh.publishedNow()).toBe(kept);
    expect(await fresh.publishedAgain()).toEqual(READ_CONNECT);
    expect(asked).toHaveLength(4);
  });

  it.each([
    ["a 404", text("no", 404, "text/plain")],
    ["a 503", text("", 503, "text/plain")],
    ["a page of the site in the file's place", text("<!doctype html><p>the page")],
    ["a file cut short", text('{"schema": 1, "way": "conn', 200, "application/json")],
    ["JSON that is a list", file([{ way: "connect" }])],
  ] as [string, Answer][])("an answer is an answer: %s is not asked for a second time", async (_face, answer) => {
    const { fresh, asked } = await opened(file(WEB), answer, file(CONNECT));
    const kept = await fresh.published();
    expect(await fresh.publishedAgain()).toBe(kept);
    expect(asked).toHaveLength(2);
  });

  it("the second request is sent at once, with what the first was sent with, and has what is left of the five seconds, not five of its own", async () => {
    vi.useFakeTimers();
    const first = failing();
    const second = held();
    const { fresh, asked } = await opened(file(WEB), first.answer, second.answer, file(CONNECT));
    const kept = await fresh.published();
    let got: Published | undefined;
    void fresh.publishedAgain().then((p) => void (got = p));
    await vi.advanceTimersByTimeAsync(3000);
    expect(asked).toHaveLength(2);
    first.fail();
    await vi.advanceTimersByTimeAsync(0);
    // Sent again without waiting: no timer but the five seconds' own.
    expect(asked).toHaveLength(3);
    expect(vi.getTimerCount()).toBe(1);
    expect(got).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1999);
    expect(got).toBeUndefined();
    expect(second.signals[0]!.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    // Five seconds after the asking began, not after the second request did.
    expect(got).toBe(kept);
    expect(second.signals[0]!.aborted).toBe(true);
    expect(asked).toHaveLength(3);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60000);
    expect(asked).toHaveLength(3);
  });

  it("a request given up when the five seconds ran out is not sent again", async () => {
    vi.useFakeTimers();
    const slow = held();
    const { fresh, asked } = await opened(file(WEB), slow.answer, file(CONNECT));
    const kept = await fresh.published();
    let got: Published | undefined;
    void fresh.publishedAgain().then((p) => void (got = p));
    await vi.advanceTimersByTimeAsync(5000);
    expect(got).toBe(kept);
    await vi.advanceTimersByTimeAsync(60000);
    expect(asked).toHaveLength(2);
  });

  it("with nothing kept there is no second try: one request for one asking, as it was, at the first asking and at \"try again\"", async () => {
    const { fresh, asked } = await opened(fails, fails, file(WEB));
    expect((await fresh.published()).unread).toBe(true);
    expect(asked).toHaveLength(1);
    expect((await fresh.publishedAgain()).unread).toBe(true);
    expect(asked).toHaveLength(2);
    expect(await fresh.publishedAgain()).toEqual(READ_WEB);
    expect(asked).toHaveLength(3);
  });

  it("it is the one place that tries again, and it tries once", () => {
    const source = read("src/install-entry.ts");
    const asking = source.slice(source.indexOf("export const REREAD_MS"), source.indexOf("export const icloudLink"));
    expect(asking).toContain("    (signal ? send(signal).catch((failed) => (signal.aborted ? Promise.reject(failed) : send(signal))) : send())\n      .then((res) => (res.ok ? res.json() : null))\n      .then(publishedOf, () => UNREAD);\n");
    expect(asking.match(/\.catch\(/g)).toHaveLength(1);
    expect(asking.match(/send\(/g)).toHaveLength(3);
    expect(asking.match(/fetch\(/g)).toHaveLength(1);
  });
});
