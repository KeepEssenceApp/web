// The browser's side of Web Push as a stand-in, shared by the files that test what the page does about notifications
// (`push-resubscribe.spec.ts`, `notify-stopped.spec.ts`). The page's PushManager and Notification are replaced before it
// loads, and the subscription "the browser holds" is kept where a browser keeps it, outside any one page (here: in the
// origin's storage, which the pages of a test share). Nothing asks the real browser, reaches a push service, or shows a
// notification. What a real browser and a real push service do is not shown by these files.
import { expect, type BrowserContext, type Page } from "@playwright/test";
import { credentialOf, signIn, state } from "./helpers";

export type Permission = "default" | "granted" | "denied";

/** The subscription a browser had from before: its endpoint, and a key that is not the core's. */
export const BEFORE = { endpoint: "https://push.example/stand-in/before", key: btoa(String.fromCharCode(4, ...Array(64).fill(7))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") };
export const CAN = "这台设备收得到通知。";
export const NOT_YET = "这台设备还没开通知。";
export const STOPPED = "这台设备的通知断了。";
export const PUSH = "/v1/devices/me/push";
export const KEY = "/v1/push/key";

/**
 * The browser's side of Web Push, for every page of the context. As browsers do it:
 * - one subscription for the site, kept by the browser and seen by every page;
 * - `subscribe` gives back the one there is when it was made with the same key, and refuses another key;
 * - `unsubscribe` ends whichever subscription the browser holds at that moment, not only the one the object was
 *   read from (that is what lets two pages take each other's away).
 * Each call takes a moment, not the same one each time, so that two pages interleave, and differently from run to
 * run. `__push.refuse` makes `subscribe` fail, `__push.blind` makes the browser not say which key a subscription
 * was made with.
 * What the browser allows is `permission` until `__push.perm` says otherwise (the user changed it in the browser's own
 * settings: `permit`). The browser's question answers with what it allows; when `__push.answer` is set (`answers`), the
 * user answers the box with that, and the browser allows that from then on.
 */
export async function standIn(context: BrowserContext, permission: Permission) {
  await context.addInitScript((perm) => {
    const note = (what: string) => localStorage.setItem(`__push.did.${performance.timeOrigin + performance.now()}.${Math.random()}`, what);
    const held = () => JSON.parse(localStorage.getItem("__push.sub") ?? "null") as { endpoint: string; key: string; n: number } | null;
    const moment = () => new Promise((done) => setTimeout(done, 10 + Math.random() * 70));
    const text = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)).buffer;
    const allows = () => (localStorage.getItem("__push.perm") ?? perm) as NotificationPermission;
    const subscription = (s: { endpoint: string; key: string; n: number }) => ({
      endpoint: s.endpoint,
      options: localStorage.getItem("__push.blind") ? {} : { userVisibleOnly: true, applicationServerKey: bytes(s.key) },
      toJSON: () => ({ endpoint: s.endpoint, keys: { p256dh: `p256dh-${s.n}`, auth: `auth-${s.n}` } }),
      unsubscribe: async () => {
        await moment();
        note("unsubscribe");
        const had = held() !== null;
        localStorage.removeItem("__push.sub");
        return had;
      },
    });
    Object.defineProperty(Notification, "permission", { get: allows });
    Notification.requestPermission = async () => {
      note("ask");
      const answer = localStorage.getItem("__push.answer");
      if (answer) localStorage.setItem("__push.perm", answer);
      return allows();
    };
    const manager = PushManager.prototype as unknown as Record<string, unknown>;
    manager.getSubscription = async () => {
      await moment();
      note("read");
      const s = held();
      return s ? subscription(s) : null;
    };
    manager.subscribe = async (options: { applicationServerKey: ArrayBuffer }) => {
      await moment();
      note("subscribe");
      if (localStorage.getItem("__push.refuse")) throw new DOMException("the stand-in refuses", "NotAllowedError");
      const key = text(options.applicationServerKey);
      const s = held();
      if (s) {
        if (s.key !== key) throw new DOMException("a subscription with another key exists", "InvalidStateError");
        return subscription(s);
      }
      const n = Number(localStorage.getItem("__push.n") ?? 0) + 1;
      localStorage.setItem("__push.n", String(n));
      const made = { endpoint: `https://push.example/stand-in/${n}`, key, n };
      localStorage.setItem("__push.sub", JSON.stringify(made));
      return subscription(made);
    };
  }, permission);
}

/** How often the page did each thing to the browser's push layer, on any page, since the test began. */
export async function did(page: Page) {
  const all = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("__push.did.")).map((k) => localStorage.getItem(k)));
  const count = (what: string) => all.filter((x) => x === what).length;
  return { ask: count("ask"), read: count("read"), subscribe: count("subscribe"), unsubscribe: count("unsubscribe") };
}

/** The subscription the browser holds now. */
export const heldBy = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("__push.sub") ?? "null") as { endpoint: string; key: string } | null);

/** The endpoints the core holds (one device in these tests, so none or one). */
export const rows = async (page: Page) => ((await state(page.request)).pushes as { endpoint: string }[]).map((p) => p.endpoint);

export const flag = (page: Page, name: string, on: boolean) => page.evaluate(({ k, on }) => (on ? localStorage.setItem(k, "1") : localStorage.removeItem(k)), { k: `__push.${name}`, on });

/** The user changes, in the browser's own settings, what it allows this site. */
export const permit = (page: Page, permission: Permission) => page.evaluate((p) => localStorage.setItem("__push.perm", p), permission);

/** What the user will answer to the browser's box from now on ("default": the box is closed, or never comes up). */
export const answers = (page: Page, answer: Permission) => page.evaluate((a) => localStorage.setItem("__push.answer", a), answer);

export interface Start {
  permission?: Permission;
  /** The key the browser's subscription was made with: one from before (the default), or the core's present one. */
  key?: "before" | "present";
  /** Whether the core has a row for this device (the default: it has, with the browser's endpoint). */
  row?: boolean;
  /** Whether the browser holds a subscription at all (the default: it does). */
  sub?: boolean;
  /** This browser wrote down that it handed its subscription in for this device (`ke.push`), as a page that turned notifications on does. */
  kept?: boolean;
  tier?: "save";
}

/**
 * A signed-in browser as it was left by an earlier visit: a subscription, and the core's row for it. Gives back the
 * calls the pages make about push from here on (`METHOD path`), and the core's present key.
 */
export async function before(page: Page, context: BrowserContext, { permission = "granted", key = "before", row = true, sub = true, kept = false, tier }: Start = {}) {
  await standIn(context, permission);
  await signIn(page);
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  const present = ((await (await page.request.get(KEY, { headers })).json()) as { public_key: string }).public_key;
  const made = key === "present" ? present : BEFORE.key;
  if (sub) await page.evaluate((s) => localStorage.setItem("__push.sub", JSON.stringify(s)), { endpoint: BEFORE.endpoint, key: made, n: 0 });
  if (row) expect((await page.request.put(PUSH, { headers, data: { kind: "webpush", endpoint: BEFORE.endpoint, keys: { p256dh: "p256dh-0", auth: "auth-0" } } })).status()).toBe(204);
  if (kept) {
    const me = ((await (await page.request.get("/v1/devices/me", { headers })).json()) as { device: { id: string } }).device;
    await page.evaluate((v) => localStorage.setItem("ke.push", JSON.stringify(v)), { endpoint: BEFORE.endpoint, key: made, device: me.id });
  }
  if (tier) expect((await page.request.post("/__test/set-tier", { headers, data: { tier } })).ok()).toBe(true);
  const calls: string[] = [];
  context.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path === KEY || path === PUSH) calls.push(`${r.method()} ${path}`);
  });
  return { calls, present };
}

export const count = (calls: string[], what: string) => calls.filter((c) => c === what).length;

/**
 * A load of the page, up to the end of what it does about notifications by itself. That work asks for the core's key
 * first and holds one lock from before that until it is over, so: the key was asked for, then the lock is free again.
 */
export async function open(page: Page, path: string) {
  const asked = page.waitForRequest((r) => new URL(r.url()).pathname === KEY, { timeout: 5000 });
  await page.goto(path);
  await asked;
  await page.evaluate(() => navigator.locks.request("ke-push", () => undefined));
}

export const sentence = (page: Page) => page.getByTestId("notify-state");
export const notifyMe = (page: Page) => page.getByRole("button", { name: "通知我" });
export const reopen = (page: Page) => page.getByRole("button", { name: "重新打开通知" });
/** The strip on the shell that says notifications stopped on this device. */
export const strip = (page: Page) => page.getByTestId("notify-strip");

/**
 * A load of the page that takes no key: the page is up (Today's and the save-only page's round button, or the sentence
 * of Notifications), so the device is known; then a while passes, and whatever the page does about notifications by
 * itself is over (its lock is free).
 */
export async function openQuietly(page: Page, path: string) {
  await page.goto(path);
  await expect(path === "/" ? page.getByTestId("inbox-open") : sentence(page)).toBeVisible();
  await page.waitForTimeout(700);
  await page.evaluate(() => navigator.locks.request("ke-push", () => undefined));
}
