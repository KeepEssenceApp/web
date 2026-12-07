// What Notifications says on an iPhone that cannot have notifications because its system is too old. An iPhone has
// Web Push only for the app opened from its main screen, and only from iOS 16.4 on; from Safari 26 on the system
// version in the browser's name is fixed at 18_6, so a newer system is never read as an older one.
// Where the app was opened is not looked at: in a browser tab too an old iPhone is told that its system is too old,
// not to add the app to the main screen first, which would not help it.

/** The system version an iPhone's name carries (`iPhone OS 16_3` gives [16, 3]), or null when it carries none: not guessed. */
export function iphoneSystem(userAgent: string): [number, number] | null {
  const m = /iPhone OS (\d+)_(\d+)/.exec(userAgent);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/**
 * An iPhone (not an iPad) whose name gives a system version, and one older than 16.4. It is for a browser that has
 * no notifications; the caller looks at that.
 */
export function iphoneTooOld(userAgent: string): boolean {
  if (!/iPhone/.test(userAgent) || /iPad|iPod/.test(userAgent)) return false;
  const v = iphoneSystem(userAgent);
  return !!v && (v[0] < 16 || (v[0] === 16 && v[1] < 4));
}

/**
 * Which browser a tab on an iPhone or iPad is, from its name alone: for what Notifications says there while the app
 * is not on the main screen (cto, 2026-12-07).
 * - "in-app": a page opened inside another app. Its name carries `MicroMessenger` (WeChat), or has no `Safari/` part
 *   at all (the web view apps open their links in). Nothing is added to the main screen from there: it is told to
 *   open the app in Safari first;
 * - "safari": Safari's own name and nothing more. The three steps name Safari's own menu, so only Safari is told them;
 * - "other": everything else, which is every browser that puts a mark of its own into Safari's name (Chrome, Edge,
 *   Firefox, and whatever is not known here). It is not guessed at, and is told what it was told before.
 * A browser that gives Safari's name unchanged cannot be told from Safari and is taken for it. The caller asks this
 * only for a browser without notifications, in a tab, on an iPhone or iPad; an iPad that gives a Mac's name gives
 * Safari's, without `Mobile/`.
 */
export type TabBrowser = "safari" | "in-app" | "other";
const SAFARI_AND_NOTHING_MORE = /^Mozilla\/5\.0 \([^)]*\) AppleWebKit\/[\d.]+ \(KHTML, like Gecko\) Version\/[\d.]+ (Mobile\/\w+ )?Safari\/[\d.]+$/;
export function tabBrowserOf(userAgent: string): TabBrowser {
  if (/MicroMessenger/.test(userAgent) || !/Safari\//.test(userAgent)) return "in-app";
  return SAFARI_AND_NOTHING_MORE.test(userAgent.trim()) ? "safari" : "other";
}
