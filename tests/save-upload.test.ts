// web#42: a file whose bytes do not reach storage says why in the interface's language, never as a status, a code or
// the browser's own words. The shipped save functions run here against an in-memory stand-in for the core, and what is
// read is the sentence the two pages render: the share page and the inbox both show what `combine()` gives them.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { read } from "./helpers";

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

/** What the pages are to show, written out so that a reader sees the sentences themselves. */
const WORDS = {
  zh: { saved: "已存入。", upload: "没存入：文件没传上去", offline: "没存入：连不上，请稍后再试。", refused: "没存入：这次申请没有通过，核心这样说。" },
  en: { saved: "Saved.", upload: "Not saved: The file could not be uploaded", offline: "Not saved: No connection. Try again later.", refused: "Not saved: The request was turned down, says the core." },
} as const;
/** The reason a stand-in core gives when it turns the request for an upload address down: its own sentence, in the language asked for. */
const REFUSAL: Text = { zh: "这次申请没有通过，核心这样说。", en: "The request was turned down, says the core." };

const ADDRESS = "https://example.com/web-42";
const UPLOAD_URL = "https://core.test/v1/uploads/as_42?u=u_reader&exp=1&sig=s";
const file = () => new File(["一段文字，作为文件分享。\n"], "note.txt", { type: "text/plain" });

interface Core {
  /** What the signed address does with the bytes: a status (with the body to send), or `"drop"` for no answer at all. */
  put: { status: number; body?: string; type?: string } | "drop";
  /** The request for an upload address is turned down with the core's own reason. */
  refuseAddress: boolean;
  calls: string[];
  /** What `POST /v1/items` took, by kind. */
  saved: string[];
}
let core: Core;

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** The core, as far as saving needs it. It answers in the language of `Accept-Language`, as the core does. */
async function standIn(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const url = String(input);
  const method = init.method ?? "GET";
  const asked = /^en/i.test(new Headers(init.headers).get("accept-language") ?? "") ? "en" : "zh";
  core.calls.push(`${method} ${url.replace(/\?.*$/, "")}`);
  if (method === "POST" && url === "/v1/assets") {
    // A refusal, so a 4xx: under 500 or more the page says its own sentence and does not show what came (web#212).
    if (core.refuseAddress) return json(400, { error: { code: "bad_request", message: REFUSAL[asked] } });
    return json(200, { asset_id: "as_42", status: "upload", upload_url: UPLOAD_URL });
  }
  if (method === "PUT" && url === UPLOAD_URL) {
    if (core.put === "drop") throw new TypeError("Failed to fetch");
    return new Response(core.put.status === 204 ? null : (core.put.body ?? ""), { status: core.put.status, headers: { "content-type": core.put.type ?? "text/html" } });
  }
  if (method === "POST" && url === "/v1/assets/as_42/complete") return new Response(null, { status: 204 });
  if (method === "POST" && url === "/v1/items") {
    const body = JSON.parse(String(init.body)) as { kind: string };
    core.saved.push(body.kind);
    return json(201, { status: "saved", item_id: `it_${core.saved.length}`, message_key: "saved", message: SAVED[asked] });
  }
  return json(404, { error: { code: "not_found", message: "" } });
}

let save: typeof import("../src/save");
let i18n: typeof import("../src/i18n");

beforeAll(async () => {
  // The app's modules expect a page around them: storage for the language and the credential, and the document's language.
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  vi.stubGlobal("fetch", standIn);
  i18n = await import("../src/i18n");
  save = await import("../src/save");
  const { meta } = await import("../src/session");
  meta.set({ contract_version: "test", limits: { asset_max_bytes: 3145728 }, shared_rules: { save_messages: { saved: SAVED, failed: FAILED } } } as never);
});
beforeEach(() => {
  core = { put: { status: 204 }, refuseAddress: false, calls: [], saved: [] };
});

/** A share with an address and a file, as the share page saves it: the address first, then the file, one sentence back. */
const share = async () => save.combine([await save.saveText(ADDRESS, "share"), await save.saveFile(file(), "share")]);
/** The inbox with one chosen file and nothing typed. */
const inbox = async () => save.combine([await save.saveFile(file(), "web-inbox")]);

/** Nothing of the machinery is in the sentence: no code, no status, none of the browser's words, and in Chinese no Latin letter at all. */
function plain(sentence: string, lang: Lang) {
  expect(sentence).not.toMatch(/[a-z]+_[a-z]+/i);
  expect(sentence).not.toMatch(/\d/);
  expect(sentence).not.toMatch(/fetch|TypeError|NetworkError|Load failed|offline|error/i);
  if (lang === "zh") expect(sentence).not.toMatch(/[A-Za-z]/);
}

describe.each(["zh", "en"] as const)("web#42 in %s", (lang) => {
  const w = WORDS[lang];
  beforeEach(() => i18n.setLang(lang));

  it("the words are the ones the interface has for this language", () => {
    expect(SAVED[lang]).toBe(w.saved);
    expect(i18n.shared(FAILED, { reason: i18n.t("inbox.upload_failed") })).toBe(w.upload);
    expect(i18n.shared(FAILED, { reason: i18n.t("common.offline") })).toBe(w.offline);
  });

  it("a share with an address and a file, the upload goes through: one sentence, a link and a file", async () => {
    expect(await share()).toEqual({ ok: true, sentence: w.saved });
    expect(core.saved).toEqual(["link", "file"]);
    expect(core.calls).toEqual(["POST /v1/items", "POST /v1/assets", `PUT ${UPLOAD_URL.replace(/\?.*$/, "")}`, "POST /v1/assets/as_42/complete", "POST /v1/items"]);
  });

  it("the same share, the upload answers 503: the link is still said to be saved, the file says why, and no file is saved", async () => {
    core.put = { status: 503, body: "<h1>503 Service Unavailable</h1>" };
    const out = await share();
    expect(out).toEqual({ ok: false, sentence: `${w.saved} ${w.upload}` });
    plain(out.sentence, lang);
    expect(core.saved).toEqual(["link"]);
    // The upload was tried once and was not reported as done.
    expect(core.calls.filter((c) => c.startsWith("PUT "))).toHaveLength(1);
    expect(core.calls).not.toContain("POST /v1/assets/as_42/complete");
  });

  it("the inbox with a file only, the upload answers 503: the reason alone, and nothing is saved", async () => {
    core.put = { status: 503, body: "<h1>503 Service Unavailable</h1>" };
    const out = await inbox();
    expect(out).toEqual({ ok: false, sentence: w.upload });
    plain(out.sentence, lang);
    expect(core.saved).toEqual([]);
    expect(core.calls).not.toContain("POST /v1/assets/as_42/complete");
  });

  it("the request for an upload address is turned down: the core's own reason stays, in the share and in the inbox", async () => {
    core.refuseAddress = true;
    const shared = await share();
    expect(shared).toEqual({ ok: false, sentence: `${w.saved} ${w.refused}` });
    plain(shared.sentence, lang);
    expect(core.saved).toEqual(["link"]);
    const boxed = await inbox();
    expect(boxed).toEqual({ ok: false, sentence: w.refused });
    plain(boxed.sentence, lang);
    // Nothing was sent to a signed address, and no file was saved.
    expect(core.calls.some((c) => c.startsWith("PUT "))).toBe(false);
    expect(core.saved).toEqual(["link"]);
  });

  it("the upload gets no answer at all: the sentence for no connection, not the browser's own words", async () => {
    core.put = "drop";
    const shared = await share();
    expect(shared).toEqual({ ok: false, sentence: `${w.saved} ${w.offline}` });
    plain(shared.sentence, lang);
    expect(core.saved).toEqual(["link"]);
    const boxed = await inbox();
    expect(boxed).toEqual({ ok: false, sentence: w.offline });
    plain(boxed.sentence, lang);
    expect(core.saved).toEqual(["link"]);
    expect(core.calls).not.toContain("POST /v1/assets/as_42/complete");
  });

  // What the signed address really answers is the core's error envelope, in the browser's language and not the
  // interface's (the upload carries no Accept-Language of the app's). Neither its code nor its sentence is shown.
  const other = lang === "zh" ? "en" : "zh";
  const envelope = { zh: "上传的大小必须和申请时说的一样。", en: "The upload must have exactly the size that was announced." }[other];
  it.each([
    [400, "bad_request"],
    [401, "unauthorized"],
    [403, "forbidden"],
    [404, "not_found"],
    [409, "conflict"],
    [410, "gone"],
    [413, "too_large"],
    [415, "unsupported_type"],
    [429, "rate_limited"],
    [500, "server_error"],
    [502, "server_error"],
    [503, "server_error"],
    [504, "server_error"],
  ])("the upload answers %i with the envelope of %s in the other language: the same sentence", async (status, code) => {
    core.put = { status, body: JSON.stringify({ error: { code, message: envelope } }), type: "application/json" };
    const out = await share();
    expect(out).toEqual({ ok: false, sentence: `${w.saved} ${w.upload}` });
    plain(out.sentence, lang);
    expect(out.sentence).not.toContain(code);
    expect(out.sentence).not.toContain(envelope);
    expect(core.saved).toEqual(["link"]);
  });
});
