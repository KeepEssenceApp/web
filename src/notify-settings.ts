// The three sentences that send the user to "the settings" to turn notifications on, and whose settings they name
// (web#188).
//
// In a browser tab, and in the window an installed app has on a computer, the settings are the browser's, and the
// sentences say so. The app opened from its icon on a phone or a tablet most likely does not answer to the browser's
// settings: that is read from the two vendors' documents, and there is not one reading from a real phone yet. Until
// there is, the installed copy on those devices does not say whose settings they are, only "this device's settings":
// pointing at the wrong place is worse than not pointing (user experience, 2026-12-07). On an iPhone or iPad these
// sentences are only ever read in the installed copy (a tab has no push there). The wording that names the place
// waits for the real phones, and so does the sentence between ("how to get there", `notify-how.ts`).
//
// Nothing is kept and nothing is asked of anyone: which wording it is follows from how the page runs right now.
// This is the one place that chooses. It knows no words (`settingsSentence` in `NotifyStrip.tsx` asks the dictionary
// for the key it gives), so it is tested without a page.
import { platformOf, runsInstalled, type Platform } from "./install-entry";

/** The three, each by the key of the wording a browser tab gets. */
export type SettingsSentence = "notify.off_here" | "notify.off_here_never" | "notify.stays_off";

/**
 * Which wording of `key`: the installed copy's on a phone or a tablet (an iPad is told apart as `platformOf` tells
 * it, and takes the iPhone's side), the browser tab's everywhere else, the installed window on a computer included.
 * Takes what it needs as arguments, so it is tested alone.
 */
export function settingsKey(key: SettingsSentence, installed: boolean, platform: Platform) {
  return installed && platform !== "desktop" ? (`${key}_installed` as const) : key;
}

/** The key for this page as it runs now. */
export const settingsKeyHere = (key: SettingsSentence) => settingsKey(key, runsInstalled(), platformOf(navigator.userAgent, navigator.maxTouchPoints));
