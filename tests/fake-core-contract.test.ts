// web#613: the fake core refuses what the core refuses before a handler runs, held against the same table of the
// contract (dev/fake-core-contract.json, made by dev/fake-core-contract.mjs from the core's generated table).
// Held here, with no core: the table was made from the copy of the contract that is here now; every route of the
// fake is an operation of that table or is named below as none; and the fake, started on a port of its own, says
// the core's sentences for a field that is out of range, a body that is no object and a body that is missing.
// Run by the `check` job of ci.yml (`npm test`).
import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ROOT, read } from "./helpers";

const table = JSON.parse(read("dev/fake-core-contract.json")) as { contract_sha256: string; operations: { method: string; path: string }[] };
const shape = (route: string) => route.replace(/\{[^}]+\}|:[a-z_]+/g, "{}");

describe("the fake core's table of the contract (dev/fake-core-contract.json)", () => {
  it("was made from the copy of the contract that is here: after `npm run sync:spec` changes contract/openapi.yaml, run `node dev/fake-core-contract.mjs <a checkout of the core>` again", () => {
    expect(table.contract_sha256).toBe(crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, "contract/openapi.yaml"))).digest("hex"));
  });

  it("knows every route of the fake, but the few that are no operation of the contract", () => {
    const known = new Set(table.operations.map((op) => `${op.method} ${shape(op.path)}`));
    const routes = [...read("dev/fake-core.mjs").matchAll(/^on\("([A-Z]+)", "([^"]+)"/gm)].map((m) => `${m[1]} ${m[2]}`).filter((r) => !r.includes("/__test/"));
    expect(routes.length).toBeGreaterThan(70);
    expect(routes.filter((r) => !known.has(shape(r)))).toEqual(["PUT /v1/assets/:id/upload", "GET /v1/assets/:id/download", "GET /c/:file", "POST /share"]);
  });
});

describe("the fake core, asked as a client asks it", () => {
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

  async function said(method: string, route: string, lang: "zh" | "en", body?: string) {
    const res = await fetch(base + route, { method, headers: { "accept-language": lang, Authorization: `Bearer ${credential}`, ...(body === undefined ? {} : { "content-type": "application/json" }) }, body });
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
    expect(await said("POST", "/v1/notes", "zh", JSON.stringify({ title: "编的题目", body: "编的一句。", asset_ids: "one" }))).toEqual([400, "bad_request", "字段 asset_ids：类型应为 array。"]);
    expect(await said("POST", "/v1/feedback", "en", JSON.stringify({ wrong: "Made-up words.", no_such_field: 1 }))).toEqual([400, "bad_request", "Field no_such_field: is not an accepted field."]);
  });

  it("whoever is not let in is told that first, whatever the request holds", async () => {
    const res = await fetch(`${base}/v1/items?limit=101`, { headers: { "accept-language": "en" } });
    expect(res.status).toBe(401);
  });
});
