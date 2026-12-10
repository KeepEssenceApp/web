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
// On the Notifications page itself the shell's strip is not drawn: that page says all of it (`saidAt`), so a screen
// has the sentence once and the button once. Not drawing it is all that happens: nothing here is written or cleared.
//
// What the browser says is looked at when the app loads, at a press once the browser has answered, and each time the
// page comes back to the front (`settleAtFront`): the sentences send the user to the browser's settings and tell
// them to come back here, and the page they come back to is this one, still open. A look that finds what the last
// one found does nothing. The strip and Notifications draw what the last look found (`browserSays`).
// Someone who told the browser "do not allow" at a press, and comes back from its settings with that sentence still on
// the screen, is connected without another press and told once, where they pressed (`one_more`, web#187).
//
// A button waits while a press, or such a look, is subscribing and handing in, and never longer than `WAIT_MS`: what
// is on its way is not cut short, the button can be pressed again, and a press that got no result in that time is told
// so (`StillOnItsWay`).
//
// The two words that close that sentence are two different things. "Got it" (under "not allowed") only puts the
// sentence away, for as long as the browser goes on saying "not allowed": once it says anything else, a load
// connects by itself again, or says that notifications stopped. "No thanks" (under "stopped") is a refusal: from
// then on nothing is connected by itself, the core's row for this device is removed, and Notifications reads as it
// does for a device that never had them on, until the user presses "Notify me" there.
// What the user said last counts. "Notify me" after "No thanks" takes the refusal back; "No thanks" while a
// subscription is still being made and handed in stands: when that is done, the row just handed in is removed again,
// nothing says "back on", and the refusal is not wiped (`refusedMeanwhile`). And a button pressed after that "No
// thanks", while the same work is still on its way, takes it back again: the row that work hands in stays (`decline`).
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
 * - `told`: the core holds no row for this device: it was told to stop and that got through, or, asked in this
 *   page's turn, said it has none (`stop`). It saves asking again, and corrects a device read before that;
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
 * What the browser said when this opening last looked: at the load, at a press once the browser had answered, and
 * each time the page came back to the front. The strip and Notifications both draw this, so the two never say
 * different things about the same browser; what is done about notifications goes by a look of its own (`look`).
 */
export const browserSays = createStore<PushSupport>(
  (() => {
    try {
      return pushSupport();
    } catch {
      return "unsupported";
    }
  })(),
);
/** Looks now, and both are told. */
function look(): PushSupport {
  const now = pushSupport();
  browserSays.set(now);
  return now;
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
 * - `back`: notifications are on again. Said for a few seconds where the button was pressed; and, on the shell
 *   (in Notifications, when that is the page), after the one load that connects by itself a device whose browser
 *   said "not allowed" the time before;
 * - `stays_off`: the user told the browser "do not allow", at a press or in its settings after "not on yet". Also for
 *   a device that never had notifications on. Pressed in Notifications, it ends when that page is left
 *   (`endsWithSettings`);
 * - `not_yet`: the browser still says "not asked" and the press got nowhere: the button was pressed again in this
 *   opening (its box was closed, never came up, or is waiting somewhere the user did not look), or it was pressed
 *   once and the browser has not answered its question for `NOT_YET_MS`.
 * - `one_more`: `stays_off` or `not_yet` was still on the screen when the page, back at the front, found the browser
 *   allowing notifications: the user went and turned them on in the browser's settings. The page connects by itself,
 *   and this stands where that sentence stood, from that moment: one line ("it's on in
 *   settings, one more step") and one button, which waits while the page connects ("Connecting…") and can be pressed
 *   when that did not work ("Connect notifications"). Connecting by itself and the step back when that fails are this
 *   one cell, so there is no moment between the two at which the page reads "not turned on yet" with "Notify me". It
 *   lives as `stays_off` does: for this opening only; from a press in Notifications it ends when that page is left;
 *   from a press on the strip it stays there until notifications are on or "No thanks" is said, which hands it to the
 *   Notifications page (`decline`).
 */
export interface Pressed {
  place: Place;
  said: "back" | "stays_off" | "not_yet" | "one_more";
}
export const pressed = createStore<Pressed | null>(null);
/**
 * What a press came to, for the place that would say it. The strip says only what was pressed on it, or what a load
 * says there. Notifications in settings says all of it, wherever the button was: the strip is not drawn on that page,
 * so what it would have said is said there, or it would be said nowhere ("back on" after the load that connected by
 * itself, when the page opened is that one; the sentence a press on the strip left, when the user then goes there).
 */
export function saidAt(place: Place, said: Pressed | null): Pressed["said"] | null {
  return said && (place === "settings" || said.place === "strip") ? said.said : null;
}
/**
 * "Back on" is drawn in Notifications. It is said once, in one place: from here on it is that page's own, so the
 * strip of the page gone to next does not take it up for what is left of its few seconds. Notifications ends it when
 * it is left, so it is not said again on coming back either. Its few seconds run on as they were.
 */
export function backSaidInSettings(said: Pressed): Pressed {
  if (said.said === "back") said.place = "settings";
  return said;
}
/**
 * What ends when the Notifications page is left for another page (going behind another app and coming back is not
 * leaving): "back on" that this page drew (`drawnBack`), and "notifications stay off" from a press on this page, which
 * was not closed with "Got it", with the cell that takes its place once the browser allows them ("one more step": from
 * a press on this page, or handed to this page by "No thanks" on the strip). Coming back, the page says how the device
 * is, and does not say any of them again. The same from a press on the strip is the strip's and stays; so does
 * everything else. Entering ends nothing.
 */
export function endsWithSettings(said: Pressed | null, drawnBack: Pressed | null): boolean {
  if (!said) return false;
  return said === drawnBack || ((said.said === "stays_off" || said.said === "one_more") && said.place === "settings");
}
/**
 * Counts the presses that are over, whatever they came to, and the looks at the front that found the browser saying
 * something else: a page that says how this device is reads it again.
 */
export const presses = createStore(0);
/**
 * A press in this opening of the page put notifications on, or a look at the front connected them by itself: true
 * until something breaks them again.
 */
export const turnedOn = createStore(false);
/**
 * A press, or a look at the front that connects by itself (`one_more`), is subscribing and handing in, and the buttons
 * wait for it: for this, never for the browser's answer, and for `WAIT_MS` at most.
 */
export const settling = createStore(false);
/**
 * How long a button waits, at most, each time it starts to wait (web#187, cto). When that time is up and there is no
 * result yet, the button can be pressed again; what is on its way is not cut short (a subscription half made cannot
 * be), and when it gets through later, notifications are on and that is said once, where the button was.
 * Ten seconds: reading the key, subscribing and handing in have one limit of their own between them, the ten seconds
 * the service worker is waited for (`worker`); a button that came back sooner would come back while that wait is
 * still running. The other three calls have no limit at all, so without this a button could wait for ever. And not
 * longer: more than ten seconds with nothing said is what user experience calls a failed step on a real phone.
 * The three buttons share the one wait, so "Notify me" and "Turn notifications back on" have this limit too.
 */
export const WAIT_MS = 10000;
/**
 * A press of the user's own waited `WAIT_MS` and what it started is still on its way: for them the press did not
 * work, and they are told so with the sentence for no connection (`sayFailedPress`). A wait that began by itself, at
 * a look at the front, ends without a word.
 */
export class StillOnItsWay extends Error {}
/** How long "back on" (`notify.back_on`: notifications are on again, or on at last) stays. */
export const BACK_MS = 4000;
/** How long a press waits for the browser to answer its question before "not on yet" is said by itself. */
export const NOT_YET_MS = 3000;

/** Whether notifications were once on for this device, as far as the core and this browser know. */
function wasOn(device: Device): boolean {
  return !!device.notifications || kept()?.device === device.id || note(device) !== null;
}

/** The page says what is written down for this device (nothing, when nothing is). */
function show(device: Device) {
  const n = note(device);
  const permission = browserSays.get();
  broken.set(n && !n.declined && permission !== "unsupported" ? { permission, hushed: !!n.hushed && permission === "denied" } : null);
}

/** Notifications that were on do not reach this device: written down (what was written before stays), and said. */
function broke(device: Device) {
  amend(device, {});
  turnedOn.set(false);
  show(device);
}

/** "Back on" (`notify.back_on`), where `place` says, for a few seconds. */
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
 * Said while a press, or a look at the front, is still subscribing and handing in, it is the user's last word: what
 * that work hands in is removed again when it is done (`refusedMeanwhile`).
 * Unless a button is pressed after it (web#219): a button stops waiting after `WAIT_MS`, so the user can say "No
 * thanks" and then press again while that work is still on its way. The press takes the refusal back (`wants`) and is
 * their last word. Telling the core waits its turn at the lock behind that work, and looks again when its turn comes:
 * with the refusal taken back, nothing is removed. (Before, it went by `told` alone, which the work, connected, had
 * just wiped with everything else that was written down: the row handed in a moment earlier was removed, while the page
 * said "back on" and "can receive notifications" until the next load.)
 * It is the one "No thanks" there is, also under "one more step" on the strip (`one_more`): one word on one strip
 * does not mean two things, and a device that had notifications on and whose browser allows them would otherwise be
 * connected by the next load and told "back on" just after its user said no.
 */
export function decline(device: Device): Promise<void> {
  amend(device, { declined: true, hushed: undefined });
  show(device);
  const said = pressed.get();
  if (said?.said === "not_yet") pressed.set(null);
  // "One more step" on the strip: the strip goes, as after every "No thanks", and the cell is the Notifications
  // page's from here on. It is drawn there for what is left of this opening, with its button, and ends when that page
  // is left (`endsWithSettings`); pressing that button is a press of the user's own and takes this refusal back.
  else if (said?.said === "one_more") pressed.set({ place: "settings", said: "one_more" });
  return alone(async () => {
    // Its turn at the lock: only a refusal that still stands removes the row.
    if (note(device)?.declined) await stop(device);
  }).catch(() => undefined);
}

/** A press of the user's own takes "No thanks" back: from here on this is a device that had notifications on. */
function wants(device: Device) {
  const n = note(device);
  if (n?.declined) write({ ...n, declined: undefined });
}

/**
 * A subscription was made and handed in for this device, and while that was on its way the user said "No thanks".
 * That is their last word, so the work is undone, still under the lock it was done under: the core's row, which is
 * there now whatever this opening read at its start, is removed; when that does not get through, the next load
 * removes it, as for any refusal. Gives back whether that is how it went: then nothing is put right in what is
 * written down, and nothing says "back on".
 */
async function refusedMeanwhile(device: Device): Promise<boolean> {
  if (!note(device)?.declined) return false;
  await api.unregisterPush().then(
    () => amend(device, { told: true }),
    () => amend(device, { told: undefined }),
  );
  return true;
}

/**
 * The core is told to stop notifications on this device, once: it must not keep a row this browser does not
 * answer for. Written down when it got through, so that this page, or the next load, does not tell it again;
 * when it did not get through, the next load tells it.
 * Two pages open together are each sent here, and what makes it once for the two is not what is written down
 * (web#227): the second page was seen taking its turn at the lock without `told`, which the first had written a moment
 * before, and told the core again. So whether the core has a row is asked of the core, in this page's turn: the lock
 * puts the pages of this browser one after the other, the first page keeps its turn until the core has answered its
 * `DELETE`, and the core answers a read that comes after that with what it holds then. It is told to stop only when it
 * says it has a row. A page that cannot be given the lock (a browser without `navigator.locks`) has no turn, and two
 * of those can still tell it twice.
 * When the core cannot be asked, it is not told either: whether it has a row is not known, and the next load asks.
 * When it answers for another device (this browser was signed in again meanwhile), this page has nothing to tell it.
 */
async function stop(device: Device): Promise<void> {
  if (!device.notifications || note(device)?.told) return;
  let now: Device;
  try {
    now = (await api.me()).device;
  } catch {
    return;
  }
  if (now.id !== device.id) return;
  if (!now.notifications) return amend(device, { told: true });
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
    const permission = look();
    if (device.tier !== "read" && device.tier !== "manage") return;
    if (permission === "unsupported" || !wasOn(device)) return;
    if (await byPermission(device, permission, false)) sayBack("strip");
  })();
  opened = { device: device.id, run };
  return run;
}

/**
 * The rules above for a device that had notifications on, by what the browser says (`permission`), under the one
 * lock: at the load, and again at a look at the front that found the browser saying something else (`front`).
 * Gives back whether "back on" is to be said: it connected, and the browser said "not allowed" the time before.
 * At the front, a connection made here is taken at its word until the device has been read again (`turnedOn`), as
 * one made by a press is.
 */
async function byPermission(device: Device, permission: Exclude<PushSupport, "unsupported">, front: boolean): Promise<boolean> {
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
        async () => {
          if (await refusedMeanwhile(device)) return;
          mended(device);
          if (front) turnedOn.set(true);
          back = !!before?.off;
        },
        () => broke(device),
      );
    } else {
      amend(device, { off: off || undefined });
      turnedOn.set(false);
      await stop(device);
    }
  }).catch(() => undefined);
  show(device);
  return back;
}

/** One look at the front at a time, and none before the load's own run is over. */
let looking: Promise<void> = Promise.resolve();

/**
 * The page is at the front again (`useFront`), or the browser says its permission changed while the page is at the
 * front (`onPermissionChange`): what the browser says is looked at again. The sentences send the user to the
 * browser's settings and tell them to come back here; this is the moment they are back, on a page that was never
 * closed. The browser is asked nothing: its question comes from a press only.
 * - It says what the last look found: nothing is done, not one call is made, and nothing on the screen moves.
 * - It says something else, and a question put in this opening is still without an answer: this is its answer, come
 *   by another way than the question itself (the box was put away and answered later, or the user went to the
 *   browser's settings). It is acted on as an answer is (`act`), and not a second time when the question gives back.
 *   When nothing of that press is on the screen yet (the box was answered on the spot, and the page read it here
 *   before the question gave back), what it comes to is that press's own, as when the question gives back first: a
 *   failure is said to it, and so is a wait that reached `WAIT_MS` (`unanswered`).
 * - It says allowed or not allowed, and "not on yet" from a press of this opening is still on the screen (its question
 *   gave back when the box was closed; the user has since been to the browser's settings): that press is answered,
 *   and acted on as an answer is, whether the device ever had notifications on or not. "No thanks" said since stands:
 *   then this is not done.
 * - It says allowed, and "OK, notifications stay off" from a press of this opening is still on the screen (the user
 *   told the browser no at that press, did not close the sentence with "Got it", and has since turned notifications on
 *   in the browser's settings): the same, whether the device ever had notifications on or not. "No thanks" or "Got it"
 *   said since, and a page loaded anew, are not this: they go by the rules below.
 * - In the three cases above, when it says allowed and one of those two sentences is on the screen: from this moment
 *   its place is taken by "one more step" (`one_more`), its button waiting; connected, "back on" is said once, there;
 *   not connected, nothing is said as an error, the page does not fall back to "Notify me", and the button can be
 *   pressed.
 * - It says something else, for a device that had notifications on and whose user did not say "No thanks": the
 *   rules of a load, by what it says now. Allowed: its subscription is put right; when that works and the browser
 *   said "not allowed" the time before, "back on" is said once; when it does not work, notifications stopped. Not
 *   asked: stopped. Not allowed: where they are turned on.
 * - It says something else, for a device that never had them on or whose user said "No thanks": not one call;
 *   Notifications is drawn by what the browser says now.
 * What a press left on the screen ("OK, notifications stay off", "not on yet") spoke of what the browser said then:
 * it goes whenever the browser is found saying something else. Found still saying "not asked", it stays, with its
 * button: that is what the last look found.
 */
export function settleAtFront(device: Device): Promise<void> {
  if (opened?.device !== device.id) return Promise.resolve();
  const load = opened.run;
  looking = looking
    .then(() => load)
    .then(() => lookAgain(device))
    .catch(() => undefined);
  return looking;
}

async function lookAgain(device: Device): Promise<void> {
  const now = pushSupport();
  if (now === browserSays.get()) return;
  try {
    // What a press of this opening left on the screen, "not on yet" or "OK, notifications stay off", when the browser
    // is found allowing notifications: the user went and turned them on in its settings, and is back. The page connects
    // without another press, whether the device ever had notifications on or not, and from this moment "one more step"
    // stands where that sentence stood, with nothing between the two. Connected, "back on" is said there. What cannot
    // be subscribed or handed in is not said as an error (nobody pressed) and does not fall back to "Notify me": that
    // cell stays, and its button can be pressed. One rule for both sentences (cto, web#187).
    const left = pressed.get();
    /** Puts "one more step" where that sentence stood, and says whether it did. */
    const cell = (): boolean => {
      if (now !== "granted" || !left || (left.said !== "not_yet" && left.said !== "stays_off")) return false;
      last = left.place;
      pressed.set({ place: left.place, said: "one_more" });
      return true;
    };
    if ((now === "granted" || now === "denied") && put > Math.max(answered, taken)) {
      taken = put;
      const stands = cell();
      const result = act(device, false);
      // Nothing of that press is on the screen yet (it was pressed less than `NOT_YET_MS` ago), so there is no sentence
      // for "one more step" to take the place of: this is the browser's box answered on the spot, read here before the
      // question gave back. What it comes to is that press's own, as it is when the question gives back first: a
      // failure is said to it, and so is a wait that reached its limit (`unanswered`). Under "one more step" nothing is
      // said as an error: that cell says that the device is not connected, and its button can be pressed.
      if (!stands && unanswered?.question === put) unanswered.found(result);
      unanswered = null;
      // For a device that had them on, what cannot be subscribed or handed in is also said by the sentence that
      // notifications stopped.
      await result.catch(() => undefined);
      return;
    }
    // "Not on yet" from a press of this opening is still on the screen, its question having given back (the box was
    // closed), and the browser has an answer now: the user went and gave it in the browser's settings. That press is
    // answered, for a device that never had notifications on too: it is their press that asked for them.
    if ((now === "granted" || now === "denied") && left?.said === "not_yet" && !note(device)?.declined) {
      cell();
      await act(device, false).catch(() => undefined);
      return;
    }
    // "OK, notifications stay off" from a press of this opening is still on the screen (not closed with "Got it"), and
    // the browser allows them now.
    if (now === "granted" && left?.said === "stays_off" && !note(device)?.declined) {
      cell();
      await act(device, false).catch(() => undefined);
      return;
    }
    look();
    pressed.set(null);
    if (device.tier !== "read" && device.tier !== "manage") return;
    if (now === "unsupported" || !wasOn(device) || note(device)?.declined) return show(device);
    // The device as the load read it may still say the core has a row that this opening had removed since.
    const asIs = note(device)?.told ? { ...device, notifications: false } : device;
    if (await byPermission(asIs, now, true)) sayBack("strip");
  } finally {
    presses.set((n) => n + 1);
  }
}

/**
 * The browser says that what it allows for notifications changed, where it can say so (`navigator.permissions`):
 * `then` is called when the page is at the front. A page behind something else leaves it to its coming back to the
 * front, which looks anyway. Gives back the way to stop listening.
 */
export function onPermissionChange(then: () => void): () => void {
  let status: PermissionStatus | null = null;
  let over = false;
  const changed = () => {
    if (document.visibilityState === "visible") then();
  };
  try {
    navigator.permissions?.query({ name: "notifications" }).then(
      (found) => {
        if (over) return;
        status = found;
        found.addEventListener("change", changed);
      },
      () => undefined,
    );
  } catch {
    /* a browser that does not know the name: the coming back to the front looks */
  }
  return () => {
    over = true;
    status?.removeEventListener("change", changed);
  };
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
/**
 * An answer is being acted on: `over` ends when the subscription has been made and handed in, or could not be; `tell`
 * says whether "back on" is said when it is on.
 */
interface Run {
  over: Promise<void>;
  tell: boolean;
}
/** One at a time, however many questions were waiting for the answer. */
let turning: Run | null = null;
/**
 * The questions put since the app was loaded, by number: how many were put, the last one that gave back, and the
 * last one whose answer a look at the front found first and acted on (`settleAtFront`), so that it is not acted on
 * twice.
 */
let put = 0;
let answered = 0;
let taken = 0;
/**
 * The press that put the last question, for as long as that question is open. When a look at the front finds the
 * browser's answer before the question gives back, and nothing of that press is on the screen for "one more step" to
 * take the place of, `found` gives the press what the look made of the answer: it is the answer to the user's own
 * press, come by another way, so how it ends is that press's own result, whichever of the two the browser reported
 * first. Without this a press answered with allow in the browser's box, whose hand-in then failed, was told nothing and
 * read "Notify me" again (web#187, user experience). Several questions open: only the last press is told, once.
 */
let unanswered: { question: number; found: (result: Promise<void>) => void } | null = null;

/**
 * "Notify me" and "Turn notifications back on": the browser's question when it says "not asked", then the same
 * `settle` as a load of the page.
 * The question is the first thing the press does: nothing is waited for before it (Firefox and Safari bring their
 * box up only within the press itself), and it is put however often the browser was asked before.
 * The button does not wait for the answer. A box that was put away (Esc in Firefox, the bell in the address bar
 * of Chrome and Edge) is answered much later or never, so what gives back here ends when the answer has been
 * acted on, which may be never; `settling` says when a button has to wait, which is `WAIT_MS` at most.
 * What it came to is said where the button was pressed (`pressed`), going by what the browser says once it has
 * answered, not by what the question gave back (a private window of Chrome gives "denied" and goes on saying
 * "not asked"):
 * - still "not asked", and the question was already put in this opening: one sentence, at once, at the press;
 *   the first time, the same sentence once the browser has not answered for `NOT_YET_MS` (`stillNotAnswered`);
 * - allowed and settled: for a device that had notifications on, "back on" for a few seconds; for one that never
 *   had them on, the same when "not on yet" had been said to it (it pressed, saw that sentence, and would otherwise
 *   only see it go), and nothing when the box was answered at once: the page shows that they are on;
 * - allowed, and it cannot subscribe or hand in: fails with what went wrong, for the caller to say. The same when a
 *   look at the front read the browser's answer before the question gave back and nothing of this press was on the
 *   screen: which of the two the browser reports first changes nothing in what the press is told (`unanswered`);
 * - allowed, and after `WAIT_MS` it is still subscribing or handing in: fails with `StillOnItsWay`, for the caller to
 *   say that it did not connect; the button can be pressed again. Pressed again while that is still on its way, the
 *   press joins it (nothing is subscribed or handed in twice), waits anew, and its result is this press's: said when
 *   it fails. When it gets through after all, "back on" is said once, where the button was pressed last; when it
 *   fails after its press was already told, nothing more is said;
 * - not allowed: one sentence, until it is closed, whether the device ever had them on or not; for one that had
 *   them on the shell does not bring it up again.
 * A press takes "No thanks" back, and so does the answer to its question: "No thanks" said while the question was
 * still open, and then "allow" in the browser's box, is on. "No thanks" said while the press is subscribing and
 * handing in stands: the user's last word counts (`refusedMeanwhile`).
 */
export function askAndSubscribe(device: Device, place: Place): Promise<void> {
  if (pushSupport() === "unsupported") return Promise.resolve();
  const open = Notification.permission === "default";
  const answer = open ? ask() : Promise.resolve();
  wants(device);
  last = place;
  const mine = open ? ++put : 0;
  // What a look at the front makes of this question's answer, when it finds the answer first and hands it to this
  // press (`unanswered`). It ends as that ends, whether the question ever gives back or not.
  let handed = false;
  const byLook = new Promise<void>((found) => {
    if (mine) unanswered = { question: mine, found: (result) => ((handed = true), found(result)) };
  });
  if (open) {
    if (asked) pressed.set({ place, said: "not_yet" });
    else setTimeout(() => stillNotAnswered(device, mine), NOT_YET_MS);
    asked = true;
  }
  const byQuestion = answer.then(() => {
    if (mine > answered) answered = mine;
    if (unanswered?.question === mine) unanswered = null;
    // A look at the front found the browser's answer before the question gave back, and acted on it: not a second
    // time. What that came to is this press's when the look handed it over; otherwise the press is over without a word
    // ("one more step" is on the screen, or a later press was the one told).
    if (mine && mine <= taken) return handed ? byLook : undefined;
    return act(device);
  });
  return Promise.race([byQuestion, byLook]).finally(() => presses.set((n) => n + 1));
}

/**
 * `NOT_YET_MS` after the first press of this opening: when the browser has not answered that question, by itself or
 * to a look at the front, and still says "not asked", the sentence that a second press would bring is said without
 * one, where the last press was: the user pressed and sees nothing happen (the box was put away, or waits where they
 * did not look). An answer inside that time, allow or not allowed, goes its own way and this says nothing, however
 * long the subscribing then takes. Nothing is said over a sentence that is there already, or after "No thanks".
 */
function stillNotAnswered(device: Device, question: number) {
  if (question <= Math.max(answered, taken) || pushSupport() !== "default") return;
  if (pressed.get() || note(device)?.declined) return;
  pressed.set({ place: last, said: "not_yet" });
}

/**
 * The buttons wait for what is on its way (`run`), for `WAIT_MS` at most. Ends as the run ends when that is within the
 * time. When the time is up first, the buttons stop waiting and this fails with `StillOnItsWay`; the run goes on, and
 * whoever was left waiting is told when it turns notifications on.
 */
function waitFor(run: Run): Promise<void> {
  settling.set(true);
  return new Promise<void>((done, fail) => {
    const clock = setTimeout(() => {
      run.tell = true;
      settling.set(false);
      fail(new StillOnItsWay());
    }, WAIT_MS);
    run.over.then(
      () => {
        clearTimeout(clock);
        done();
      },
      (err) => {
        clearTimeout(clock);
        fail(err);
      },
    );
  });
}

/**
 * Acts on what the browser says now that it has answered (or was not asked, having answered before). `own`: this is a
 * press of the user's own, or the answer to one given in the browser's box; not `own`: a look at the front found the
 * answer. Both do the same; they differ only when something is already on its way that the buttons no longer wait for.
 */
function act(device: Device, own = true): Promise<void> {
  const permission = look();
  const was = wasOn(device);
  // The user was told "not on yet": when notifications then come on, they are told so, whether the device ever had
  // them on or not. The same after "one more step": that cell says they are not connected yet. Without either a
  // device that never had them on is told nothing: the page shows it.
  const afterNotYet = pressed.get()?.said === "not_yet";
  const oneMore = pressed.get()?.said === "one_more";
  if (permission === "granted") {
    // "Not on yet" spoke of a browser that had not allowed them: it goes the moment it allows, not when the
    // subscription has been handed in.
    if (afterNotYet) pressed.set(null);
    // Several questions can be answered by one click of the user's: they are acted on once.
    if (turnedOn.get()) return Promise.resolve();
    if (turning) {
      if (settling.get() || !own) return turning.over.catch(() => undefined);
      // The buttons stopped waiting for what is on its way (`WAIT_MS` was up) and one of them was pressed again:
      // nothing is subscribed or handed in a second time. The press joins what is on its way and waits anew, and
      // how that ends is this press's own result: a failure is said.
      turning.tell = true;
      return waitFor(turning);
    }
    // The answer is the user's own word, and it comes after whatever they said while the question was still open:
    // "No thanks" said meanwhile is taken back here, where the subscribing really begins, so that the only refusal
    // `refusedMeanwhile` can find is one said after this. (Before the two returns above it would also take back a
    // refusal said after notifications were on, or while another answer is being acted on.)
    wants(device);
    const run: Run = { over: Promise.resolve(), tell: was || afterNotYet || oneMore };
    run.over = alone(async () => {
      // The device is as the load read it: it may still say the core has a row that this opening had removed since
      // (`told`). Then the subscription is handed in although it was "handed in before" (as in `lookAgain`).
      const asIs = note(device)?.told ? { ...device, notifications: false } : device;
      await settle(asIs, (await api.pushKey()).public_key);
      return !(await refusedMeanwhile(device));
    })
      .then(
        (on) => {
          // "No thanks" came while this was on its way: nothing is on, and nothing is said.
          if (!on) return void show(device);
          mended(device);
          turnedOn.set(true);
          if (run.tell) sayBack(last);
          else pressed.set(null);
        },
        (err) => {
          // "One more step", when that is on the screen, stays as it is: its button can be pressed.
          if (was) broke(device);
          throw err;
        },
      )
      .finally(() => {
        turning = null;
        settling.set(false);
      });
    turning = run;
    return waitFor(run);
  }
  if (permission === "denied") {
    if (was) {
      amend(device, { hushed: true, off: true });
      show(device);
    }
    // The user said no to the browser: said softly, where they pressed, until they close it. A device that never
    // had notifications on is told the same (it can only have pressed in Notifications): for it nothing is written
    // down and the core is told nothing, so the sentence is of this opening only.
    pressed.set({ place: last, said: "stays_off" });
  }
  return Promise.resolve();
}
