// web#283: what the "+" of a phone's bottom row rests on, below the page. The shipped save functions run here against
// the fake core of this repository (`dev/fake-core.mjs`) in this process, as in `save-retry.test.ts`: what a save
// tells the notice about itself (a link by its host alone, a text by its length, never the words), which items an
// undo may take back, what counts as undone, and from when the ten seconds are counted. Then the notice itself: how
// long it stays, and that it stays while it is held. And the sentences, word for word as they were ruled.
import { Readable } from "node:stream";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { read } from "./helpers";

type Handler = (req: unknown, res: unknown) => Promise<void>;
const fake = vi.hoisted(() => ({ handler: null as null | ((req: unknown, res: unknown) => Promise<void>) }));
vi.mock("node:http", () => {
  const createServer = (handler: Handler) => {
    fake.handler = handler;
    return { listen: () => undefined };
  };
  return { default: { createServer }, createServer };
});

const ORIGIN = "http://core.test";
/** Every request the page made: `"METHOD /path"`. */
let calls: string[];
/** Requests that get no answer at all, by the same name; `once`: only the next one. */
let dropped: { name: RegExp; once: boolean }[];
/** Requests the core carries out and whose answer is lost on its way back. */
let lost: RegExp[];
/** Called with a request's name once the core has answered it, before the page is given the answer. */
let answered: ((name: string) => void) | null;
const kept = new Map<string, string>();

async function upstream(method: string, url: URL, headers: Headers, body: Uint8Array | null): Promise<Response> {
  if (!fake.handler) throw new Error("the fake core is not loaded");
  const req = Object.assign(Readable.from(body ? [Buffer.from(body)] : []), { method, url: url.pathname + url.search, headers: { ...Object.fromEntries(headers.entries()), host: url.host } });
  return new Promise<Response>((resolve, reject) => {
    let status = 200;
    let out: Record<string, string> = {};
    const res = {
      writeHead(s: number, h: Record<string, string | number> = {}) {
        status = s;
        out = Object.fromEntries(Object.entries(h).map(([k, v]) => [k, String(v)]));
      },
      end(data?: Buffer) {
        resolve(new Response(data && status !== 204 ? new Uint8Array(data) : null, { status, headers: out }));
      },
    };
    fake.handler!(req, res).catch(reject);
  });
}
async function standIn(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const url = new URL(String(input), ORIGIN);
  const method = init.method ?? "GET";
  const name = `${method} ${url.pathname}`;
  calls.push(name);
  const drop = dropped.findIndex((d) => d.name.test(name));
  if (drop >= 0) {
    if (dropped[drop].once) dropped.splice(drop, 1);
    throw new TypeError("Failed to fetch");
  }
  const body = typeof init.body === "string" ? new TextEncoder().encode(init.body) : init.body instanceof ArrayBuffer ? new Uint8Array(init.body) : null;
  const res = await upstream(method, url, new Headers(init.headers), body);
  answered?.(name);
  const gone = lost.findIndex((l) => l.test(name));
  if (gone >= 0) {
    lost.splice(gone, 1);
    throw new TypeError("Failed to fetch");
  }
  return res;
}
const hook = (method: string, path: string, body?: unknown) =>
  upstream(method, new URL(path, ORIGIN), new Headers(body === undefined ? {} : { "content-type": "application/json" }), body === undefined ? null : new TextEncoder().encode(JSON.stringify(body)));
const has = async (id: string) => (await upstream("GET", new URL(`/v1/items/${id}`, ORIGIN), new Headers({ authorization: `Bearer ${kept.get("ke.credential")}` }), null)).status !== 404;
const count = async () => ((await (await hook("GET", "/__test/state")).json()) as { counts: { items: number } }).counts.items;

let save: typeof import("../src/save");
let session: typeof import("../src/session");
let lib: typeof import("../src/lib");
let online = true;

beforeAll(async () => {
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  vi.stubGlobal("fetch", standIn);
  vi.stubGlobal("navigator", {
    get onLine() {
      return online;
    },
  });
  const script = "../dev/fake-core.mjs";
  await import(/* @vite-ignore */ script);
  expect(fake.handler, "the fake core did not hand over its request handler").toBeTypeOf("function");
});

beforeEach(async () => {
  calls = [];
  dropped = [];
  lost = [];
  answered = null;
  online = true;
  kept.clear();
  expect((await hook("POST", "/__test/reset", {})).status).toBe(200);
  const res = await hook("POST", "/v1/auth/sessions", { email: "reader@example.com", code: "246810", device_name: "web#283", client: "web", timezone: "Asia/Shanghai" });
  expect(res.status).toBe(201);
  kept.set("ke.credential", ((await res.json()) as { credential: string }).credential);
  // A page opened anew: nothing a page keeps in memory is carried over from the case before.
  vi.resetModules();
  const i18n = await import("../src/i18n");
  save = await import("../src/save");
  session = await import("../src/session");
  lib = await import("../src/lib");
  session.meta.set(await (await upstream("GET", new URL("/v1/meta", ORIGIN), new Headers(), null)).json());
  i18n.setLang("zh");
});
afterEach(() => vi.useRealTimers());

describe("what a save tells the notice", () => {
  it("a link: its host and nothing else of the address (no path, no query, no name or password, no port)", async () => {
    const out = await save.saveText("  https://reader:hunter2@mp.example.org:8443/s/MMAOkaBWHBrW?token=abc#part\n", "web-inbox");
    expect(out.ok).toBe(true);
    expect(out.saved).toMatchObject({ duplicate: false, plain: true, what: { kind: "link", host: "mp.example.org" } });
    expect(out.saved!.item_id).toMatch(/^it_/);
    expect(JSON.stringify(out.saved)).not.toMatch(/hunter2|token|MMAOka|8443/);
  });

  // Ke 复核, web#318 c7677245988: the way round for an address the browser cannot take apart kept the name, the
  // password and the port. The fake core takes none of these, so the function is asked itself.
  it.each([
    ["a port past 65535", "https://reader:hunter2@mp.example.org:99999/s/MMAOka?token=abc#part", "mp.example.org"],
    ["a port that is no number", "https://reader:hunter2@mp.example.org:80a/s/MMAOka?token=abc", "mp.example.org"],
    ["no path, a port past 65535", "http://reader:hunter2@mp.example.org:70000", "mp.example.org"],
    ["an @ in the password", "https://reader:hun@ter2@mp.example.org:99999/s", "mp.example.org"],
    ["an address in brackets", "https://reader:hunter2@[2001:db8::1]:99999/s", "[2001:db8::1]"],
  ])("a link the browser cannot take apart is still its host alone: %s", (_what, address, host) => {
    expect(() => new URL(address)).toThrow();
    expect(save.hostOnly(address)).toBe(host);
  });

  it("a text: its length as a person counts it, after the blanks around it are cut; none of its words", async () => {
    const out = await save.saveText("\n  密码是 hunter2 🙂  \n", "web-inbox");
    // 密 码 是 space h u n t e r 2 space 🙂: thirteen, the face counted once.
    expect(out.saved).toMatchObject({ duplicate: false, plain: true, what: { kind: "text", n: 13 } });
    expect(JSON.stringify(out.saved)).not.toMatch(/hunter2|密码/);
  });

  it("what the core had already: no item of this press to take back", async () => {
    const first = await save.saveText("https://example.com/web-283", "web-inbox");
    const again = await save.saveText("https://example.com/web-283", "web-inbox");
    expect(first.saved!.item_id).toBeTruthy();
    expect(again.ok).toBe(true);
    expect(again.saved).toMatchObject({ duplicate: true, plain: false, what: { kind: "link", host: "example.com" } });
    // The item the core named is the one that was there before: it is not handed on as something to undo.
    expect(again.saved!.item_id).toBeUndefined();
  });

  it("the ten seconds are counted from before the first request left, also when that try's answer was lost", async () => {
    const before = performance.now();
    lost = [/^POST \/v1\/items$/];
    const first = await save.saveText("一段合成的文字。", "web-inbox");
    expect(first.ok).toBe(false);
    expect(first.saved).toBeUndefined();
    const between = performance.now();
    await new Promise((r) => setTimeout(r, 20));
    const second = await save.saveText("一段合成的文字。", "web-inbox");
    expect(second.ok).toBe(true);
    // The second press found the item the first one made: one item, and its span starts at the first press.
    expect(second.saved!.since).toBeGreaterThanOrEqual(before);
    expect(second.saved!.since).toBeLessThanOrEqual(between);
  });

  it("no connection: not saved, and said to be so because nothing left; a try whose answer was lost is not that", async () => {
    online = false;
    dropped = [{ name: /^POST \/v1\/items$/, once: true }];
    const cut = await save.saveText("https://example.com/offline", "web-inbox");
    expect(cut).toMatchObject({ ok: false, offline: true });
    expect(cut.saved).toBeUndefined();
    online = true;
    lost = [/^POST \/v1\/items$/];
    const unsure = await save.saveText("https://example.com/lost", "web-inbox");
    expect(unsure.ok).toBe(false);
    expect(unsure.offline).toBeFalsy();
  });
});

describe("undo", () => {
  const two = async () => {
    const a = (await save.saveText("https://example.com/a", "web-inbox")).saved!.item_id!;
    const b = (await save.saveText("第二段合成的文字。", "web-inbox")).saved!.item_id!;
    return [a, b];
  };

  it("deletes the items of that press, and only those; the lists are read again and the cards are known to be gone", async () => {
    const before = await count();
    const ids = await two();
    const other = (await save.saveText("https://example.com/kept", "web-inbox")).saved!.item_id!;
    const tick = session.refresh.get();
    expect(await save.undoSaved(ids)).toBe(true);
    expect(await has(ids[0])).toBe(false);
    expect(await has(ids[1])).toBe(false);
    expect(await has(other)).toBe(true);
    expect(await count()).toBe(before + 1);
    expect([...session.undone.get()].sort()).toEqual([...ids].sort());
    expect(session.refresh.get()).toBe(tick + 1);
    expect(calls.filter((c) => c.startsWith("DELETE "))).toEqual(ids.map((id) => `DELETE /v1/items/${id}`));
  });

  it("an item that is not there any more is undone: the delete's answer was lost, and the second try finds it gone", async () => {
    const [id] = await two();
    lost = [/^DELETE \/v1\/items\//];
    expect(await save.undoSaved([id])).toBe(false);
    expect(session.undone.get().size).toBe(0);
    // The core did delete it; the page does not know. Pressed again, the core says 404, which is what was asked for.
    expect(await has(id)).toBe(false);
    expect(await save.undoSaved([id])).toBe(true);
    expect([...session.undone.get()]).toEqual([id]);
  });

  it("a delete the core refused leaves the item, says so, and marks nothing as gone; of two, the one that went is not hidden either", async () => {
    const ids = await two();
    const tick = session.refresh.get();
    expect((await hook("POST", "/__test/fail-next", { method: "DELETE", path: `^/v1/items/${ids[1]}$` })).status).toBe(200);
    expect(await save.undoSaved(ids)).toBe(false);
    expect(await has(ids[0])).toBe(false);
    expect(await has(ids[1])).toBe(true);
    expect(session.undone.get().size).toBe(0);
    expect(session.refresh.get()).toBe(tick);
    // Pressed again: the first is gone already (404), the second goes now.
    expect(await save.undoSaved(ids)).toBe(true);
    expect(await has(ids[1])).toBe(false);
  });

  it("the core holds a new item for ten seconds: the page's line between the two sentences is the same", () => {
    expect(save.HOLD_MS).toBe(10000);
  });

  // Found in review (web#318): asked of another account the core answers "not there", and that counted as done.
  it("is the sign-in's that saved them: the page signed out between two deletes, the second is not sent and nothing counts as gone", async () => {
    const ids = await two();
    const tick = session.refresh.get();
    const cred = kept.get("ke.credential")!;
    answered = (name) => name === `DELETE /v1/items/${ids[0]}` && session.dropSession();
    expect(await save.undoSaved(ids)).toBe(false);
    expect(calls.filter((c) => c.startsWith("DELETE "))).toEqual([`DELETE /v1/items/${ids[0]}`]);
    expect(session.undone.get().size).toBe(0);
    expect(session.refresh.get()).toBe(tick);
    // The second is where it was, asked with the credential that saved it.
    kept.set("ke.credential", cred);
    expect(await has(ids[1])).toBe(true);
  });

  it("signed in again while the last delete was on its way: not said to be undone to whoever is here now", async () => {
    const [id] = await two();
    const tick = session.refresh.get();
    answered = (name) => name === `DELETE /v1/items/${id}` && session.keepSession("another", {} as never, {} as never);
    expect(await save.undoSaved([id])).toBe(false);
    expect(session.undone.get().size).toBe(0);
    expect(session.refresh.get()).toBe(tick);
  });
});

describe("the notice", () => {
  // The notice's clock is the window's. It is put there for these cases only, after the app's modules are loaded: with
  // a window in place while they load, some of them would take this for a page and reach for more of it.
  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as { window?: unknown }).window = { setTimeout: (run: () => void, ms: number) => setTimeout(run, ms) };
  });
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it("stays eight seconds by itself; one that waits for something stays until it is replaced", () => {
    const id = lib.notice({ text: "已存入：一张图片", actions: [{ id: "undo", label: "撤销", run: () => undefined }] });
    vi.advanceTimersByTime(7999);
    expect(lib.said.get()?.id).toBe(id);
    vi.advanceTimersByTime(1);
    expect(lib.said.get()).toBeNull();
    const waits = lib.notice({ text: "…", waiting: true }, null);
    vi.advanceTimersByTime(600000);
    expect(lib.said.get()?.id).toBe(waits);
    lib.releaseSaid();
    vi.advanceTimersByTime(600000);
    expect(lib.said.get()?.id).toBe(waits);
  });

  it("does not go while it is held, and counts six seconds from when it is let go", () => {
    const id = lib.notice({ text: "已存入：一张图片" });
    vi.advanceTimersByTime(7000);
    lib.holdSaid();
    vi.advanceTimersByTime(60000);
    expect(lib.said.get()?.id).toBe(id);
    lib.releaseSaid();
    vi.advanceTimersByTime(5999);
    expect(lib.said.get()?.id).toBe(id);
    vi.advanceTimersByTime(1);
    expect(lib.said.get()).toBeNull();
  });

  it("changed where it stands it is the same notice with the time it had; a notice that has gone is not brought back", () => {
    const id = lib.notice({ text: "已存入：一张图片", actions: [{ id: "undo", label: "撤销", run: () => undefined }] });
    vi.advanceTimersByTime(5000);
    lib.renotice(id, { actions: [{ id: "undo", label: "撤销", run: () => undefined, busy: true }] });
    expect(lib.said.get()).toMatchObject({ id, text: "已存入：一张图片", actions: [{ id: "undo", busy: true }] });
    vi.advanceTimersByTime(3000);
    expect(lib.said.get()).toBeNull();
    lib.renotice(id, { text: "不该出现" });
    expect(lib.said.get()).toBeNull();
  });

  // Found in review (web#318): the notice of a save stood on the sign-in page, and before the next account, with "Undo".
  it("is said to one sign-in: signed out or signed in it goes, with what it had to press, and its clock takes no later one away", () => {
    const press = { id: "undo", label: "撤销", run: () => undefined };
    lib.notice({ text: "已存入：链接 mp.example.org", actions: [press] });
    session.dropSession();
    expect(lib.said.get()).toBeNull();
    lib.notice({ text: "没存入：现在没有网络。", bad: true, actions: [{ ...press, id: "retry" }] });
    session.keepSession("another", {} as never, {} as never);
    expect(lib.said.get()).toBeNull();
    // One that waits for something (the system's own "Paste") goes too.
    lib.notice({ text: "…", waiting: true }, null);
    session.dropSession();
    expect(lib.said.get()).toBeNull();
    // What is said after the change is its own: the eight seconds of the one that went do not end it early.
    lib.notice({ text: "一", actions: [press] });
    vi.advanceTimersByTime(7000);
    session.keepSession("another", {} as never, {} as never);
    const later = lib.notice({ text: "二" });
    vi.advanceTimersByTime(7999);
    expect(lib.said.get()?.id).toBe(later);
    vi.advanceTimersByTime(1);
    expect(lib.said.get()).toBeNull();
  });

  it("a newer notice is not taken away by the clock of the one before, and two of one moment are two", () => {
    const first = lib.notice({ text: "一" });
    vi.advanceTimersByTime(7000);
    const second = lib.notice({ text: "二" });
    expect(second).not.toBe(first);
    vi.advanceTimersByTime(7999);
    expect(lib.said.get()?.id).toBe(second);
    // `say` is as it was: five seconds, eight with something to press.
    const plain = lib.say("三");
    vi.advanceTimersByTime(4999);
    expect(lib.said.get()?.id).toBe(plain);
    vi.advanceTimersByTime(1);
    expect(lib.said.get()).toBeNull();
  });

  // web#328: at the top of the screen it stands under the page's first row, wherever that row is on the screen.
  it("stands under the lowest of the first rows that are drawn; with none on the screen it is at the top", () => {
    expect(lib.SAID_UNDER).toBe(".page-title, .page > .back, .item-top, .chat-header");
    expect(lib.saidUnder([])).toBe(0);
    // Today on a phone: the row of the title, the search and the calendar.
    expect(lib.saidUnder([{ height: 44, bottom: 62 }])).toBe(62);
    // An item slid in over Today (761 to 1023 wide): its "Close" and Today's row; the lower of the two.
    expect(lib.saidUnder([{ height: 64, bottom: 92 }, { height: 20.8, bottom: 44.8 }])).toBe(92);
    expect(lib.saidUnder([{ height: 20.8, bottom: 44.8 }, { height: 64, bottom: 92 }])).toBe(92);
    // A row that is not drawn (its page is hidden) does not count, wherever it says it is.
    expect(lib.saidUnder([{ height: 0, bottom: 300 }, { height: 40, bottom: 58 }])).toBe(58);
    // Moved off the top of the screen: nothing to stand under.
    expect(lib.saidUnder([{ height: 44, bottom: -238 }])).toBe(0);
  });

  // web#283 c7679248461: on a phone the notice lies over the top of the page, and is taken away by hand.
  it("a tap takes it away: not one on what is pressed in it, and not a finger held on it", () => {
    expect(lib.tapEndsSaid(false, 80)).toBe(true);
    // A click that came without a press before it (a screen reader's): there is no hold to tell it from.
    expect(lib.tapEndsSaid(false, null)).toBe(true);
    expect(lib.tapEndsSaid(true, 80)).toBe(false);
    expect(lib.tapEndsSaid(true, null)).toBe(false);
    expect(lib.SAID_HOLD_MS).toBe(500);
    expect(lib.tapEndsSaid(false, 499)).toBe(true);
    expect(lib.tapEndsSaid(false, 500)).toBe(false);
    expect(lib.tapEndsSaid(false, 30000)).toBe(false);
  });

  it("a finger moved up on it takes it away: 24 px or more, and more up than across", () => {
    expect(lib.SAID_SWIPE_PX).toBe(24);
    expect(lib.swipeEndsSaid(0, -24)).toBe(true);
    expect(lib.swipeEndsSaid(0, -23)).toBe(false);
    expect(lib.swipeEndsSaid(10, -40)).toBe(true);
    expect(lib.swipeEndsSaid(-39, -40)).toBe(true);
    // Across, or as much across as up; down; not moved.
    expect(lib.swipeEndsSaid(40, -40)).toBe(false);
    expect(lib.swipeEndsSaid(-80, -30)).toBe(false);
    expect(lib.swipeEndsSaid(0, 60)).toBe(false);
    expect(lib.swipeEndsSaid(0, 0)).toBe(false);
  });

  // web#338: a phone that selects a word under a held finger takes that finger from the page (`pointercancel`, and
  // nothing when it lifts), and the notice went while it was held. The browser cases see the unprefixed line at work;
  // the two prefixed ones are an iPhone's, which no case here runs on, so they are held from the style sheet as written.
  it("on a phone a long press selects nothing of it: the three lines browsers know, in the phone's block and nowhere else", () => {
    const css = read("src/styles/app.css");
    // The phone's rules are the one block that starts at "@media (max-width: 760px) {" and ends at the next "}" in column 1.
    const from = css.indexOf("\n@media (max-width: 760px) {\n");
    const to = css.indexOf("\n}\n", from);
    expect(from).toBeGreaterThan(0);
    const rules = css.slice(from, to).split("\n").filter((line) => line.startsWith("  .said {"));
    expect(rules.length).toBe(1);
    const lines = rules[0].slice(rules[0].indexOf("{") + 1, rules[0].lastIndexOf("}")).split(";").map((l) => l.trim());
    for (const line of ["touch-action: none", "-webkit-touch-callout: none", "-webkit-user-select: none", "user-select: none"]) expect(lines).toContain(line);
    // Wider than a phone its words are selected as before.
    const outside = (css.slice(0, from) + css.slice(to)).split("\n").filter((line) => /(^|[\s,])\.said\b[^{]*\{/.test(line));
    expect(outside.length).toBeGreaterThan(0);
    for (const line of outside) expect(line).not.toMatch(/user-select|touch-callout/);
  });

  // web#341: the layer to write in opens under the finger that holds the "+", and the phone's long press comes on it.
  // As above, the prefixed lines are an iPhone's and are held from the style sheet as written.
  it("on a phone a long press selects nothing of the layer to write in but what is in its box; wider, the layer is as it was", () => {
    const css = read("src/styles/app.css");
    const from = css.indexOf("\n@media (max-width: 760px) {\n");
    const to = css.indexOf("\n}\n", from);
    expect(from).toBeGreaterThan(0);
    const phone = css.slice(from, to).split("\n");
    const lines = (start: string) => {
      const rules = phone.filter((line) => line.startsWith(start));
      expect(rules.length).toBe(1);
      return rules[0].slice(rules[0].indexOf("{") + 1, rules[0].lastIndexOf("}")).split(";").map((l) => l.trim());
    };
    for (const line of ["-webkit-touch-callout: none", "-webkit-user-select: none", "user-select: none"]) expect(lines("  .compose-scrim {")).toContain(line);
    for (const line of ["-webkit-touch-callout: default", "-webkit-user-select: text", "user-select: text"]) expect(lines("  .compose-scrim textarea {")).toContain(line);
    const outside = (css.slice(0, from) + css.slice(to)).split("\n").filter((line) => /(^|[\s,])\.compose(-scrim)?\b[^{]*\{/.test(line));
    expect(outside.length).toBeGreaterThan(0);
    for (const line of outside) expect(line).not.toMatch(/user-select|touch-callout/);
  });

  it("taken away by hand it is gone at once, with its clock; the one that came after it is not taken with it", () => {
    const first = lib.notice({ text: "已存入：一张图片", actions: [{ id: "undo", label: "撤销", run: () => undefined }] });
    vi.advanceTimersByTime(3000);
    lib.endSaid(first);
    expect(lib.said.get()).toBeNull();
    // The finger was on the first when the second came (an undo's answer): the press that ends is the first's.
    const second = lib.notice({ text: "已撤销，这一条删掉了，还没被读过。" });
    lib.endSaid(first);
    expect(lib.said.get()?.id).toBe(second);
    // The first's eight seconds are over; the second has its own.
    vi.advanceTimersByTime(7999);
    expect(lib.said.get()?.id).toBe(second);
    vi.advanceTimersByTime(1);
    expect(lib.said.get()).toBeNull();
    // One that waits for something is taken away the same way.
    const waits = lib.notice({ text: "…", waiting: true }, null);
    lib.endSaid(waits);
    expect(lib.said.get()).toBeNull();
  });
});

describe("the sentences, as they were ruled (web#283, 用户体验 12-14; core#141 for the undo)", () => {
  const RULED: [string, string, string][] = [
    ["nav.assistants", "设置", "Settings"],
    ["nav.digest", "每日摘要", "Daily digest"],
    ["nav.digest_short", "摘要", "Digest"],
    ["saved.link", "已存入：链接 {host}", "Saved: link {host}"],
    ["saved.text", "已存入：一段文字（{n} 字）", "Saved: text ({n} character{s:n})"],
    ["saved.image", "已存入：一张图片", "Saved: an image"],
    ["saved.nothing", "剪贴板里没有能存的东西。", "Nothing to save on the clipboard."],
    ["saved.before", "这个之前已经存过了。", "You saved this before."],
    ["saved.undo", "撤销", "Undo"],
    ["saved.write", "写一段", "Write something"],
    ["inbox.write", "写一段", "Write something"],
    ["saved.paste_wait", "再点一下旁边的「粘贴」，就存进来了。{device} 每次都要你点这一下。", "Tap “Paste” next to it and it’s saved. {device} asks for this tap every time."],
    ["saved.paste_wait_plain", "再点一下旁边的「粘贴」，就存进来了。", "Tap “Paste” next to it and it’s saved."],
    // Getting started (用户体验, web#318 c7677262456, then c7679009817): the first step's sentence, written for a
    // phone and since web#285 said at every width (no screen has the two buttons any more). The way "on this page"
    // is the phone's sentence cut down to what holds at every width; its words are 用户体验's to set (web#285).
    ["start.save_body_phone", "复制一个链接或一段文字，回到这里点下面的「+」，就存进来了。想自己写，按住「+」。", "Copy a link or some text, come back here and tap “+” below, and it’s saved. To write your own, press and hold “+”."],
    ["start.way_web_body_phone", "每一页底部的「+」。", "The “+” at the bottom of every page."],
    // From 1024 px a press on the "+" opens the box and reads nothing, and the words say so (用户体验, on web#343,
    // 2026-12-14). The start page's first step says the "on this page" sentence there: the phone's speaks of copying
    // first and of holding, neither of which holds on a desktop.
    ["inbox.plus_name_desk", "存入链接、文字或文件", "Save a link, text or a file"],
    ["start.way_web_body_desk", "点左下角的「+」，把链接或文字贴进去，或者直接写。", "Click “+” at the bottom left, then paste a link or some text, or just write."],
    ["today.nothing_desk", "今天还没存东西。点左下角的「+」，贴一个链接或写一段。", "Nothing saved today yet. Click “+” at the bottom left to paste a link or write something."],
    ["start.way_iphone_body", "在 iPhone 上用 Safari 打开 keepessence.app，点右下角的「+」。带分享菜单的 iPhone App 还不能下载。", "On your iPhone, open keepessence.app in Safari and tap “+” at the bottom right. The iPhone app with its Share menu entry is not available for download yet."],
    ["undo.fresh", "已撤销，这一条删掉了，还没被读过。", "Undone. It’s deleted, and nothing had read it yet."],
    ["undo.late", "已撤销，这一条删掉了。它存进来超过 10 秒，可能已经被读过。", "Undone. It’s deleted. It was in for more than 10 seconds, so it may already have been read."],
    ["undo.failed", "没撤销成，这一条还在。再点一次，或到「今天」里删掉它。", "Couldn’t undo. It’s still there. Try again, or delete it from Today."],
  ];
  it("the sentences written for 1024 px and wider do not say tap", () => {
    for (const [key, text] of Object.entries(en as Record<string, string>)) if (key.endsWith("_desk")) expect(text, key).not.toMatch(/\btap/i);
  });
  it.each(RULED)("%s", (key, inChinese, inEnglish) => {
    expect((zh as Record<string, string>)[key]).toBe(inChinese);
    expect((en as Record<string, string>)[key]).toBe(inEnglish);
  });

  // 用户体验, web#318 c7677262456: an iPad is called an iPad; where it cannot be told which it is, no device is named.
  it("the sentence about the system's Paste names the device it is on, and none where that is not known", async () => {
    const { iosDevice } = await import("../src/install-entry");
    const { t, setLang } = await import("../src/i18n");
    const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
    const IPAD = "Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
    // An iPad that asks for the desktop site says it is a Mac; a Mac has no touch points.
    const AS_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
    const IPOD = "Mozilla/5.0 (iPod touch; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1";
    expect(iosDevice(IPHONE, 5)).toBe("iPhone");
    expect(iosDevice(IPAD, 5)).toBe("iPad");
    expect(iosDevice(AS_MAC, 5)).toBe("iPad");
    expect(iosDevice(AS_MAC, 0)).toBeNull();
    // An iPod touch says "iPhone OS" of its system, and is not an iPhone: no device is named.
    expect(iosDevice(IPOD, 5)).toBeNull();
    expect(iosDevice("Mozilla/5.0 (Linux; Android 14; Pixel 7)", 5)).toBeNull();
    expect(t("saved.paste_wait", { device: "iPad" })).toBe("再点一下旁边的「粘贴」，就存进来了。iPad 每次都要你点这一下。");
    expect(t("saved.paste_wait", { device: "iPhone" })).toBe("再点一下旁边的「粘贴」，就存进来了。iPhone 每次都要你点这一下。");
    setLang("en");
    expect(t("saved.paste_wait", { device: "iPad" })).toBe("Tap “Paste” next to it and it’s saved. iPad asks for this tap every time.");
    expect(t("saved.paste_wait", { device: "iPhone" })).toBe("Tap “Paste” next to it and it’s saved. iPhone asks for this tap every time.");
    for (const words of [zh, en] as Record<string, string>[]) {
      expect(words["saved.paste_wait"].match(/\{(\w+)\}/g)).toEqual(["{device}"]);
      expect(words["saved.paste_wait_plain"]).not.toMatch(/\{|iPhone|iPad/);
    }
  });

  it("the notice of a save shows a host or a length, never a place for the words themselves", () => {
    for (const words of [zh, en] as Record<string, string>[]) {
      expect(words["saved.link"].match(/\{(\w+)\}/g)).toEqual(["{host}"]);
      expect(words["saved.text"].match(/\{(\w+)\}/g)).toEqual(["{n}"]);
      expect(words["saved.image"]).not.toMatch(/\{/);
    }
  });
});
