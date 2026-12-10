// What the address `/save#u=…&t=…&x=…&s=sc` asks to be saved, and the record that keeps one opening of it to one save.
// Nothing here touches the page: the address and the storage are handed in, so all of it is checked in `tests/`.

/** The longest text taken from `x`, counted after decoding. What is beyond it is cut off. */
export const TEXT_MAX = 2000;
/** The contract's limits for a save's title and address. */
const TITLE_MAX = 300;
const URL_MAX = 2000;

/** What goes to `POST /v1/items` for this address. */
export interface LinkBody {
  kind: "link" | "text";
  url?: string;
  title?: string;
  text?: string;
  entry: string;
}

/**
 * The entry a save through this address is counted under, apart from every other one (`share`, `inbox`, …). The
 * contract takes any short string for `entry` and keeps no list of them. `s` says who made the address: `sc` is the
 * iPhone shortcut. Any other value, or none, is not passed on: the address is anyone's to write.
 */
export const entryOf = (s: string) => (s === "sc" ? "save-link-sc" : "save-link");
/** Whether it was the iPhone shortcut that made the address: once the core has answered such a save, this phone is known to have the shortcut. */
export const byShortcut = (body: Pick<LinkBody, "entry">): boolean => body.entry === entryOf("sc");

/** The parameters after `#`, percent-decoded. A `+` is a plus sign, not a space; a part that does not decode is taken as it came. */
function params(hash: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of hash.replace(/^#/, "").split("&")) {
    if (!part) continue;
    const at = part.indexOf("=");
    const name = at < 0 ? part : part.slice(0, at);
    const raw = at < 0 ? "" : part.slice(at + 1);
    let value = raw;
    try {
      value = decodeURIComponent(raw);
    } catch {
      /* as it came */
    }
    // The first one of a name counts: a second `u` cannot replace the one that was read.
    if (!out.has(name)) out.set(name, value);
  }
  return out;
}

/**
 * Only `http` and `https` addresses are taken, whatever else `u` holds. The same is asked before the page goes back to
 * one. What comes back is the address as the browser reads it (`href`), never the characters as they came: what is
 * saved, what is shown and where "Go back" goes are then one and the same address.
 */
export function webAddress(u: string): string {
  const text = u.trim();
  if (!text || text.length > URL_MAX || /\s/.test(text)) return "";
  try {
    const url = new URL(text);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname) return "";
    return url.href.length > URL_MAX ? "" : url.href;
  } catch {
    return "";
  }
}

/**
 * The host an address really goes to, as the browser reads it: for `https://a@b/` it is `b`. Shown as plain text
 * wherever the page offers to go to the address or names a link by its title, which is anyone's to write.
 */
export function hostOf(u: string): string {
  try {
    return new URL(u).host;
  } catch {
    return "";
  }
}

/** An address as it is shown: the host it really goes to and what follows it, without the scheme and without any name or password before `@`. */
export function shownAddress(u: string): string {
  try {
    const url = new URL(u);
    return `${url.host}${url.pathname}${url.search}${url.hash}`.replace(/\/$/, "");
  } catch {
    return u.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  }
}

/**
 * What the address asks for, or null when it brings nothing to save. With an address in `u` it is a link, and `x` goes
 * with it as the text the sender already has. With `x` alone it is a piece of text. A `u` that is not an `http` or
 * `https` address is as good as none. An `x` that is the address in `u` over again, character for character, is not
 * a text of its own (the shortcut puts all it was handed into `x`): the link goes without `text`.
 */
export function readLink(hash: string): LinkBody | null {
  const p = params(hash);
  const given = (p.get("u") ?? "").trim();
  const url = webAddress(given);
  const title = (p.get("t") ?? "").trim().slice(0, TITLE_MAX) || undefined;
  const text = (p.get("x") ?? "").trim().slice(0, TEXT_MAX);
  const entry = entryOf(p.get("s") ?? "");
  if (url) return { kind: "link", url, title, text: (text !== given && text !== url && text) || undefined, entry };
  if (text) return { kind: "text", text, title, entry };
  return null;
}

/** The names the address is read by. */
const NAMES = ["u", "t", "x", "s", "c"];

/**
 * True when the address says it was sent and brings nothing to save: there is something after `#`, at least one of the
 * names this page reads is in it (`#u=&t=&x=&s=sc`, the shortcut with empty hands), and `readLink` finds nothing. An
 * address with no `#` at all, or with only something else after it, says nothing of the kind: that is a reload or the
 * way back.
 */
export function cameEmpty(hash: string): boolean {
  const p = params(hash);
  return NAMES.some((name) => p.has(name)) && !readLink(hash);
}

/**
 * The names this site is reached by, beside the one the page is on now. An address of any of them is a page of
 * KeepEssence's own, whatever the port.
 */
export const OWN_HOSTS = ["keepessence.app", "www.keepessence.app"];

/**
 * True when the address goes to this site itself: to the host the page is on (`here`, the page's own host as it is handed in, the port
 * counted), or to one of `OWN_HOSTS`. The host is taken as the browser reads it, so capitals, a port that is the
 * scheme's own, a dot after the name and a name before `@` change nothing. Anything that is not an `http` or `https`
 * address is not one.
 */
export function ownAddress(u: string, here: string): boolean {
  const address = webAddress(u);
  if (!address) return false;
  const url = new URL(address);
  const bare = (name: string) => name.toLowerCase().replace(/\.$/, "");
  if (OWN_HOSTS.includes(bare(url.hostname))) return true;
  try {
    // `here` read the same way, so that `LOCALHOST:80` and `localhost` are one host.
    const at = new URL(`${url.protocol}//${here}`);
    return !!here && bare(url.hostname) === bare(at.hostname) && url.port === at.port;
  } catch {
    return false;
  }
}

/** What ends an address inside a sentence and is not part of it. */
const AFTER_ADDRESS = /[.,;:!?'"`)\]}>]+$/;

/**
 * The first web address in a piece of text, as the browser reads it, and the characters it was found as; null when
 * there is none. An address ends at the first character that is not plain ASCII: "https://a.example/b，看看" is the
 * address and words after it.
 */
function firstAddress(text: string): { url: string; found: string } | null {
  for (const found of text.matchAll(/https?:\/\/[!-~]+/gi)) {
    const url = webAddress(found[0].replace(AFTER_ADDRESS, ""));
    if (url) return { url, found: found[0] };
  }
  return null;
}

/**
 * True when what was asked to be saved is a page of this site: a link to it, or a text whose first address is one
 * (the shortcut puts all it was handed into `x`: the address alone, or a few words and the address, as
 * "KeepEssence https://keepessence.app/save"). Such a thing is not saved: it is this page, or another page of
 * KeepEssence, shared from the browser by mistake, and the core could fetch nothing from it. It is the same reading
 * as the clipboard's (`fromClipboard`), where the first address in a text is what is saved.
 */
export function ownPage(asked: LinkBody | null, here: string): boolean {
  if (!asked) return false;
  if (asked.kind === "link") return ownAddress(asked.url ?? "", here);
  return ownAddress(firstAddress(asked.text ?? "")?.url ?? "", here);
}

/** True when the address says, with `c=1`, that what it carries was read from the clipboard: the sentence then says "copied". */
export function copiedOf(hash: string): boolean {
  return params(hash).get("c") === "1";
}

/**
 * What the clipboard's text asks to be saved, or null when it holds nothing. An address, or the first address in a
 * piece of text, is a link, and the text around it goes with it as `x` does with `u`; anything else is a piece of
 * text, cut at `TEXT_MAX` (`cut` says so). `entry` is the one the page was opened under (`entryOf`).
 */
export function fromClipboard(clip: string, entry: string): { body: LinkBody; cut: boolean } | null {
  const all = clip.trim();
  if (!all) return null;
  const text = all.slice(0, TEXT_MAX);
  const first = firstAddress(all);
  if (first) {
    const alone = all === first.found || all === first.url;
    return { body: { kind: "link", url: first.url, title: undefined, text: alone ? undefined : text, entry }, cut: false };
  }
  return { body: { kind: "text", text, title: undefined, entry }, cut: all.length > TEXT_MAX };
}

/** True when the text in `x` was longer than `TEXT_MAX` and only its beginning is taken. */
export function textCut(hash: string): boolean {
  return (params(hash).get("x") ?? "").trim().length > TEXT_MAX;
}

/** The line shown under "saved": the title that came, else the address as it is shown (`shownAddress`), else the first line of the text. */
export function nameOf(body: LinkBody): string {
  if (body.title) return body.title;
  if (body.url) return shownAddress(body.url);
  const line = (body.text ?? "").split("\n").find((l) => l.trim())?.trim() ?? "";
  return line.length > 80 ? `${line.slice(0, 80)}…` : line;
}

/** A short mark of what was asked, so that the same address opened again in this tab is known without keeping its text. */
export function markOf(body: LinkBody): string {
  const s = JSON.stringify([body.kind, body.url ?? "", body.title ?? "", body.text ?? "", body.entry]);
  let a = 5381;
  let b = 52711;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = (a * 33) ^ c;
    b = (b * 33) ^ c;
  }
  return `${s.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}

/** How long the screen that says "saved" stays before the page tries to leave by itself. */
export const LEAVE_AFTER = 5000;

/** What `leaveByItself` needs of the document: its events, and whether the tab is in front. */
export interface Front {
  readonly visibilityState: string;
  addEventListener(type: string, heard: () => void, capture: boolean): void;
  removeEventListener(type: string, heard: () => void, capture: boolean): void;
}

/** Whatever counts as the screen being touched: a finger, a mouse, a key, a wheel. */
export const TOUCHES = ["pointerdown", "touchstart", "mousedown", "keydown", "wheel"];

/**
 * The screen that says "saved" leaves by itself: `leave` is called once, `after` milliseconds of the tab being in
 * front, unless the screen was touched anywhere before that; a touch ends it for good. Time in the background is not
 * counted: the clock stops there and goes on from where it was when the tab is in front again. Returns what stops it.
 */
export function leaveByItself(front: Front, leave: () => void, after = LEAVE_AFTER): () => void {
  let left = after;
  let since = 0;
  let clock: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    if (clock === undefined) return;
    clearTimeout(clock);
    clock = undefined;
    left -= Date.now() - since;
  };
  const end = () => {
    stop();
    for (const touch of TOUCHES) front.removeEventListener(touch, end, true);
    front.removeEventListener("visibilitychange", seen, true);
  };
  const go = () => {
    if (clock !== undefined || front.visibilityState !== "visible") return;
    since = Date.now();
    clock = setTimeout(() => {
      end();
      leave();
    }, Math.max(left, 0));
  };
  function seen() {
    if (front.visibilityState === "visible") go();
    else stop();
  }
  for (const touch of TOUCHES) front.addEventListener(touch, end, true);
  front.addEventListener("visibilitychange", seen, true);
  go();
  return end;
}

/** What became of a save the core answered. */
export interface Result {
  status: "saved" | "duplicate";
  /** What was saved, a link or a piece of text: the sentence names it. */
  kind?: "link" | "text";
  /** Only the beginning of the text was saved (`textCut`). */
  cut?: boolean;
  /** It was read from the clipboard (`copiedOf`, or "Paste and save"): the sentence says "copied". */
  copied?: boolean;
  item_id?: string;
  /** The core's sentence, as it came. */
  message: string;
  /** The line under it (`nameOf`). */
  name: string;
  /** The address that was saved, when it is a link: "Go back" goes there. */
  url?: string;
  /**
   * It came with a title (`body.title`): it was shared from a page that was being read, and only then is "Go back"
   * offered. One the page pasted itself has none, and neither has a record a tab kept from before this was written.
   */
  titled?: boolean;
  /** The save was taken back: the item was deleted from this page. */
  undone?: boolean;
}

/**
 * What the page keeps of a save the core answered (`answer`), for the record `r` and what was sent (`body`). `titled`
 * follows the title: there with one, absent without. "Save it back" sends the same `body`, so it is there again.
 */
export function resultOf(r: Pick<Record, "cut" | "copied">, body: LinkBody, answer: { status: Result["status"]; item_id?: string; message: string }): Result {
  return {
    status: answer.status,
    kind: body.kind,
    ...(r.cut ? { cut: true } : {}),
    ...(r.copied ? { copied: true } : {}),
    item_id: answer.item_id,
    message: answer.message,
    name: nameOf(body),
    ...(body.url ? { url: body.url } : {}),
    ...(body.title ? { titled: true } : {}),
  };
}

/**
 * One opening of the address, kept for as long as the tab lives. `key` is the save's Idempotency-Key, the same for
 * every try, so a reload in the middle of a save, a second press or a sign-in in between is the same request to the
 * core and adds nothing twice. Once the core has answered, `result` says what happened: a reload, the way back and
 * coming back from the background show it and send nothing. `body` stays beside it only for a save this opening made,
 * which can be taken back and then saved back; for one that was there before it is let go. `cut`: the text was longer
 * than is taken. `copied`: it came from the clipboard.
 *
 * `open`: a try was sent and no answer of the core's has come back: it is on its way, or it failed with nothing of the
 * core's said. The thing may be saved already, and only the core can say that it is not.
 *
 * `held`: this one came while the one before it was still `open`, or within `HOLD_AFTER` of the tab's last save going
 * out, so it is saved only when the user presses "Save this" (`sentOrHeld`).
 */
export interface Record {
  v: 1;
  mark: string;
  key: string;
  open?: boolean;
  cut?: boolean;
  /** It was read from the clipboard, by the sender (`copiedOf`) or by "Paste and save". */
  copied?: boolean;
  /** It waits for "Save this" and is not sent before (`sentOrHeld`). */
  held?: boolean;
  body?: LinkBody;
  result?: Result;
}

export const RECORD_KEY = "ke.save-link";

/** The part of `sessionStorage` used here. It may refuse (private browsing, storage turned off): then nothing is kept. */
export type Keep = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function readRecord(keep: Keep | null): Record | null {
  try {
    const r = JSON.parse(keep?.getItem(RECORD_KEY) ?? "null") as Record | null;
    if (!r || r.v !== 1 || typeof r.mark !== "string" || typeof r.key !== "string") return null;
    const done = r.result && (r.result.status === "saved" || r.result.status === "duplicate") && typeof r.result.message === "string";
    const waiting = r.body && (r.body.kind === "link" || r.body.kind === "text");
    return done || waiting ? r : null;
  } catch {
    return null;
  }
}

/** True when the record is really kept: only then may the address lose what it carries before the save is answered. */
export function writeRecord(keep: Keep | null, record: Record): boolean {
  try {
    if (!keep) return false;
    const text = JSON.stringify(record);
    keep.setItem(RECORD_KEY, text);
    return keep.getItem(RECORD_KEY) === text;
  } catch {
    return false;
  }
}

/**
 * The record this opening goes on with, or null when there is nothing to save and nothing was saved here before.
 * `asked` is what the address carries now (`readLink`), `kept` the tab's record. The same thing asked again in the
 * same tab (the way back to an address that still carries it, a reload before it was cleared) goes on with the record
 * it has, saved or not; something else is a new save under a new key. An address that carries nothing shows what the
 * tab's record says.
 *
 * `empty` (`cameEmpty`): the address says it was sent with nothing in it. That is a new coming, not a look back at the
 * last one, so a save the core has answered is not shown again as if it were this one's: there is no record to go on
 * with, and the page says nothing came. The tab's record is not touched by that, and an address with no `#` shows it
 * as before. A save that has no answer yet is another matter: it is still owed, so it goes on as it would have.
 */
export function recordFor(asked: LinkBody | null, kept: Record | null, newKey: () => string, cut = false, copied = false, empty = false): Record | null {
  if (!asked) return empty && kept?.result ? null : kept;
  const mark = markOf(asked);
  if (kept && kept.mark === mark) return kept.result || kept.body ? kept : { ...kept, body: asked };
  return { v: 1, mark, key: newKey(), body: asked, ...(cut ? { cut: true } : {}), ...(copied ? { copied: true } : {}) };
}

/**
 * The record once the core has answered: what happened stays. `body` is handed in for a save this opening made, so
 * that "Save it back" after "Undo" has what to save; without it, what was to be saved is let go.
 */
export function answered(record: Record, result: Result, body?: LinkBody): Record {
  return { v: 1, mark: record.mark, key: record.key, result, ...(body ? { body } : {}) };
}

/** A save taken back is saved back as a new save, under a new key: under the old one the core would answer with the item that is gone. */
export function savedBack(record: Record, newKey: () => string): Record | null {
  if (!record.result?.undone || !record.body) return null;
  return { v: 1, mark: record.mark, key: newKey(), body: record.body, ...(record.result.cut ? { cut: true } : {}), ...(record.result.copied ? { copied: true } : {}) };
}

/** How long after a save went out of this tab the next one is not sent by itself. */
export const HOLD_AFTER = 3000;

/** Where the tab keeps when a save last went out of it. It outlives the record ("Don't save" lets the record go). */
export const SENT_KEY = "ke.save-link.sent";

/** When a save last went out of this tab, in milliseconds; 0 when none did, or when the tab keeps nothing. */
export function lastSent(keep: Keep | null): number {
  try {
    const at = Number(keep?.getItem(SENT_KEY) ?? 0);
    return Number.isFinite(at) && at > 0 ? at : 0;
  } catch {
    return 0;
  }
}

export function markSent(keep: Keep | null, at: number): void {
  try {
    keep?.setItem(SENT_KEY, String(at));
  } catch {
    /* nothing is kept: the page remembers it for as long as it is up */
  }
}

/**
 * Whether what came is saved by itself or waits for "Save this". `r` is what `recordFor` gave, `kept` the tab's record
 * before it, `sent` when a save last went out of this tab (`lastSent`), `now` the time. The save the tab already has
 * goes on as it is. A new one is saved by itself, as the first was, except in two cases, where it is held:
 * the one before it is still `open` (on its way, or sent with no answer of the core's), or the tab's last save went out
 * less than `HOLD_AFTER` ago.
 *
 * The shortcut does come here: in a Safari that still has the `/save` tab of an earlier share, "Open URL" goes back to
 * that tab and only changes what follows `#` (measured on the iOS 27.0 simulator, web#161), so the second share must
 * be saved as the first was. The address is also anyone's to write, and a site that holds the window can change what
 * follows `#` as often as it likes: with this it gets one save every `HOLD_AFTER` at the fastest, each one said on the
 * screen with "Undo" beside it, and the core's rate limit behind it.
 */
export function sentOrHeld(r: Record, kept: Record | null, sent: number, now: number): Record {
  if (kept && kept.key === r.key) return r;
  const unanswered = !!kept && !kept.result && !!kept.open;
  // A clock that went backwards is taken as too soon.
  const soon = sent > 0 && now - sent < HOLD_AFTER;
  return unanswered || soon ? { ...r, held: true } : r;
}

/** "Save this" was pressed: the record is one to send. */
export function released(record: Record): Record {
  const { held: _held, ...rest } = record;
  return rest;
}
