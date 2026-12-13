// The save code (internal-qa#196): the credential of a new device of the account that may only save, handed to the
// signed-in owner on the install page, on the spot, so that the shortcut can be given it once when it is added. No other
// page, no other browser and no approval page are part of it: the page asks for a device code as a shortcut would, allows
// it itself (this device manages the account) and collects what was granted. All three are operations the contract has.
//
// This is the one place where a credential leaves the page, to the clipboard, and it is not this device's own
// (`session.ts`): it is a save-tier one, made for the shortcut. It is never drawn on the page and never written to the
// browser's storage; it is held in memory for as long as this page lives, so that pressing the button again copies the
// same code and does not make one more device.
import { ApiError, api } from "./api";
import { session } from "./session";

/** The code held by this page, and whose it is: another account signing in on this page is not handed it. */
let held: { user: string; code: string } | null = null;
/** A device code that was made and perhaps allowed, whose grant has not been collected: asked for again before a new one is made. */
let open: { user: string; code: string; poll_secret: string } | null = null;
let coming: Promise<string> | null = null;

const owner = () => session.get().user?.id ?? "";

/** The code this page already holds for the account signed in, or null. */
export function heldSaveCode(): string | null {
  return held && held.user === owner() ? held.code : null;
}

async function collect(code: string, poll_secret: string): Promise<string | null> {
  const got = await api.pollCode(code, poll_secret);
  return got.status === "approved" && got.grant ? got.grant.credential : null;
}

async function issue(name: string): Promise<string> {
  const user = owner();
  // An earlier try was cut off after the code was allowed: what was granted is collected, not made a second time.
  if (open && open.user === user) {
    const { code, poll_secret } = open;
    try {
      const got = await collect(code, poll_secret);
      if (got) {
        open = null;
        held = { user, code: got };
        return got;
      }
    } catch (err) {
      // No answer: it may still be collected at the next try. Any answer of the core's: that code is over.
      if (err instanceof ApiError && err.status === 0) throw err;
      open = null;
    }
  }
  const made = await api.newShortcutCode(name);
  open = { user, code: made.code, poll_secret: made.poll_secret };
  try {
    await api.approveCode(made.code, "save");
  } catch (err) {
    // Refused by the core: nothing was made. With no answer it is not known, and the next try asks.
    if (err instanceof ApiError && err.status !== 0) open = null;
    throw err;
  }
  const got = await collect(made.code, made.poll_secret);
  if (!got) throw new ApiError(0, "offline", "");
  open = null;
  held = { user, code: got };
  return got;
}

/**
 * The save code for the account signed in: the one this page holds, else a new one. `name` is what the new device is
 * called in the account's list of devices. Two presses at once are one request.
 */
export function saveCode(name: string): Promise<string> {
  const have = heldSaveCode();
  if (have) return Promise.resolve(have);
  coming ??= issue(name).finally(() => void (coming = null));
  return coming;
}

/**
 * Puts `text`, which may still be on its way, on the clipboard. True: it is there. False: the text came, and the
 * browser would not take it without a press of its own (the press that asked for it was too long ago by then); the
 * caller asks for one more press and copies with `copyNow`. Throws what `text` threw.
 *
 * Safari takes a clipboard write whose content is promised at the press and arrives later; that is tried first.
 */
export async function copyWhenHere(text: Promise<string>): Promise<boolean> {
  const Item = (globalThis as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem;
  if (Item && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new Item({ "text/plain": text.then((s) => new Blob([s], { type: "text/plain" })) })]);
      return true;
    } catch {
      /* this browser wants the text itself; below */
    }
  }
  return copyNow(await text);
}

/** Puts `text` on the clipboard at a press. False when the browser refused both ways. */
export async function copyNow(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.readOnly = true;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

/** For tests: forget what this page holds. */
export function forgetSaveCode() {
  held = null;
  open = null;
  coming = null;
}
