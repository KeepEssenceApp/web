// What a browser keeps about this phone having the shortcut: that an item was seen to come in through it. In a file of
// its own, with nothing imported: the page at `/save` writes it and the app reads it, and neither brings the other's
// code along.

/** The text kept under `key` on this device, or null: none, or the browser keeps nothing. */
export const keptText = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
export const keep = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable: known for this visit only */
  }
};

const SAVED = "ke.install.saved";
const UNSAID = "ke.install.unsaid";
const WITH_CODE = "ke.install.saved.code";

/** True once this device has seen an item come in through the shortcut. */
export const savedOnce = (): boolean => keptText(SAVED) === "1";
/**
 * True once this device has seen the shortcut that was given a save code do it (internal-qa#196). What was seen before
 * that shortcut was out was an older one, which is still on the phone: where the newer one is published, such a phone
 * does not have it yet.
 */
export const savedWithCode = (): boolean => savedOnce() && keptText(WITH_CODE) === "1";
/**
 * Today has seen the first item come in, and says so there: nothing is left to say. `withCode`: a shortcut of the
 * account was used for it, where the published one is given a save code.
 */
export function noteSaved(withCode = false) {
  keep(SAVED, "1");
  keep(UNSAID, "");
  if (withCode) keep(WITH_CODE, "1");
}
/**
 * The page the shortcut opens was answered by the core that the item is saved, or was there already: this phone has
 * it. The first time, Today has not said so yet: when that was is kept (`unsaid`), and Today says it once, to someone
 * who was waiting with it by then.
 */
export function noteSavedByPage(now = new Date()) {
  if (savedOnce()) return;
  keep(UNSAID, now.toISOString());
  keep(SAVED, "1");
}
/**
 * Account's part saw that a shortcut of the account was used since the button was pressed on this phone, where the
 * published one is given a save code: this phone has it (internal-qa#196). As with the page the shortcut opens, Today
 * has not said so: when that was is kept, and Today says it once to someone who was waiting with it by then.
 */
export function noteSavedWithCode(now = new Date()) {
  if (savedWithCode()) return;
  keep(UNSAID, now.toISOString());
  keep(SAVED, "1");
  keep(WITH_CODE, "1");
}
const CODE_DEVICES = "ke.install.code.devices";
/** How many of them are kept: the newest ones. A page loaded anew makes a new device at the next asking. */
const CODE_DEVICES_KEPT = 8;
const codeDevicesKept = (): [string, string][] => {
  try {
    const kept: unknown = JSON.parse(keptText(CODE_DEVICES) ?? "[]");
    return Array.isArray(kept) ? kept.filter((e): e is [string, string] => Array.isArray(e) && e.length === 2 && e.every((v) => typeof v === "string" && v !== "")) : [];
  } catch {
    return [];
  }
};
/**
 * The ids of the save-only devices this browser was handed a save code of, for the account `user` (web#297). An id is
 * no credential: it names the device in the account's list, where it is seen whether the code was ever used.
 */
export const codeDevices = (user: string): string[] => (user ? codeDevicesKept().filter(([u]) => u === user).map(([, id]) => id) : []);
/** This browser was handed the save code of the device `id` of the account `user`. */
export function noteCodeDevice(user: string, id: string) {
  if (!user || !id) return;
  const kept = codeDevicesKept().filter(([u, d]) => !(u === user && d === id));
  keep(CODE_DEVICES, JSON.stringify([...kept, [user, id]].slice(-CODE_DEVICES_KEPT)));
}
/**
 * When this phone was seen to have it by the page the shortcut opens, as an ISO time, where Today has not said "saved"
 * since; null when there is nothing left to say.
 */
export const unsaidSince = (): string | null => {
  const at = keptText(UNSAID);
  // A time as `toISOString` writes it; anything else kept there is as nothing.
  return at && /^\d{4}-\d\d-\d\dT/.test(at) && Number.isFinite(Date.parse(at)) ? at : null;
};
