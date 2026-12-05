// What the "Install and upgrade" page decides without drawing anything: which phone this is, whether
// the browser is one that cannot install, what the two small files beside the app say, and whether
// the account already has a shortcut connected. No DOM in the pure parts, so they are tested alone.
import { createStore } from "./store";
import type { Device } from "./types";

export type Phone = "iphone" | "android";
/** The device the page is opened on: one of the two phones, or something that is not a phone. */
export type Platform = Phone | "desktop";

/**
 * Which guide fits this device. An iPad says it is a Mac and is told apart by its touch points; it
 * takes the iPhone guide (it has the Shortcuts app). Anything else is "desktop": the page then
 * says to open it on the phone.
 */
export function platformOf(userAgent: string, maxTouchPoints = 0): Platform {
  if (/iPhone|iPod|iPad/.test(userAgent)) return "iphone";
  if (/Macintosh/.test(userAgent) && maxTouchPoints > 1) return "iphone";
  if (/Android/i.test(userAgent)) return "android";
  return "desktop";
}

// Browsers inside another app: they do not download a file to Files, and they do not install a web app.
const IN_APP = /MicroMessenger|WeChat|\bQQ\/|Weibo|DingTalk|AlipayClient|Lark\/|Feishu|\bLine\/|FBAN|FBAV|FB_IAB|Instagram/i;
export const inAppBrowser = (userAgent: string) => IN_APP.test(userAgent);

/** What `/ios/latest.json` says about the published shortcut, once it has been checked. */
export interface Latest {
  revision: string;
  /** Only ever grows; the one number to compare two revisions by. */
  seq: number;
  /** `YYYY-MM-DD`. */
  released: string;
  notes: { zh: string[]; en: string[] };
}

/**
 * The body of an answer as JSON, or null. A file that is not there is answered with the app's own
 * page (200, text/html), so the type is looked at first and the parse is guarded.
 */
export function jsonOf(contentType: string | null, body: string): unknown {
  if (!/^application\/(?:[\w.-]+\+)?json\b/i.test((contentType ?? "").trim())) return null;
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const lines = (v: unknown): string[] | null =>
  Array.isArray(v) && v.every((s) => typeof s === "string") ? (v as string[]).map((s) => s.trim()).filter(Boolean) : null;

/** `/ios/latest.json` as the page uses it; null when it is not schema 1 or a field is missing or of another kind. */
export function latestOf(value: unknown): Latest | null {
  if (!isObject(value) || value.schema !== 1) return null;
  const { revision, seq, released, notes } = value;
  if (typeof revision !== "string" || !/^[\w.-]{1,24}$/.test(revision)) return null;
  if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 0) return null;
  if (typeof released !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(released) || Number.isNaN(Date.parse(`${released}T00:00:00Z`))) return null;
  if (!isObject(notes)) return null;
  const zh = lines(notes.zh);
  const en = lines(notes.en);
  if (!zh || !en) return null;
  return { revision, seq, released, notes: { zh, en } };
}

/** The web app's version from `/version.json` (written when a release is packaged), or null. */
export function webVersionOf(value: unknown): string | null {
  if (!isObject(value)) return null;
  const { version } = value;
  return typeof version === "string" && /^[\w.+-]{1,40}$/.test(version) ? version : null;
}

/** Reads one of the small files beside the app, never from a cache; null whatever goes wrong. */
export async function readJson(url: string): Promise<unknown> {
  try {
    const res = await fetch(url, { cache: "no-store", credentials: "omit" });
    if (!res.ok) return null;
    return jsonOf(res.headers.get("content-type"), await res.text());
  } catch {
    return null;
  }
}

/** Whether the account has a shortcut connected, and when one of them was last used (the latest). */
export interface ShortcutState {
  connected: boolean;
  lastUsedAt: string | null;
}
export function shortcutState(devices: Device[]): ShortcutState {
  const mine = devices.filter((d) => d.category === "client" && d.client === "shortcut");
  const used = mine.map((d) => d.last_used_at).filter((at): at is string => !!at && !Number.isNaN(Date.parse(at)));
  used.sort((a, b) => Date.parse(b) - Date.parse(a));
  return { connected: mine.length > 0, lastUsedAt: used[0] ?? null };
}

// ---------------------------------------------------------------- the browser's own install prompt
/** Chrome's `beforeinstallprompt` event, which no type library names. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/**
 * The prompt Chrome offers, kept from the moment it is offered: that can be before the page is
 * opened, so the listener is set when the app starts and not by the page.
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
