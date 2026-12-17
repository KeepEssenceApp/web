// What the "install on your phone" entry decides without drawing anything: which device this is,
// where its links lead, and what Today shows in its place. The pure parts take what they
// need as arguments, so they are tested alone.
import { codeDevices, keep, keptText, noteSaved, noteSavedWithCode, savedOnce, savedWithCode, unsaidSince } from "./install-saved";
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
 * Which of the two an "iphone" is, where the browser says: an iPad says so, or says it is a Mac and has touch points.
 * Null where it says neither: an iPod touch, whose "iPhone OS" is the name of its system and not of the device.
 * For a sentence that names the device (web#283).
 */
export const iosDevice = (userAgent: string, maxTouchPoints = 0): "iPhone" | "iPad" | null =>
  /iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1) ? "iPad" : /iPhone(?! OS)/.test(userAgent) ? "iPhone" : null;

/**
 * Whether an iPhone's (or iPad's) browser is one other than Safari: Chrome, Firefox, Edge and the like say so by a
 * word of their own in place of Safari's "Version/". There a downloaded shortcut lands in the Files app and not in
 * Shortcuts, so where the shortcut is given a save code the install page sends such a browser to Safari before its
 * first step (internal-qa#196). An app's built-in browser that names nothing is taken for Safari: no reading says otherwise.
 */
export const otherIosBrowser = (userAgent: string, maxTouchPoints = 0): boolean =>
  platformOf(userAgent, maxTouchPoints) === "iphone" && /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|GSA\/|YaBrowser/.test(userAgent);
/**
 * This page's address as Safari is asked to open it (`x-safari-https://`, iOS 17 on), and as plain https for copying.
 * Host and path only: nothing of the query or the fragment goes along, so nothing a page was opened with is carried
 * to the other browser. (A page on plain http, a test machine's, is opened the same way under `x-safari-http://`.)
 */
export function safariAddress(at: { protocol: string; host: string; pathname: string }): { open: string; plain: string } {
  const plain = `${at.protocol === "http:" ? "http" : "https"}://${at.host}${at.pathname}`;
  return { open: `x-safari-${plain}`, plain };
}

/**
 * Which of the two an "iphone" platform is, for a sentence that names the device: an iPad says so, or says it is a
 * Mac and has touch points. A Mac has none, and is not an iPad.
 */
export const isIpad = (userAgent: string, maxTouchPoints = 0): boolean =>
  /iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);

/**
 * Whether a share that landed on /share came from the shortcut of November: that one saves by
 * opening this page with the address in `url`. An iPhone has no other way to this page with one
 * (it cannot share to an installed web app), so on an iPhone the parameter alone tells it.
 */
export function fromOldShortcut(search: string, platform: Platform): boolean {
  if (platform !== "iphone") return false;
  try {
    return !!new URLSearchParams(search).get("url")?.trim();
  } catch {
    return false;
  }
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

/**
 * How the published shortcut saves, by the optional `way` of latest.json. "web": it opens this site's `/save` page
 * with what was shared, and the browser's own session saves it; it is no device of the account, asks for no approval
 * and keeps nothing on the phone. "device": the shortcut there has always been, which saves by itself as a device of
 * the account once it was allowed. "paste": it saves by itself too, but is allowed where it is installed: the install
 * page hands the signed-in owner a save code (the credential of a new device that may only save), and the shortcut asks
 * for it once, when it is added (internal-qa#196). "connect": as "paste" in everything but how the shortcut comes by
 * the save code: it asks nothing when it is added; the page puts the code on the clipboard at the press that adds the
 * shortcut, and the shortcut takes it from there the first time it is run with nothing handed to it (a tap on it in the
 * Shortcuts app) and keeps it in a small file of its own. Only the exact words "web", "paste" and "connect" are those
 * three; no field, or anything else, is "device".
 */
export type SavesBy = "web" | "device" | "paste" | "connect";
export function wayOf(latest: unknown): SavesBy {
  const way = (latest as { way?: unknown } | null)?.way;
  return way === "web" || way === "paste" || way === "connect" ? way : "device";
}
/** Whether the published shortcut is one that is given a save code on the install page, whichever way it takes it. */
export const givenCode = (way: SavesBy): boolean => way === "paste" || way === "connect";

/** What the entry reads of what the site published: Apple's share link, when there is one, and how the shortcut saves. */
export interface Published {
  icloud: string | null;
  way: SavesBy;
  /**
   * The file could not be read: the request for it failed, the answer was not a 200 (anything but a 2xx), or what
   * came is not the file. Which shortcut is out is then not known, and nothing that would put a shortcut on the phone
   * is drawn (web#429): not the install button, not the download in a fold. `icloud` and `way` are what a file that
   * says neither would give; they are not something the site said, and no entry is drawn by them.
   */
  unread: boolean;
}
/** What stands in for the file where it was not read, and on a device that does not ask for it. */
export const UNREAD: Published = { icloud: null, way: "device", unread: true };
/**
 * What the entry takes from the file once it came and was read as JSON (`null`: the answer was not a 200). Only an
 * object is the file: nothing, a list, a bare word or a number is as a file that could not be read.
 */
export function publishedOf(latest: unknown): Published {
  if (latest === null || typeof latest !== "object" || Array.isArray(latest)) return UNREAD;
  return { icloud: icloudOf(latest), way: wayOf(latest), unread: false };
}
/**
 * Whether the card on Today has its second step, "save your first one", for what the site published: only where the
 * file was read, and the shortcut it names saves once it is installed. Not "web": that one saves through the page, and
 * the card stays at its first step. Not "connect": it saves nothing before its own first run. And not where the file
 * could not be read (web#418): the shortcut that is out may be one of those two, and the step's button would begin a
 * save that a shortcut not yet connected can only answer with "not connected". The card then goes on saying what it
 * says once the install button was pressed: share from any app.
 */
export const showsTry = (site: Published): boolean => !site.unread && site.way !== "web" && site.way !== "connect";
/**
 * What becomes of the card when the site's answer comes after Today's list is on the page (web#429; user experience,
 * 2026-12-17). `pressed`: a press of the install button (or of "save your first one") is waited on.
 *
 * "holds": the card that asks someone to install is not put in this time. It is drawn the next time Today is come to,
 * or the page comes back to the front. With anything on the list the card stands under it and would move no item;
 * with an empty list it stands above the sentences of an empty day, and would push them down under someone reading.
 *
 * "fades": someone who pressed the install button is waiting for what comes next, and the page is not to say nothing
 * to them: their card is drawn the moment the answer comes, and comes in as the rows of a list do (`.enters`: the
 * fade and the 8 px of `ke-enter`, by the motion tokens; nothing moves where less motion is asked for).
 */
export const lateFor = (pressed: boolean): "holds" | "fades" => (pressed ? "fades" : "holds");

/**
 * How long the answer is waited for when the site is asked again while a reading is kept (web#444). Past it that
 * asking is given up, as one that could not read the file, and its request is dropped: the next asking sends a new
 * one and does not wait behind a request that never ends. An asking with nothing kept is waited for as long as it
 * takes, as it always was: nothing that installs is drawn while it is on its way.
 */
export const REREAD_MS = 5000;

/** The asking that is on its way, if one is. */
let asked: Promise<Published> | null = null;
let read: Published | null = null;
const told = new Set<(site: Published) => void>();
/** What the site published, as this visit last read it; null before, and after an asking that could not read it while nothing was kept. */
export const publishedNow = (): Published | null => read;
/**
 * Hears what every asking comes to, whoever asked (`usePublished`): what `published` hands out for it. All the parts
 * on a page follow the one reading that way, the ones that did not ask too. Returns the way to stop hearing.
 */
export function onPublished(tell: (site: Published) => void): () => void {
  told.add(tell);
  return () => void told.delete(tell);
}
/** Whether two readings say the same of the file. */
const sameFile = (a: Published, b: Published): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * One request for the file, and what it reads. `within`: how long its answer is waited for; without it, as long as it
 * takes. Where it is waited for only so long (a reading is kept, and the page has just come back to the front), a
 * request that itself failed is sent once more, at once and inside the same time: the moment a phone's browser is
 * back in front is the moment the network is most often away for one request. Only that: not a request that was
 * given up when the time ran out, and not one that was answered, whatever the answer (not a 200, not the file).
 */
function request(within?: number): Promise<Published> {
  const send = (signal?: AbortSignal): Promise<Response> => fetch(LATEST_PATH, { cache: "no-store", signal });
  const get = (signal?: AbortSignal): Promise<Published> =>
    (signal ? send(signal).catch((failed) => (signal.aborted ? Promise.reject(failed) : send(signal))) : send())
      .then((res) => (res.ok ? res.json() : null))
      .then(publishedOf, () => UNREAD);
  if (!within) return get();
  return new Promise<Published>((done) => {
    const stop = new AbortController();
    // Not a timer that asks: the one request's own time. Taken away when the answer comes.
    const over = setTimeout(() => {
      stop.abort();
      done(UNREAD);
    }, within);
    void get(stop.signal).then((p) => {
      clearTimeout(over);
      done(p);
    });
  });
}

/** Asks the site, keeps what comes of it, and tells every part that draws by it. */
function ask(): Promise<Published> {
  const kept = read;
  const asking: Promise<Published> = request(kept ? REREAD_MS : undefined).then((p) => {
    asked = null;
    // Not read: what is kept stays (web#444), and with nothing kept nothing is (web#428). Read, and the same as what
    // is kept: the kept one itself is handed out, so that nothing that draws by it is drawn anew.
    const now = p.unread ? (kept ?? p) : kept && sameFile(kept, p) ? kept : p;
    read = now.unread ? null : now;
    for (const tell of [...told]) tell(now);
    return now;
  });
  return (asked = asking);
}

/**
 * What the site published. Once read it is kept, and handed out without asking: what is drawn by it does not change
 * under someone while the page stays where it is. When the file could not be read (the request failed, the answer was
 * not a 200, what came is not the file) and nothing is kept, whoever asked is handed the stand-in, marked as not read,
 * and that is not kept (web#428): the next asking goes to the site again. While an asking is on its way, this one or
 * `publishedAgain`'s, the others share it and are handed what it comes to: once a new reading is on its way nothing
 * goes on by the one before it. Nothing here asks by itself: the parts that draw by it ask when they come onto the
 * page and each time the page comes back to the front (`usePublished`), never while the page stays where it is.
 */
export function published(): Promise<Published> {
  return asked ?? (read ? Promise.resolve(read) : ask());
}
/**
 * The site is asked once more, also where a reading is kept (web#444): when the page comes back to the front, and by
 * "try again". Until then a page opened before the site published another shortcut drew by the old file to the visit's
 * end, and its plain download fetched the new shortcut the old way. Read, the answer is what is kept from then on; the
 * same as what was kept, it is the kept one itself and nothing is drawn anew. Not read (as above, or no answer within
 * `REREAD_MS`) while a reading is kept: the reading stays, nothing on the page changes, and the next coming back asks
 * again. One that is halfway through installing comes back to the page at every step, and a moment without the
 * network is not to take the steps away; it costs one change seen a coming back later. Not read with nothing kept: as
 * `published`.
 */
export function publishedAgain(): Promise<Published> {
  return asked ?? ask();
}
/** The share link alone; null when there is none, and then the entry downloads the file instead. */
export const icloudLink = (): Promise<string | null> => published().then((p) => p.icloud);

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

/**
 * Whether what came in is the screen: the shortcut was handed no link and saved a picture of what was in front. Told
 * by the item's own kind, so it holds for every build of the shortcut. Not when the picture itself was left out (the
 * account had no room for it): the core then saves the entry without its bytes and marks it as having nothing to
 * read, and for a picture nothing else sets that mark.
 */
export const savedScreen = (item: { kind?: string; content_unavailable?: boolean }): boolean => item.kind === "image" && !item.content_unavailable;
/**
 * Whether what came in is a picture without its bytes: the account had no room for it, and the core saved an empty
 * entry in its place, named only by the words for "nothing could be read". For a picture nothing else sets that mark.
 * A core that refuses such a save makes no entry at all, so nothing is seen to come in and this is never so.
 */
export const pictureLeftOut = (item: { kind?: string; content_unavailable?: boolean }): boolean => item.kind === "image" && !!item.content_unavailable;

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

// ---------------------------------------------------------------- what of the iPhone's entry shows on this device
/**
 * Whether the iPhone's card on Today, and the note under an old shortcut's share, show on a device
 * that was never told either way. False, and meant to stay so: the page cannot know whether a phone
 * already has the shortcut, so neither is put in front of everyone (decided for web#136). A device
 * opened once with the address below has them.
 */
export const IPHONE_ENTRY_DEFAULT = false;
/**
 * Whether the standing part in Account shows on such a device. True: that is where the way to
 * install is found, with no address to know. Only a device told off by the address is without it.
 */
export const IPHONE_SECTION_DEFAULT = true;

/**
 * Whether "can't install it?" has its third part: installed, and the shortcut is not in the Share
 * menu. Off until someone has seen what the menu's "Edit Actions" is called, and where it is, on
 * the newest system.
 */
export const HELP_SHARE_MENU = false;
/**
 * The address parameter that tells this device: `?install-entry=on` (it has the card on Today too),
 * `?install-entry=off` (it has neither the card nor the part in Account).
 */
export const GATE_PARAM = "install-entry";
/**
 * Where the device keeps what it was told. Not the name this had while the entry was being tried:
 * what was kept under that one is neither read nor carried over, so that a phone let in then starts
 * from the defaults like any other, and does not go on having the card (web#136). The old name is
 * written nowhere in the app any more; the tests name it, to put it on a device and see it ignored.
 */
const GATE = "ke.install.entry";

/**
 * What the device is told by the address it was opened with ("1" on, "0" off, null nothing), and
 * whether the entry shows given that, what was kept before, and the default.
 */
export function gateOf(search: string, keptBefore: string | null, byDefault = IPHONE_ENTRY_DEFAULT): { on: boolean; keep: "1" | "0" | null } {
  let asked: string | null = null;
  try {
    asked = new URLSearchParams(search).get(GATE_PARAM);
  } catch {
    /* not a query string: nothing asked */
  }
  const keep = asked === "on" ? "1" : asked === "off" ? "0" : null;
  const known = keep ?? keptBefore;
  return { on: known === "1" ? true : known === "0" ? false : byDefault, keep };
}

let gate: { card: boolean; section: boolean } | null = null;
/** What shows on this device. Read once per visit, from the address and what the device kept; the two differ only in their default. */
function gateNow(): { card: boolean; section: boolean } {
  if (gate !== null) return gate;
  if (typeof location === "undefined") return { card: IPHONE_ENTRY_DEFAULT, section: IPHONE_SECTION_DEFAULT };
  let before: string | null = null;
  try {
    before = localStorage.getItem(GATE);
  } catch {
    /* storage unavailable: the address alone decides, for this visit */
  }
  const { on, keep } = gateOf(location.search, before);
  if (keep) {
    try {
      localStorage.setItem(GATE, keep);
    } catch {
      /* known for this visit only */
    }
  }
  return (gate = { card: on, section: gateOf(location.search, before, IPHONE_SECTION_DEFAULT).on });
}
/** True when the iPhone's card on Today, and the note under an old shortcut's share, show on this device: it was told on. */
export function iphoneEntryOn(): boolean {
  return gateNow().card;
}
/** True when the standing part in Account shows on this device, on an iPhone: it was not told off. */
export function iphoneSectionOn(): boolean {
  return gateNow().section;
}
// Read when the app starts, so that the address counts whichever page it leads to.
if (typeof window !== "undefined") gateNow();

/**
 * The site is asked what it published as the app starts (`main.tsx`), on an iPhone that has the card on Today: the
 * card that asks to install is not put in once Today's list is on the page (web#429), so the answer is to be there
 * first. Asked here it is on its way before the session and the list are, and is most often there when Today is
 * drawn. A device without the card asks nothing here (the part in Account asks when it is come to).
 */
export function askAtStart(): void {
  if (platformOf(navigator.userAgent, navigator.maxTouchPoints) === "iphone" && iphoneEntryOn()) void published();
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
// ---------------------------------------------------------------- the note on /share, on this device
const OLD_CLOSED = "ke.install.old.closed";
const OLD_SHOWN = "ke.install.old.shown";
/** How many times the note under an old shortcut's share is shown on a device where "not now" was never pressed. */
export const OLD_NOTE_TIMES = 3;
/** Whether the note is shown once more: not after "not now", and not after it was shown `OLD_NOTE_TIMES` times. */
export function oldNoteShows(closed: boolean, shown: number): boolean {
  return !closed && !(shown >= OLD_NOTE_TIMES);
}
const oldShown = (): number => {
  const n = Number(keptText(OLD_SHOWN) ?? "0");
  return Number.isInteger(n) && n > 0 ? n : 0;
};
/** Whether this device is told once more that there is a quicker way than the old shortcut. */
export const oldNoteDue = (): boolean => oldNoteShows(keptText(OLD_CLOSED) === "1", oldShown());
/** The note was shown once more on this device. */
export const noteOldShown = () => keep(OLD_SHOWN, String(oldShown() + 1));
/** "Not now" was pressed on the note: it is not shown on this device again. */
export const closeOldNote = () => keep(OLD_CLOSED, "1");
/**
 * What the note under an old shortcut's share is, by what the site published and whether this device manages the
 * account (web#438; user experience, 2026-12-17).
 *
 * "none": not drawn. Before the site's answer; where the file could not be read (web#429); where the published
 * shortcut itself saves by opening a page of this site (`way` "web": the sentence would not be true); and, where the
 * published shortcut is given a save code, on a device that does not manage the account: one that may only save has
 * no Account at all, and one that may only read would be led to a part that says to use another device.
 *
 * "leads": the published shortcut is given a save code (`way` "connect" or "paste"). The note's button installs
 * nothing: a shortcut put on the phone from here would have no code, and could only say that it is not connected. It
 * leads to the part in Account, where the install hands over the code and says every step. Apple's share link in the
 * file changes nothing of this: by that link too the shortcut would come without its code.
 *
 * "installs": the shortcut that saves by itself once it was allowed (no `way`, or a word that is none of the three).
 * The button installs it as it always did: Apple's share link when the file names one, else the file.
 */
export type OldNote = "none" | "leads" | "installs";
export function oldNoteFor(site: Published | undefined, manages: boolean): OldNote {
  if (!site || site.unread || site.way === "web") return "none";
  if (!givenCode(site.way)) return "installs";
  return manages ? "leads" : "none";
}

// ---------------------------------------------------------------- the part in Account, come to by its own address
/**
 * What the address of Account ends with when it is the standing part "install on your phone" that is come to: the
 * note under an old shortcut's share leads there (web#438). The part is then brought to the top of the screen and
 * its heading is given the focus (`InstallSection`). Any other address of Account is as it always was: the page from
 * its top, with the focus where it was.
 */
export const INSTALL_PART = "install";
/** Whether an address's fragment (`location.hash`) is that part's. */
export const comesToInstall = (hash: string): boolean => hash === `#${INSTALL_PART}`;

/** How long a press of the button is waited on. After that, an item coming in is no longer taken for its first save. */
export const PRESS_TTL_MS = 30 * 60 * 1000;
/** How far the page's clock and the core's may differ when something is taken for "since the button was pressed". */
export const CLOCK_SLACK_MS = 5000;
const OWN = "ke.install.own";

/** Whether a kept press still counts at `now`: it is a time, not in the future, and not older than `PRESS_TTL_MS`. */
export function pressCounts(at: string | null, now: number): boolean {
  if (!at) return false;
  const then = Date.parse(at);
  return Number.isFinite(then) && then <= now + CLOCK_SLACK_MS && now - then <= PRESS_TTL_MS;
}
/**
 * When the install button was first pressed on this device and nothing has come in since, as an ISO
 * time; null when it never was, or was too long ago to count. Kept on the device, not in the page:
 * the owner may come back in another tab, or to a page loaded anew.
 */
export function pressedAt(now = Date.now()): string | null {
  const at = keptText(PRESSED);
  return pressCounts(at, now) ? at : null;
}
/** Bumped at each press, so that the card starts looking for what comes in. */
export const pressed = createStore(0);
/** The button was pressed now. The first press that still counts is the one kept: what came in after it counts. */
export function notePressed(now = new Date()) {
  if (!pressedAt(now.getTime())) {
    keep(PRESSED, now.toISOString());
    keep(OWN, "");
  }
  pressed.set((n) => n + 1);
}
/** The items this page itself saved since the press: they did not come through the Share menu. */
export const ownSaves = (): string[] => (keptText(OWN) ?? "").split(",").filter(Boolean);
/** This page saved an item (its own save button, not the Share menu). Only kept while a press is waited on. */
export function noteOwnSave(id: string | null | undefined) {
  if (!id || !pressedAt()) return;
  keep(OWN, [...ownSaves(), id].join(","));
}

/** What was found to have happened since the press: an item came in, or the shortcut ran and what it saved was already there. */
export type Found<T> = { kind: "saved"; item: T } | { kind: "known" };
/**
 * What happened since the button was pressed at `at`. An item that came in since then, other than
 * the ones this page saved itself, is the first save: any device that can read Today sees that.
 * Without one, a shortcut of the account used since then (`devices`, which only the manage tier is
 * shown; null otherwise) means it saved something that was already there. Null: nothing yet.
 */
export function foundSince<T extends { id: string; created_at: string }>(items: T[], devices: Device[] | null, at: string, own: string[] = []): Found<T> | null {
  const since = new Date(Date.parse(at) - CLOCK_SLACK_MS).toISOString();
  const item = newestSince(items.filter((i) => !own.includes(i.id)), since);
  if (item) return { kind: "saved", item };
  return devices && shortcutSince(devices, since) === "used" ? { kind: "known" } : null;
}

// ---------------------------------------------------------------- the first save, by a button
/** The address the "save your first one" button saves. The site's own front page, until there is something better for a newcomer. */
export const TRIAL_URL = "https://www.keepessence.app/";
/**
 * How that button gets the address saved: it opens the system's Share sheet with the address, and the owner picks
 * the shortcut there, under whatever name it has on this phone. It is the one way: the other was an address that
 * ran the shortcut by the name it was published under, with the address as its input, and a card named otherwise
 * (a second download gets a number) was not found by it (internal-qa#196). No address is built for this button.
 */
export type FirstSaveWay = "share";
export const FIRST_SAVE_WAY: FirstSaveWay = "share";
/** Whether this browser can open the system's Share sheet. Where it cannot, the button is not drawn: there is no other way for it. */
export const canShare = (): boolean => typeof navigator !== "undefined" && typeof (navigator as Navigator & { share?: unknown }).share === "function";
/**
 * The address that opens the Shortcuts app and names no shortcut (Apple's user guide: it opens the app as it was
 * last left). The one address of the Shortcuts app this site knows. Where the shortcut takes its save code by itself
 * (`way` "connect"), this is where "Connect" goes once the code is on the clipboard; the owner then runs the shortcut
 * there, from its card, which is the way the first connecting goes. The approval page's button goes there too, for
 * the shortcut that asked to be allowed. Not by its name: the name a shortcut gets in the library is the name of the
 * file it was added from, and Safari puts a number after the name of a download when Downloads holds a file of that
 * name already. So whoever downloaded it before is given "存入 KeepEssence 2", and an address with the published
 * name finds nothing there (the seventh window: the card was "存入 KeepEssence 11", and Shortcuts said "Could not
 * find the shortcut"; internal-qa#196 c7787813767). Whether Safari asks before it opens the app is not measured.
 */
export const SHORTCUTS_APP = "shortcuts://";

/** Whether two addresses are the same page: host, path (a slash at the end aside) and query. */
export function sameAddress(a: string | null | undefined, b: string): boolean {
  const parts = (v: string) => {
    const at = new URL(v);
    return `${at.host.toLowerCase()}${at.pathname.replace(/\/+$/, "")}${at.search}`;
  };
  try {
    return parts(a ?? "") === parts(b);
  } catch {
    return false;
  }
}

const TRIED = "ke.install.tried";
const TRIAL = "ke.install.trial";
/** When "save your first one" was first pressed on this device, while that still counts (as a press of the install button does). */
export function triedAt(now = Date.now()): string | null {
  const at = keptText(TRIED);
  return pressCounts(at, now) ? at : null;
}
/** Bumped at each press of "save your first one", so that the card looks for what comes in. */
export const tried = createStore(0);
export function noteTried(now = new Date()) {
  if (!triedAt(now.getTime())) keep(TRIED, now.toISOString());
  tried.set((n) => n + 1);
}
/** What is waited on since: the install button's press, or without one the press of "save your first one". */
export const waitingSince = (now = Date.now()): string | null => pressedAt(now) ?? triedAt(now);

/**
 * Whether an item that came in is the one this device put there by "save your first one": that
 * button was pressed here (`at`), the item came in after it, and its address is the one the button
 * saves. Anything else is the owner's own.
 */
export function isTrial(item: { url?: string | null; created_at: string }, at: string | null, url: string = TRIAL_URL): boolean {
  if (!at || !sameAddress(item.url, url)) return false;
  return item.created_at >= new Date(Date.parse(at) - CLOCK_SLACK_MS).toISOString();
}

/**
 * The trial item the owner has not yet said to delete or keep: its id, kept on the device so that
 * the card asking about it is there on every load until they do. Null when there is none.
 */
export const trial = createStore<string | null>(typeof localStorage === "undefined" ? null : keptText(TRIAL) || null);
// Another tab of this browser took the item for the trial, or answered about it (the page at `/save` opens in a tab of
// its own, and "Today" from there is that tab): this tab's card follows what the device keeps.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === TRIAL) trial.set(e.newValue || null);
  });
}
export function keepTrial(id: string) {
  keep(TRIAL, id);
  // The press has done its work: a later item with the same address is not taken for another trial.
  keep(TRIED, "");
  trial.set(id);
}
export function endTrial() {
  keep(TRIAL, "");
  trial.set(null);
}

/** What an item is called where there is room for a few words: its title, else its site, else the host of its address. */
export function nameOf(item: { title?: string | null; site?: string | null; url?: string | null }): string {
  if (item.title?.trim()) return item.title.trim();
  if (item.site?.trim()) return item.site.trim();
  try {
    return new URL(item.url ?? "").hostname;
  } catch {
    return "";
  }
}

// That this device has seen an item come in through the shortcut is kept in install-saved.ts, which the page at `/save`
// shares: `savedOnce`, `noteSaved`.
export { codeDevices, noteSaved, noteSavedWithCode, savedOnce };
/**
 * Whether this phone has the shortcut that is published, as far as the page has seen. Where that one is given a save
 * code (`way` "paste" or "connect"), a phone that was seen to save before has the older one: it is shown the two steps like a phone
 * that has none, with the line that says to delete the old one first, and not "installed" with the steps in a fold.
 */
export const hasPublished = (way: SavesBy): boolean => (givenCode(way) ? savedWithCode() : savedOnce());
/** Whether a shortcut of the account was used since the press at `at` (the clocks may differ a little). */
export const shortcutUsedSince = (devices: Device[], at: string): boolean =>
  shortcutSince(devices, new Date(Date.parse(at) - CLOCK_SLACK_MS).toISOString()) === "used";
/**
 * Whether the shortcut that is given a save code was seen to be used from this phone (web#297). `mine`: the ids of the
 * save-only devices this browser was handed a code of (`codeDevices`). With any, it is exact and has no time limit:
 * one of those devices was used, so the code is in a shortcut that saved with it; another phone of the account saving
 * with its own does not count. With none (the code was got in another browser of this phone, or the browser keeps
 * nothing), it is as before: a shortcut of the account was used since the press at `press`, which counts for
 * `PRESS_TTL_MS` and cannot tell this phone from another of the account.
 */
export function codeShortcutUsed(devices: Device[], mine: string[], press: string | null): boolean {
  if (mine.length) return devices.some((d) => mine.includes(d.id) && !!d.last_used_at);
  return !!press && shortcutUsedSince(devices, press);
}
/**
 * Whether a press was already waited on when the page the shortcut opens saw the first item in: the press is not later
 * than that moment. Both are this device's own clock. A press after it is someone installing again on a phone that has
 * it: nothing is owed to them.
 */
export function pressedBefore(pressed: string | null, lit: string | null): boolean {
  return !!pressed && !!lit && Date.parse(pressed) <= Date.parse(lit);
}
/**
 * The page the shortcut opens saw the first item in (`noteSavedByPage`) while the card on Today was waiting on a press:
 * the card promised to say when it is saved, so it still looks for that item and says so, once. A press made after
 * that moment does not bring the card back.
 */
export const stillToSay = (now = Date.now()): boolean => pressedBefore(waitingSince(now), unsaidSince());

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
