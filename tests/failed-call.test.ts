// web#46: a call that fails with no sentence of the core's in its answer shows one plain sentence in the interface's
// language, never a code, a status or an exception's own words. The shipped `api`, `errText` and save functions run here
// against an in-memory stand-in for the core and for a gateway in front of it. What is read is what the pages render:
// the share page and the inbox show what `combine()` gives them, every other page shows what `errText()` gives it.
// A message of the core's that is itself only a code, a status or an exception's words counts as no sentence too.
// One request is worded apart since web#49: the save itself (`POST /v1/items`). When what comes back for it is not the
// core's answer, the page does not know that the save failed, and says that instead of "not saved" with a reason. The
// core's own refusal of it is still "not saved" with the reason, by the rules above. (`tests/save-retry.test.ts` has the
// rest of web#49.)
// web#212: an answer with a status of 500 or more shows the interface's sentence whatever sentence came in it. So the
// answers here that carry a sentence to be shown, or a message that only its text rules out, are a refusal of the
// core's, a 4xx: under a 5xx they would come out right without being read at all.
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

/** The reason the stand-in core gives with a request it turns down itself: its own sentence, in the language asked for. */
const CORE: Text = { zh: "请求太多，请稍后再试。", en: "Too many requests. Try again later." };
/** The status and the code that sentence comes under. Any request can meet it, and the app does nothing of its own on it. */
const REFUSED = { status: 429, code: "rate_limited" } as const;
/** What the core answers when it fails itself, word for word (core `src/errors.ts`, under 500 `server_error`). A sentence, and never shown (web#212). */
const CORE_FAILED: Text = { zh: "核心出了问题。", en: "Something went wrong in the core." };
/** What the pages are to show, written out so that a reader sees the sentences themselves. */
const WORDS = {
  zh: { saved: "已存入。", plain: "出错了，请稍后再试。", offline: "连不上，请稍后再试。", core: CORE.zh, notSaved: (reason: string) => `没存入：${reason}`, unsure: "不确定有没有存入，再存一次不会重复。" },
  en: { saved: "Saved.", plain: "Something went wrong. Try again later.", offline: "No connection. Try again later.", core: CORE.en, notSaved: (reason: string) => `Not saved: ${reason}`, unsure: "Not sure whether this was saved. Saving it again will not add it twice." },
} as const;

/** What comes back for the request that fails: an answer, or `"drop"` for no answer at all. */
type Answer = { status: number; type: string; body: string | ((asked: Lang) => string) } | "drop";
const page = (status: number, title: string) =>
  `<html>\r\n<head><title>${status} ${title}</title></head>\r\n<body>\r\n<center><h1>${status} ${title}</h1></center>\r\n<hr><center>nginx</center>\r\n</body>\r\n</html>\r\n`;
const html = (status: number, title: string): Answer => ({ status, type: "text/html", body: page(status, title) });
const envelope = (status: number, error: unknown): Answer => ({ status, type: "application/json", body: JSON.stringify(error === undefined ? {} : { error }) });
/** A gateway in front of the core answers with a page of its own. */
const HTML_502 = html(502, "Bad Gateway");
/** The core turns the request down with its envelope and its own sentence, in the language asked for. */
const JSON_429: Answer = { status: REFUSED.status, type: "application/json", body: (asked) => JSON.stringify({ error: { code: REFUSED.code, message: CORE[asked] } }) };
/** The core fails itself: its envelope under this status, with the sentence the real core gives, in the language asked for. */
const coreFails = (status: number): Answer => ({ status, type: "application/json", body: (asked) => JSON.stringify({ error: { code: "server_error", message: CORE_FAILED[asked] } }) });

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

beforeAll(() => {
  // The app's modules expect a page around them: storage for the language and the credential, and the document's language.
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  vi.stubGlobal("fetch", standIn);
});
beforeEach(async () => {
  core = { fail: null, calls: [], saved: [] };
  // Every case is a page opened anew. A page remembers which saves it does not know the end of (web#49), and one case
  // must not find what another left behind.
  vi.resetModules();
  i18n = await import("../src/i18n");
  save = await import("../src/save");
  lib = await import("../src/lib");
  app = await import("../src/api");
  const { meta } = await import("../src/session");
  meta.set({ contract_version: "test", limits: { asset_max_bytes: 3145728 }, shared_rules: { save_messages: { saved: SAVED, failed: FAILED } } } as never);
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

/** Answers of the core's own, its envelope with a code, that carry no sentence. Each one must come out as the one plain sentence. */
const CORE_NO_SENTENCE: [string, Answer][] = [
  ["the core's envelope with a code and no message", envelope(REFUSED.status, { code: REFUSED.code })],
  ["the core's envelope with an empty message", envelope(REFUSED.status, { code: REFUSED.code, message: "" })],
  ["the core's envelope with a blank message", envelope(REFUSED.status, { code: REFUSED.code, message: " \n\t" })],
  ["the core's envelope with a message that is not text", envelope(REFUSED.status, { code: REFUSED.code, message: CORE })],
  ["the core's envelope with a message that is a number", envelope(REFUSED.status, { code: REFUSED.code, message: REFUSED.status })],
  ["the core's envelope with a null message", envelope(REFUSED.status, { code: REFUSED.code, message: null })],
];
/** Answers that are not the core's, or cannot be read as the core's. They carry no sentence either. */
const NOT_THE_CORES: [string, Answer][] = [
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
/** Every answer that carries no sentence of the core's. On a request other than the save itself each comes out as the one plain sentence. */
const NO_SENTENCE: [string, Answer][] = [...CORE_NO_SENTENCE, ...NOT_THE_CORES];

/**
 * What can come in `error.message` and is only the machinery's own text (ruled in web#46, comment 7249931287): the
 * answer's own code or another bare code, an HTTP status on its own, an exception's or the browser's own words. Each
 * one must come out as the one plain sentence, with nothing of it left. `code` is the envelope's, the refusal's
 * (`rate_limited`) when not given. The envelope comes under the refusal's status, a 4xx, whatever number the message
 * names: only there is the message read (web#212).
 */
const ONLY_MACHINERY: [string, { message: string; code?: string }][] = [
  // The six the ruling names.
  ["the answer's own code", { message: "rate_limited" }],
  ["a status as a bare number", { message: "502" }],
  ["a status after the word HTTP", { message: "HTTP 502" }],
  ["an exception with the browser's words for a failed request", { message: "TypeError: Failed to fetch" }],
  ["an exception for a body that is not JSON", { message: "SyntaxError: Unexpected token '<'" }],
  ["the browser's words for a failed request, alone", { message: "Failed to fetch" }],
  // An internal code.
  ["the answer's own code in other letters", { message: "Rate_Limited" }],
  ["the answer's own code when it is not one word", { message: "Quota Exceeded", code: "quota exceeded" }],
  ["a code other than the answer's own", { message: "server_error" }],
  ["a dotted key", { message: "save_messages.failed" }],
  ["a code in capitals", { message: "ECONNRESET" }],
  ["a code with space around it", { message: "  rate_limited\n" }],
  ["the word an error turns into as text", { message: "Error" }],
  ["an exception's name alone", { message: "TypeError" }],
  // An HTTP status on its own.
  ["another status as a bare number", { message: "404" }],
  ["a full status line", { message: "HTTP/1.1 502 Bad Gateway" }],
  ["a status line of HTTP/2", { message: "HTTP/2 503" }],
  ["a status after the word http in small letters", { message: "http 502" }],
  ["a status with its phrase", { message: "502 Bad Gateway" }],
  ["another status with its phrase", { message: "404 Not Found" }],
  ["a status with a gateway's longer phrase", { message: "503 Service Temporarily Unavailable" }],
  ["a status with its registered phrase where a gateway has its own", { message: "503 Service Unavailable" }],
  ["a status with a gateway's spelling of its phrase", { message: "504 Gateway Time-out" }],
  ["a status with the older name of its phrase", { message: "413 Request Entity Too Large" }],
  ["a full status line of another status", { message: "HTTP/1.1 500 Internal Server Error" }],
  ["a full status line in small letters", { message: "http/1.1 502 bad gateway" }],
  ["a status with its phrase in small letters and two spaces", { message: "502  bad gateway" }],
  // An exception's or the browser's own words.
  ["a DOMException", { message: "DOMException: The operation was aborted." }],
  ["an AbortError", { message: "AbortError: The user aborted a request." }],
  ["a plain Error as it prints itself", { message: "Error: connect ECONNREFUSED 127.0.0.1:8787" }],
  ["an uncaught exception", { message: "Uncaught TypeError: Cannot read properties of undefined (reading 'id')" }],
  ["Safari's words for a failed request, alone", { message: "Load failed" }],
  ["Firefox's words for a failed request, alone", { message: "NetworkError when attempting to fetch resource." }],
];

/**
 * Sentences, each shown exactly as it came in either language of the interface. A sentence may hold figures, units and
 * Latin words, and may have a code, a status or an exception's words somewhere in it: only a message that is nothing
 * but such text is replaced, and no part is cut out of a sentence.
 */
const SENTENCES: string[] = [
  // The three the ruling names.
  CORE.zh,
  CORE.en,
  "文件超过 100 MB，请压缩后再试。",
  "Files over 100 MB can't be saved.",
  // Short ones: Chinese is written without spaces, and one word with its full stop is a sentence.
  "没有这个东西。",
  "服务暂不可用。",
  "Unauthorized.",
  "Service unavailable.",
  // A figure first.
  "100 MB 以内的文件才能存入。",
  "502 is what the gateway answered. Try again later.",
  "3 files could not be saved.",
  // A figure first and no full stop: still words for a reader, not a status with its phrase. The first two are the
  // ones QA sent (web#46, comment 7250106650).
  "100 MB is the limit",
  "250 files could not be saved",
  "100 MB limit exceeded",
  "500 items max",
  "100 MB limit",
  "200 items saved",
  "500 entries is the most",
  // Words after a number that are not a status's phrase are guidance, with capitals or after the word HTTP too (QA's in
  // comment 7250129406, Project's in 7250154477), and so is a phrase that goes on or ends with a full stop.
  "HTTP 502 responses cannot be retried",
  "500 MB Required",
  "500 Files Could Not Be Saved",
  "404 Items",
  "503 Service Unavailable until 22:00",
  "502 Bad Gateway.",
  // A code, a status or an exception's words inside a sentence stay where the core put them.
  "缺少 Idempotency-Key 请求头。",
  "保存失败（server_error），请稍后再试。",
  "上游返回 HTTP 502，请稍后再试。",
  "The upstream answered HTTP 502 Bad Gateway. Try again later.",
  "Saving failed: TypeError: Failed to fetch.",
  "Failed to fetch the page at that address.",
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

  // The four places a save fails through `api`, each with a gateway's page, with the core's own sentence for a request
  // it turns down, and with the core's own sentence for a failure of its own (web#212: that one is not shown, the
  // reason is the interface's). A request before the save itself (the upload address, the complete upload) says "not
  // saved" with the reason every time. The save itself (the text item, the file item) says so only when the answer is
  // the core's: a gateway's page in its place leaves it not known whether the save went through (web#49), in the inbox
  // and in a share alike.
  describe.each([
    ["a gateway's HTML 502", HTML_502, w.plain, w.unsure],
    ["the core's JSON 429 with its own sentence", JSON_429, w.core, w.notSaved(w.core)],
    ["the core's JSON 500 with the sentence it has for a failure of its own", coreFails(500), w.plain, w.notSaved(w.plain)],
  ] as const)("%s", (_name, answer, reason, atTheSave) => {
    it("1. the inbox, text: creating the item fails. What is known of it is said, and the stand-in saved nothing", async () => {
      core.fail = { point: "text item", answer };
      const out = await inbox();
      expect(out).toEqual({ ok: false, sentence: atTheSave });
      plain(out.sentence, lang);
      expect(core.saved).toEqual([]);
      expect(core.calls).toEqual(["POST /v1/items"]);
    });

    it.each(["upload address", "complete upload", "file item"] as const)(
      "a share with an address and a file, the %s fails: the link is still said to be saved, the file says what is known of it, one link and no file",
      async (point) => {
        core.fail = { point, answer };
        const out = await share();
        expect(out).toEqual({ ok: false, sentence: `${w.saved} ${point === "file item" ? atTheSave : w.notSaved(reason)}` });
        plain(out.sentence, lang);
        expect(core.saved).toEqual(["link"]);
        // The request that failed was made once, and nothing was asked after it.
        expect(core.calls).toEqual(SHARE_CALLS[point]);
      },
    );
  });

  it.each(CORE_NO_SENTENCE)("the inbox, text: %s gives the one plain sentence", async (_name, answer) => {
    core.fail = { point: "text item", answer };
    const out = await inbox();
    expect(out).toEqual({ ok: false, sentence: w.notSaved(w.plain) });
    plain(out.sentence, lang);
    expect(core.saved).toEqual([]);
  });

  it.each(NOT_THE_CORES)("the inbox, text: %s does not say that the save failed, and shows nothing of what came", async (_name, answer) => {
    core.fail = { point: "text item", answer };
    const out = await inbox();
    expect(out).toEqual({ ok: false, sentence: w.unsure });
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

  it("no answer at all to a request before the save is still the sentence for no connection", async () => {
    core.fail = { point: "upload address", answer: "drop" };
    const shared = await share();
    expect(shared).toEqual({ ok: false, sentence: `${w.saved} ${w.notSaved(w.offline)}` });
    plain(shared.sentence, lang);
    expect(core.saved).toEqual(["link"]);
  });

  it("no answer at all to the save itself: not known when the request may have left, no connection when the browser had none", async () => {
    // The request may have reached the core before the answer was lost (web#49).
    core.fail = { point: "text item", answer: "drop" };
    const boxed = await inbox();
    expect(boxed).toEqual({ ok: false, sentence: w.unsure });
    plain(boxed.sentence, lang);
    // The browser says that it has no connection at all: the request did not leave, and that much is known.
    const browser = globalThis.navigator;
    vi.stubGlobal("navigator", { onLine: false });
    try {
      const other = save.combine([await save.saveText(`${NOTE} 第二段。`, "web-inbox")]);
      expect(other).toEqual({ ok: false, sentence: w.notSaved(w.offline) });
      plain(other.sentence, lang);
    } finally {
      vi.stubGlobal("navigator", browser);
    }
  });

  it("the core's sentence is shown as it came, whatever is in it", async () => {
    // A sentence of the core's may hold figures and Latin letters. It is not rewritten, cut or replaced.
    const said = lang === "zh" ? "这个文件超过 3 MiB，没有存入（HTTP 之外的原话）。" : "The file is over 3 MiB and was not stored (said by the core).";
    core.fail = { point: "text item", answer: envelope(413, { code: "too_large", message: said }) };
    expect(await inbox()).toEqual({ ok: false, sentence: w.notSaved(said) });
    // What surrounds a sentence in the envelope is not part of it.
    core.fail = { point: "text item", answer: envelope(REFUSED.status, { code: REFUSED.code, message: `  ${CORE[lang]}\n` }) };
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
    it("the core's JSON 429 with its own sentence: that sentence", async () => {
      expect(await failure(JSON_429)).toBe(w.core);
    });
    // web#212. The stand-in answers what the real core answers, sentence and all: what is pinned is that a sentence
    // that came is not shown, in either language.
    it.each([500, 502, 503])("the core's JSON %i with the sentence it has for a failure of its own: the one plain sentence, and nothing of what came", async (status) => {
      const text = await failure(coreFails(status));
      expect(text).toBe(w.plain);
      expect(text).not.toContain(CORE_FAILED[lang]);
      plain(text, lang);
    });
    it("no answer at all: the sentence for no connection", async () => {
      const text = await failure("drop");
      expect(text).toBe(w.offline);
      plain(text, lang);
    });
  });

  // The two paths QA probed (7249915344): asking for a sign-in code, worded by `errText`, and the inbox's text item,
  // worded by `saveText`. The core's JSON under the refusal's status each time (QA probed with 502, where a message is
  // no longer read: web#212); only what is in `error.message` differs. `status` is given where a case is about it.
  const signInCode = async (error: unknown, status: number = REFUSED.status) => {
    core.fail = { point: "any", answer: envelope(status, error) };
    const err = await app.api.requestLoginCode("reader@example.com").then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(app.ApiError);
    expect(core.calls).toEqual(["POST /v1/auth/email-codes"]);
    return lib.errText(err);
  };
  const inboxText = async (error: unknown, status: number = REFUSED.status) => {
    core.fail = { point: "text item", answer: envelope(status, error) };
    const out = await inbox();
    expect(out.ok).toBe(false);
    expect(core.saved).toEqual([]);
    expect(core.calls).toEqual(["POST /v1/items"]);
    return out.sentence;
  };

  describe.each(ONLY_MACHINERY)("a message that is only %s", (_name, { message, code = REFUSED.code }) => {
    it("asking for a sign-in code: the one plain sentence, and nothing of the message", async () => {
      const text = await signInCode({ code, message });
      expect(text).toBe(w.plain);
      expect(text).not.toContain(message.trim());
      plain(text, lang);
    });
    it("the inbox, text: the one plain sentence as the reason, and nothing of the message", async () => {
      const sentence = await inboxText({ code, message });
      expect(sentence).toBe(w.notSaved(w.plain));
      expect(sentence).not.toContain(message.trim());
      plain(sentence, lang);
    });
  });

  describe.each(SENTENCES)("the core's sentence %s", (said) => {
    it("asking for a sign-in code: shown exactly as it came", async () => {
      expect(await signInCode({ code: REFUSED.code, message: said })).toBe(said);
    });
    it("the inbox, text: the reason exactly as it came", async () => {
      expect(await inboxText({ code: REFUSED.code, message: said })).toBe(w.notSaved(said));
    });
  });

  // web#212: the same sentences under 500, 502 and 503, each one something a reader could use. None is shown on either
  // path: the status decides, and what came with it is not read.
  describe.each([500, 502, 503])("web#212: the core's sentence under %i", (status) => {
    it("asking for a sign-in code: the one plain sentence, whatever the sentence", async () => {
      for (const said of [CORE_FAILED[lang], ...SENTENCES]) {
        core = { fail: null, calls: [], saved: [] };
        expect(await signInCode({ code: "server_error", message: said }, status), said).toBe(w.plain);
      }
    });
    it("the inbox, text: not saved with the one plain sentence as the reason, whatever the sentence", async () => {
      for (const said of [CORE_FAILED[lang], ...SENTENCES]) {
        core = { fail: null, calls: [], saved: [] };
        const sentence = await inboxText({ code: "server_error", message: said }, status);
        expect(sentence, said).toBe(w.notSaved(w.plain));
        plain(sentence, lang);
      }
    });
  });

  it("a message of nothing but space is still no sentence, on both paths", async () => {
    for (const message of ["", " ", " \n\t", "　 "]) {
      core = { fail: null, calls: [], saved: [] };
      expect(await signInCode({ code: REFUSED.code, message })).toBe(w.plain);
      core = { fail: null, calls: [], saved: [] };
      expect(await inboxText({ code: REFUSED.code, message })).toBe(w.notSaved(w.plain));
    }
  });

  it("a share whose file meets a message that is only a code, a status or an exception: the link's receipt stays", async () => {
    for (const [, { message, code = REFUSED.code }] of ONLY_MACHINERY) {
      core = { fail: { point: "upload address", answer: envelope(REFUSED.status, { code, message }) }, calls: [], saved: [] };
      const out = await share();
      expect(out).toEqual({ ok: false, sentence: `${w.saved} ${w.notSaved(w.plain)}` });
      expect(core.saved).toEqual(["link"]);
    }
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

  it("an answer of the core's under a 4xx is read by what it says, not by its status or its code", () => {
    expect(lib.errText(new app.ApiError(404, "not_found", ""))).toBe(w.plain);
    expect(lib.errText(new app.ApiError(409, "conflict", "   "))).toBe(w.plain);
    expect(lib.errText(new app.ApiError(409, "conflict", CORE[lang]))).toBe(w.core);
    expect(lib.errText(new app.ApiError(0, "offline", ""))).toBe(w.offline);
    // The last word is `errText`'s, whoever made the error: a message that is only the machinery's text is no sentence.
    for (const [, { message, code = REFUSED.code }] of ONLY_MACHINERY) expect(lib.errText(new app.ApiError(REFUSED.status, code, message)), message).toBe(w.plain);
    for (const said of SENTENCES) expect(lib.errText(new app.ApiError(REFUSED.status, REFUSED.code, said)), said).toBe(said);
    // Every 4xx alike, up to the last one, whatever its code, and the code the real core gives a 500 changes nothing.
    for (const status of [400, 401, 403, 404, 409, 413, 422, 429, 499]) {
      for (const said of [CORE_FAILED[lang], ...SENTENCES]) expect(lib.errText(new app.ApiError(status, "server_error", said)), `${status} ${said}`).toBe(said);
    }
    // No answer is no connection even when words came with it.
    expect(lib.errText(new app.ApiError(0, "offline", CORE[lang]))).toBe(w.offline);
    expect(lib.errText(new app.ApiError(0, "offline", CORE_FAILED[lang]))).toBe(w.offline);
  });

  it("web#212: an answer with a status of 500 or more is read by its status alone, whatever it says and whoever made the error", () => {
    for (const status of [500, 501, 502, 503, 504, 507, 599]) {
      // A sentence, the core's own for a failure or any other, stated by the core or not, under any code.
      for (const said of [CORE_FAILED[lang], CORE_FAILED[lang === "zh" ? "en" : "zh"], CORE[lang], ...SENTENCES]) {
        expect(lib.errText(new app.ApiError(status, "server_error", said, true)), `${status} ${said}`).toBe(w.plain);
        expect(lib.errText(new app.ApiError(status, REFUSED.code, said)), `${status} ${said}`).toBe(w.plain);
      }
      // No sentence, or only the machinery's text: the same sentence as before.
      expect(lib.errText(new app.ApiError(status, "server_error", "")), `${status}`).toBe(w.plain);
      for (const [, { message, code = "server_error" }] of ONLY_MACHINERY) expect(lib.errText(new app.ApiError(status, code, message)), `${status} ${message}`).toBe(w.plain);
    }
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
