// What the "install on your phone" entry decides without drawing anything: which device this is,
// where its links lead, and what Today shows in its place. The pure parts take what they
// need as arguments, so they are tested alone.
import { createStore } from "./store";
import type { Device } from "./types";

/** The device the page is opened on: one of the two phones, or something that is not a phone. */
export type Platform = "iphone" | "android" | "desktop";

/**
 * An iPad says it is a Mac and is told apart by its touch points; it takes the iPhone's way (it has
 * the Shortcuts app). Anything that is neither phone is "desktop".
 */
export function platformOf(userAgent: string, maxTouchPoints = 0): Platform {
  if (/iPhone|iPod|iPad/.test(userAgent)) return "iphone";
  if (/Macintosh/.test(userAgent) && maxTouchPoints > 1) return "iphone";
  if (/Android/i.test(userAgent)) return "android";
  return "desktop";
}

/**
 * The name the shortcut is published under: the same as `SHORTCUT_NAME` in i18n/shortcut.ts (a test
 * holds the two together). Written by code point, since Chinese text is kept to the i18n files.
 */
export const SHORTCUT_NAME = "\u5b58\u5165 KeepEssence";
/** The published file, as a path on this site. */
export const SHORTCUT_PATH = `/ios/${SHORTCUT_NAME}.shortcut`;
/** The name the downloaded file gets. */
export const SHORTCUT_FILE = `${SHORTCUT_NAME}.shortcut`;

/** Where the site says which shortcut is out. Written by the shortcut's build; only read here. */
export const LATEST_PATH = "/ios/latest.json";

/**
 * Apple's own share link for the shortcut, when what the site published names one (the optional
 * `icloud` of latest.json): pressing it is "add shortcut" on every version of the system. Only an
 * https address on www.icloud.com under /shortcuts/ is taken; anything else is as good as none.
 */
export function icloudOf(latest: unknown): string | null {
  const value = (latest as { icloud?: unknown } | null)?.icloud;
  if (typeof value !== "string") return null;
  let at: URL;
  try {
    at = new URL(value);
  } catch {
    return null;
  }
  const ok = at.protocol === "https:" && at.hostname === "www.icloud.com" && !at.port && !at.username && !at.password && /^\/shortcuts\/[A-Za-z0-9]+\/?$/.test(at.pathname);
  return ok ? at.href : null;
}

let asked: Promise<string | null> | null = null;
/**
 * The share link, read once per visit; null when there is none or the file could not be read, and
 * then the entry downloads the file instead.
 */
export function icloudLink(): Promise<string | null> {
  asked ??= fetch(LATEST_PATH, { cache: "no-store" })
    .then((res) => (res.ok ? res.json() : null))
    .then(icloudOf, () => null);
  return asked;
}

const isShortcut = (d: Device) => d.category === "client" && d.client === "shortcut";
/** True when the account already has a shortcut among its devices. */
export const hasShortcut = (devices: Device[]) => devices.some(isShortcut);

/** The newest moment a shortcut of the account was used, or null when none was used yet (or there is none). */
export function lastUsed(devices: Device[]): string | null {
  let newest: string | null = null;
  for (const d of devices) if (isShortcut(d) && d.last_used_at && (!newest || d.last_used_at > newest)) newest = d.last_used_at;
  return newest;
}

/**
 * What the account's shortcuts did since `since` (the moment the button was pressed on this
 * device): "used" when one was used since then, "new" when one was only added since then, null
 * when neither. Times are ISO strings.
 */
export function shortcutSince(devices: Device[], since: string): "used" | "new" | null {
  const ours = devices.filter(isShortcut);
  if (ours.some((d) => (d.last_used_at ?? "") >= since)) return "used";
  return ours.some((d) => d.created_at >= since) ? "new" : null;
}

/** The item that came in since `since`: the newest one, or null. Times are ISO strings. */
export function newestSince<T extends { created_at: string }>(items: T[], since: string): T | null {
  let found: T | null = null;
  for (const i of items) if (i.created_at >= since && (!found || i.created_at > found.created_at)) found = i;
  return found;
}

/** Whether a moment was today, yesterday or earlier, by the calendar of the given time zone. */
export function dayOf(iso: string, now: Date, timeZone?: string): "today" | "yesterday" | "earlier" {
  const day = (d: Date) => {
    try {
      return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone }).format(d);
    } catch {
      return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
    }
  };
  const that = day(new Date(iso));
  if (that === day(now)) return "today";
  return that === day(new Date(now.getTime() - 86400000)) ? "yesterday" : "earlier";
}

/**
 * Whether Today shows the card. Never on a computer; never once it was closed on this device, or
 * once this device has seen its first item come in through the Share menu (`saved`). What the
 * account has among its devices does not decide it: another phone's shortcut says nothing about
 * this phone. On an Android phone it also goes when the page already runs as the installed app.
 */
export function showsCard(o: { platform: Platform; dismissed: boolean; saved: boolean; installed: boolean }): boolean {
  if (o.platform === "desktop" || o.dismissed || o.saved) return false;
  return o.platform === "iphone" || !o.installed;
}

// ---------------------------------------------------------------- closed on this device
const KEY = "ke.install.closed";
function kept(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
/** True once the card on Today was closed on this device. */
export const cardClosed = createStore(typeof localStorage === "undefined" ? false : kept());
export function closeCard() {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    /* storage unavailable: closed for this visit only */
  }
  cardClosed.set(true);
}

// ---------------------------------------------------------------- pressed and saved, on this device
const PRESSED = "ke.install.pressed";
const SAVED = "ke.install.saved";
const keptText = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const keep = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable: known for this visit only */
  }
};
/**
 * When the install button was first pressed on this device and nothing has come in since, as an ISO
 * time; null when it never was. Kept on the device, so that it is still known when the page is
 * loaded again after the owner comes back from the other app.
 */
export const pressedAt = (): string | null => keptText(PRESSED);
/** The button was pressed now. The first press is the one kept: what came in after it counts. */
export function notePressed(now = new Date()) {
  if (!pressedAt()) keep(PRESSED, now.toISOString());
}
/** True once this device has seen the first item come in after the button was pressed. */
export const savedOnce = (): boolean => keptText(SAVED) === "1";
export function noteSaved() {
  keep(SAVED, "1");
}

// ---------------------------------------------------------------- the browser's own install prompt
/** Chrome's `beforeinstallprompt` event, which no type library names. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/**
 * The prompt Chrome offers, kept from the moment it is offered: that can be before the page that
 * shows the button is drawn, so the listener is set when the app starts.
 */
export const installPrompt = createStore<InstallPromptEvent | null>(null);
/** True once the browser says the app was installed in this visit. */
export const installedNow = createStore(false);

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (ev) => {
    ev.preventDefault();
    installPrompt.set(ev as InstallPromptEvent);
  });
  window.addEventListener("appinstalled", () => {
    installPrompt.set(null);
    installedNow.set(true);
  });
}

/** Shows the browser's prompt; it can be shown once, so it is dropped whatever the answer is. */
export async function askInstall(): Promise<void> {
  const ev = installPrompt.get();
  if (!ev) return;
  installPrompt.set(null);
  try {
    await ev.prompt();
    await ev.userChoice;
  } catch {
    /* the browser withdrew it */
  }
}

/** True when the page runs as the installed app (its own window, no browser bar). */
export const runsInstalled = () =>
  matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
