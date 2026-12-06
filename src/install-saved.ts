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

/** True once this device has seen an item come in through the shortcut. */
export const savedOnce = (): boolean => keptText(SAVED) === "1";
/** Today has seen the first item come in, and says so there: nothing is left to say. */
export function noteSaved() {
  keep(SAVED, "1");
  keep(UNSAID, "");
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
 * When this phone was seen to have it by the page the shortcut opens, as an ISO time, where Today has not said "saved"
 * since; null when there is nothing left to say.
 */
export const unsaidSince = (): string | null => {
  const at = keptText(UNSAID);
  // A time as `toISOString` writes it; anything else kept there is as nothing.
  return at && /^\d{4}-\d\d-\d\dT/.test(at) && Number.isFinite(Date.parse(at)) ? at : null;
};
