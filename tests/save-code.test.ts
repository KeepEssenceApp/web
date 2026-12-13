// internal-qa#196: the save code the install page hands the signed-in owner. Here: the order of the three calls, that a
// second asking makes no second device, what happens when a call is refused or gets no answer, and that the code of one
// account is not handed to the next one signed in on the same page. The browser half is e2e/install-paste.spec.ts.
import { beforeEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => ({
  user: "u1",
  calls: [] as string[],
  made: 0,
  tier: "save",
  approve: null as null | (() => unknown),
  poll: null as null | (() => unknown),
}));

const kept = vi.hoisted(() => [] as string[]);
vi.mock("../src/install-saved", () => ({ noteCodeDevice: (user: string, id: string) => void kept.push(`${user} ${id}`) }));
vi.mock("../src/session", () => ({ session: { get: () => ({ user: { id: core.user } }) } }));
vi.mock("../src/api", () => {
  class ApiError extends Error {
    constructor(public status: number, public code: string, message: string) {
      super(message);
    }
  }
  const api = {
    newShortcutCode: async (name: string) => {
      core.made += 1;
      core.calls.push(`new ${name}`);
      return { code: `C${core.made}`, poll_secret: `p${core.made}`, expires_at: "", approve_url: "" };
    },
    approveCode: async (code: string, tier: string) => {
      core.calls.push(`approve ${code} ${tier} as ${core.user}`);
      await core.approve?.();
    },
    pollCode: async (code: string, secret: string) => {
      core.calls.push(`poll ${code} ${secret}`);
      if (core.poll) return core.poll();
      return { status: "approved", grant: { credential: `kd_${code}`, device: { id: `dev_${code}`, tier: core.tier } } };
    },
  };
  return { ApiError, api };
});

import { ApiError } from "../src/api";
import { forgetSaveCode, heldSaveCode, saveCode } from "../src/save-code";

beforeEach(() => {
  forgetSaveCode();
  core.user = "u1";
  core.calls = [];
  core.made = 0;
  core.tier = "save";
  core.approve = null;
  core.poll = null;
  kept.length = 0;
});

describe("the save code", () => {
  it("asks for a code as a shortcut that only saves, allows it as save, and collects what was granted with the poll secret", async () => {
    expect(heldSaveCode()).toBeNull();
    expect(await saveCode("iPhone")).toBe("kd_C1");
    expect(core.calls).toEqual(["new iPhone", "approve C1 save as u1", "poll C1 p1"]);
    expect(heldSaveCode()).toBe("kd_C1");
  });

  it("asked again on the same page it is the same code: no second device is made; two askings at once are one", async () => {
    const [a, b] = await Promise.all([saveCode("iPhone"), saveCode("iPhone")]);
    expect(a).toBe("kd_C1");
    expect(b).toBe("kd_C1");
    expect(await saveCode("iPhone")).toBe("kd_C1");
    expect(core.made).toBe(1);
    expect(core.calls.length).toBe(3);
  });

  it("another account signed in on the same page is not handed the first one's code", async () => {
    await saveCode("iPhone");
    core.user = "u2";
    expect(heldSaveCode()).toBeNull();
    expect(await saveCode("iPhone")).toBe("kd_C2");
    core.user = "u1";
    expect(heldSaveCode()).toBeNull();
  });

  it("refused when allowing (too many, say): it fails with the core's answer, nothing is held, and the next asking starts anew", async () => {
    core.approve = () => {
      throw new ApiError(429, "rate_limited", "slow down");
    };
    await expect(saveCode("iPhone")).rejects.toMatchObject({ status: 429 });
    expect(heldSaveCode()).toBeNull();
    core.approve = null;
    expect(await saveCode("iPhone")).toBe("kd_C2");
    expect(core.calls).toEqual(["new iPhone", "approve C1 save as u1", "new iPhone", "approve C2 save as u1", "poll C2 p2"]);
  });

  it("the grant's answer was lost on the way: the next asking collects from the same code first, and makes a new one only when that one is over", async () => {
    core.poll = () => {
      throw new ApiError(0, "offline", "");
    };
    await expect(saveCode("iPhone")).rejects.toMatchObject({ status: 0 });
    // Still no answer: the same code is asked again, none is made.
    await expect(saveCode("iPhone")).rejects.toMatchObject({ status: 0 });
    expect(core.made).toBe(1);
    // The answer comes after all.
    core.poll = null;
    expect(await saveCode("iPhone")).toBe("kd_C1");
    expect(core.made).toBe(1);

    // And where the code is over (its grant was given out and lost): a new one.
    forgetSaveCode();
    core.calls = [];
    let first = true;
    core.poll = () => {
      if (first) {
        first = false;
        throw new ApiError(0, "offline", "");
      }
      core.poll = null;
      throw new ApiError(410, "gone", "");
    };
    await expect(saveCode("iPhone")).rejects.toMatchObject({ status: 0 });
    expect(await saveCode("iPhone")).toBe("kd_C3");
    expect(core.calls).toEqual(["new iPhone", "approve C2 save as u1", "poll C2 p2", "poll C2 p2", "new iPhone", "approve C3 save as u1", "poll C3 p3"]);
  });

  it("allowed but nothing granted in the answer: not a code, and it fails as a request with no answer does", async () => {
    core.poll = () => ({ status: "pending" });
    await expect(saveCode("iPhone")).rejects.toMatchObject({ status: 0 });
    expect(heldSaveCode()).toBeNull();
  });
  // Found by Ke 复核 reading web#289 (c7671678517): there `u2` was handed `kd_C1`.
  it("the account changed on the page while an asking was on its way: the next account is not handed that asking's code, its own is made in its own name, and the first one's is not kept", async () => {
    // Allowing hangs: the first account's asking is on its way.
    let go = () => {};
    core.approve = () => new Promise<void>((r) => (go = r));
    const first = saveCode("iPhone").then((code) => code, (err) => err);
    await vi.waitFor(() => expect(core.calls).toEqual(["new iPhone", "approve C1 save as u1"]));
    // Signed out and another in, on the same page, which presses the button.
    core.user = "u2";
    core.approve = null;
    expect(await saveCode("iPhone")).toBe("kd_C2");
    expect(core.calls).toEqual(["new iPhone", "approve C1 save as u1", "new iPhone", "approve C2 save as u2", "poll C2 p2"]);
    expect(heldSaveCode()).toBe("kd_C2");
    // The first asking is answered after all: it gives nothing, collects nothing and changes nothing.
    go();
    expect(await first).toMatchObject({ status: 0 });
    expect(core.calls.some((c) => c.startsWith("poll C1"))).toBe(false);
    expect(await saveCode("iPhone")).toBe("kd_C2");
    expect(core.made).toBe(2);
    core.user = "u1";
    expect(heldSaveCode()).toBeNull();
  });

  it("the account changed before the code was allowed: it is not allowed in the other account's name", async () => {
    const first = saveCode("iPhone").then((code) => code, (err) => err);
    // The code has been asked for and is not answered yet.
    expect(core.calls).toEqual(["new iPhone"]);
    core.user = "u2";
    expect(await first).toMatchObject({ status: 0 });
    expect(core.calls).toEqual(["new iPhone"]);
    expect(heldSaveCode()).toBeNull();
    core.user = "u1";
    expect(heldSaveCode()).toBeNull();
  });

  it("the first account comes back while its asking is still on its way: the answer of the older asking is not kept over the newer one's", async () => {
    let go = () => {};
    core.approve = () => new Promise<void>((r) => (go = r));
    const first = saveCode("iPhone").then((code) => code, (err) => err);
    await vi.waitFor(() => expect(core.calls.length).toBe(2));
    core.approve = null;
    core.user = "u2";
    await saveCode("iPhone");
    core.user = "u1";
    expect(await saveCode("iPhone")).toBe("kd_C3");
    go();
    expect(await first).toMatchObject({ status: 0 });
    expect(heldSaveCode()).toBe("kd_C3");
  });

  // Asked for by Ke 复核 reading web#294 (c7671998935): the two looks after a collecting, each with a case of its own.
  it("the account changed while the grant was being collected: the first account's code is not kept and not given, and the next account's own stays", async () => {
    // Collecting hangs: the code is made and allowed in the first account's name.
    let go = () => {};
    core.poll = () => new Promise((r) => (go = () => r({ status: "approved", grant: { credential: "kd_C1", device: { tier: "save" } } })));
    const first = saveCode("iPhone").then((code) => code, (err) => err);
    await vi.waitFor(() => expect(core.calls).toEqual(["new iPhone", "approve C1 save as u1", "poll C1 p1"]));
    core.user = "u2";
    core.poll = null;
    expect(await saveCode("iPhone")).toBe("kd_C2");
    // The first account's grant arrives after all.
    go();
    expect(await first).toMatchObject({ status: 0 });
    expect(heldSaveCode()).toBe("kd_C2");
    core.user = "u1";
    expect(heldSaveCode()).toBeNull();
  });

  it("the account changed while an earlier code was being collected again: the first account's code is not kept and not given, and the next account's own stays", async () => {
    // The first try is cut off after the code was allowed: it is left to be collected.
    core.poll = () => {
      throw new ApiError(0, "offline", "");
    };
    await expect(saveCode("iPhone")).rejects.toMatchObject({ status: 0 });
    // Pressed again: the same code is collected, and that hangs.
    let go = () => {};
    core.poll = () => new Promise((r) => (go = () => r({ status: "approved", grant: { credential: "kd_C1", device: { tier: "save" } } })));
    const again = saveCode("iPhone").then((code) => code, (err) => err);
    await vi.waitFor(() => expect(core.calls).toEqual(["new iPhone", "approve C1 save as u1", "poll C1 p1", "poll C1 p1"]));
    core.user = "u2";
    core.poll = null;
    expect(await saveCode("iPhone")).toBe("kd_C2");
    go();
    expect(await again).toMatchObject({ status: 0 });
    // Nothing more was made or allowed in the first account's name after it left.
    expect(core.calls).toEqual(["new iPhone", "approve C1 save as u1", "poll C1 p1", "poll C1 p1", "new iPhone", "approve C2 save as u2", "poll C2 p2"]);
    expect(heldSaveCode()).toBe("kd_C2");
    core.user = "u1";
    expect(heldSaveCode()).toBeNull();
  });

  it("which device a code belongs to is kept, for the account it was handed to and only when it was handed: the id, never the code (web#297)", async () => {
    await saveCode("iPhone");
    await saveCode("iPhone");
    expect(kept).toEqual(["u1 dev_C1"]);
    core.user = "u2";
    await saveCode("iPhone");
    expect(kept).toEqual(["u1 dev_C1", "u2 dev_C2"]);
    // An asking that is given nothing keeps nothing: refused, not granted, granted more than saving, the account gone.
    forgetSaveCode();
    kept.length = 0;
    core.approve = () => {
      throw new ApiError(429, "rate_limited", "");
    };
    await expect(saveCode("iPhone")).rejects.toMatchObject({ status: 429 });
    core.approve = null;
    core.tier = "manage";
    await expect(saveCode("iPhone")).rejects.toMatchObject({ status: 0 });
    core.tier = "save";
    forgetSaveCode();
    let go = () => {};
    core.poll = () => new Promise((r) => (go = () => r({ status: "approved", grant: { credential: "kd_X", device: { id: "dev_X", tier: "save" } } })));
    const first = saveCode("iPhone").then((code) => code, (err) => err);
    await vi.waitFor(() => expect(core.calls.at(-1)).toMatch(/^poll /));
    core.user = "u1";
    go();
    expect(await first).toMatchObject({ status: 0 });
    expect(kept).toEqual([]);
    expect(kept.join()).not.toContain("kd_");
  });

  it("what was granted is more than saving: it is not a code", async () => {
    core.tier = "manage";
    await expect(saveCode("iPhone")).rejects.toMatchObject({ status: 0 });
    expect(heldSaveCode()).toBeNull();
    expect(kept).toEqual([]);
  });
});
