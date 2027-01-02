// web#613: the fake core refuses what the core refuses before a handler runs. It reads the copy of the contract
// that is here (contract/openapi.yaml) into the table the core makes of the same file, and holds every request
// against it with the core's rules and sentences. Held here, with no core, on a fake started on a port of its own:
// what is in that table (97 operations, 74 of them routes of the fake, 36 of those with something to check); that
// every route of the fake is an operation of it or is named below as none; that each of the 472 requests with one
// thing wrong (tests/fake-core-probes.mjs) is answered as the core answers it, in Chinese and in English; and a
// few of those sentences written out. The table was held, operation by operation, against the one the core
// generates for itself (core main fe47cb48, the same contract byte for byte) when this was written.
// Run by the `check` job of ci.yml (`npm test`).
import { spawn, type ChildProcess } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { probes } from "./fake-core-probes.mjs";
import { ROOT, read } from "./helpers";

const shape = (route: string) => route.replace(/\{[^}]+\}|:[a-z_]+/g, "{}");

describe("the fake core, asked as a client asks it (dev/fake-core.mjs)", () => {
  const PORT = 18613 + Number(process.env.VITEST_POOL_ID ?? 0);
  const base = `http://127.0.0.1:${PORT}`;
  let fake: ChildProcess;
  let credential = "";
  beforeAll(async () => {
    fake = spawn(process.execPath, ["dev/fake-core.mjs"], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: "ignore" });
    for (let i = 0; i < 50; i++) {
      try { if ((await fetch(`${base}/v1/meta`)).ok) break; } catch { /* not up yet */ }
      await new Promise((done) => setTimeout(done, 100));
    }
    const signedIn = await fetch(`${base}/v1/auth/sessions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "reader@example.com", code: "246810", device_name: "Made-up browser", client: "web" }) });
    credential = (await signedIn.json()).credential;
  });
  afterAll(() => { fake?.kill(); });

  type Operation = { operationId: string; method: string; path: string; bodyType: string | null };
  const table = async () => (await (await fetch(`${base}/__test/contract`)).json()).operations as Operation[];
  const routes = () => [...read("dev/fake-core.mjs").matchAll(/^on\("([A-Z]+)", "([^"]+)"/gm)].map((m) => `${m[1]} ${m[2]}`).filter((r) => !r.includes("/__test/"));
  /** The operations of the contract that the fake has a route for. */
  const served = async () => { const has = new Set(routes().map(shape)); return (await table()).filter((op) => has.has(`${op.method} ${shape(op.path)}`)); };

  it("reads every operation of the contract's copy, and has a route for 74 of the 97", async () => {
    expect((await table()).length).toBe(97);
    expect((await served()).length).toBe(74);
  });

  it("knows every route of the fake, but the few that are no operation of the contract", async () => {
    const known = new Set((await table()).map((op) => `${op.method} ${shape(op.path)}`));
    expect(routes().filter((r) => !known.has(shape(r)))).toEqual(["PUT /v1/assets/:id/upload", "GET /v1/assets/:id/download", "GET /c/:file", "POST /share"]);
  });

  it("answers each of the 472 requests with one thing wrong as the core does, in both languages: 36 operations have something to check", async () => {
    const all = probes(await served());
    expect(all.length).toBe(472);
    expect(new Set(all.map((p) => p.op.operationId)).size).toBe(36);
    const differs: string[] = [];
    for (const p of all) {
      for (const lang of ["zh", "en"] as const) {
        const headers: Record<string, string> = { "accept-language": lang, Authorization: `Bearer ${credential}`, "idempotency-key": "made-up-key-0001" };
        let body: string | undefined;
        if (p.op.bodyType === "application/json" && !p.request.noBody) { headers["content-type"] = "application/json"; body = p.request.raw ?? JSON.stringify(p.request.body); }
        const query = Object.keys(p.request.query ?? {}).length ? `?${new URLSearchParams(p.request.query)}` : "";
        const res = await fetch(base + p.request.path + query, { method: p.op.method, headers, body, redirect: "manual" });
        const got = await res.json().catch(() => null);
        const same = "status" in p.expect ? res.status === p.expect.status && got?.error?.code === p.expect.code : res.status === 400 && got?.error?.code === "bad_request" && got?.error?.message === p.expect[lang];
        if (!same) differs.push(`${p.op.method} ${p.op.path} ${p.field} (${p.what}) [${lang}]: ${res.status} ${got?.error?.message}`);
      }
    }
    expect(differs).toEqual([]);
  }, 60_000);

  async function said(method: string, route: string, lang: "zh" | "en", body?: string, key?: string) {
    const res = await fetch(base + route, { method, headers: { "accept-language": lang, Authorization: `Bearer ${credential}`, ...(body === undefined ? {} : { "content-type": "application/json" }), ...(key ? { "idempotency-key": key } : {}) }, body });
    const got = await res.json().catch(() => null);
    return [res.status, got?.error?.code ?? null, got?.error?.message ?? null];
  }

  it("a list asked for more than 100 at once is refused, in the core's sentence", async () => {
    expect(await said("GET", "/v1/items?state=today&limit=101", "zh")).toEqual([400, "bad_request", "字段 limit：不能大于 100。"]);
    expect(await said("GET", "/v1/items?state=today&limit=101", "en")).toEqual([400, "bad_request", "Field limit: must be at most 100."]);
    expect(await said("GET", "/v1/notes?limit=0", "en")).toEqual([400, "bad_request", "Field limit: must be at least 1."]);
    expect(await said("GET", "/v1/digests?limit=many", "en")).toEqual([400, "bad_request", "Field limit: must be of type integer."]);
    expect((await said("GET", "/v1/items?state=today&limit=100", "en"))[0]).toBe(200);
  });

  it("a parameter that has to be there and is not is named", async () => {
    expect(await said("GET", "/v1/items", "zh")).toEqual([400, "bad_request", "缺少参数 state。"]);
    expect(await said("GET", "/v1/items", "en")).toEqual([400, "bad_request", "The parameter state is missing."]);
  });

  it("a body that is no object, is not JSON, or is missing is refused, and none of them is a 500", async () => {
    for (const body of ["[1]", "\"words\"", "7", "null"]) {
      expect(await said("POST", "/v1/feedback", "zh", body), body).toEqual([400, "bad_request", "请求内容应为 JSON 对象。"]);
      expect(await said("POST", "/v1/feedback", "en", body), body).toEqual([400, "bad_request", "The request body must be a JSON object."]);
    }
    expect(await said("POST", "/v1/feedback", "en", "{")).toEqual([400, "bad_request", "The request body is not valid JSON."]);
    expect(await said("POST", "/v1/feedback", "zh", "{")).toEqual([400, "bad_request", "请求内容不是合法的 JSON。"]);
    expect(await said("PATCH", "/v1/settings", "en")).toEqual([400, "bad_request", "The request body is missing."]);
    expect(await said("PATCH", "/v1/settings", "zh")).toEqual([400, "bad_request", "缺少请求内容。"]);
  });

  it("a field of a body is named with what is wrong with it", async () => {
    expect(await said("POST", "/v1/feedback", "en", JSON.stringify({ wrong: "Made-up words.", where: "desk" }))).toEqual([400, "bad_request", "Field where: must be one of web, ios, android, extension, assistant, other."]);
    // With its `Idempotency-Key`: without one the note is told that first (ticket 987; this line asked without it).
    expect(await said("POST", "/v1/notes", "zh", JSON.stringify({ title: "编的题目", body: "编的一句。", asset_ids: "one" }), "made-up-key-0613")).toEqual([400, "bad_request", "字段 asset_ids：类型应为 array。"]);
    expect(await said("POST", "/v1/feedback", "en", JSON.stringify({ wrong: "Made-up words.", no_such_field: 1 }))).toEqual([400, "bad_request", "Field no_such_field: is not an accepted field."]);
  });

  // web#987: the order of the core (core main fe47cb48, src/app.ts `run`): the caller is let in; the parameters are
  // gone through in the order the contract lists them, and `Idempotency-Key` is one of them (:388-:389, a missing one
  // is `idempotency_key_required`); only then is the body read (:393-:396) and held against the contract (`checked`,
  // :213-:217). The fake held the body first and asked for the key in its handler. Five operations take the key
  // (saveItem, addItemAttachment, pasteNote, submitResult, saveNote); the fake has a route for the first three.
  it("the operations that take an Idempotency-Key are the five the core has, and the fake serves three of them", async () => {
    const keyed = (await table() as unknown as { operationId: string; params: { name: string; in: string }[] }[]).filter((op) => op.params.some((p) => p.in === "header" && p.name === "Idempotency-Key")).map((op) => op.operationId);
    expect(keyed.sort()).toEqual(["addItemAttachment", "pasteNote", "saveItem", "saveNote", "submitResult"]);
    const has = new Set((await served()).map((op) => op.operationId));
    expect(keyed.filter((id) => has.has(id))).toEqual(["addItemAttachment", "pasteNote", "saveItem"]);
  });

  it("a missing Idempotency-Key is said before anything of the body is looked at, on each of the three (web#987)", async () => {
    const MISSING = { zh: [400, "idempotency_key_required", "缺少 Idempotency-Key 请求头。"], en: [400, "idempotency_key_required", "The Idempotency-Key header is missing."] };
    const asked: [string, string, string | undefined][] = [
      // The request of the nightly run against a core (e2e/real-core.spec.ts): a note whose attachments are no list.
      ["POST", "/v1/notes", JSON.stringify({ title: "编的题目", body: "编的一句。", asset_ids: "one" })],
      ["POST", "/v1/notes", "{"],
      ["POST", "/v1/notes", undefined],
      ["POST", "/v1/items", JSON.stringify({ kind: "made-up" })],
      ["POST", "/v1/items", "[1]"],
      ["POST", "/v1/items", undefined],
      ["POST", "/v1/items/itm_made-up-not-there/attachments", JSON.stringify({})],
      ["POST", "/v1/items/itm_made-up-not-there/attachments", JSON.stringify({ asset_id: 7, clip_text: 7 })],
    ];
    const differs: string[] = [];
    for (const [method, route, body] of asked)
      for (const lang of ["zh", "en"] as const) {
        const got = await said(method, route, lang, body);
        if (JSON.stringify(got) !== JSON.stringify(MISSING[lang])) differs.push(`${method} ${route} ${body} [${lang}]: ${got.join(" ")}`);
      }
    expect(differs).toEqual([]);
  });

  it("with the Idempotency-Key there, the same requests are told what is wrong with the body (web#987)", async () => {
    const KEY = "made-up-key-0987";
    expect(await said("POST", "/v1/notes", "zh", JSON.stringify({ title: "编的题目", body: "编的一句。", asset_ids: "one" }), KEY)).toEqual([400, "bad_request", "字段 asset_ids：类型应为 array。"]);
    expect(await said("POST", "/v1/notes", "en", JSON.stringify({ title: "Made-up title", body: "Made-up words.", asset_ids: "one" }), KEY)).toEqual([400, "bad_request", "Field asset_ids: must be of type array."]);
    expect(await said("POST", "/v1/notes", "en", "{", KEY)).toEqual([400, "bad_request", "The request body is not valid JSON."]);
    expect(await said("POST", "/v1/items", "en", undefined, KEY)).toEqual([400, "bad_request", "The request body is missing."]);
    expect(await said("POST", "/v1/items", "zh", "[1]", KEY)).toEqual([400, "bad_request", "请求内容应为 JSON 对象。"]);
  });

  it("a save refused for its missing Idempotency-Key is not kept by the device as a save that was refused (web#987)", async () => {
    const before = await (await fetch(`${base}/v1/devices/me`, { headers: { Authorization: `Bearer ${credential}` } })).json();
    expect((await said("POST", "/v1/items", "en", JSON.stringify({ kind: "link", no_such_field: 1 })))[1]).toBe("idempotency_key_required");
    const after = await (await fetch(`${base}/v1/devices/me`, { headers: { Authorization: `Bearer ${credential}` } })).json();
    expect(after.last_save ?? null).toEqual(before.last_save ?? null);
  });

  it("whoever is not let in is told that first, whatever the request holds", async () => {
    const res = await fetch(`${base}/v1/items?limit=101`, { headers: { "accept-language": "en" } });
    expect(res.status).toBe(401);
  });
});
