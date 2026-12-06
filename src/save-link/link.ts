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
  item_id?: string;
  /** The core's sentence, as it came. */
  message: string;
  /** The line under it (`nameOf`). */
  name: string;
  /** The address that was saved, when it is a link: "Go back" goes there. */
  url?: string;
  /** The save was taken back: the item was deleted from this page. */
  undone?: boolean;
}

/**
 * One opening of the address, kept for as long as the tab lives. `key` is the save's Idempotency-Key, the same for
 * every try, so a reload in the middle of a save, a second press or a sign-in in between is the same request to the
 * core and adds nothing twice. Once the core has answered, `result` says what happened: a reload, the way back and
 * coming back from the background show it and send nothing. `body` stays beside it only for a save this opening made,
 * which can be taken back and then saved back; for one that was there before it is let go. `cut`: the text was longer
 * than is taken.
 *
 * `open`: a try was sent and no answer of the core's came back, so the thing may be saved already. From then on only
 * the core can say that it is not.
 *
 * `held`: the tab had already saved one thing by itself when this one came, so this one is saved only when the user
 * presses "Save this".
 */
export interface Record {
  v: 1;
  mark: string;
  key: string;
  open?: boolean;
  cut?: boolean;
  /** Not the tab's first: it waits for "Save this" and is not sent before (`firstOrHeld`). */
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
 */
export function recordFor(asked: LinkBody | null, kept: Record | null, newKey: () => string, cut = false): Record | null {
  if (!asked) return kept;
  const mark = markOf(asked);
  if (kept && kept.mark === mark) return kept.result || kept.body ? kept : { ...kept, body: asked };
  return { v: 1, mark, key: newKey(), body: asked, ...(cut ? { cut: true } : {}) };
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
  return { v: 1, mark: record.mark, key: newKey(), body: record.body, ...(record.result.cut ? { cut: true } : {}) };
}

/** Where the tab keeps that it has saved one thing by itself already. It outlives the record ("Don't save" lets the record go). */
export const AUTO_KEY = "ke.save-link.auto";

export function autoUsed(keep: Keep | null): boolean {
  try {
    return keep?.getItem(AUTO_KEY) === "1";
  } catch {
    return false;
  }
}

export function markAuto(keep: Keep | null): void {
  try {
    keep?.setItem(AUTO_KEY, "1");
  } catch {
    /* nothing is kept: the page remembers it for as long as it is up */
  }
}

/**
 * One tab saves one thing by itself. The address is anyone's to write, and a site that holds the window can change
 * what follows `#` as often as it likes: without this, every change was one more item. `r` is what `recordFor` gave,
 * `kept` the tab's record before it, `used` whether the tab has saved by itself before (`autoUsed`, or any record
 * kept). The save the tab already has goes on as it is; a new one in a tab that has had its one is held until the
 * user presses "Save this". The shortcut opens a new page for every share, so it does not come here.
 */
export function firstOrHeld(r: Record, kept: Record | null, used: boolean): Record {
  if (kept && kept.key === r.key) return r;
  return used || kept ? { ...r, held: true } : r;
}

/** "Save this" was pressed: the record is one to send. */
export function released(record: Record): Record {
  const { held: _held, ...rest } = record;
  return rest;
}
