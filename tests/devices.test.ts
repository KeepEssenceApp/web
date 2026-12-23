// "Settings › Devices": what the page works out of the rows of signed-in devices and of the assistants connected the
// old way (`src/devices.ts`).
import { describe, expect, it } from "vitest";
import { earlierAssistants, lastUsedOf, othersOf, signInsOf, splitGroups } from "../src/devices";
import type { Assistant, DeviceGroup } from "../src/types";

const group = (over: Partial<DeviceGroup>): DeviceGroup => ({ id: "dg_1", name: "Chrome · Mac", type: "web", created_at: "2026-11-01T00:00:00.000Z", last_used_at: "2026-12-01T00:00:00.000Z", this_device: false, group_count: 1, stale: false, expired: false, ...over });
const assistant = (over: Partial<Assistant>): Assistant => ({ id: "as_1", name: "阿读", kind: "scheduled", steps: ["analysis"], built_in: false, last_seen_at: "2026-12-01T00:00:00.000Z", runs_at: "agent.example.com", key_id: null, status: "in_use", ...over });

describe("the rows of signed-in devices", () => {
  it("keeps the core's order and puts the rows not used for long apart", () => {
    const all = [group({ id: "a" }), group({ id: "b", stale: true }), group({ id: "c" }), group({ id: "d", stale: true })];
    const { fresh, stale } = splitGroups(all);
    expect(fresh.map((g) => g.id)).toEqual(["a", "c"]);
    expect(stale.map((g) => g.id)).toEqual(["b", "d"]);
  });

  it("revoking a row takes all its sign-ins, but never the one this page is signed in with", () => {
    expect(othersOf(group({ group_count: 8, this_device: true }))).toBe(7);
    expect(othersOf(group({ group_count: 1, this_device: true }))).toBe(0);
    expect(othersOf(group({ group_count: 11 }))).toBe(11);
    expect(othersOf(group({ group_count: 1 }))).toBe(1);
  });

  it("adds up the sign-ins of rows", () => {
    expect(signInsOf([group({ group_count: 41 }), group({ group_count: 6 }), group({ group_count: 1 })])).toBe(48);
    expect(signInsOf([])).toBe(0);
  });

  it("a row never used since it signed in counts from when it signed in", () => {
    expect(lastUsedOf(group({ last_used_at: null }))).toBe("2026-11-01T00:00:00.000Z");
    expect(lastUsedOf(group({}))).toBe("2026-12-01T00:00:00.000Z");
  });
});

describe("the assistants connected the old way", () => {
  it("leaves out the built-in one and one that stands for a key", () => {
    const rows = earlierAssistants([assistant({ id: "as_builtin", built_in: true }), assistant({ id: "as_key", key_id: "key_1" }), assistant({ id: "as_old" })]);
    expect(rows.map((r) => r.id)).toEqual(["as_old"]);
    expect(rows[0]).toEqual({ id: "as_old", name: "阿读", ids: ["as_old"], status: "in_use", last_seen_at: "2026-12-01T00:00:00.000Z" });
  });

  it("an assistant from a core that says nothing of keys or of how it stands is listed, as in use", () => {
    const old = assistant({ id: "as_old" });
    delete old.key_id;
    delete old.status;
    expect(earlierAssistants([old])).toEqual([{ id: "as_old", name: "阿读", ids: ["as_old"], status: "in_use", last_seen_at: "2026-12-01T00:00:00.000Z" }]);
  });

  it("puts the connections of one name from this machine into one row, where the first of them stands", () => {
    const rows = earlierAssistants([
      assistant({ id: "x", name: "别的" }),
      assistant({ id: "a", name: "Claude Code", runs_at: "localhost:50250", status: "ended", last_seen_at: "2026-12-02T00:00:00.000Z" }),
      assistant({ id: "y", name: "又一个" }),
      assistant({ id: "b", name: "Claude Code", runs_at: "127.0.0.1:61012", status: "renewal_only", last_seen_at: "2026-12-10T00:00:00.000Z" }),
      assistant({ id: "c", name: "Claude Code", runs_at: "[::1]:4000", status: "ended", last_seen_at: null }),
    ]);
    expect(rows.map((r) => r.id)).toEqual(["x", "a", "y"]);
    expect(rows[1]).toEqual({ id: "a", name: "Claude Code", ids: ["a", "b", "c"], status: "renewal_only", last_seen_at: "2026-12-10T00:00:00.000Z" });
  });

  it("says the best of their states: in use before able to come back, and that before no longer connected", () => {
    const three = (...s: Assistant["status"][]) => earlierAssistants(s.map((status, i) => assistant({ id: `a${i}`, name: "同名", runs_at: "localhost", status })))[0]!.status;
    expect(three("ended", "renewal_only", "in_use")).toBe("in_use");
    expect(three("in_use", "ended", "ended")).toBe("in_use");
    expect(three("ended", "renewal_only", "ended")).toBe("renewal_only");
    expect(three("ended", "ended", "ended")).toBe("ended");
  });

  it("a connection from this machine does not go into a row of the same name that runs somewhere else, whichever came first", () => {
    const rows = earlierAssistants([
      assistant({ id: "far", name: "同名", runs_at: "agent.example.com" }),
      assistant({ id: "near1", name: "同名", runs_at: "localhost:1" }),
      assistant({ id: "near2", name: "同名", runs_at: "127.0.0.1:2" }),
    ]);
    expect(rows.map((r) => r.ids)).toEqual([["far"], ["near1", "near2"]]);
  });

  it("a row whose connections never came has no time", () => {
    const rows = earlierAssistants([assistant({ id: "a", runs_at: "localhost", last_seen_at: null }), assistant({ id: "b", runs_at: "localhost", last_seen_at: null })]);
    expect(rows).toEqual([{ id: "a", name: "阿读", ids: ["a", "b"], status: "in_use", last_seen_at: null }]);
  });

  it("puts nothing else together: the same name at another address, another name on this machine, an address that only looks like this machine's", () => {
    const rows = earlierAssistants([
      assistant({ id: "a", name: "同名", runs_at: "localhost:1" }),
      assistant({ id: "b", name: "同名", runs_at: "agent.example.com" }),
      assistant({ id: "c", name: "同名", runs_at: "agent.example.com" }),
      assistant({ id: "d", name: "另一个", runs_at: "localhost:2" }),
      assistant({ id: "e", name: "同名", runs_at: "localhost.evil.example.com" }),
      assistant({ id: "f", name: "同名", runs_at: null }),
      assistant({ id: "g", name: "同名", runs_at: "127.0.0.1" }),
    ]);
    expect(rows.map((r) => r.ids)).toEqual([["a", "g"], ["b"], ["c"], ["d"], ["e"], ["f"]]);
  });
});
