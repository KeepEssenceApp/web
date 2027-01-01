// Putting a key on the clipboard, and nowhere else (web#434, rule B8): its text is never drawn, never kept in a store
// of the browser, never part of an address, and never handed to anything of the page but the clipboard.

/**
 * How long the clipboard is given to answer a write, from the moment the text is there (web#547). A request to the
 * core has ten seconds; the write had for ever, and a browser that never answered it left "Copy key" busy and
 * everything beside it shut. After this the write is what a refusal is.
 */
export const CLIPBOARD_WITHIN_MS = 10_000;
const LATE = Symbol("the clipboard did not answer in time");
/**
 * A write to the clipboard, given `ms` from the moment `after` is there: what the write came to, or LATE. When
 * `after` fails there is nothing to write and nothing to wait for: LATE at once. A write that fails throws as it did.
 */
function within<T>(write: Promise<T>, after: Promise<unknown>, ms: number): Promise<T | typeof LATE> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<typeof LATE>((resolve) => {
    after.then(
      () => (timer = setTimeout(() => resolve(LATE), ms)),
      () => resolve(LATE),
    );
  });
  return Promise.race([write, late]).finally(() => clearTimeout(timer));
}

/** `copied`; `no_text`: the text could not be had, nothing was copied; `refused`: the browser did not let the page copy. */
export type Copied = "copied" | "no_text" | "refused";

/**
 * Copies a text that is still on its way (the key, asked of the core at the press). The clipboard is given the promise
 * of the text within the press itself, where the browser takes one (Safari gives the clipboard to a page only inside
 * the press, and the answer comes after it); otherwise the text is written when it is there.
 * There is no way round a browser that refuses: the other way to copy needs the text in the page, and a key is never
 * put there.
 * A write the browser does not answer within `CLIPBOARD_WITHIN_MS` of the text's coming is given up as refused, and
 * the other way of writing is not tried after it: the clipboard is asked once more only when it said no.
 */
export async function copyOnItsWay(get: () => Promise<string>): Promise<Copied> {
  let had = true;
  const text = get().catch((err) => {
    had = false;
    throw err;
  });
  // Nobody may be listening yet: a failure is read below, not reported as unhandled.
  text.catch(() => {});
  const clip = navigator.clipboard;
  if (clip?.write && typeof ClipboardItem !== "undefined") {
    try {
      const came = await within(clip.write([new ClipboardItem({ "text/plain": text.then((s) => new Blob([s], { type: "text/plain" })) })]), text, CLIPBOARD_WITHIN_MS);
      if (came === LATE) return had ? "refused" : "no_text";
      return "copied";
    } catch {
      if (!had) return "no_text";
      // A browser that takes no promise there, or refused: the plain way is tried once the text is here.
    }
  }
  let s: string;
  try {
    s = await text;
  } catch {
    return "no_text";
  }
  try {
    if (!clip?.writeText) return "refused";
    return (await within(clip.writeText(s), Promise.resolve(), CLIPBOARD_WITHIN_MS)) === LATE ? "refused" : "copied";
  } catch {
    return "refused";
  }
}

/**
 * Copies words that may stand in the page (the note for an assistant). False when the browser did not let the page copy.
 * The write has the same `CLIPBOARD_WITHIN_MS` as a key's (ticket 965): a clipboard that does not answer within them
 * is what one that refuses is, and the other way of copying is not tried after it, only after a clipboard that said no.
 */
export async function copyWords(text: string): Promise<boolean> {
  try {
    return (await within(navigator.clipboard.writeText(text), Promise.resolve(), CLIPBOARD_WITHIN_MS)) !== LATE;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let done = false;
    try {
      done = document.execCommand("copy");
    } catch {
      done = false;
    }
    ta.remove();
    return done;
  }
}
