import { Component, h, type Attributes, type ComponentClass, type FunctionComponent } from "preact";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { ApiError } from "./api";
import { sameComingBack, type FrontReport } from "./front";
import { createStore } from "./store";
import { onSessionTurn } from "./session";
import { t } from "./i18n";

// ---------------------------------------------------------------- loading
export interface Loaded<T> {
  data: T | undefined;
  error: string | null;
  status: number;
  /** The failure is the core's own answer (`ApiError.stated`), not a gateway's page or no answer at all. */
  stated: boolean;
  /** How many reads have failed and been shown so: it goes up when a read fails again, which leaves `error` as it was. */
  fails: number;
  reload: () => void;
  set: (next: T) => void;
  /**
   * Asks again without showing it: what is on the page stays until the answer differs, and a
   * failed attempt changes nothing. `changed` hears the new answer and the one before it.
   * With `showFailure` a failed attempt is not silent: it takes what is shown away and shows the
   * load error, as a load that failed does (Today, QA #116). Off unless a page asks for it.
   * When asks overlap, only the one started last may answer, success or failure, in whichever order they come back: an
   * answer to an earlier one is dropped (nothing shown changes, `changed` is not called). A load (a `reload`, a new `deps`) is
   * one of the reads in that order too: its answer is dropped when a read started after it has answered, and also when a
   * quiet ask with `showFailure` was started after it, answered or not, once the page has shown something. A load that comes
   * after a quiet ask outdates it, as before.
   */
  poll: (changed?: (next: T, prev: T | undefined) => void, options?: PollOptions) => void;
}

export interface PollOptions {
  showFailure?: boolean;
}

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]): Loaded<T> {
  const [state, setState] = useState<{ data?: T; error: string | null; status: number; stated?: boolean; fails?: number }>({ error: null, status: 0 });
  const [n, setN] = useState(0);
  const seq = useRef(0);
  // What is shown now, and the latest `fn`, for a quiet re-fetch (which is not tied to a render).
  const shown = useRef<T | undefined>(undefined);
  // Whether the page has shown anything yet, an answer or an error (a first load still on its way has not).
  const settled = useRef(false);
  const ask = useRef(fn);
  ask.current = fn;
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);
  const put = useCallback((data: T) => {
    shown.current = data;
    settled.current = true;
    setState({ data, error: null, status: 200 });
  }, []);
  // How many reads have failed on the page: a read that fails again leaves `error` as it was, and this tells the two apart.
  const failed = useRef(0);
  // The answer to a read that failed: nothing from before it is kept.
  const fail = useCallback((err: unknown) => {
    shown.current = undefined;
    settled.current = true;
    setState({ error: errText(err), status: err instanceof ApiError ? err.status : 0, stated: err instanceof ApiError && err.stated, fails: ++failed.current });
  }, []);
  // Every read, a load or a quiet ask, is numbered in the order it was started (`started`), and the number of the one whose
  // answer was last put on the page is kept (`answered`): a read that was started before it has nothing to add, and is dropped
  // when it comes back, success or failure (QA #116: an older refresh, answering after a newer quiet ask had failed, took the
  // error away and said "everything is handled", and the page had nothing left that asked again).
  const started = useRef(0);
  const answered = useRef(0);
  // The last read started that is certain to answer, whatever the answer is: a load, or a quiet ask that shows its failure
  // (a silent one that fails says nothing, so it cannot stand in for a load). A load that is not that one any more is dropped
  // even before the newer read has answered, so it cannot show what the newer one is on its way to correct, for as long as that
  // takes. Not while the page has shown nothing yet (`settled`): a first load is never dropped for a quiet ask (the page would
  // wait for an answer that is thrown away).
  const lastSure = useRef(0);
  useEffect(() => {
    const mine = ++seq.current;
    const order = ++started.current;
    lastSure.current = order;
    const may = () => mine === seq.current && order === lastSure.current && order > answered.current;
    fn().then(
      (data) => {
        if (!may()) return;
        answered.current = order;
        put(data);
      },
      (err) => {
        if (!may()) return;
        answered.current = order;
        fail(err);
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  const reload = useCallback(() => setN((x) => x + 1), []);
  // Setting the data by hand (an answer from the core, or an optimistic change) outdates any
  // load still on its way: its older answer must not undo what is shown now.
  const set = useCallback((data: T) => {
    seq.current++;
    put(data);
  }, []);
  // The quiet asks are also numbered among themselves (`asks`), apart from `seq`: a quiet ask does not outdate a load for good
  // (a page with no data yet would wait for an answer that is thrown away), and a load that comes after it does outdate it.
  const asks = useRef(0);
  const poll = useCallback((changed?: (next: T, prev: T | undefined) => void, options?: PollOptions) => {
    const at = seq.current;
    const mine = ++asks.current;
    const order = ++started.current;
    // A quiet ask that shows its failure is certain to answer: a load on its way, from before it, is not the page's last word.
    if (options?.showFailure && settled.current) lastSure.current = order;
    // Only the ask started last may answer, whether its answer is a success or a failure, and in whichever order the answers
    // arrive (QA #116: an older complete answer that landed after a newer failure said "everything is handled" for a list in
    // which an item had been added since). Also not: a load or a change made by hand since this one started, or a read
    // started after it that has answered.
    const latest = () => alive.current && at === seq.current && mine === asks.current && order > answered.current;
    ask.current().then(
      (data) => {
        if (!latest()) return;
        answered.current = order;
        const prev = shown.current;
        if (prev !== undefined && JSON.stringify(prev) === JSON.stringify(data)) return;
        put(data);
        changed?.(data, prev);
      },
      (err) => {
        // Silent unless the page asked otherwise: a failure nobody sees is not an answer, and a load on its way still may.
        if (!options?.showFailure || !latest()) return;
        answered.current = order;
        fail(err);
      },
    );
  }, []);
  return { data: state.data, error: state.error, status: state.status, stated: !!state.stated, fails: state.fails ?? 0, reload, set, poll };
}

/** How often a page that waits for an analysis asks again, and for how long it keeps asking. */
export const WATCH_EVERY_MS = 15000;
export const WATCH_FOR_MS = 20 * 60000;

/**
 * While `on`: calls `ask` about every 15 seconds as long as the page is visible, for at most
 * 20 minutes, and once whenever the browser tab becomes visible again. Nothing runs once `on`
 * is false (the thing waited for has arrived).
 */
export function useWatch(on: boolean, ask: () => void) {
  const latest = useRef(ask);
  latest.current = ask;
  useEffect(() => {
    if (!on) return;
    const began = Date.now();
    const timer = window.setInterval(() => {
      if (Date.now() - began > WATCH_FOR_MS) return window.clearInterval(timer);
      if (document.visibilityState === "visible") latest.current();
    }, WATCH_EVERY_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") latest.current();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [on]);
}

/**
 * Calls `ask` once each time the page comes back to the front, if `on` at that moment. That is when the browser tab, or
 * the app the page is in, is shown again after something else was (`visibilitychange` to visible), and when a page that
 * was left is brought back as it was left, not loaded again (`pageshow` of a kept page), and when the window has the
 * keyboard again after another window had it (`focus` after a `blur`, web#413): a window on a desktop that stood beside
 * or behind other windows was visible the whole time, so nothing above tells the page that someone is back at it, and
 * a list read the evening before stood there in the morning. A page that is loaded has just
 * asked: its first showing is not a coming back. No timer: nothing is asked while the page stays where it is.
 *
 * It listens whether `on` or not, and also hears the page go behind something else (`visibilitychange` to hidden) and be
 * left (`pagehide`). Every report is a coming back of its own, however soon after the last, except the second of the
 * two reports a browser gives for one coming back of a kept page (`sameComingBack`). A coming back while not `on` is
 * used up: whatever made it not `on` asks at a coming back itself, and `on` a moment later does not ask a second time
 * for the same one.
 */
export function useFront(on: boolean, ask: () => void) {
  const latest = useRef(ask);
  latest.current = ask;
  const wanted = useRef(on);
  wanted.current = on;
  useEffect(() => {
    // Whether the page was behind something else, or left, since the last report that counted.
    let away = document.visibilityState !== "visible";
    // The last report that counted, until the other report of the same coming back has been found.
    let last: FrontReport | null = null;
    const front = (by: FrontReport["by"]) => {
      if (document.visibilityState !== "visible") return void (away = true);
      const report = { at: Date.now(), by };
      if (sameComingBack(report, last, away)) return void (last = null);
      away = false;
      unfocused = false;
      last = report;
      if (wanted.current) latest.current();
    };
    const visible = () => front("visible");
    const kept = (ev: PageTransitionEvent) => {
      if (ev.persisted) front("shown");
    };
    const left = () => void (away = true);
    // The window gave the keyboard to another window: the page went behind something, though it may still be seen.
    // Getting it back is a coming back only after that: a page that is shown or visible again is given the keyboard
    // too, a moment before or after, and that is the same coming back (`sameComingBack`, or `unfocused` taken back
    // by the report that came first).
    let unfocused = false;
    const blurred = () => {
      unfocused = true;
      away = true;
    };
    const focused = () => {
      if (!unfocused) return;
      unfocused = false;
      front("focused");
    };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("pageshow", kept);
    window.addEventListener("pagehide", left);
    window.addEventListener("blur", blurred);
    window.addEventListener("focus", focused);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("pageshow", kept);
      window.removeEventListener("pagehide", left);
      window.removeEventListener("blur", blurred);
      window.removeEventListener("focus", focused);
    };
  }, []);
}

// One unbroken word: `server_error`, `save_messages.failed`, `ECONNRESET`, `Error`.
const A_CODE = /^[A-Za-z_][A-Za-z0-9_]*(?:[.:/-]+[A-Za-z0-9_]+)*$/;
// The phrases an error's status has: the ones registered for 4xx and 5xx, and the older spellings servers still send.
// The list is closed. How a message looks does not make its words a phrase: a figure first, capitals and no full stop
// are also how guidance such as `500 MB Required` or `HTTP 502 responses cannot be retried` is written.
const STATUS_PHRASES = [
  "Bad Request",
  "Unauthorized",
  "Payment Required",
  "Forbidden",
  "Not Found",
  "Method Not Allowed",
  "Not Acceptable",
  "Proxy Authentication Required",
  "Request Timeout",
  "Conflict",
  "Gone",
  "Length Required",
  "Precondition Failed",
  "Content Too Large",
  "URI Too Long",
  "Unsupported Media Type",
  "Range Not Satisfiable",
  "Expectation Failed",
  "Misdirected Request",
  "Unprocessable Content",
  "Locked",
  "Failed Dependency",
  "Too Early",
  "Upgrade Required",
  "Precondition Required",
  "Too Many Requests",
  "Request Header Fields Too Large",
  "Unavailable For Legal Reasons",
  "Internal Server Error",
  "Not Implemented",
  "Bad Gateway",
  "Service Unavailable",
  "Gateway Timeout",
  "HTTP Version Not Supported",
  "Variant Also Negotiates",
  "Insufficient Storage",
  "Loop Detected",
  "Not Extended",
  "Network Authentication Required",
  // Older spellings.
  "Payload Too Large",
  "Request Entity Too Large",
  "Request-URI Too Long",
  "Requested Range Not Satisfiable",
  "Unprocessable Entity",
  "Request Time-out",
  "Gateway Time-out",
  "Service Temporarily Unavailable",
];
// An HTTP status and nothing else, in any letter case: the number alone (`502`); the word HTTP, a version or none, and
// the number (`HTTP 502`, `HTTP/2 503`), with or without one of the phrases (`HTTP/1.1 502 Bad Gateway`); a 4xx or 5xx
// number and one of the phrases (`502 Bad Gateway`). Any other words after the number are the core's to word.
const A_PHRASE = `(?:${STATUS_PHRASES.map((phrase) => phrase.replace(/ /g, "[ \\t]+")).join("|")})`;
const A_STATUS = new RegExp(`^(?:\\d{3}|HTTP(?:/\\d+(?:\\.\\d+)?)?[ \\t]+\\d{3}(?:[ \\t]+${A_PHRASE})?|[45]\\d\\d[ \\t]+${A_PHRASE})$`, "i");
// An exception as it prints itself: its name, a colon, its words. `TypeError: …`, `DOMException: …`, `Error: …`.
const AN_EXCEPTION = /^(?:Uncaught (?:\(in promise\) )?)?[A-Za-z]*(?:Error|Exception):/;
// What each browser says of a request that did not get through, when that is all there is.
const NO_FETCH = /^(?:Failed to fetch|Load failed|NetworkError when attempting to fetch resource)\.?$/i;

/**
 * Whether what came as the core's sentence is only the machinery's own text, with nothing a reader can use: the
 * answer's own code or another bare code, an HTTP status, or an exception's or the browser's words (web#46). The whole
 * message is matched and never a part of it: a sentence that has a code, a status or an exception's words somewhere in
 * it is the core's to word, and is shown as it came. Which language it is in is not guessed.
 */
function machinery(message: string, code: string): boolean {
  return (
    message.toLowerCase() === code.trim().toLowerCase() ||
    A_CODE.test(message) ||
    A_STATUS.test(message) ||
    AN_EXCEPTION.test(message) ||
    NO_FETCH.test(message)
  );
}

/**
 * What to tell the user when something failed, and the only place that decides it: every page and `save.ts` say a
 * failure through this. The core's own sentence when it gave one, unchanged; the sentence for no connection when the
 * request got no answer; otherwise one plain sentence of the interface's. Never a code, a status or an exception's own
 * words: an answer that is not the core's (a gateway's page), one that cannot be read, the core's without a sentence,
 * or one whose "sentence" is only such text again has nothing in it that a reader can use (web#46).
 *
 * An answer with a status of 500 or more is said with the interface's sentence whatever came in it (web#212): it is
 * nothing the user did and there is nothing in it to act on, and the core's sentence for it names the core, a word of
 * ours. The status decides and no list of words does, so a new sentence of the core's or a gateway in between changes
 * nothing here. A 4xx sentence is still shown as it came.
 */
export function errText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 0) return t("common.offline");
    if (err.status >= 500) return t("common.failed");
    const said = err.message.trim();
    if (said && !machinery(said, err.code)) return err.message;
  }
  return t("common.failed");
}

/**
 * The core's own sentence for what it refused, when it gave one a reader can use; null when there is none: no answer,
 * an answer that is not the core's (a gateway's page), a 5xx, or the core's with only its code in it (`errText` gives
 * the interface's general sentence for those). A name the core refuses is said in these words (web#572): they say
 * what to change, where the interface's own sentence asks for Save to be pressed again, which would be refused again.
 */
export function refusedIn(err: unknown): string | null {
  if (!(err instanceof ApiError) || !err.stated) return null;
  const said = errText(err);
  return said === t("common.failed") ? null : said;
}

/**
 * For a control that waits on the core: `busy` names what is waiting from the press until the
 * answer, so the control can show it at once. A refusal is said in one sentence.
 */
export function useBusy(): [string | null, <R>(key: string, work: () => Promise<R>) => Promise<R | undefined>] {
  const [busy, setBusy] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);
  const run = useCallback(async <R,>(key: string, work: () => Promise<R>): Promise<R | undefined> => {
    setBusy(key);
    try {
      return await work();
    } catch (err) {
      sayError(err);
      return undefined;
    } finally {
      if (alive.current) setBusy(null);
    }
  }, []);
  return [busy, run];
}

export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const fn = () => setOn(m.matches);
    m.addEventListener("change", fn);
    fn();
    return () => m.removeEventListener("change", fn);
  }, [query]);
  return on;
}
export const PHONE = "(max-width: 760px)";
/** From this width the signed-in pages show a list and, beside it, what is open. */
export const WIDE = "(min-width: 1024px)";
/** Between a phone and the two columns: one column, and an item of Today slides in over it from the right (web#285). */
export const MID = "(min-width: 761px) and (max-width: 1023px)";
/** Swiping exists on touch screens only. */
export const isTouch = () => matchMedia("(pointer: coarse)").matches || (navigator.maxTouchPoints > 0 && matchMedia("(hover: none)").matches);

// ---------------------------------------------------------------- one-sentence feedback
export interface Said {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
  /**
   * More than one thing to press, in the order they are shown (web#283: "Undo" and "Write something" after a save).
   * Pressing one takes the notice away unless what it does has put another in its place, or changed this one (`busy`:
   * the press was taken and its answer is awaited; it cannot be pressed again meanwhile).
   */
  actions?: { id: string; label: string; run: () => void; busy?: boolean }[];
  /**
   * The group the sentence says the thing is in now (internal-qa#145). Its name stands in `text` from `at` on and can be
   * pressed there: `show` opens the group and brings the thing's row into view.
   */
  place?: { label: string; at: number; show: () => void };
  bad?: boolean;
  /** In the column beside a list the sentence is said whole, on as many lines as it needs, and is not cut to one. */
  whole?: boolean;
  /** It goes at a click on it on every screen, not only on a phone: for one that stays until the user takes it away. */
  tap?: boolean;
  /**
   * A part of `text` that gives way when the sentence is longer than its line (a title in the middle of it, web#828):
   * the sentence is one line, that part is cut with an ellipsis, and the words before and after it are whole.
   * `rest`: where a sentence of its own begins after that part's sentence has ended ("… . Please try again later.").
   * Where one line has not the room (English on a phone) it goes whole to a second line, and the first line is the
   * part's alone. `folds`: what follows may be long (the core's own sentence): it is never cut, it goes under on
   * any screen when the line has not the room, and takes as many lines as it needs.
   */
  cut?: { at: number; length: number; rest?: number; folds?: boolean };
  /** Something is awaited that is not ours to hurry (the system's own "Paste" on an iPhone): a turning mark stands before the words. */
  waiting?: boolean;
}
export const said = createStore<Said | null>(null);
let sayTimer = 0;
let lastId = 0;
/** Whether the notice that stands goes by itself. One that waits for something (`notice(…, null)`) does not. */
let timed = false;
const arm = (id: number, ms: number) => {
  clearTimeout(sayTimer);
  sayTimer = window.setTimeout(() => said.get()?.id === id && said.set(null), ms);
};
// A notice is said to the sign-in that is here. Signed out or in, it goes, and what it had to press goes with it:
// "Undo" holds the items of the account that was here, "Try again" what that account's clipboard had (web#283,
// found in review: the notice stood on the sign-in page, and was still there for the next account).
onSessionTurn(() => {
  clearTimeout(sayTimer);
  said.set(null);
});
/** Two notices of one millisecond are still two notices. */
const nextId = () => (lastId = Math.max(Date.now(), lastId + 1));
export function say(text: string, action?: Said["action"], bad = false, place?: Said["place"]): number {
  const id = nextId();
  said.set({ id, text, action, place, bad });
  timed = true;
  arm(id, action ? 8000 : 5000);
  return id;
}
/**
 * A notice with more to it than `say` gives (web#283): several things to press, a turning mark. `ms`: how long it
 * stays; null: until it is replaced or taken away by whoever put it there.
 */
export function notice(n: Omit<Said, "id">, ms: number | null = 8000): number {
  const id = nextId();
  said.set({ ...n, id });
  clearTimeout(sayTimer);
  timed = ms !== null;
  if (ms !== null) arm(id, ms);
  return id;
}
/** The notice that stands, changed where it stands: the same notice, with the time it has left (a button of it now waits). */
export function renotice(id: number, change: Partial<Omit<Said, "id">>) {
  const now = said.get();
  if (now?.id === id) said.set({ ...now, ...change });
}
/**
 * A notice does not go while it is being touched (a finger held on it, a press under way) or while the keyboard's or a
 * screen reader's focus is in it; let go, it counts again, six seconds from then (web#283). A page cannot ask whether a
 * screen reader is on: what it can see is that something in the notice has the focus.
 *
 * A press the browser takes for itself (`pointercancel`) is let go as well: the page hears nothing more of that finger,
 * not even when it lifts, so a notice that waited for it would never go. That is why, where a finger may be held on
 * it, nothing of the notice is the browser's to take a long press for (web#338; `Said` in ui.tsx).
 */
export const holdSaid = () => clearTimeout(sayTimer);
export const releaseSaid = () => {
  const now = said.get();
  if (now && timed) arm(now.id, 6000);
};
/**
 * A notice at the top of the screen stands under the first row of what is on the screen, and never over it (web#328):
 * a page's name with what stands beside it (Today's search and calendar); on a page that has no such row, its way back
 * (an item's page, a note, the month, and the item slid in from the right, whose way back is its "Close"); the head of
 * a conversation. With more than one on the screen (the item slid in over Today) it is under the lowest of them. A row
 * that has moved off the top of the screen leaves the notice at the top, where it always was.
 */
export const SAID_UNDER = ".page-title, .page > .back, .item-top, .chat-header";
/** How far down the screen those rows reach: the lowest bottom edge of the ones that are drawn; 0 with none of them on it. */
export const saidUnder = (rows: { height: number; bottom: number }[]) => rows.reduce((low, r) => (r.height > 0 ? Math.max(low, r.bottom) : low), 0);
/**
 * On a phone the notice lies over the top of the page (under the page's name since web#328, over the first of what
 * follows it), so there it is also taken away by hand (web#283 c7679248461): by a tap on it, or by a finger moved up on
 * it. What is pressed in it (Undo, Write something, Try again, the group's name) does what it does and is not a tap on
 * the notice. A finger held on it is not a tap either: that keeps it (`holdSaid`), as before.
 */
export const SAID_HOLD_MS = 500;
export const SAID_SWIPE_PX = 24;
/** `onButton`: the press was on something of the notice's own to press. `heldMs`: how long it lasted; null when that is not known. */
export const tapEndsSaid = (onButton: boolean, heldMs: number | null) => !onButton && (heldMs === null || heldMs < SAID_HOLD_MS);
/** How far the finger has moved since it was put on the notice: up by `SAID_SWIPE_PX` or more, and more up than across. */
export const swipeEndsSaid = (dx: number, dy: number) => -dy >= SAID_SWIPE_PX && -dy > Math.abs(dx);
/** The notice goes now, if it is still the one that was pressed. */
export const endSaid = (id: number) => {
  if (said.get()?.id !== id) return;
  clearTimeout(sayTimer);
  said.set(null);
};
/**
 * It is not known whether a change went through (web#574): said as words that explain, not as what went wrong, with
 * one thing to press, which looks again and sends nothing a second time. It stays until it is pressed or something
 * else is said; pressed, it stays while `look` reads, its button waiting.
 */
export function sayUnsure(text: string, label: string, look: () => void): number {
  const run = () => {
    renotice(id, { actions: [{ id: "look", label, run: () => {}, busy: true }] });
    look();
  };
  const id = notice({ text, whole: true, actions: [{ id: "look", label, run }] }, null);
  return id;
}
export const sayError = (err: unknown) => say(errText(err), undefined, true);
/**
 * Something went wrong with a thing that is not in front of the person any more, so the sentence names it:
 * `sentence(name)` gives the words, and the name in them is what gives way on a narrow line.
 */
export function sayErrorOf(name: string, sentence: (name: string) => string, folds = false): number {
  const text = sentence(name);
  // Where the name stands, asked of the sentence itself: the name's own letters may be in the words before it.
  const at = sentence("\u0000").indexOf("\u0000");
  const id = say(text, undefined, true);
  if (!name || at < 0) return id;
  // What follows the name and the marks that close it: from the first space after it ('". Please …', '": no
  // connection. …'), or after the Chinese full stop or colon that ends the name's own part (「…」没删成。…,
  // 「…」没删成：…). Nothing follows where that stop is the sentence's last letter.
  const closes = /^[^\s。：]*?(?:\s+|[。：])/.exec(text.slice(at + name.length));
  const from = closes ? at + name.length + closes[0].length : text.length;
  said.set({ ...said.get()!, cut: { at, length: name.length, rest: from < text.length ? from : undefined, folds: folds || undefined } });
  return id;
}
/** The user is correcting what was refused: the sentence that said so goes (QA #33). Other sentences stay. */
export const unsayError = () => {
  if (said.get()?.bad) said.set(null);
};

export async function copyTextQuiet(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // The other way: a text box made for the moment, selected, copied from and taken away. Selecting it takes the
    // keyboard, so what had it gets it back, if that is still on the page; else it would be left on nothing.
    const had = document.activeElement;
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    if (had instanceof HTMLElement && had !== document.body && had.isConnected) had.focus({ preventScroll: true });
  }
}
export async function copyText(text: string) {
  await copyTextQuiet(text);
  say(t("common.copied"));
}

export { compileRule, looksSecret } from "./secret";

// ---------------------------------------------------------------- files
export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Compress an image to WebP with the long edge at most `edge` px, at most `maxBytes`. Throws `Error("webp")` when the
 * browser cannot make a picture of the bytes (a damaged file, or one that only has the name of a picture): the browser's
 * own exception is English and says nothing the user can use, so the caller says its own sentence (QA #87).
 */
export async function toWebp(file: Blob, edge: number, maxBytes: number): Promise<Blob> {
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error("webp");
  });
  const scale = Math.min(1, edge / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  let out: Blob | null = null;
  for (const quality of [0.85, 0.7, 0.5, 0.3]) {
    out = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/webp", quality));
    if (!out) break;
    if (out.size <= maxBytes) break;
  }
  if (!out || out.type !== "image/webp") throw new Error("webp");
  return out;
}

export function downloadText(filename: string, text: string, type = "text/markdown") {
  downloadBlob(filename, new Blob([text], { type: `${type};charset=utf-8` }));
}

/** Hands the bytes to the browser as a download with this name. */
export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------- the visual viewport
/**
 * Where the screen really is, when something is pinned to it (a sheet above the keyboard): the layout
 * viewport minus what the keyboard covers, and the visual viewport's own left edge and width. Following only
 * the height and the bottom would leave a sheet where the layout viewport is while the visible part has moved
 * sideways (a zoom, the page panned to show a field), and the sheet then seems to drift left and right.
 * Null where the browser has no visual viewport: the sheet then keeps its CSS place.
 */
export interface Viewport {
  top: number;
  bottom: number;
  height: number;
  left: number;
  width: number;
}
export function useVisualViewport(on: boolean): Viewport | null {
  const [v, setV] = useState<Viewport | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!on || !vv) {
      setV(null);
      return;
    }
    let frame = 0;
    const read = () => {
      frame = 0;
      const root = document.documentElement;
      const next = {
        top: Math.max(0, Math.round(vv.offsetTop)),
        bottom: Math.max(0, Math.round(root.clientHeight - vv.height - vv.offsetTop)),
        height: Math.max(160, Math.round(vv.height - 12)),
        left: Math.max(0, Math.round(vv.offsetLeft)),
        width: Math.round(vv.width),
      };
      setV((p) => (p && p.top === next.top && p.bottom === next.bottom && p.height === next.height && p.left === next.left && p.width === next.width ? p : next));
    };
    // One read a frame: the events come in bursts while the keyboard slides.
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    vv.addEventListener("resize", schedule);
    vv.addEventListener("scroll", schedule);
    return () => {
      vv.removeEventListener("resize", schedule);
      vv.removeEventListener("scroll", schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [on]);
  return v;
}

/** The visible part of the screen, handed to the style sheet: where a layer pinned to it stands (the top input layer, web#280). */
export const viewportVars = (v: Viewport | null): Record<string, string> =>
  v ? { "--vv-top": `${v.top}px`, "--vv-bottom": `${v.bottom}px`, "--vv-height": `${v.height}px`, "--vv-left": `${v.left}px`, "--vv-width": `${v.width}px` } : {};

/**
 * A part of the page that is drawn again only when what it is given changes (each thing compared as it is, not looked
 * into), however often the page around it is drawn. What it reads by itself (a store) still draws it.
 */
export function still<P extends object>(Draw: FunctionComponent<P>): ComponentClass<P> {
  return class Still extends Component<P> {
    shouldComponentUpdate(next: P) {
      const was = this.props as Record<string, unknown>, now = next as Record<string, unknown>;
      for (const k in now) if (now[k] !== was[k]) return true;
      for (const k in was) if (!(k in now)) return true;
      return false;
    }
    render() {
      return h(Draw, this.props as P & Attributes);
    }
  };
}
