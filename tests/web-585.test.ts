// web#585: only the core's own JSON 4xx says that the core refused. Here, without a browser: what a 2xx has to be to
// count as the core's answer to each request that changes something on "Settings › Devices", and what the items of a
// list read afterwards have to be for it to count as that list. The browser half is e2e/web-585.spec.ts.
import { afterEach, describe, expect, it, vi } from "vitest";
// The app's words are not needed here, and reading them asks for a page.
vi.mock("../src/i18n", () => ({ lang: () => "zh", t: (key: string) => key }));
import { ApiError, api, isAssistant, isDeviceGroup, isKey, isKeyLine, outcomeUnknown } from "../src/api";

const KEY = { id: "key_1", name: "书房电脑上的助手", kind: "analyzer", masked: "ka_FAKE…MPLE", source: "key", created_at: "2026-12-17T00:00:00Z", last_used_at: null, last_used_by: null, last_action: null, can_copy: true, expired: false, revoked_at: null };
const ROW = { id: "dg_1", name: "Safari · iPhone", type: "web", created_at: "2026-12-01T00:00:00Z", last_used_at: null, this_device: false, group_count: 2, stale: false, expired: false };
const ASSISTANT = { id: "as_1", name: "my-test-agent", kind: "analyzer", steps: [], built_in: false, fixed_credential: false };
const answers = (status: number, body: string | null, type = "application/json") =>
  vi.stubGlobal("fetch", async () => new Response(status === 204 || body === null ? null : body, { status, headers: body === null ? {} : { "Content-Type": type } }));
afterEach(() => vi.unstubAllGlobals());

/** What the request failed as: an answer that says nothing of what the core did, or "taken" when it did not fail. */
const came = (asked: Promise<unknown>) =>
  asked.then(
    () => "taken",
    (err) => (err instanceof ApiError && !err.stated && outcomeUnknown(err) ? `not the core's ${err.status}` : `another failure: ${String(err)}`),
  );

describe("a 2xx that is not what the core answers", () => {
  const nothing: [string, () => Promise<unknown>][] = [
    ["a key revoked", () => api.revokeKey("key_1")],
    ["a key's record cleared", () => api.clearKeyActivity("key_1")],
    ["a line of a key's record cleared", () => api.clearKeyLine("key_1", "l1")],
    ["an assistant connected earlier removed, from the devices page", () => api.revokeAssistant("as_1", 10_000)],
  ];
  for (const [what, ask] of nothing)
    it(`${what}: the core answers 204; a 200, with or without a body, and a 202 are not its answer`, async () => {
      answers(204, null);
      expect(await came(ask())).toBe("taken");
      answers(200, "{}");
      expect(await came(ask())).toBe("not the core's 200");
      answers(200, "<html><body>ok</body></html>", "text/html");
      expect(await came(ask())).toBe("not the core's 200");
      answers(202, null);
      expect(await came(ask())).toBe("not the core's 202");
    });

  const body: [string, () => Promise<unknown>, object][] = [
    ["a key made", () => api.createKey({ kind: "analyzer", name: "书房电脑上的助手" }), KEY],
    ["a key made, its text in the answer", () => api.createKey({ kind: "analyzer", name: "书房电脑上的助手" }), { ...KEY, key: "ka_FAKE-not-a-key-EXAMPLE" }],
    ["a key renamed", () => api.renameKey("key_1", "书房的电脑"), KEY],
    ["a row renamed", () => api.renameDeviceGroup("dg_1", "我的手机"), ROW],
    ["a row revoked", () => api.revokeDeviceGroup("dg_1"), { revoked: 2 }],
    ["the rows not used for long revoked", () => api.revokeStaleDeviceGroups(["dg_1"]), { revoked: 48, groups: 3 }],
  ];
  for (const [what, ask, answer] of body)
    it(`${what}: the core's answer is taken; {}, null, a list, a page, a 204 and a 202 are not its answer`, async () => {
      answers(200, JSON.stringify(answer));
      expect(await ask()).toEqual(answer);
      for (const [status, text, type] of [[200, "{}"], [200, "null"], [200, "[]"], [200, JSON.stringify({ ok: true })], [200, "<html><body>ok</body></html>", "text/html"], [204, null], [202, null]] as const) {
        answers(status, text, type);
        expect(await came(ask()), `${status} ${text}`).toBe(`not the core's ${status}`);
      }
    });

  it("an assistant removed on the assistants' own page is as it was: any 2xx is taken", async () => {
    answers(200, "{}");
    expect(await came(api.revokeAssistant("as_1"))).toBe("taken");
  });

  it("the core's own refusal is still that, and its sentence comes with it", async () => {
    answers(403, JSON.stringify({ error: { code: "forbidden", message: "这个凭据的权限不允许这样做。" } }));
    const err = await api.revokeKey("key_1").catch((e) => e);
    expect([err.status, err.stated, err.message, outcomeUnknown(err)]).toEqual([403, true, "这个凭据的权限不允许这样做。", false]);
  });
});

describe("what a list read afterwards has to be", () => {
  it("a key is what the core lists as one: which key, its name, its kind, where it came from, whether it still works", () => {
    expect(isKey(KEY)).toBe(true);
    expect(isKey({ ...KEY, revoked_at: "2026-12-20T00:00:00Z", expired: true, kind: "writer", source: "shortcut" })).toBe(true);
    for (const not of [null, undefined, "x", 1, [], {}, { id: "key_1" }, { ...KEY, id: "" }, { ...KEY, id: 1 }, { ...KEY, name: undefined }, { ...KEY, kind: "owner" }, { ...KEY, source: null }, { ...KEY, expired: undefined }])
      expect(isKey(not), JSON.stringify(not)).toBe(false);
    const { revoked_at: _gone, ...noRevoked } = KEY;
    expect(isKey(noRevoked)).toBe(false);
  });

  it("a row, an assistant and a line of a record are held the same way", () => {
    expect(isDeviceGroup(ROW)).toBe(true);
    expect(isAssistant(ASSISTANT)).toBe(true);
    expect(isKeyLine({ id: "l1", type: "single", action: "save", client: "Claude Code", at: "2026-12-20T00:00:00Z", item_id: "it_1", title: "长期主义的三个误会" })).toBe(true);
    for (const not of [null, "x", {}, [], { id: "dg_1" }, { id: "" }]) {
      expect(isDeviceGroup(not), JSON.stringify(not)).toBe(false);
      expect(isKeyLine(not), JSON.stringify(not)).toBe(false);
    }
    for (const not of [null, "x", {}, [], { id: "as_1" }, { name: "my-test-agent" }]) expect(isAssistant(not), JSON.stringify(not)).toBe(false);
  });

  const lists: [string, () => Promise<unknown>, string, object, object][] = [
    ["the keys", () => api.keysNow(), "keys", KEY, { switches: { key_copy: true, analyzer_key_delete: true, key_delete_keeps_title: true } }],
    ["the rows", () => api.deviceGroupsNow(), "groups", ROW, {}],
    ["the assistants", () => api.assistantsNow(), "assistants", ASSISTANT, { connect_url: "https://example.com/mcp" }],
  ];
  for (const [what, readNow, field, item, rest] of lists)
    it(`${what}: a list of them is the list, an empty one too; one with an item that is not one of them is no list`, async () => {
      answers(200, JSON.stringify({ [field]: [item], ...rest }));
      expect(await readNow()).toEqual({ [field]: [item], ...rest });
      answers(200, JSON.stringify({ [field]: [], ...rest }));
      expect(await readNow()).toEqual({ [field]: [], ...rest });
      for (const items of [[null], [{ id: (item as { id: string }).id }], ["x"], [{}], [item, null], [item, {}]]) {
        answers(200, JSON.stringify({ [field]: items, ...rest }));
        expect(await readNow(), JSON.stringify(items)).toBeNull();
      }
    });
});
