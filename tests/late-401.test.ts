// web#299: a 401 signs this device out only when it answers the credential the device holds now. A request sent under
// account A that is still on its way when A signs out and B signs in comes back 401 (A's credential is revoked): it
// fails as a request, and B stays signed in. The shipped `api` and `session` run here against an in-memory stand-in for
// the core that holds each request until the case lets it answer.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Device, User } from "../src/types";

const KEY = "ke.credential";
const kept = new Map<string, string>();
/** The requests the stand-in core holds, by the bearer value each came with, and the way to answer each. */
const held: { bearer: string | null; answer: (status: number, body?: unknown) => void }[] = [];
const standIn = (_path: string, init: { headers: Record<string, string> }) =>
  new Promise<Response>((resolve) => {
    const sent = init.headers.Authorization;
    held.push({
      bearer: sent ? sent.replace(/^Bearer /, "") : null,
      answer: (status, body = { devices: [] }) =>
        resolve(
          status === 401
            ? new Response(JSON.stringify({ error: { code: "unauthorized", message: "" } }), { status, headers: { "Content-Type": "application/json" } })
            : new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
        ),
    });
  });

const device = (id: string) => ({ id, name: id, tier: "manage" }) as unknown as Device;
const user = (id: string) => ({ id }) as unknown as User;

let app: typeof import("../src/api");
let session: typeof import("../src/session");

beforeAll(async () => {
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  vi.stubGlobal("fetch", standIn);
  app = await import("../src/api");
  session = await import("../src/session");
});

beforeEach(() => {
  kept.clear();
  held.length = 0;
  session.dropSession();
});

describe("a 401 signs out the credential it answers, not the one held now (web#299)", () => {
  it("account A's request answers 401 after B signed in: the request fails, B stays signed in", async () => {
    session.keepSession("cred-a", device("dev-a"), user("user-a"));
    const late = app.api.devices();
    expect(held.map((h) => h.bearer)).toEqual(["cred-a"]);

    // A signs out, B signs in, on the same page.
    session.dropSession();
    session.keepSession("cred-b", device("dev-b"), user("user-b"));

    held[0].answer(401);
    await expect(late).rejects.toMatchObject({ status: 401, code: "unauthorized" });
    expect(kept.get(KEY)).toBe("cred-b");
    expect(session.session.get()).toMatchObject({ signedIn: true, device: { id: "dev-b" }, user: { id: "user-b" } });
  });

  it("account A's request answers 401 after A signed out and nobody signed in: nothing more happens", async () => {
    session.keepSession("cred-a", device("dev-a"), user("user-a"));
    const late = app.api.devices();
    session.dropSession();
    const seen: boolean[] = [];
    const stop = session.session.subscribe(() => seen.push(session.session.get().signedIn));

    held[0].answer(401);
    await expect(late).rejects.toMatchObject({ status: 401 });
    stop();
    expect(seen).toEqual([]);
    expect(kept.has(KEY)).toBe(false);
  });

  it("the account's own 401 signs it out, as before", async () => {
    session.keepSession("cred-a", device("dev-a"), user("user-a"));
    const own = app.api.devices();

    held[0].answer(401);
    await expect(own).rejects.toMatchObject({ status: 401 });
    expect(kept.has(KEY)).toBe(false);
    expect(session.session.get()).toEqual({ signedIn: false, device: null, user: null });
  });

  it("the same account signed in again with a new credential: the old credential's 401 leaves the new one", async () => {
    session.keepSession("cred-a1", device("dev-a1"), user("user-a"));
    const late = app.api.devices();
    session.dropSession();
    session.keepSession("cred-a2", device("dev-a2"), user("user-a"));
    const now = app.api.devices();

    held[0].answer(401);
    await expect(late).rejects.toMatchObject({ status: 401 });
    expect(kept.get(KEY)).toBe("cred-a2");
    held[1].answer(200);
    await expect(now).resolves.toEqual({ devices: [] });
    expect(session.session.get().signedIn).toBe(true);
  });
});

// web#282: every status answer is kept for the whole app (the red mark on the settings entry, the line on Today). The
// same rule holds for it: an answer to a request sent before the page signed out or in is not this account's to show.
describe("a status answer is kept only by the session that asked for it (web#282)", () => {
  const status = (waiting: number) => ({ assistants: [], saved_today: 0, waiting, oldest_waiting_deleted_on: null, no_digest_reason: null });

  it("the account's own answer is kept", async () => {
    session.keepSession("cred-a", device("dev-a"), user("user-a"));
    const own = app.api.status();

    held[0].answer(200, status(2));
    await expect(own).resolves.toEqual(status(2));
    expect(session.statusSeen.get()).toEqual(status(2));
  });

  it("account A's answer arrives after B signed in: the caller gets it, the app does not keep it", async () => {
    session.keepSession("cred-a", device("dev-a"), user("user-a"));
    const late = app.api.status();
    session.dropSession();
    session.keepSession("cred-b", device("dev-b"), user("user-b"));

    held[0].answer(200, status(5));
    await expect(late).resolves.toEqual(status(5));
    expect(session.statusSeen.get()).toBeNull();
  });

  it("account A's answer arrives after B's own: B's stays", async () => {
    session.keepSession("cred-a", device("dev-a"), user("user-a"));
    const late = app.api.status();
    session.dropSession();
    session.keepSession("cred-b", device("dev-b"), user("user-b"));
    const now = app.api.status();

    held[1].answer(200, status(0));
    await now;
    held[0].answer(200, status(5));
    await late;
    expect(session.statusSeen.get()).toEqual(status(0));
  });

  it("signing out forgets what was kept", async () => {
    session.keepSession("cred-a", device("dev-a"), user("user-a"));
    const own = app.api.status();
    held[0].answer(200, status(2));
    await own;

    session.dropSession();
    expect(session.statusSeen.get()).toBeNull();
  });
});
