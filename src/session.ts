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
/** Bumped when something saved or handled elsewhere should make lists reload. */
export const refresh = createStore(0);
/**
 * The items a save's "Undo" has deleted (web#283). A list that was read before the delete leaves them out at once,
 * without waiting to be read again; one read after it does not have them anyway.
 */
export const undone = createStore<ReadonlySet<string>>(new Set());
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

// See internal-qa#228 c8014458021.
let own = read();
let leaving = false;
/** Whether this page may go on as it is. When it may not, it is loaded again, once, and nothing more is asked of the core from it. */
export function pageStands(): boolean {
  if (leaving) return false;
  if (read() === own) return true;
  leaving = true;
  try {
    location.reload();
  } catch {
    /* no page to load again */
  }
  return false;
}
/** Called once, as the app starts. */
export function watchSession() {
  try {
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
  localStorage.setItem(KEY, cred);
  session.set({ signedIn: true, device, user });
}

export function dropSession() {
  nextTurn();
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
  own = read();
  digestUnread.set(false);
  statusSeen.set(null);
  accountEmail.set(null);
  session.set({ signedIn: false, device: null, user: null });
}

export const tier = () => session.get().device?.tier ?? null;
export const canManage = () => tier() === "manage";
export const canRead = () => tier() === "manage" || tier() === "read";
