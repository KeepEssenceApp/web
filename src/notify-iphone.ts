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
