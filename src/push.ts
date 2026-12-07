// Browser notifications (Web Push). The browser's permission question is asked only after
// the user presses "Notify me", and only once.
//
// A device is told "can receive notifications" only when three things hold together (`receivesHere`): the
// browser allows them; the subscription this browser holds was made with the key the core has now; and that
// subscription is the one the core was given for this device. A subscription made with an earlier key is
// refused by the push service for good, so it has to be replaced: `settle` is the one place that does it, for
// a load of the page and for "Notify me" alike.
import { api } from "./api";
import type { Device } from "./types";

const ASKED = "ke.notify.asked";
/**
 * What this browser wrote down about its own subscription: the endpoint, the key it was made with and, once the
 * core has taken it, the device it was handed in for. The core says only that a device has notifications, not
 * which endpoint it holds: this is how the page knows that the two are the same one.
 */
const KEPT = "ke.push";
interface Kept {
  endpoint: string;
  key: string;
  device?: string;
}
export type PushSupport = "unsupported" | "default" | "granted" | "denied";

const asked = () => {
  try {
    return localStorage.getItem(ASKED) === "1";
  } catch {
    return false;
  }
};

function kept(): Kept | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEPT) ?? "null") as Kept | null;
    return v && typeof v.endpoint === "string" && typeof v.key === "string" ? v : null;
  } catch {
    return null;
  }
}

function keep(v: Kept) {
  try {
    localStorage.setItem(KEPT, JSON.stringify(v));
  } catch {
    /* storage unavailable: the next load hands the subscription in again */
  }
}

export function pushSupport(): PushSupport {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied" || asked()) return "denied";
  return "default";
}

function keyBytes(base64url: string): Uint8Array {
  const b64 = base64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64url.length / 4) * 4, "=");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

/**
 * Whether `sub` was made with `key`. The browser says which key a subscription was made with. One that does not
 * is taken at what this browser wrote down when it subscribed; with neither, the answer is no.
 */
function madeWith(sub: PushSubscription, key: string): boolean {
  const used = sub.options?.applicationServerKey;
  if (used) {
    const a = new Uint8Array(used);
    const b = keyBytes(key);
    return a.length === b.length && a.every((x, i) => x === b[i]);
  }
  const was = kept();
  return was?.endpoint === sub.endpoint && was.key === key;
}

/** The page's service worker, once it runs. A page that never gets one is not left waiting for it. */
function worker(): Promise<ServiceWorkerRegistration> {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, no) => setTimeout(() => no(new Error("the service worker did not start")), 10000)),
  ]);
}

/**
 * One page at a time. Ending a subscription ends whichever one the browser holds at that moment, so two pages
 * replacing it together could each take the other's away and leave the core with one that no longer exists.
 */
function alone<T>(work: () => Promise<T>): Promise<T> {
  return navigator.locks ? (navigator.locks.request("ke-push", work) as Promise<T>) : work();
}

/**
 * Puts this browser's subscription and what the core holds for this device in agreement:
 * - made with the core's present key and already handed in for this device: nothing is touched;
 * - made with the present key, not handed in (or not known to be): it is handed in;
 * - made with another key: it is ended, a new one is made with the present key and handed in;
 * - none: one is made and handed in.
 * When the key cannot be read nothing is touched.
 * When a step before the hand-in fails (the service worker does not start; the subscription cannot be read,
 * ended or made), the page has no subscription made with the present key to hand in, and the core is told to stop
 * notifications on this device, so that it does not keep one this browser does not answer for; if that call
 * cannot be made either, the next load goes on.
 * When the hand-in itself fails, the core is told nothing more: the subscription held here is a good one, what
 * is written down here still says "not handed in", so the page does not say "can receive", and the next load
 * hands it in (the second case above).
 * Fails with what went wrong; the caller decides whether to say it.
 */
async function settle(device: Device): Promise<void> {
  const { public_key: key } = await api.pushKey();
  let sub: PushSubscription | null;
  try {
    const reg = await worker();
    sub = await reg.pushManager.getSubscription();
    if (sub && !madeWith(sub, key)) {
      await sub.unsubscribe();
      sub = null;
    }
    if (!sub) {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key).buffer as ArrayBuffer });
      keep({ endpoint: sub.endpoint, key });
    }
  } catch (err) {
    await api.unregisterPush().catch(() => undefined);
    throw err;
  }
  const was = kept();
  if (device.notifications && was?.endpoint === sub.endpoint && was.device === device.id) return;
  const json = sub.toJSON();
  await api.registerPush({ kind: "webpush", endpoint: sub.endpoint, keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" } });
  keep({ endpoint: sub.endpoint, key, device: device.id });
}

let opened: Promise<void> | null = null;

/**
 * Once for each load of the app, as soon as it knows which device this is: a device that has notifications at
 * the core, in a browser that allows them, gets its subscription put right (`settle`). The browser is asked
 * nothing, nothing is said, and the page does not wait for it. A device that never turned notifications on, one
 * of the save tier, and a browser that was not asked or said no are left alone: not one call is made.
 * Asked again within the same load, it gives back the same run, so a page can wait for it to be over.
 */
export function settleOnLoad(device: Device): Promise<void> {
  opened ??= (async () => {
    if (pushSupport() !== "granted" || !device.notifications || (device.tier !== "read" && device.tier !== "manage")) return;
    await alone(() => settle(device)).catch(() => undefined);
  })();
  return opened;
}

/**
 * Whether this device can be told "can receive notifications": the browser allows them, the subscription it
 * holds was made with the core's present key, and it is the one handed in for this device. Fails when the core's
 * key cannot be read: then it is not known, and the page says that it could not read, not that it can receive.
 */
export async function receivesHere(device: Device): Promise<boolean> {
  if (pushSupport() !== "granted" || !device.notifications) return false;
  const { public_key: key } = await api.pushKey();
  const sub = await (await worker()).pushManager.getSubscription();
  const was = kept();
  return !!sub && madeWith(sub, key) && was?.endpoint === sub.endpoint && was.device === device.id;
}

/** "Notify me": the browser's question when it has not been asked, then the same `settle` as a load of the page. */
export async function askAndSubscribe(device: Device): Promise<boolean> {
  if (pushSupport() === "unsupported") return false;
  if (Notification.permission === "default") {
    if (asked()) return false;
    try {
      localStorage.setItem(ASKED, "1");
    } catch {
      /* storage unavailable */
    }
    await Notification.requestPermission();
  }
  if (Notification.permission !== "granted") return false;
  await alone(() => settle(device));
  return true;
}
