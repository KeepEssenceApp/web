// web#49 (internal-qa#123): a save whose answer is lost is not "not saved", and saving the same thing again does not
// add a second item. The shipped save functions run here against the fake core of this repository (`dev/fake-core.mjs`),
// in this process: its own request handler is called, nothing listens on a port. What is read is what the two pages
// render (`combine()` of what `saveText` and `saveFile` give back), what the fake core holds afterwards, and the
// `Idempotency-Key` each save carried on the wire.
import { Readable } from "node:stream";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { read } from "./helpers";

type Lang = "zh" | "en";
type Text = Record<Lang, string>;

/** The fake core starts a server when it is loaded. Here it is handed a server that keeps the handler and never listens. */
type Handler = (req: unknown, res: unknown) => Promise<void>;
const fake = vi.hoisted(() => ({ handler: null as null | ((req: unknown, res: unknown) => Promise<void>) }));
vi.mock("node:http", () => {
  const createServer = (handler: Handler) => {
    fake.handler = handler;
    return { listen: () => undefined };
  };
  return { default: { createServer }, createServer };
});

/** The sentences of the shared rules, taken from the contract copy and not typed again. */
const rule = (key: string): Text => {
  const m = read("contract/openapi.yaml").match(new RegExp(`^ {4}${key}: \\{ zh: "(.*)", en: "(.*)" \\}$`, "m"));
  if (!m) throw new Error(`save_messages.${key} is not in the contract copy`);
  return { zh: m[1], en: m[2] };
};
const SAVED = rule("saved");
const DUPLICATE = rule("duplicate");

/** What the pages are to show, written out so that a reader sees the sentences themselves. */
const WORDS = {
  zh: {
    saved: "已存入。",
    duplicate: "之前存过了，没有重复存。",
    unsure: "不确定有没有存入，再存一次不会重复。",
    offline: "没存入：连不上，请稍后再试。",
    failed: "没存入：出错了，请稍后再试。",
    /** What the fake core, like the real one, gives as its sentence with a 500. The page does not show it (web#212). */
    cores: "核心出了问题。",
  },
  en: {
    saved: "Saved.",
    duplicate: "Already saved. Nothing was added.",
    unsure: "Not sure whether this was saved. Saving it again will not add it twice.",
    offline: "Not saved: No connection. Try again later.",
    failed: "Not saved: Something went wrong. Try again later.",
    cores: "Something went wrong in the core.",
  },
} as const;

const NOTE = "一段合成的文字，从收件区存入。Synthetic note.";
const ADDRESS = "https://example.com/web-49";
/**
 * A Markdown file as the user picked it. A page keeps the `File` for as long as it waits to be tried again, and a try
 * of the same file is a try with that same `File`: so a case makes its file once and saves that one again.
 */
const markdown = (name = "note.md", words = "一段文字，作为文件存入。") => new File([`# 合成的 Markdown\n\n${words}\n`], name, { type: "text/markdown" });

/** What stands between the page and the core for one request to `POST /v1/items`. */
type Fault =
  /** The core carries the request out; the page gets this instead of the core's answer. */
  | { after: Answer }
  /** The request does not reach the core; the page gets this. */
  | { before: Answer };
/** `"drop"`: no answer at all, the request fails in the browser. */
type Answer = { status: number; type: string; body: string } | "drop";
const PAGE = '<!doctype html>\n<html><head><meta charset="utf-8"><title>Synthetic page</title></head><body><p>synthetic gateway page</p></body></html>\n';
const HTML_200: Answer = { status: 200, type: "text/html", body: PAGE };
const HTML_502: Answer = { status: 502, type: "text/html", body: PAGE };
/** The core's own answer while a request under the same key is still being carried out (core `services/guard.ts`). */
const conflict = (lang: Lang): Answer => ({
  status: 409,
  type: "application/json",
  body: JSON.stringify({ error: { code: "conflict", message: lang === "zh" ? "同一个 Idempotency-Key 的请求还在处理中。" : "A request with the same Idempotency-Key is still in progress." } }),
});

interface Seen {
  /** What was being saved: `text`, `link`, `file` or `image`. */
  kind: string;
  /** The `Idempotency-Key` the request carried. */
  key: string;
  /** The status the fake core answered with, or `null` when the request did not reach it. */
  upstream: number | null;
  /** The item the fake core named in its answer. */
  item: string | null;
  /** The sentence the fake core gave with an answer that is not a save (`error.message`). */
  reason: string | null;
}
/** Every `POST /v1/items` the page made, in order. */
let seen: Seen[];
/** The faults still to apply, one for each `POST /v1/items` in order. `null`: let it through. */
let faults: (Fault | null)[];
/** Requests other than `POST /v1/items` that get no answer: `"METHOD /path"`. */
let dropped: string[];
/** Every request the page made: `"METHOD /path"`. */
let calls: string[];

const ORIGIN = "http://core.test";

/** Calls the fake core's own request handler with a request built from what `fetch` was given, and gives its answer back. */
async function upstream(method: string, url: URL, headers: Headers, body: Uint8Array | null): Promise<Response> {
  if (!fake.handler) throw new Error("the fake core is not loaded");
  const req = Object.assign(Readable.from(body ? [Buffer.from(body)] : []), {
    method,
    url: url.pathname + url.search,
    headers: { ...Object.fromEntries(headers.entries()), host: url.host },
  });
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

const answer = (a: Exclude<Answer, "drop">) => new Response(a.body, { status: a.status, headers: { "content-type": a.type } });

/** `fetch`, as the page has it: the fake core at the same origin, with the faults of the case in between. */
async function standIn(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const url = new URL(String(input), ORIGIN);
  const method = init.method ?? "GET";
  const headers = new Headers(init.headers);
  const body = typeof init.body === "string" ? new TextEncoder().encode(init.body) : init.body instanceof ArrayBuffer ? new Uint8Array(init.body) : null;
  const name = `${method} ${url.pathname}`;
  calls.push(name);
  if (dropped.includes(name)) throw new TypeError("Failed to fetch");
  if (name !== "POST /v1/items") return upstream(method, url, headers, body);

  const fault = faults.shift() ?? null;
  const key = headers.get("idempotency-key") ?? "";
  const kind = (JSON.parse(String(init.body)) as { kind: string }).kind;
  if (fault && "before" in fault) {
    seen.push({ kind, key, upstream: null, item: null, reason: null });
    if (fault.before === "drop") throw new TypeError("Failed to fetch");
    return answer(fault.before);
  }
  const res = await upstream(method, url, headers, body);
  const said = (await res
    .clone()
    .json()
    .catch(() => null)) as { item_id?: string; error?: { message?: string } } | null;
  seen.push({ kind, key, upstream: res.status, item: said?.item_id ?? null, reason: said?.error?.message ?? null });
  if (!fault) return res;
  if (fault.after === "drop") throw new TypeError("Failed to fetch");
  return answer(fault.after);
}

/** A hook of the fake core, reached the way its tests reach it. */
const hook = async (method: string, path: string, body?: unknown) =>
  upstream(method, new URL(path, ORIGIN), new Headers(body === undefined ? {} : { "content-type": "application/json" }), body === undefined ? null : new TextEncoder().encode(JSON.stringify(body)));
const state = async () => (await (await hook("GET", "/__test/state")).json()) as { counts: { items: number; assets: number }; last_saved: { kind: string; entry: string | null } | null };
/** The file entries the account holds, as the core lists them: each with its id and its title. */
const fileEntries = async () => {
  const res = await upstream("GET", new URL("/v1/items?state=today&limit=100", ORIGIN), new Headers({ authorization: `Bearer ${kept.get("ke.credential")}` }), null);
  const { items } = (await res.json()) as { items: { id: string; kind: string; title: string }[] };
  return items.filter((i) => i.kind === "file").map(({ id, title }) => ({ id, title }));
};

let save: typeof import("../src/save");
let i18n: typeof import("../src/i18n");
const kept = new Map<string, string>();

/**
 * A page opened anew: the app's modules are loaded again, so nothing a page keeps in memory is carried over. The
 * device stays signed in, as it does over a reload.
 */
async function openPage(lang: Lang) {
  vi.resetModules();
  i18n = await import("../src/i18n");
  save = await import("../src/save");
  const { meta } = await import("../src/session");
  meta.set(await (await upstream("GET", new URL("/v1/meta", ORIGIN), new Headers(), null)).json());
  i18n.setLang(lang);
}

/** The fake core back at its seed, and this device signed in to it. */
async function freshCore() {
  expect((await hook("POST", "/__test/reset", {})).status).toBe(200);
  const res = await hook("POST", "/v1/auth/sessions", { email: "reader@example.com", code: "246810", device_name: "web#49", client: "web", timezone: "Asia/Shanghai" });
  expect(res.status).toBe(201);
  kept.set("ke.credential", ((await res.json()) as { credential: string }).credential);
}

beforeAll(async () => {
  // The app's modules expect a page around them: storage for the language and the credential, and the document's language.
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  vi.stubGlobal("fetch", standIn);
  // Loaded by a path worked out here: the fake core is a script, not a module of the app.
  const script = "../dev/fake-core.mjs";
  await import(/* @vite-ignore */ script);
  expect(fake.handler, "the fake core did not hand over its request handler").toBeTypeOf("function");
});

beforeEach(async () => {
  seen = [];
  faults = [];
  dropped = [];
  calls = [];
  kept.clear();
  await freshCore();
});

/** The inbox with a text typed and no file, or with one chosen file and nothing typed: what its box shows. */
const typed = async (text = NOTE) => save.combine([await save.saveText(text, "web-inbox")]);
const chosen = async (file = markdown()) => save.combine([await save.saveFile(file, "web-inbox")]);
/**
 * What a save that went through says of what it made, beside its sentence (web#283): the item, which a second try
 * under the same key names again; what it was, a link by its host alone; that the core's sentence was its plain
 * "saved"; and when the first try under its key was about to leave the page.
 */
const made = (item: string | null, what: { kind: "file" } | { kind: "link"; host: string }) => ({ item_id: item, duplicate: false, what, plain: true, since: expect.any(Number) });

/** Nothing of the machinery is in the sentence: no code, no status, none of the browser's words, nothing of a page, and in Chinese no Latin letter at all. */
function plain(sentence: string, lang: Lang) {
  expect(sentence).not.toMatch(/[a-z]+_[a-z]+/i);
  expect(sentence).not.toMatch(/\d/);
  expect(sentence).not.toMatch(/fetch|TypeError|SyntaxError|NetworkError|Load failed|Unexpected|JSON|offline|error|conflict|idempot|gateway|[<>{}]|undefined|null|\[object/i);
  if (lang === "zh") expect(sentence).not.toMatch(/[A-Za-z]/);
}

/** The three things QA's matrix saves: a plain text, a Markdown file, an address. Each gives what Save does with it, press after press. */
const INPUTS = [
  ["a plain text", () => () => typed()],
  [
    "a Markdown file",
    () => {
      const file = markdown();
      return () => chosen(file);
    },
  ],
  ["an address", () => () => typed(ADDRESS)],
] as const;

describe.each(["zh", "en"] as const)("web#49 in %s", (lang) => {
  const w = WORDS[lang];
  beforeEach(() => openPage(lang));

  it("the words are the ones the contract and the interface have for this language", () => {
    expect(SAVED[lang]).toBe(w.saved);
    expect(DUPLICATE[lang]).toBe(w.duplicate);
    expect(i18n.t("inbox.unsure")).toBe(w.unsure);
    plain(w.unsure, lang);
  });

  describe.each(INPUTS)("%s", (_name, inTheBox) => {
    let press: () => Promise<{ ok: boolean; sentence: string }>;
    beforeEach(() => {
      press = inTheBox();
    });

    it("the answer is lost after the write (a page under 200): not known, then saved, one item, the same item, the same key", async () => {
      const before = (await state()).counts.items;
      faults = [{ after: HTML_200 }];
      const first = await press();
      expect(first).toEqual({ ok: false, sentence: w.unsure });
      plain(first.sentence, lang);
      // The core did carry it out.
      expect((await state()).counts.items).toBe(before + 1);

      const again = await press();
      expect(again).toEqual({ ok: true, sentence: w.saved });
      expect((await state()).counts.items).toBe(before + 1);
      expect(seen).toHaveLength(2);
      expect(seen[0].upstream).toBe(201);
      expect(seen[1].upstream).toBe(201);
      expect(seen[1].item).toBe(seen[0].item);
      expect(seen[0].item).toMatch(/^it_/);
      expect(seen[1].key).toBe(seen[0].key);
      expect(seen[0].key.length).toBeGreaterThanOrEqual(8);
    });

    it("the same page comes back before the write: not known, then saved, one item, the same key", async () => {
      const before = (await state()).counts.items;
      faults = [{ before: HTML_200 }];
      const first = await press();
      expect(first).toEqual({ ok: false, sentence: w.unsure });
      expect((await state()).counts.items).toBe(before);

      const again = await press();
      expect(again).toEqual({ ok: true, sentence: w.saved });
      expect((await state()).counts.items).toBe(before + 1);
      expect(seen.map((s) => s.upstream)).toEqual([null, 201]);
      expect(seen[1].key).toBe(seen[0].key);
    });

    it("saved, and then saved again on purpose: a new key, and the core decides what a second one is", async () => {
      const before = (await state()).counts.items;
      expect(await press()).toEqual({ ok: true, sentence: w.saved });
      const second = await press();
      expect(seen).toHaveLength(2);
      expect(seen[1].key).not.toBe(seen[0].key);
      if (_name === "an address" || _name === "a plain text") {
        // The same address, and a text with the same words, are recognised as already saved. (For a text the fake core
        // answers so since it learned the contract's rule for a text saved again, with spec#44.)
        expect(second).toEqual({ ok: true, sentence: w.duplicate });
        expect(seen.map((s) => s.upstream)).toEqual([201, 200]);
        expect(seen[1].item).toBe(seen[0].item);
        expect((await state()).counts.items).toBe(before + 1);
      } else {
        // A second item. What the page owes is the new key, which is asserted above.
        expect(second).toEqual({ ok: true, sentence: w.saved });
        expect(seen.map((s) => s.upstream)).toEqual([201, 201]);
        expect(seen[1].item).not.toBe(seen[0].item);
        expect((await state()).counts.items).toBe(before + 2);
      }
    });

    it("the core fails on it and says so itself (500, with its sentence): not saved, with the interface's reason and not the core's, nothing written, and the next try saves it once", async () => {
      const before = (await state()).counts.items;
      expect((await hook("POST", "/__test/fail-next", { method: "POST", path: "^/v1/items$" })).status).toBe(200);
      const first = await press();
      expect(first).toEqual({ ok: false, sentence: w.failed });
      plain(first.sentence, lang);
      expect((await state()).counts.items).toBe(before);
      // The answer did carry the core's sentence, the one the real core gives: it came and is not shown (web#212).
      expect(seen[0].reason).toBe(w.cores);
      expect(first.sentence).not.toContain(w.cores);

      expect(await press()).toEqual({ ok: true, sentence: w.saved });
      expect((await state()).counts.items).toBe(before + 1);
      expect(seen.map((s) => s.upstream)).toEqual([500, 201]);
      // The key is kept until the core says the save went through. The core forgets a key whose request it refused, so
      // the same key is carried out.
      expect(seen[1].key).toBe(seen[0].key);
    });
  });

  it("a Markdown file whose answer is lost is stored once, and the second try asks for no second upload", async () => {
    const before = (await state()).counts;
    faults = [{ after: HTML_200 }];
    const file = markdown();
    expect(await chosen(file)).toEqual({ ok: false, sentence: w.unsure });
    expect(await chosen(file)).toEqual({ ok: true, sentence: w.saved });
    const after = (await state()).counts;
    expect(after.items).toBe(before.items + 1);
    expect(after.assets).toBe(before.assets + 1);
    expect(calls.filter((c) => c.startsWith("PUT "))).toHaveLength(1);
    expect(calls.filter((c) => c === "POST /v1/assets")).toHaveLength(2);
    expect((await state()).last_saved).toMatchObject({ kind: "file", entry: "web-inbox" });
  });

  // What else can stand where the core's answer should be. Each time the core has carried the save out.
  it.each([
    ["a gateway's page with 502", () => HTML_502],
    ["JSON that is not a save's answer", () => ({ status: 200, type: "application/json", body: "{}" }) as Answer],
    ["JSON that is a list", () => ({ status: 200, type: "application/json", body: "[]" }) as Answer],
    ["an empty body under 200", () => ({ status: 200, type: "text/plain", body: "" }) as Answer],
    ["JSON that breaks off", () => ({ status: 201, type: "application/json", body: '{"status":"saved","item_id":"it_' }) as Answer],
    ["an error that is not the core's envelope", () => ({ status: 502, type: "application/json", body: '{"error":"bad gateway"}' }) as Answer],
    ["no answer at all", () => "drop" as Answer],
    ["the core's conflict for a key whose request is still being carried out", () => conflict(lang)],
  ])("the answer after the write is %s: not known, then saved, one item", async (_name, lost) => {
    const before = (await state()).counts.items;
    faults = [{ after: lost() }];
    const first = await typed();
    expect(first).toEqual({ ok: false, sentence: w.unsure });
    plain(first.sentence, lang);
    expect(await typed()).toEqual({ ok: true, sentence: w.saved });
    expect((await state()).counts.items).toBe(before + 1);
    expect(seen[1].key).toBe(seen[0].key);
    expect(seen[1].item).toBe(seen[0].item);
  });

  it("three tries of the same text with the answer lost twice: one item, one key", async () => {
    const before = (await state()).counts.items;
    faults = [{ after: HTML_200 }, { after: "drop" }];
    expect(await typed()).toEqual({ ok: false, sentence: w.unsure });
    expect(await typed()).toEqual({ ok: false, sentence: w.unsure });
    expect(await typed()).toEqual({ ok: true, sentence: w.saved });
    expect((await state()).counts.items).toBe(before + 1);
    expect(new Set(seen.map((s) => s.key)).size).toBe(1);
    expect(new Set(seen.map((s) => s.item)).size).toBe(1);
  });

  it("what is saved decides the key: other words, another title, another entry or another file is another save", async () => {
    faults = [{ after: HTML_200 }, { after: HTML_200 }, { after: HTML_200 }, { after: HTML_200 }, { after: HTML_200 }, { after: HTML_200 }];
    const file = markdown();
    await save.saveText(NOTE, "web-inbox");
    await save.saveText(`${NOTE} 多一句。`, "web-inbox");
    await save.saveText(NOTE, "share");
    await save.saveText(ADDRESS, "share", "一个标题");
    await save.saveText(ADDRESS, "share", "另一个标题");
    await save.saveFile(file, "web-inbox");
    expect(new Set(seen.map((s) => s.key)).size).toBe(6);
    // Each of them still has its own key when it is tried again, in any order, and space around a text is not part of it.
    faults = [];
    const firstKeys = seen.map((s) => s.key);
    seen = [];
    await save.saveFile(file, "web-inbox");
    await save.saveText(ADDRESS, "share", "另一个标题");
    await save.saveText(ADDRESS, "share", "一个标题");
    await save.saveText(NOTE, "share");
    await save.saveText(`  ${NOTE} 多一句。\n`, "web-inbox");
    await save.saveText(NOTE, "web-inbox");
    expect(seen.map((s) => s.key)).toEqual([...firstKeys].reverse());
  });

  // A file is the part the user picked, not its bytes (web#49, comment 7250728149): two files of one press never share
  // a key, even with equal bytes, and each is tried again under its own. What follows does at the functions what the
  // two pages do: save A then B, then send again only the one that was not confirmed, with the `File` the page kept.
  describe.each(["web-inbox", "share"] as const)("two files picked together, from %s", (entry) => {
    const pair = (sameBytes: boolean, sameName = false) => [markdown("part-a.md"), markdown(sameName ? "part-a.md" : "part-b.md", sameBytes ? undefined : "另一段文字，字节不同。")] as const;

    it("equal bytes, other names, A's answer lost after the write: B is its own entry, only A goes again under A's key, one of each", async () => {
      const before = (await state()).counts;
      const [a, b] = pair(true);
      faults = [{ after: HTML_200 }, null];
      const first = [await save.saveFile(a, entry), await save.saveFile(b, entry)];
      expect(save.combine(first)).toEqual({ ok: false, sentence: `${w.unsure} ${w.saved}` });
      expect(first.map((o) => o.ok)).toEqual([false, true]);
      // B was carried out as a save of its own: its own key, its own item.
      expect(seen[1].key).not.toBe(seen[0].key);
      expect(seen[1].item).not.toBe(seen[0].item);

      expect(await save.saveFile(a, entry)).toEqual({ ok: true, sentence: w.saved, saved: made(seen[0].item, { kind: "file" }) });
      expect(seen.map((s) => s.key)).toEqual([seen[0].key, seen[1].key, seen[0].key]);
      expect(seen[2].item).toBe(seen[0].item);
      expect((await fileEntries()).sort((x, y) => x.title.localeCompare(y.title))).toEqual([
        { id: seen[0].item, title: "part-a.md" },
        { id: seen[1].item, title: "part-b.md" },
      ]);
      const after = (await state()).counts;
      expect(after.items).toBe(before.items + 2);
      // Equal bytes are stored once.
      expect(after.assets).toBe(before.assets + 1);
    });

    it("equal bytes, other names, B's answer lost after the write: A is its own entry, only B goes again under B's key, one of each", async () => {
      const before = (await state()).counts.items;
      const [a, b] = pair(true);
      faults = [null, { after: HTML_200 }];
      const first = [await save.saveFile(a, entry), await save.saveFile(b, entry)];
      expect(save.combine(first)).toEqual({ ok: false, sentence: `${w.saved} ${w.unsure}` });
      expect(first.map((o) => o.ok)).toEqual([true, false]);
      expect(seen[1].key).not.toBe(seen[0].key);
      expect(seen[1].item).not.toBe(seen[0].item);

      expect(await save.saveFile(b, entry)).toEqual({ ok: true, sentence: w.saved, saved: made(seen[1].item, { kind: "file" }) });
      expect(seen.map((s) => s.key)).toEqual([seen[0].key, seen[1].key, seen[1].key]);
      expect(seen[2].item).toBe(seen[1].item);
      expect((await fileEntries()).sort((x, y) => x.title.localeCompare(y.title))).toEqual([
        { id: seen[0].item, title: "part-a.md" },
        { id: seen[1].item, title: "part-b.md" },
      ]);
      expect((await state()).counts.items).toBe(before + 2);
    });

    it("equal bytes and equal names, A's answer lost after the write: still two saves, two entries, and only A goes again under A's key", async () => {
      const before = (await state()).counts.items;
      const [a, b] = pair(true, true);
      faults = [{ after: HTML_200 }, null];
      expect([(await save.saveFile(a, entry)).ok, (await save.saveFile(b, entry)).ok]).toEqual([false, true]);
      expect(await save.saveFile(a, entry)).toEqual({ ok: true, sentence: w.saved, saved: made(seen[0].item, { kind: "file" }) });
      expect(seen.map((s) => s.key)).toEqual([seen[0].key, seen[1].key, seen[0].key]);
      expect(seen[1].key).not.toBe(seen[0].key);
      expect((await fileEntries()).map((f) => f.id).sort()).toEqual([seen[0].item, seen[1].item].sort());
      expect((await state()).counts.items).toBe(before + 2);
    });

    it("the controls: equal bytes and both answered, and other bytes with A's answer lost, end with one of each under its own key", async () => {
      const before = (await state()).counts.items;
      const [a, b] = pair(true);
      expect(save.combine([await save.saveFile(a, entry), await save.saveFile(b, entry)])).toEqual({ ok: true, sentence: w.saved });
      expect(seen[1].key).not.toBe(seen[0].key);
      expect((await fileEntries()).sort((x, y) => x.title.localeCompare(y.title))).toEqual([
        { id: seen[0].item, title: "part-a.md" },
        { id: seen[1].item, title: "part-b.md" },
      ]);
      expect((await state()).counts.items).toBe(before + 2);

      await freshCore();
      await openPage(lang);
      seen = [];
      const [c, d] = pair(false);
      faults = [{ after: HTML_200 }, null];
      expect([(await save.saveFile(c, entry)).ok, (await save.saveFile(d, entry)).ok]).toEqual([false, true]);
      expect(await save.saveFile(c, entry)).toEqual({ ok: true, sentence: w.saved, saved: made(seen[0].item, { kind: "file" }) });
      expect(seen.map((s) => s.key)).toEqual([seen[0].key, seen[1].key, seen[0].key]);
      expect(seen[1].key).not.toBe(seen[0].key);
      expect((await fileEntries()).sort((x, y) => x.title.localeCompare(y.title))).toEqual([
        { id: seen[0].item, title: "part-a.md" },
        { id: seen[1].item, title: "part-b.md" },
      ]);
    });
  });

  // Project's three bodies (web#49, comment 7250339616) and others of the kind: JSON that parses, under a 2xx, and is
  // not the contract's `SaveResult`. None of them confirms a save, and nothing in them is shown.
  it.each([
    ["an empty object", "{}"],
    ["only a message", '{"message":"Synthetic receipt"}'],
    ["an error object", '{"error":{"code":"synthetic","message":"Test refusal"}}'],
    ["a status that is neither saved nor duplicate", '{"status":"queued","message_key":"saved","message":"Synthetic receipt"}'],
    ["no key for the sentence", '{"status":"saved","message":"Synthetic receipt"}'],
    ["an empty sentence", '{"status":"saved","message_key":"saved","message":""}'],
    ["a sentence of nothing but space", '{"status":"saved","message_key":"saved","message":"  "}'],
    ["a sentence that is not text", '{"status":"saved","message_key":"saved","message":{"zh":"已存入。"}}'],
    ["a list", "[]"],
    ["null", "null"],
    ["a word", '"saved"'],
  ])("a 200 with %s, before the write, does not confirm a save: not known, nothing of it shown, then saved once under the same key", async (_name, body) => {
    const before = (await state()).counts.items;
    faults = [{ before: { status: 200, type: "application/json", body } }];
    const first = await typed();
    expect(first).toEqual({ ok: false, sentence: w.unsure });
    expect(first.sentence).not.toMatch(/Synthetic receipt|Test refusal|synthetic|queued/i);
    plain(first.sentence, lang);
    expect((await state()).counts.items).toBe(before);

    expect(await typed()).toEqual({ ok: true, sentence: w.saved });
    expect((await state()).counts.items).toBe(before + 1);
    expect(seen.map((s) => s.upstream)).toEqual([null, 201]);
    expect(seen[1].key).toBe(seen[0].key);
  });

  it("the same three bodies under 200 for a Markdown file: not known, then saved once under the same key", async () => {
    for (const body of ["{}", '{"message":"Synthetic receipt"}', '{"error":{"code":"synthetic","message":"Test refusal"}}']) {
      await freshCore();
      await openPage(lang);
      seen = [];
      const before = (await state()).counts.items;
      faults = [{ before: { status: 200, type: "application/json", body } }];
      const file = markdown();
      const first = await chosen(file);
      expect(first, body).toEqual({ ok: false, sentence: w.unsure });
      expect(await chosen(file), body).toEqual({ ok: true, sentence: w.saved });
      expect((await state()).counts.items, body).toBe(before + 1);
      expect(seen[1].key, body).toBe(seen[0].key);
    }
  });

  it("the core's own answers confirm a save, with or without the item's id: saved, the key is let go", async () => {
    const before = (await state()).counts.items;
    // The genuine answer of the fake core.
    expect(await typed()).toEqual({ ok: true, sentence: w.saved });
    expect((await state()).counts.items).toBe(before + 1);
    // The contract does not require `item_id`. A body with the three fields it does require is the core's answer.
    faults = [{ before: { status: 200, type: "application/json", body: JSON.stringify({ status: "duplicate", message_key: "duplicate", message: w.duplicate }) } }];
    expect(await typed(`${NOTE} 另一段。`)).toEqual({ ok: true, sentence: w.duplicate });
    // The key went with the confirmation: the same words again are a new save.
    await typed(`${NOTE} 另一段。`);
    expect(seen[2].key).not.toBe(seen[1].key);
  });

  // Each part of what is saved together is a save of its own, with its own key and its own answer. A page sends again
  // only the parts the core has not confirmed (the inbox's box keeps only those, the share page's "Try again" sends only
  // those): what follows does at the functions what the two pages do.
  describe.each(["web-inbox", "share"] as const)("a text and a Markdown file together, from %s", (entry) => {
    it("the text is confirmed and the file's answer is lost: both are said, only the file goes again, under its key, one of each", async () => {
      const before = (await state()).counts.items;
      faults = [null, { after: HTML_200 }];
      const picked = markdown();
      const text = await save.saveText(NOTE, entry);
      const file = await save.saveFile(picked, entry);
      expect(save.combine([text, file])).toEqual({ ok: false, sentence: `${w.saved} ${w.unsure}` });
      expect([text.ok, file.ok]).toEqual([true, false]);
      expect((await state()).counts.items).toBe(before + 2);

      const again = await save.saveFile(picked, entry);
      expect(save.combine([text, again])).toEqual({ ok: true, sentence: w.saved });
      expect((await state()).counts.items).toBe(before + 2);
      expect(seen.map((s) => s.kind)).toEqual(["text", "file", "file"]);
      expect(seen[2].key).toBe(seen[1].key);
      expect(seen[2].item).toBe(seen[1].item);
      expect(seen[1].key).not.toBe(seen[0].key);
    });

    it("the text's answer is lost and the file is confirmed: only the text goes again, under its key, one of each", async () => {
      const before = (await state()).counts.items;
      faults = [{ after: HTML_200 }, null];
      const text = await save.saveText(NOTE, entry);
      const file = await save.saveFile(markdown(), entry);
      expect(save.combine([text, file])).toEqual({ ok: false, sentence: `${w.unsure} ${w.saved}` });
      expect([text.ok, file.ok]).toEqual([false, true]);

      const again = await save.saveText(NOTE, entry);
      expect(save.combine([again, file])).toEqual({ ok: true, sentence: w.saved });
      expect((await state()).counts.items).toBe(before + 2);
      expect(seen.map((s) => s.kind)).toEqual(["text", "file", "text"]);
      expect(seen[2].key).toBe(seen[0].key);
      expect(seen[2].item).toBe(seen[0].item);
    });

    it("both are confirmed: one sentence, one of each, and nothing is left to send", async () => {
      const before = (await state()).counts.items;
      const out = save.combine([await save.saveText(NOTE, entry), await save.saveFile(markdown(), entry)]);
      expect(out).toEqual({ ok: true, sentence: w.saved });
      expect((await state()).counts.items).toBe(before + 2);
      expect(seen.map((s) => s.kind)).toEqual(["text", "file"]);
    });
  });

  it("a share of an address alone whose answer is lost after the write: tried again it is the same save, with the saved sentence and the same item", async () => {
    const before = (await state()).counts.items;
    faults = [{ after: HTML_200 }];
    expect(await save.saveText(ADDRESS, "share", "一个标题")).toEqual({ ok: false, sentence: w.unsure });
    expect(await save.saveText(ADDRESS, "share", "一个标题")).toEqual({ ok: true, sentence: w.saved, saved: made(seen[0].item, { kind: "link", host: "example.com" }) });
    expect((await state()).counts.items).toBe(before + 1);
    expect(seen.map((s) => s.upstream)).toEqual([201, 201]);
    expect(seen[1].key).toBe(seen[0].key);
    expect(seen[1].item).toBe(seen[0].item);
    // The sentence for an address that was there already belongs to a new save of it, under a new key.
    // The core had it: no item is named as made by this save, and its sentence is not the plain "saved" (web#283).
    expect(await save.saveText(ADDRESS, "share", "一个标题")).toEqual({ ok: true, sentence: w.duplicate, saved: { duplicate: true, what: { kind: "link", host: "example.com" }, plain: false, since: expect.any(Number) } });
    expect(seen[2].key).not.toBe(seen[1].key);
    expect(seen[2].upstream).toBe(200);
    expect((await state()).counts.items).toBe(before + 1);
  });

  it("the key lives in the open page only: a page opened anew sends a new one", async () => {
    faults = [{ before: HTML_200 }, { before: HTML_200 }];
    expect(await typed()).toEqual({ ok: false, sentence: w.unsure });
    await openPage(lang);
    expect(await typed()).toEqual({ ok: false, sentence: w.unsure });
    expect(seen[1].key).not.toBe(seen[0].key);
  });

  describe("the browser says it has no connection at all", () => {
    const browser = globalThis.navigator;
    /** What the browser says of its connection (`navigator.onLine`). */
    const connection = (on: boolean) => vi.stubGlobal("navigator", { onLine: on });
    afterEach(() => vi.stubGlobal("navigator", browser));

    it("a first try that cannot leave is not saved, for the reason that is known, and the next try saves it once", async () => {
      const before = (await state()).counts.items;
      connection(false);
      faults = [{ before: "drop" }];
      const first = await typed();
      expect(first).toEqual({ ok: false, sentence: w.offline });
      plain(first.sentence, lang);
      connection(true);
      expect(await typed()).toEqual({ ok: true, sentence: w.saved });
      expect((await state()).counts.items).toBe(before + 1);
      expect(seen[1].key).toBe(seen[0].key);
    });

    it("no answer while the browser says it is connected is not known, whether or not the request reached the core", async () => {
      const before = (await state()).counts.items;
      connection(true);
      faults = [{ before: "drop" }];
      expect(await typed()).toEqual({ ok: false, sentence: w.unsure });
      expect((await state()).counts.items).toBe(before);
      expect(await typed()).toEqual({ ok: true, sentence: w.saved });
      expect((await state()).counts.items).toBe(before + 1);
    });

    it("after a try whose answer was lost, a try that cannot leave does not turn it into not saved", async () => {
      const before = (await state()).counts.items;
      faults = [{ after: HTML_200 }, { before: "drop" }];
      expect(await typed()).toEqual({ ok: false, sentence: w.unsure });
      connection(false);
      // The item is in the core. "Not saved" would be false.
      expect(await typed()).toEqual({ ok: false, sentence: w.unsure });
      connection(true);
      expect(await typed()).toEqual({ ok: true, sentence: w.saved });
      expect((await state()).counts.items).toBe(before + 1);
      expect(new Set(seen.map((s) => s.key)).size).toBe(1);
    });
  });

  it("after a file's answer was lost, a later try that fails before the save itself does not turn it into not saved", async () => {
    const before = (await state()).counts.items;
    faults = [{ after: HTML_200 }];
    const file = markdown();
    expect(await chosen(file)).toEqual({ ok: false, sentence: w.unsure });
    // The request for an upload address gets no answer this time. The item is in the core all the same.
    dropped = ["POST /v1/assets"];
    expect(await chosen(file)).toEqual({ ok: false, sentence: w.unsure });
    expect(seen).toHaveLength(1);
    dropped = [];
    expect(await chosen(file)).toEqual({ ok: true, sentence: w.saved });
    expect((await state()).counts.items).toBe(before + 1);
    expect(seen[1].key).toBe(seen[0].key);
  });

  it("a file's first try that fails before the save itself is still not saved, with the reason", async () => {
    dropped = ["POST /v1/assets"];
    expect(await chosen()).toEqual({ ok: false, sentence: w.offline });
    expect(seen).toHaveLength(0);
  });
});
