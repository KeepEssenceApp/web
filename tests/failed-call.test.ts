// web#46: a call that fails with no sentence of the core's in its answer shows one plain sentence in the interface's
// language, never a code, a status or an exception's own words. The shipped `api`, `errText` and save functions run here
// against an in-memory stand-in for the core and for a gateway in front of it. What is read is what the pages render:
// the share page and the inbox show what `combine()` gives them, every other page shows what `errText()` gives it.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { read, walk } from "./helpers";

type Lang = "zh" | "en";
type Text = Record<Lang, string>;

/** The two sentences of the shared rules that matter here, taken from the contract copy and not typed again. */
const rule = (key: string): Text => {
  const m = read("contract/openapi.yaml").match(new RegExp(`^ {4}${key}: \\{ zh: "(.*)", en: "(.*)" \\}$`, "m"));
  if (!m) throw new Error(`save_messages.${key} is not in the contract copy`);
  return { zh: m[1], en: m[2] };
};
const SAVED = rule("saved");
const FAILED = rule("failed");

/** The reason the stand-in core gives with a failure it answers itself: its own sentence, in the language asked for. */
const CORE: Text = { zh: "服务暂不可用。", en: "Service unavailable." };
/** What the pages are to show, written out so that a reader sees the sentences themselves. */
const WORDS = {
  zh: { saved: "已存入。", plain: "出错了，请稍后再试。", offline: "连不上，请稍后再试。", core: CORE.zh, notSaved: (reason: string) => `没存入：${reason}` },
  en: { saved: "Saved.", plain: "Something went wrong. Try again later.", offline: "No connection. Try again later.", core: CORE.en, notSaved: (reason: string) => `Not saved: ${reason}` },
} as const;

/** What comes back for the request that fails: an answer, or `"drop"` for no answer at all. */
type Answer = { status: number; type: string; body: string | ((asked: Lang) => string) } | "drop";
const page = (status: number, title: string) =>
  `<html>\r\n<head><title>${status} ${title}</title></head>\r\n<body>\r\n<center><h1>${status} ${title}</h1></center>\r\n<hr><center>nginx</center>\r\n</body>\r\n</html>\r\n`;
const html = (status: number, title: string): Answer => ({ status, type: "text/html", body: page(status, title) });
const envelope = (status: number, error: unknown): Answer => ({ status, type: "application/json", body: JSON.stringify(error === undefined ? {} : { error }) });
/** A gateway in front of the core answers with a page of its own. */
const HTML_502 = html(502, "Bad Gateway");
/** The core answers with its envelope and its own sentence, in the language asked for. */
const JSON_502: Answer = { status: 502, type: "application/json", body: (asked) => JSON.stringify({ error: { code: "server_error", message: CORE[asked] } }) };

/** Where a save can fail on a call that goes through `api` (the upload of the bytes in between is web#42's). */
type Point = "text item" | "upload address" | "complete upload" | "file item";

const ADDRESS = "https://example.com/web-46";
const NOTE = "一段文字，从收件区存入。";
const UPLOAD_URL = "https://core.test/v1/uploads/as_46?u=u_reader&exp=1&sig=s";
const file = () => new File(["一段文字，作为文件分享。\n"], "note.txt", { type: "text/plain" });

interface Core {
  /** The request that fails and what comes back for it. `"any"`: every request. */
  fail: { point: Point | "any"; answer: Answer } | null;
  calls: string[];
  /** What `POST /v1/items` took, by kind. */
  saved: string[];
}
let core: Core;

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function pointOf(method: string, url: string, body: { kind?: string } | undefined): Point | null {
  if (method !== "POST") return null;
  if (url === "/v1/assets") return "upload address";
  if (url === "/v1/assets/as_46/complete") return "complete upload";
  if (url === "/v1/items") return body?.kind === "text" ? "text item" : body?.kind === "file" ? "file item" : null;
  return null;
}

/** The core, as far as these calls need it. It answers in the language of `Accept-Language`, as the core does. */
async function standIn(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const url = String(input);
  const method = init.method ?? "GET";
  const asked: Lang = /^en/i.test(new Headers(init.headers).get("accept-language") ?? "") ? "en" : "zh";
  const body = typeof init.body === "string" ? (JSON.parse(init.body) as { kind?: string }) : undefined;
  core.calls.push(`${method} ${url.replace(/\?.*$/, "")}`);
  const f = core.fail;
  if (f && (f.point === "any" || f.point === pointOf(method, url, body))) {
    if (f.answer === "drop") throw new TypeError("Failed to fetch");
    const text = typeof f.answer.body === "function" ? f.answer.body(asked) : f.answer.body;
    return new Response(text, { status: f.answer.status, headers: { "content-type": f.answer.type } });
  }
  if (method === "POST" && url === "/v1/assets") return json(200, { asset_id: "as_46", status: "upload", upload_url: UPLOAD_URL });
  if (method === "PUT" && url === UPLOAD_URL) return new Response(null, { status: 204 });
  if (method === "POST" && url === "/v1/assets/as_46/complete") return new Response(null, { status: 204 });
  if (method === "POST" && url === "/v1/items") {
    core.saved.push(body?.kind ?? "");
    return json(201, { status: "saved", item_id: `it_${core.saved.length}`, message_key: "saved", message: SAVED[asked] });
  }
  return new Response(null, { status: 204 });
}

let save: typeof import("../src/save");
let i18n: typeof import("../src/i18n");
let lib: typeof import("../src/lib");
let app: typeof import("../src/api");

beforeAll(async () => {
  // The app's modules expect a page around them: storage for the language and the credential, and the document's language.
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  vi.stubGlobal("fetch", standIn);
  i18n = await import("../src/i18n");
  save = await import("../src/save");
  lib = await import("../src/lib");
  app = await import("../src/api");
  const { meta } = await import("../src/session");
  meta.set({ contract_version: "test", limits: { asset_max_bytes: 3145728 }, shared_rules: { save_messages: { saved: SAVED, failed: FAILED } } } as never);
});
beforeEach(() => {
  core = { fail: null, calls: [], saved: [] };
});

/** The inbox with something typed and no file. */
const inbox = async () => save.combine([await save.saveText(NOTE, "web-inbox")]);
/** A share with an address and a file, as the share page saves it: the address first, then the file, one sentence back. */
const share = async () => save.combine([await save.saveText(ADDRESS, "share"), await save.saveFile(file(), "share")]);

/**
 * Nothing of the machinery is in the sentence: no code, no status, none of the browser's words for a failed request or
 * an answer it could not read, nothing of a gateway's page, and in Chinese no Latin letter at all.
 */
function plain(sentence: string, lang: Lang) {
  expect(sentence).not.toMatch(/[a-z]+_[a-z]+/i);
  expect(sentence).not.toMatch(/\d/);
  expect(sentence).not.toMatch(/fetch|TypeError|SyntaxError|NetworkError|Load failed|Unexpected|JSON|offline|error|gateway|nginx|[<>{}]|undefined|null|\[object/i);
  if (lang === "zh") expect(sentence).not.toMatch(/[A-Za-z]/);
}

const PUT = `PUT ${UPLOAD_URL.replace(/\?.*$/, "")}`;
/** The calls a share makes up to and including the one that fails. Nothing is asked after it. */
const SHARE_CALLS: Record<Exclude<Point, "text item">, string[]> = {
  "upload address": ["POST /v1/items", "POST /v1/assets"],
  "complete upload": ["POST /v1/items", "POST /v1/assets", PUT, "POST /v1/assets/as_46/complete"],
  "file item": ["POST /v1/items", "POST /v1/assets", PUT, "POST /v1/assets/as_46/complete", "POST /v1/items"],
};

/** Answers that carry no sentence of the core's. Each one must come out as the one plain sentence. */
const NO_SENTENCE: [string, Answer][] = [
  ["the core's envelope with a code and no message", envelope(502, { code: "server_error" })],
  ["the core's envelope with an empty message", envelope(502, { code: "server_error", message: "" })],
  ["the core's envelope with a blank message", envelope(502, { code: "server_error", message: " \n\t" })],
  ["the core's envelope with a message that is not text", envelope(502, { code: "server_error", message: { zh: "服务暂不可用。", en: "Service unavailable." } })],
  ["the core's envelope with a message that is a number", envelope(502, { code: "server_error", message: 502 })],
  ["the core's envelope with a null message", envelope(502, { code: "server_error", message: null })],
  ["an error that is a word and not an envelope", envelope(502, "server_error")],
  ["JSON with no error in it", envelope(502, undefined)],
  ["JSON that is null", { status: 502, type: "application/json", body: "null" }],
  ["JSON that breaks off", { status: 502, type: "application/json", body: '{"error":{"code":"server_error","mess' }],
  ["an empty body", { status: 502, type: "text/html", body: "" }],
  ["plain text from a proxy", { status: 503, type: "text/plain", body: "upstream connect error or disconnect/reset before headers. reset reason: connection termination" }],
  ["a gateway's page for 400", html(400, "Bad Request")],
  ["a gateway's page for 403", html(403, "Forbidden")],
  ["a gateway's page for 404", html(404, "Not Found")],
  ["a gateway's page for 413", html(413, "Request Entity Too Large")],
  ["a gateway's page for 429", html(429, "Too Many Requests")],
  ["a gateway's page for 500", html(500, "Internal Server Error")],
  ["a gateway's page for 503", html(503, "Service Temporarily Unavailable")],
  ["a gateway's page for 504", html(504, "Gateway Time-out")],
  // Answered as a success, but not by the core: the page cannot read it, and the browser's words for that are not shown.
  ["a page answered with 200 where the core's JSON was expected", html(200, "OK")],
];

describe.each(["zh", "en"] as const)("web#46 in %s", (lang) => {
  const w = WORDS[lang];
  beforeEach(() => i18n.setLang(lang));

  it("the words are the ones the interface has for this language", () => {
    expect(SAVED[lang]).toBe(w.saved);
    expect(i18n.t("common.failed")).toBe(w.plain);
    expect(i18n.t("common.offline")).toBe(w.offline);
    expect(i18n.shared(FAILED, { reason: i18n.t("common.failed") })).toBe(w.notSaved(w.plain));
    plain(w.notSaved(w.plain), lang);
  });

  // The four places a save fails through `api`, each with a gateway's page and with the core's own sentence.
  describe.each([
    ["a gateway's HTML 502", HTML_502, w.plain],
    ["the core's JSON 502 with its own sentence", JSON_502, w.core],
  ] as const)("%s", (_name, answer, reason) => {
    it("1. the inbox, text: creating the item fails. The reason, and nothing is saved", async () => {
      core.fail = { point: "text item", answer };
      const out = await inbox();
      expect(out).toEqual({ ok: false, sentence: w.notSaved(reason) });
      plain(out.sentence, lang);
      expect(core.saved).toEqual([]);
      expect(core.calls).toEqual(["POST /v1/items"]);
    });

    it.each(["upload address", "complete upload", "file item"] as const)(
      "a share with an address and a file, the %s fails: the link is still said to be saved, the file says why, one link and no file",
      async (point) => {
        core.fail = { point, answer };
        const out = await share();
        expect(out).toEqual({ ok: false, sentence: `${w.saved} ${w.notSaved(reason)}` });
        plain(out.sentence, lang);
        expect(core.saved).toEqual(["link"]);
        // The request that failed was made once, and nothing was asked after it.
        expect(core.calls).toEqual(SHARE_CALLS[point]);
      },
    );
  });

  it.each(NO_SENTENCE)("the inbox, text: %s gives the one plain sentence", async (_name, answer) => {
    core.fail = { point: "text item", answer };
    const out = await inbox();
    expect(out).toEqual({ ok: false, sentence: w.notSaved(w.plain) });
    plain(out.sentence, lang);
    expect(core.saved).toEqual([]);
  });

  it("a share whose file meets each of them at the request for an upload address: the link's receipt stays every time", async () => {
    for (const [, answer] of NO_SENTENCE) {
      core = { fail: { point: "upload address", answer }, calls: [], saved: [] };
      const out = await share();
      expect(out).toEqual({ ok: false, sentence: `${w.saved} ${w.notSaved(w.plain)}` });
      expect(core.saved).toEqual(["link"]);
    }
  });

  it("no answer at all is still the sentence for no connection, in the inbox and in a share", async () => {
    core.fail = { point: "text item", answer: "drop" };
    const boxed = await inbox();
    expect(boxed).toEqual({ ok: false, sentence: w.notSaved(w.offline) });
    plain(boxed.sentence, lang);
    core = { fail: { point: "upload address", answer: "drop" }, calls: [], saved: [] };
    const shared = await share();
    expect(shared).toEqual({ ok: false, sentence: `${w.saved} ${w.notSaved(w.offline)}` });
    plain(shared.sentence, lang);
    expect(core.saved).toEqual(["link"]);
  });

  it("the core's sentence is shown as it came, whatever is in it", async () => {
    // A sentence of the core's may hold figures and Latin letters. It is not rewritten, cut or replaced.
    const said = lang === "zh" ? "这个文件超过 3 MiB，没有存入（HTTP 之外的原话）。" : "The file is over 3 MiB and was not stored (said by the core).";
    core.fail = { point: "text item", answer: envelope(413, { code: "too_large", message: said }) };
    expect(await inbox()).toEqual({ ok: false, sentence: w.notSaved(said) });
    // What surrounds a sentence in the envelope is not part of it.
    core.fail = { point: "text item", answer: envelope(502, { code: "server_error", message: `  ${CORE[lang]}\n` }) };
    expect(await inbox()).toEqual({ ok: false, sentence: w.notSaved(w.core) });
  });

  // Every other page says a failed call through `errText`. The calls below are the ones behind sign-in (the acceptance
  // case), behind the three handlers that used to word the failure themselves (signing out in both account views, the
  // device list's permission and revoke), and one read.
  const CALLERS: [string, () => Promise<unknown>][] = [
    ["asking for a sign-in code", () => app.api.requestLoginCode("reader@example.com")],
    ["signing in with the code", () => app.api.signIn({ email: "reader@example.com", code: "246810", device_name: "Chrome", client: "web", timezone: "UTC" })],
    ["signing out", () => app.api.signOut()],
    ["changing a device's permission", () => app.api.updateDevice("dev_ext", { tier: "read" })],
    ["revoking a device", () => app.api.revokeDevice("dev_ext")],
    ["reading the devices", () => app.api.devices()],
  ];
  describe.each(CALLERS)("%s", (_name, call) => {
    const failure = async (answer: Answer) => {
      core.fail = { point: "any", answer };
      const err = await call().then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(err).toBeInstanceOf(app.ApiError);
      expect(core.calls).toHaveLength(1);
      return lib.errText(err);
    };

    it("a gateway's HTML 502: the one plain sentence", async () => {
      const text = await failure(HTML_502);
      expect(text).toBe(w.plain);
      plain(text, lang);
    });
    it("the core's JSON 502 with its own sentence: that sentence", async () => {
      expect(await failure(JSON_502)).toBe(w.core);
    });
    it("no answer at all: the sentence for no connection", async () => {
      const text = await failure("drop");
      expect(text).toBe(w.offline);
      plain(text, lang);
    });
  });

  it("a read answered with a page under 200 does not put the browser's words on the page", async () => {
    core.fail = { point: "any", answer: html(200, "OK") };
    const err = await app.api.devices().then(
      () => undefined,
      (e: unknown) => e,
    );
    // The browser's own error for a body it could not read as JSON.
    expect(err).toBeInstanceOf(SyntaxError);
    expect(lib.errText(err)).toBe(w.plain);
  });

  it.each([
    ["the browser's error for a request that did not get through", new TypeError("Failed to fetch")],
    ["the browser's error for a body it cannot read", new SyntaxError(`Unexpected token '<', "<html>\r\n<h"... is not valid JSON`)],
    ["an error of the app's own", new Error("the list of today's items does not end")],
    ["an error with no words", new Error("")],
    ["a code as a word", "server_error"],
    ["a status as a number", 502],
    ["an object that looks like the core's error", { code: "server_error", message: "Bad Gateway", status: 502 }],
    ["nothing", undefined],
    ["null", null],
  ])("what is not the core's answer is never worded from itself: %s", (_name, thrown) => {
    const text = lib.errText(thrown);
    expect(text).toBe(w.plain);
    plain(text, lang);
  });

  it("an answer of the core's is read by what it says, not by its status or its code", () => {
    expect(lib.errText(new app.ApiError(404, "not_found", ""))).toBe(w.plain);
    expect(lib.errText(new app.ApiError(409, "conflict", "   "))).toBe(w.plain);
    expect(lib.errText(new app.ApiError(409, "conflict", CORE[lang]))).toBe(w.core);
    expect(lib.errText(new app.ApiError(0, "offline", ""))).toBe(w.offline);
  });
});

describe("web#46: a failure is worded in one place", () => {
  it("the sentence has no place for a code or a status in either language", () => {
    for (const dict of ["src/i18n/zh.ts", "src/i18n/en.ts"]) {
      const line = read(dict).split("\n").find((l) => l.includes('"common.failed"'));
      expect(line, dict).toBeDefined();
      expect(line, dict).not.toMatch(/[{}]/);
    }
  });

  it("no page reads an error's code or its own words, or turns the error itself into text", () => {
    // `api.ts` makes the error and `lib.ts` words it (`errText`). Everything else hands the error to `errText`.
    const hits: string[] = [];
    for (const rel of walk("src", [".ts", ".tsx"])) {
      if (rel === "src/api.ts" || rel === "src/lib.ts" || rel.startsWith("src/i18n/")) continue;
      read(rel)
        .split("\n")
        .forEach((line, i) => {
          // The one comparison that is not wording: `toWebp` marks a picture it could not read with `Error("webp")`.
          if (line.includes('err.message === "webp"')) return;
          if (/String\(\s*(e|err|error)\s*\)|\b(e|err|error)\.(code|message|name|stack)\b|\((e|err|error) as [A-Za-z]+\)\.(code|message|name|stack)\b|statusText/.test(line)) hits.push(`${rel}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(hits).toEqual([]);
  });
});
