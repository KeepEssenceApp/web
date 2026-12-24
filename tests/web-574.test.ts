// web#574: a request that changes something on "Settings › Devices" and gets no answer. Here, without a browser:
// which failures leave it unknown what the core did, the time such a request is given, what a list read afterwards
// has to be to count as the list, and which key of a list is the one that was just made. The browser half is
// e2e/web-574-keys.spec.ts and e2e/web-574-rows.spec.ts.
import { afterEach, describe, expect, it, vi } from "vitest";
// The app's words are not needed here, and reading them asks for a page.
vi.mock("../src/i18n", () => ({ lang: () => "zh", t: (key: string) => key }));
import { ApiError, CHANGE_WITHIN_MS, api, coreRefused, outcomeUnknown } from "../src/api";
import { madeSince } from "../src/keys";
import type { Key } from "../src/types";

const key = (id: string, more: Partial<Key> = {}): Key => ({ id, name: id, kind: "writer", masked: "kw_FAKE…MPLE", source: "key", created_at: "2026-12-17T00:00:00Z", last_used_at: null, last_used_by: null, last_action: null, can_copy: true, assistant_id: null, expired: false, revoked_at: null, ...more });
const answers = (status: number, body: string, type = "application/json") => vi.stubGlobal("fetch", async () => new Response(status === 204 ? null : body, { status, headers: { "Content-Type": type } }));
/** A request that is never answered and ends only when it is taken back. `sent`: how many there were. */
function silent() {
  const sent = { n: 0, methods: [] as string[] };
  vi.stubGlobal("fetch", (_: string, init: RequestInit) => {
    sent.n++;
    sent.methods.push(init.method ?? "GET");
    return new Promise((_, no) => init.signal?.addEventListener("abort", () => no(new DOMException("aborted", "AbortError"))));
  });
  return sent;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("a failure that leaves it unknown what the core did", () => {
  const late = () => Object.assign(new ApiError(0, "offline", ""), { late: true });
  it("is a request with no answer, in time or at all; a 502 or a 503, whoever sent it; and a 404 that is not the core's", () => {
    expect(outcomeUnknown(late())).toBe(true);
    expect(outcomeUnknown(new ApiError(0, "offline", ""))).toBe(true);
    expect(outcomeUnknown(new ApiError(502, "server_error", "", false))).toBe(true);
    expect(outcomeUnknown(new ApiError(503, "server_error", "", false))).toBe(true);
    expect(outcomeUnknown(new ApiError(502, "bad_gateway", "上游没有回音。", true))).toBe(true);
    expect(outcomeUnknown(new ApiError(503, "unavailable", "服务暂时不可用。", true))).toBe(true);
    expect(outcomeUnknown(new ApiError(404, "server_error", "", false))).toBe(true);
  });
  it("is every other failure too but the core's own refusal: any 5xx, whoever sent it and whatever its shape, and a 4xx that is not the core's (web#585)", () => {
    expect(outcomeUnknown(new ApiError(500, "server_error", "", true))).toBe(true);
    expect(outcomeUnknown(new ApiError(500, "server_error", "", false))).toBe(true);
    expect(outcomeUnknown(new ApiError(504, "server_error", "", false))).toBe(true);
    expect(outcomeUnknown(new ApiError(504, "timeout", "核心没来得及回答。", true))).toBe(true);
    expect(outcomeUnknown(new ApiError(400, "server_error", "", false))).toBe(true);
    expect(outcomeUnknown(new ApiError(403, "server_error", "", false))).toBe(true);
    expect(outcomeUnknown(new ApiError(429, "server_error", "", false))).toBe(true);
    // A 2xx that is not what the core answers comes as this.
    expect(outcomeUnknown(new ApiError(200, "server_error", "", false))).toBe(true);
  });
  it("is not the core's own JSON 4xx, which is the core refusing, nor something that is no answer of a request at all", () => {
    expect(outcomeUnknown(new ApiError(404, "not_found", "没有这个东西。", true))).toBe(false);
    expect(outcomeUnknown(new ApiError(400, "bad_request", "", true))).toBe(false);
    expect(outcomeUnknown(new ApiError(403, "forbidden", "", true))).toBe(false);
    expect(outcomeUnknown(new ApiError(409, "conflict", "", true))).toBe(false);
    expect(outcomeUnknown(new ApiError(429, "rate_limited", "", true))).toBe(false);
    expect(coreRefused(new ApiError(429, "rate_limited", "", true))).toBe(true);
    expect(coreRefused(new ApiError(500, "server_error", "", true))).toBe(false);
    expect(coreRefused(new ApiError(403, "server_error", "", false))).toBe(false);
    expect(outcomeUnknown(new Error("something else"))).toBe(false);
    expect(outcomeUnknown(null)).toBe(false);
  });
});

describe("the time a change is given", () => {
  it("is ten seconds", () => expect(CHANGE_WITHIN_MS).toBe(10_000));

  const changes: [string, () => Promise<unknown>][] = [
    ["a key made", () => api.createKey({ kind: "writer", name: "只管收集的" })],
    ["a key revoked", () => api.revokeKey("k1")],
    ["a key renamed", () => api.renameKey("k1", "书房的电脑")],
    ["a key's record cleared", () => api.clearKeyActivity("k1")],
    ["a line of a key's record cleared", () => api.clearKeyLine("k1", "l1")],
    ["a row renamed", () => api.renameDeviceGroup("dg_1", "我的手机")],
    ["a row revoked", () => api.revokeDeviceGroup("dg_1")],
    ["the rows not used for long revoked", () => api.revokeStaleDeviceGroups(["dg_1"])],
  ];
  for (const [what, ask] of changes)
    it(`${what}: taken back at ten seconds, not before, failing as late, and sent once`, async () => {
      vi.useFakeTimers();
      const sent = silent();
      let came: unknown = "waiting";
      ask().then(() => (came = "answered"), (err) => (came = err));
      await vi.advanceTimersByTimeAsync(9_999);
      expect(came).toBe("waiting");
      await vi.advanceTimersByTimeAsync(1);
      expect(came).toBeInstanceOf(ApiError);
      expect((came as ApiError).late).toBe(true);
      expect(outcomeUnknown(came)).toBe(true);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(sent.n).toBe(1);
      expect(sent.methods[0]).not.toBe("GET");
    });

  it("an assistant removed from the devices page is given the same time; removed elsewhere it waits as before", async () => {
    vi.useFakeTimers();
    silent();
    let came: unknown = "waiting", other: unknown = "waiting";
    api.revokeAssistant("a1", CHANGE_WITHIN_MS).then(() => (came = "answered"), (err) => (came = err));
    api.revokeAssistant("a1").then(() => (other = "answered"), (err) => (other = err));
    await vi.advanceTimersByTimeAsync(10_000);
    expect((came as ApiError).late).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(other).toBe("waiting");
  });
});

describe("a list read to learn what became of a request", () => {
  const lists: [string, () => Promise<unknown>, string][] = [
    ["the keys", () => api.keysNow(), '{"keys":[]}'],
    ["the rows", () => api.deviceGroupsNow(), '{"groups":[]}'],
    ["the assistants", () => api.assistantsNow(), '{"assistants":[],"connect_url":""}'],
  ];
  for (const [what, read, good] of lists) {
    it(`${what}: the list when it is one`, async () => {
      answers(200, good);
      expect(await read()).toEqual(JSON.parse(good));
    });
    it(`${what}: null for a 200 that is not the list`, async () => {
      for (const body of ["{}", "null", "[]", '"ok"', '{"keys":{},"groups":"","assistants":3}', "<html></html>"]) {
        answers(200, body);
        expect(await read(), body).toBeNull();
      }
    });
    it(`${what}: null when it fails, and when it does not come in ten seconds`, async () => {
      answers(502, "<h1>Bad Gateway</h1>", "text/html");
      expect(await read()).toBeNull();
      vi.useFakeTimers();
      const sent = silent();
      let came: unknown = "waiting";
      read().then((list) => (came = list));
      await vi.advanceTimersByTimeAsync(9_999);
      expect(came).toBe("waiting");
      await vi.advanceTimersByTimeAsync(1);
      expect(came).toBeNull();
      expect(sent.methods).toEqual(["GET"]);
    });
  }
});

describe("the key that was just made, by the list", () => {
  const before = [key("a", { name: "只管收集的" }), key("b", { name: "书房", kind: "analyzer" })];
  it("is the one of this kind and name that was not listed before", () => {
    const made = key("c", { name: "阳台那台的助手" });
    expect(madeSince(before, [made, ...before], "writer", "阳台那台的助手")).toBe(made);
    expect(madeSince(before, [made, ...before], "writer", "  阳台那台的助手 ")).toBe(made);
  });
  it("is none when the list has nothing new, or what is new is another's", () => {
    expect(madeSince(before, before, "writer", "只管收集的")).toBeNull();
    expect(madeSince(before, [key("c", { name: "阳台那台的助手", kind: "analyzer" }), ...before], "writer", "阳台那台的助手")).toBeNull();
    expect(madeSince(before, [key("c", { name: "另一把" }), ...before], "writer", "阳台那台的助手")).toBeNull();
    expect(madeSince(before, [key("c", { name: "阳台那台的助手", revoked_at: "2026-12-24T00:00:00Z" }), ...before], "writer", "阳台那台的助手")).toBeNull();
    expect(madeSince(before, [key("c", { name: "阳台那台的助手", source: "extension" }), ...before], "writer", "阳台那台的助手")).toBeNull();
    expect(madeSince([], [], "writer", "阳台那台的助手")).toBeNull();
  });
  it("is the new one when a key of the same name was there before", () => {
    const made = key("c", { name: "只管收集的" });
    expect(madeSince(before, [made, ...before], "writer", "只管收集的")).toBe(made);
  });
});
