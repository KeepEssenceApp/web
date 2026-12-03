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
 *   Share menu, once the web app is installed.
 * - `extension`: entry `extension`, "released, available to download", for Chromium-based browsers on a computer. It is
 *   allowed under Assistants › Devices, which only the manage tier has, so another tier is not sent there.
 *
 * Not offered, because the list does not mark them usable: `shortcuts-iphone` (planned), `mac-menubar` (planned),
 * `iphone-home` (not verified yet), `iphone-app` (no public download yet), `zen` (not offered).
 */
export function waysFor(a: { device: Device; chromium: boolean; manage: boolean }): Way[] {
  const ways: Way[] = ["web"];
  if (a.device === "android") ways.push("android_share");
  if (a.device === "desktop" && a.chromium && a.manage) ways.push("extension");
  return ways;
}

/** What this browser keeps about the layer: closed for good, or the way that was picked. */
export interface FirstRun {
  closed: boolean;
  way: Way | null;
}
export const FIRST_RUN_KEY = "ke.first_run";
const NOTHING: FirstRun = { closed: false, way: null };

/**
 * Reads what was kept (`raw`, the stored text) for this account. What was kept for another account on the same browser,
 * or cannot be read, counts as nothing: that account has neither closed the layer nor picked a way.
 */
export function readFirstRun(user: string, raw: string | null): FirstRun {
  if (!raw) return NOTHING;
  try {
    const kept = JSON.parse(raw) as { user?: unknown; closed?: unknown; way?: unknown };
    if (kept.user !== user) return NOTHING;
    const way = kept.way === "web" || kept.way === "android_share" || kept.way === "extension" ? kept.way : null;
    return { closed: kept.closed === true, way };
  } catch {
    return NOTHING;
  }
}
export const writeFirstRun = (user: string, state: FirstRun) => JSON.stringify({ user, closed: state.closed, way: state.way });

export type FirstRunView =
  | { view: "none" } // not a never-saved account, or the layer was closed here
  | { view: "choose" } // more than one way is offered and none is picked
  | { view: "way"; way: Way }; // the steps of one way, and only that one

/**
 * What the layer shows. `fresh`: the account has never saved anything, as the core says it for this load. The first
 * save ends it by that alone (the account is not fresh any more, on any device); closing ends it on this browser.
 * A picked way that is no longer offered here (the same account on another kind of device) is not shown.
 */
export function firstRunView(a: { fresh: boolean; state: FirstRun; offered: Way[] }): FirstRunView {
  if (!a.fresh || a.state.closed || a.offered.length === 0) return { view: "none" };
  if (a.state.way && a.offered.includes(a.state.way)) return { view: "way", way: a.state.way };
  // One way only: there is nothing to choose between.
  if (a.offered.length === 1) return { view: "way", way: a.offered[0] };
  return { view: "choose" };
}
