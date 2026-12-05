// What the "install on your phone" entry decides without drawing anything: which device this is,
// where its two links lead, and whether Today still shows its card. The pure parts take what they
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

/** The two ways to get the shortcut onto an iPhone. */
export type Way = "import" | "download";
/**
 * WHICH WAY THE MAIN BUTTON TAKES. "import" opens the Shortcuts app's add screen at once;
 * "download" saves the file, to be opened from the downloads. The other way is the small link under
 * the button. Change this one word to swap them.
 */
export const PRIMARY_WAY: Way = "import";
export const otherWay = (way: Way): Way => (way === "import" ? "download" : "import");

/**
 * The name the shortcut is published under: the same as `SHORTCUT_NAME` in i18n/shortcut.ts (a test
 * holds the two together). Written by code point, since Chinese text is kept to the i18n files.
 */
export const SHORTCUT_NAME = "\u5b58\u5165 KeepEssence";
/** The published file, as a path on this site. */
export const SHORTCUT_PATH = `/ios/${SHORTCUT_NAME}.shortcut`;
/** The name the downloaded file gets. */
export const SHORTCUT_FILE = `${SHORTCUT_NAME}.shortcut`;

/**
 * The address that opens the Shortcuts app's add screen for our file. The file's address is built on
 * the origin the page is on, written the way an address is written (the name's characters escaped),
 * and then escaped once more as a value of the outer address.
 */
export function importHref(origin: string): string {
  const file = origin.replace(/\/$/, "") + encodeURI(SHORTCUT_PATH);
  return `shortcuts://import-shortcut?url=${encodeURIComponent(file)}&name=${encodeURIComponent(SHORTCUT_NAME)}`;
}

/** True when the account already has a shortcut among its devices. */
export const hasShortcut = (devices: Device[]) => devices.some((d) => d.category === "client" && d.client === "shortcut");

/**
 * Whether Today shows the card. Never on a computer, and never once it was closed on this device.
 * On an iPhone it also goes once the account has a shortcut; `shortcut` is null while that is not
 * known yet (the card waits, so that it does not show and then go) and false when it cannot be
 * known (this device is not shown the device list, or the list could not be read). On an Android
 * phone it goes when the page already runs as the installed app.
 */
export function showsCard(o: { platform: Platform; dismissed: boolean; shortcut: boolean | null; installed: boolean }): boolean {
  if (o.platform === "desktop" || o.dismissed) return false;
  if (o.platform === "iphone") return o.shortcut === false;
  return !o.installed;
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
