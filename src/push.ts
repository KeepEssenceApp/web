// Browser notifications (Web Push). The browser's permission question comes only from a press of the user's own
// ("Notify me", "Turn notifications back on"); the page never brings it up by itself.
//
// A device is told "can receive notifications" only when three things hold together (`receivesHere`): the
// browser allows them; the subscription this browser holds was made with the key the core has now; and that
// subscription is the one the core was given for this device. A subscription made with an earlier key is
// refused by the push service for good, so it has to be replaced: `settle` is the one place that does it, for
// a load of the page and for a press alike.
//
// A device that had notifications on and does not get them any more is told so (`broken`): one sentence on the
// shell on whatever page the app opens, the same sentence in Notifications, and a button where one press can put
// it right. Someone who never turned notifications on is told nothing and nothing is done for them.
//
// The two words that close that sentence are two different things. "Got it" (under "not allowed") only puts the
// sentence away, for as long as the browser goes on saying "not allowed": once it says anything else, a load
// connects by itself again, or says that notifications stopped. "No thanks" (under "stopped") is a refusal: from
// then on nothing is connected by itself, the core's row for this device is removed, and Notifications reads as it
// does for a device that never had them on, until the user presses "Notify me" there.
import { api } from "./api";
import { createStore } from "./store";
import type { Device } from "./types";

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
/**
 * What this browser wrote down when it found that notifications, once on for this device, do not reach it now:
 * - `device`: the device it is about (after another sign-in this browser is another device, and this is not read);
 * - `told`: the core was told to stop and it got through, so that it is told once (two pages opened together, the
 *   next load);
 * - `off`: the browser said "not allowed" when a page last looked;
 * - `hushed`: "Got it". The user closed the sentence about "not allowed" on the shell. It is not said there again
 *   while the browser goes on saying so; Notifications still says it. It is void as soon as a load finds the
 *   browser saying anything else;
 * - `declined`: "No thanks". The user does not want notifications back on this device. Nothing is said on the
 *   shell, nothing is subscribed or handed in by itself, the core's row is removed (at every load until it is
 *   gone), and Notifications reads as for a device that never had them on. A press of the user's own takes it back.
 * That notifications were once on is not lost with either word: the note stays, and goes only when notifications
 * are on again. (`ke.notify.asked`, which an earlier version wrote after its one question, is neither read nor
 * written any more: a browser that says "not asked" is asked at a press.)
 */
const BROKEN = "ke.notify.broken";
interface Note {
  device: string;
  told?: boolean;
  off?: boolean;
  hushed?: boolean;
  declined?: boolean;
}
export type PushSupport = "unsupported" | "default" | "granted" | "denied";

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

function note(device: Device): Note | null {
  try {
    const v = JSON.parse(localStorage.getItem(BROKEN) ?? "null") as Note | null;
    return v && v.device === device.id ? v : null;
  } catch {
    return null;
  }
}

function write(v: Note | null) {
  try {
    if (v) localStorage.setItem(BROKEN, JSON.stringify(v));
    else localStorage.removeItem(BROKEN);
  } catch {
    /* storage unavailable: this load still says it, the next one finds it out again */
  }
}

/** What is written down for this device, with `change` (a value of `undefined` takes that line out). */
function amend(device: Device, change: Partial<Note>) {
  write({ ...(note(device) ?? { device: device.id }), ...change });
}

/** What the browser says about notifications now. "Not asked" is "not asked", however often it was asked before. */
export function pushSupport(): PushSupport {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  const said = Notification.permission;
  return said === "granted" || said === "denied" ? said : "default";
}

/**
 * This device had notifications on and does not get them now: what the browser says, and whether the user closed
 * the sentence about "not allowed" on the shell ("Got it"; it counts only while the browser says "not allowed").
 * `null` when that is not so, or not known yet, and for a device whose user said "No thanks": it is told nothing.
 */
export interface Broken {
  permission: "default" | "granted" | "denied";
  hushed: boolean;
}
export const broken = createStore<Broken | null>(null);

/** Where a button was pressed: on the shell's strip, or in Notifications. What came of it is said there. */
export type Place = "strip" | "settings";
/**
 * What a press came to, for this opening of the page only:
 * - `back`: notifications are on again. Said for a few seconds where the button was pressed; and, on the shell,
 *   after the one load that connects by itself a device whose browser said "not allowed" the time before;
 * - `stays_off`: the user told the browser "do not allow";
 * - `not_yet`: the button was pressed again in this opening and the browser still says "not asked" (its box was
 *   closed, never came up, or is waiting somewhere the user did not look).
 */
export interface Pressed {
  place: Place;
  said: "back" | "stays_off" | "not_yet";
}
export const pressed = createStore<Pressed | null>(null);
/** Counts the presses that are over, whatever they came to: a page that says how this device is reads it again. */
export const presses = createStore(0);
/** A press in this opening of the page put notifications on: true until something breaks them again. */
export const turnedOn = createStore(false);
/** A press is subscribing and handing in. The buttons wait for this, and never for the browser's answer. */
export const settling = createStore(false);
/** How long "Notifications are back on." stays. */
export const BACK_MS = 4000;

/** Whether notifications were once on for this device, as far as the core and this browser know. */
function wasOn(device: Device): boolean {
  return !!device.notifications || kept()?.device === device.id || note(device) !== null;
}

/** The page says what is written down for this device (nothing, when nothing is). */
function show(device: Device) {
  const n = note(device);
  const permission = pushSupport();
  broken.set(n && !n.declined && permission !== "unsupported" ? { permission, hushed: !!n.hushed && permission === "denied" } : null);
}

/** Notifications that were on do not reach this device: written down (what was written before stays), and said. */
function broke(device: Device) {
  amend(device, {});
  turnedOn.set(false);
  show(device);
}

/** "Notifications are back on.", where `place` says, for a few seconds. */
function sayBack(place: Place) {
  const back: Pressed = { place, said: "back" };
  pressed.set(back);
  setTimeout(() => pressed.get() === back && pressed.set(null), BACK_MS);
}

/** Notifications reach this device again: nothing is left written down, and the sentence goes. */
function mended(device: Device) {
  write(null);
  show(device);
}

/**
 * "Got it", under the sentence that the browser does not allow notifications: it is not said on the shell again
 * for as long as the browser says so. Notifications in settings still says how things are, and what was written
 * down stays: once the browser allows them again, a load connects by itself.
 */
export function hush(device: Device) {
  amend(device, { hushed: true });
  show(device);
}

/**
 * "No thanks", under the sentence that notifications stopped: the user does not want them back on this device.
 * The shell says nothing more, no load subscribes or hands in by itself, and the core's row for this device, when
 * it still has one, is removed: now, and when that does not get through, at every later load until it is gone.
 * Notifications in settings then reads as it does for a device that never had them on.
 */
export function decline(device: Device): Promise<void> {
  amend(device, { declined: true, hushed: undefined });
  show(device);
  if (pressed.get()?.said === "not_yet") pressed.set(null);
  return alone(() => stop(device)).catch(() => undefined);
}

/** A press of the user's own takes "No thanks" back: from here on this is a device that had notifications on. */
function wants(device: Device) {
  const n = note(device);
  if (n?.declined) write({ ...n, declined: undefined });
}

/**
 * The core is told to stop notifications on this device, once: it must not keep a row this browser does not
 * answer for. Written down when it got through, so that another page, or the next load, does not tell it again;
 * when it did not get through, the next load tells it.
 */
async function stop(device: Device): Promise<void> {
  if (!device.notifications || note(device)?.told) return;
  await api.unregisterPush().then(
    () => amend(device, { told: true }),
    () => undefined,
  );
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
 * Puts this browser's subscription and what the core holds for this device in agreement, `key` being the core's
 * present key:
 * - made with that key and already handed in for this device: nothing is touched;
 * - made with that key, not handed in (or not known to be): it is handed in;
 * - made with another key: it is ended, a new one is made with the present key and handed in;
 * - none: one is made and handed in.
 * When a step before the hand-in fails (the service worker does not start; the subscription cannot be read,
 * ended or made), the page has no subscription made with the present key to hand in, and the core is told to stop
 * notifications on this device (`stop`), so that it does not keep one this browser does not answer for.
 * When the hand-in itself fails, the core is told nothing more: the subscription held here is a good one, what
 * is written down here still says "not handed in", so the page does not say "can receive", and the next load
 * hands it in (the second case above).
 * Fails with what went wrong; the caller decides whether to say it.
 */
async function settle(device: Device, key: string): Promise<void> {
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
    await stop(device);
    throw err;
  }
  const was = kept();
  if (device.notifications && was?.endpoint === sub.endpoint && was.device === device.id) return;
  const json = sub.toJSON();
  await api.registerPush({ kind: "webpush", endpoint: sub.endpoint, keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" } });
  keep({ endpoint: sub.endpoint, key, device: device.id });
}

let opened: { device: string; run: Promise<void> } | null = null;

/**
 * Once for each load of the app, as soon as it knows which device this is (read or manage tier; `/save` is a page
 * of its own and does not come here). The browser is asked nothing and the page does not wait for it.
 * A device that never had notifications on is left alone: not one call is made and nothing is said, whatever the
 * browser allows. So is a browser without notifications. For a device that had them on, by what the browser says:
 * - allowed: its subscription is put right (`settle`), also when the core holds nothing for it any more. When
 *   that works nothing is said, with one exception: the browser said "not allowed" the time before, so the user
 *   went and allowed them, and is told once that they are back. When it does not work (cannot subscribe, cannot
 *   hand in), notifications are broken: it is written down and said, and the next load tries again. A key that
 *   cannot be read leaves things as they were: it is not known.
 * - not asked, or not allowed: notifications cannot reach this browser. It is written down first, then the core
 *   is told to stop, once; and it is said.
 * "Got it" was about a browser that said "not allowed": it is void once the browser says anything else.
 * A device whose user said "No thanks" is not connected and is told nothing; only the core's row, when it still
 * has one, is removed.
 * Asked again within the same load, for the same device, it gives back the same run, so a page can wait for it
 * to be over.
 */
export function settleOnLoad(device: Device): Promise<void> {
  if (opened?.device === device.id) return opened.run;
  broken.set(null);
  pressed.set(null);
  turnedOn.set(false);
  asked = false;
  const run = (async () => {
    if (device.tier !== "read" && device.tier !== "manage") return;
    const permission = pushSupport();
    if (permission === "unsupported" || !wasOn(device)) return;
    let back = false;
    await alone(async () => {
      const before = note(device);
      if (before?.declined) return stop(device);
      const off = permission === "denied";
      if (before) write({ ...before, off: off || undefined, hushed: (off && before.hushed) || undefined });
      if (permission === "granted") {
        let key: string;
        try {
          key = (await api.pushKey()).public_key;
        } catch {
          return;
        }
        await settle(device, key).then(
          () => {
            mended(device);
            back = !!before?.off;
          },
          () => broke(device),
        );
      } else {
        amend(device, { off: off || undefined });
        await stop(device);
      }
    }).catch(() => undefined);
    show(device);
    if (back) sayBack("strip");
  })();
  opened = { device: device.id, run };
  return run;
}

/**
 * Whether this device can be told "can receive notifications": the browser allows them, the subscription it
 * holds was made with the core's present key, and it is the one handed in for this device. Fails when the core's
 * key cannot be read: then it is not known, and the page says that it could not read, not that it can receive.
 */
export async function receivesHere(device: Device): Promise<boolean> {
  if (pushSupport() !== "granted" || !device.notifications || note(device)?.declined) return false;
  const { public_key: key } = await api.pushKey();
  const sub = await (await worker()).pushManager.getSubscription();
  const was = kept();
  return !!sub && madeWith(sub, key) && was?.endpoint === sub.endpoint && was.device === device.id;
}

/** The browser's question. Older Safari answers through the function it is given, others through what they give back. */
function ask(): Promise<unknown> {
  return new Promise((done) => {
    try {
      const given = Notification.requestPermission(done) as Promise<unknown> | undefined;
      if (given && typeof given.then === "function") given.then(done, done);
    } catch {
      done(undefined);
    }
  });
}

/** The browser's question was put in this opening of the page. */
let asked = false;
/** Where the last press was: what an answer comes to is said there. */
let last: Place = "strip";
/** An answer is being acted on: one at a time, however many questions were waiting for it. */
let turning: Promise<void> | null = null;

/**
 * "Notify me" and "Turn notifications back on": the browser's question when it says "not asked", then the same
 * `settle` as a load of the page.
 * The question is the first thing the press does: nothing is waited for before it (Firefox and Safari bring their
 * box up only within the press itself), and it is put however often the browser was asked before.
 * The button does not wait for the answer. A box that was put away (Esc in Firefox, the bell in the address bar
 * of Chrome and Edge) is answered much later or never, so what gives back here ends when the answer has been
 * acted on, which may be never; `settling` says when a button has to wait.
 * What it came to is said where the button was pressed (`pressed`), going by what the browser says once it has
 * answered, not by what the question gave back (a private window of Chrome gives "denied" and goes on saying
 * "not asked"):
 * - still "not asked", and the question was already put in this opening: one sentence, at once, at the press;
 *   nothing the first time;
 * - allowed and settled: for a device that had notifications on, "back on" for a few seconds;
 * - allowed, and it cannot subscribe or hand in: fails with what went wrong, for the caller to say;
 * - not allowed: for a device that had them on, one sentence, and the shell does not bring it up again.
 * A press takes "No thanks" back.
 */
export function askAndSubscribe(device: Device, place: Place): Promise<void> {
  if (pushSupport() === "unsupported") return Promise.resolve();
  const open = Notification.permission === "default";
  const answer = open ? ask() : Promise.resolve();
  wants(device);
  last = place;
  if (open) {
    if (asked) pressed.set({ place, said: "not_yet" });
    asked = true;
  }
  return answer.then(() => act(device)).finally(() => presses.set((n) => n + 1));
}

/** Acts on what the browser says now that it has answered (or was not asked, having answered before). */
function act(device: Device): Promise<void> {
  const permission = pushSupport();
  const was = wasOn(device);
  if (permission === "granted") {
    // Several questions can be answered by one click of the user's: they are acted on once.
    if (turnedOn.get()) return Promise.resolve();
    if (turning) return turning.catch(() => undefined);
    settling.set(true);
    turning = alone(async () => settle(device, (await api.pushKey()).public_key))
      .then(
        () => {
          mended(device);
          turnedOn.set(true);
          if (was) sayBack(last);
          else pressed.set(null);
        },
        (err) => {
          if (was) broke(device);
          throw err;
        },
      )
      .finally(() => {
        turning = null;
        settling.set(false);
      });
    return turning;
  }
  if (permission === "denied") {
    if (was) {
      amend(device, { hushed: true, off: true });
      show(device);
    }
    pressed.set(was ? { place: last, said: "stays_off" } : null);
  }
  return Promise.resolve();
}
