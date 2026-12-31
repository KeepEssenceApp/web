// The device's credential lives in browser storage and nowhere else. Nothing in the
// interface shows it, copies it or asks for it (rule B8).
import { createStore } from "./store";
import type { Device, Meta, Status, User } from "./types";

const KEY = "ke.credential";

export interface Session {
  signedIn: boolean;
  device: Device | null;
  user: User | null;
}

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export const session = createStore<Session>({ signedIn: !!read(), device: null, user: null });
export const meta = createStore<Meta | null>(null);
/** True while the latest daily digest is unread: one dot on its entry. */
export const digestUnread = createStore(false);
/** Whether that has been answered for this sign-in, by an answer or by a failure (web#532: the list of Today waits for it, a moment). */
export const digestAsked = createStore(false);
/** Bumped when something saved or handled elsewhere should make lists reload. */
export const refresh = createStore(0);
/**
 * The items a save's "Undo" has deleted (web#283). A list that was read before the delete leaves them out at once,
 * without waiting to be read again; one read after it does not have them anyway.
 */
export const undone = createStore<ReadonlySet<string>>(new Set());
/**
 * The items a deletion on the item's own page has deleted, in this page's life (web#857): the core has answered, and
 * "Deleted." is said. Today reads it when the item of an open card is gone from the list.
 */
export const deletedHere = new Set<string>();
/**
 * The status as the core last answered it, whoever asked (`api.status`): the mark on the settings' entry, the one line
 * under Today's title on a phone and the settings page read the assistants' trouble from it (web#282). Null until the
 * first answer of this session.
 */
export const statusSeen = createStore<Status | null>(null);

/** True right after the user deleted their account: the sign-in page says so, once. */
export const accountDeleted = createStore(false);

/** The account's email, which only the manage tier is told: the quiet line that leads to Account. */
export const accountEmail = createStore<string | null>(null);

export const credential = read;

// See internal-qa#228 c8014458021 and c8022760320.
const WHOSE = "ke.account";
const LEFT = "ke.left";
const printOf = (cred: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < cred.length; i++) h = Math.imul(h ^ cred.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
};
/** Whose `cred` is, as it was written down beside it; null when nothing says. */
function whose(cred: string | null): string | null {
  if (!cred) return null;
  try {
    const [print, id] = (localStorage.getItem(WHOSE) ?? "").split(" ");
    return print === printOf(cred) && id ? id : null;
  } catch {
    return null;
  }
}
const noteWhose = (cred: string, id: string) => {
  try {
    if (whose(cred) !== id) localStorage.setItem(WHOSE, `${printOf(cred)} ${id}`);
  } catch {
    /* storage unavailable */
  }
};
let own = read();
let mine = whose(own);
let leaving = false;
/** Bumped when this page goes on under a credential it took over: who it is is asked again (`App.tsx`). */
export const tookOver = createStore(0);
/** What a page that is about to be loaded again leaves for the page that comes after it. */
function leave(step: boolean) {
  try {
    if (mine && read()) sessionStorage.setItem(LEFT, JSON.stringify({ from: mine, step: step || wasLeft()?.step === true }));
  } catch {
    /* nothing is said afterwards */
  }
}
function wasLeft(): { from: string; step: boolean } | null {
  try {
    const left = JSON.parse(sessionStorage.getItem(LEFT) ?? "null");
    return left && typeof left.from === "string" ? { from: left.from, step: left.step === true } : null;
  } catch {
    return null;
  }
}
/**
 * Read once by the page that was loaded again, when it knows who it is (`user`; null: nobody is signed in). What it has
 * to say of it: null, nothing; "heard", it is someone else's page now; "step", and a step was held back for it.
 */
export function leftFor(user: string | null): "heard" | "step" | null {
  const left = wasLeft();
  try {
    sessionStorage.removeItem(LEFT);
  } catch {
    /* nothing to take away */
  }
  if (!left || !user || left.from === user) return null;
  return left.step ? "step" : "heard";
}
/** This page is loaded again, once, and nothing more is asked of the core from it. `step`: a request that changes something was held back for it. */
function loadAgain(step: boolean) {
  leaving = true;
  leave(step);
  try {
    location.reload();
  } catch {
    /* no page to load again */
  }
  return false;
}
/**
 * Whether this page may go on as it is. When it may not, it is loaded again, once, and nothing more is asked of the core
 * from it. `step`: asked for a request that changes something.
 */
export function pageStands(step = false): boolean {
  if (leaving) {
    if (step) leave(true);
    return false;
  }
  const now = read();
  if (now === own) return true;
  if (now !== null && mine !== null && whose(now) === mine) {
    own = now;
    tookOver.set((n) => n + 1);
    return true;
  }
  return loadAgain(step);
}
/** Who this page is, as the core says it: called when that is known. A page that turns out to be someone else's is loaded again; false then. */
export function knownAs(user: string): boolean {
  if (leaving) return false;
  // What was written down beside the credential was not so: it is put right, and the page is loaded again.
  if (mine !== null && mine !== user) return (loadAgain(false), own && noteWhose(own, user), false);
  mine = user;
  if (own) noteWhose(own, user);
  return true;
}
/** Called once, as the app starts. */
export function watchSession() {
  try {
    if (!own) sessionStorage.removeItem(LEFT);
    window.addEventListener("storage", (ev) => {
      if (ev.storageArea === localStorage && (ev.key === KEY || ev.key === null)) pageStands();
    });
  } catch {
    /* no window */
  }
}

let turn = 0;
/**
 * A number that changes each time this page signs in or out. An answer to something asked before the change belongs
 * to the session that asked: what the whole app shows (`statusSeen`) is kept only from the session that is here now.
 */
export const sessionTurn = () => turn;
const turned: (() => void)[] = [];
/**
 * `fn` is called each time this page signs in or out, once the number has changed. For what stands on the screen
 * whoever is signed in and was said to the session before: the notice at the top and what it has to press (web#283).
 */
export const onSessionTurn = (fn: () => void) => void turned.push(fn);
const nextTurn = () => {
  turn += 1;
  for (const fn of turned) fn();
};

export function keepSession(cred: string, device: Device, user: User) {
  nextTurn();
  own = cred;
  mine = user.id;
  noteWhose(cred, user.id);
  localStorage.setItem(KEY, cred);
  session.set({ signedIn: true, device, user });
}

export function dropSession() {
  nextTurn();
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(WHOSE);
  } catch {
    /* storage unavailable */
  }
  own = read();
  mine = null;
  digestUnread.set(false);
  digestAsked.set(false);
  statusSeen.set(null);
  accountEmail.set(null);
  session.set({ signedIn: false, device: null, user: null });
}

export const tier = () => session.get().device?.tier ?? null;
export const canManage = () => tier() === "manage";
export const canRead = () => tier() === "manage" || tier() === "read";
