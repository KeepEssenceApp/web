// The first-run layer (internal-qa#105 F06/U01a; a proposal, project open #86): which ways to save it offers on this
// device, and whether it is up. The decisions are here, apart from the page, so that the checks can go through every
// case without a browser.
//
// Only a way the install list marks as usable is offered. That list is the site's `install.json` (project#1), the one
// list of the ways to install; it is not served to the app, so each way below names the entry it stands for and the
// status that entry had when this was written (site#5, `73b968e2`). When an entry's status changes there, this changes
// with it: nothing here decides by itself that a way works.

/** Where the extension is downloaded: the address Getting started gives for it too. */
export const EXTENSION_DOWNLOAD = "https://github.com/KeepEssenceApp/extension/releases/latest";

export type Device = "android" | "iphone" | "desktop";
export type Way = "web" | "android_share" | "extension";
/**
 * A way that has a page of steps of its own. The Android way has none: it is the install card's one button, shown in the
 * choice itself (web#87, UX final of 2026-12-05), so it cannot be picked and is never the one way shown.
 */
export type StepWay = Exclude<Way, "android_share">;
export const hasSteps = (w: Way): w is StepWay => w !== "android_share";

/** The kind of device this browser is on. An iPad says "Macintosh" and is told apart by its touch points. */
export function deviceOf(ua: string, touchPoints = 0): Device {
  if (/Android/i.test(ua)) return "android";
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && touchPoints > 1)) return "iphone";
  return "desktop";
}

/** A Chromium-based browser, the only kind the extension is loaded into. Firefox, Zen and Safari are not. */
export const isChromium = (ua: string) => /\b(Chrome|Chromium)\//.test(ua) && !/\b(Firefox|FxiOS)\//.test(ua);

/**
 * The ways offered here, in the order they are listed. `manage`: this device has the manage tier.
 *
 * - `web`: entries `web` and `iphone-safari`, both "available". The two controls at the foot of Today, on every device.
 * - `android_share`: entry `android`, "available" with a known limitation (a picture shared from a page in Chrome). The
 *   Share menu, once the web app is installed. On an Android phone it is listed first, and saving on this page second.
 * - `extension`: entry `extension`, "released, available to download", for Chromium-based browsers on a computer. It is
 *   allowed under Assistants › Devices, which only the manage tier has, so another tier is not sent there.
 *
 * Not offered, because the list does not mark them usable: `shortcuts-iphone` (planned), `mac-menubar` (planned),
 * `iphone-home` (not verified yet), `iphone-app` (no public download yet), `zen` (not offered).
 */
export function waysFor(a: { device: Device; chromium: boolean; manage: boolean }): Way[] {
  if (a.device === "android") return ["android_share", "web"];
  const ways: Way[] = ["web"];
  if (a.device === "desktop" && a.chromium && a.manage) ways.push("extension");
  return ways;
}

/** What this browser keeps about the layer for one account: closed for good, or the way that was picked. */
export interface FirstRun {
  closed: boolean;
  way: StepWay | null;
}
export const FIRST_RUN_KEY = "ke.first_run";
const NOTHING: FirstRun = { closed: false, way: null };
// A record that names the Android way is from before it lost its page: it is read as no way picked.
const isWay = (w: unknown): w is StepWay => w === "web" || w === "extension";

/** Every account's record in the stored text, by user id. Anything that is not such a record is left out. */
function records(raw: string | null): Record<string, FirstRun> {
  const out: Record<string, FirstRun> = {};
  if (!raw) return out;
  try {
    const kept: unknown = JSON.parse(raw);
    if (!kept || typeof kept !== "object" || Array.isArray(kept)) return out;
    for (const [user, value] of Object.entries(kept as Record<string, unknown>)) {
      if (!value || typeof value !== "object") continue;
      const v = value as { closed?: unknown; way?: unknown };
      out[user] = { closed: v.closed === true, way: isWay(v.way) ? v.way : null };
    }
  } catch {
    /* not ours, or damaged: nothing is kept */
  }
  return out;
}

/**
 * What was kept (`raw`, the stored text) for this account. One browser keeps a record for each account that used it, so
 * an account that closed the layer finds it closed after another account has been signed in here and has picked or closed
 * for itself. No record, or a text that cannot be read: the account has neither closed the layer nor picked a way.
 */
export const readFirstRun = (user: string, raw: string | null): FirstRun => records(raw)[user] ?? NOTHING;

/** The text to store: this account's record put in place of its old one, every other account's left as it was. */
export const writeFirstRun = (user: string, state: FirstRun, raw: string | null) =>
  JSON.stringify({ ...records(raw), [user]: { closed: state.closed, way: state.way } });

export type FirstRunView =
  | { view: "none" } // not a never-saved account, or the layer was closed here
  | { view: "choose" } // more than one way is offered and none is picked
  | { view: "way"; way: StepWay }; // the steps of one way, and only that one

/**
 * What the layer shows. `fresh`: the account has never saved anything, as the core says it for this load. The first
 * save ends it by that alone (the account is not fresh any more, on any device); closing ends it on this browser.
 * A picked way that is no longer offered here (the same account on another kind of device) is not shown.
 */
export function firstRunView(a: { fresh: boolean; state: FirstRun; offered: Way[] }): FirstRunView {
  if (!a.fresh || a.state.closed || a.offered.length === 0) return { view: "none" };
  if (a.state.way && a.offered.includes(a.state.way)) return { view: "way", way: a.state.way };
  // One way only, and it has steps: there is nothing to choose between.
  const [only] = a.offered;
  if (a.offered.length === 1 && hasSteps(only)) return { view: "way", way: only };
  return { view: "choose" };
}

/**
 * Whether the layer is up. It comes by itself, and it does not come over the box the user has open on the page, with a
 * draft in it or without: the user is already at the first save, and a layer that took the box away would interrupt
 * more than one that took the keyboard (Project 7390041935 ②). `due`: there is a layer to show (`firstRunView`), and it
 * has not made way. `boxOpen`: the page's box is drawn at this moment. `up`: the layer was up before this.
 *
 * The box only holds the layer back at the moment it would come. Once the box is shut, by Escape or Close with nothing
 * saved, the layer comes as it always does; a save from the box ends the first run by itself (`due` is false from then
 * on). A layer that is up stays up: what the page has to put in its box meanwhile waits for the layer to go, as under
 * any other sheet.
 */
export const firstRunUp = (a: { due: boolean; boxOpen: boolean; up: boolean }): boolean => a.due && (a.up || !a.boxOpen);
