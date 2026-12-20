// Putting a key on the clipboard, and nowhere else (web#434, rule B8): its text is never drawn, never kept in a store
// of the browser, never part of an address, and never handed to anything of the page but the clipboard.

/** `copied`; `no_text`: the text could not be had, nothing was copied; `refused`: the browser did not let the page copy. */
export type Copied = "copied" | "no_text" | "refused";

/**
 * Copies a text that is still on its way (the key, asked of the core at the press). The clipboard is given the promise
 * of the text within the press itself, where the browser takes one (Safari gives the clipboard to a page only inside
 * the press, and the answer comes after it); otherwise the text is written when it is there.
 * There is no way round a browser that refuses: the other way to copy needs the text in the page, and a key is never
 * put there.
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
  await text.catch(() => {});
  if (clip?.write && typeof ClipboardItem !== "undefined") {
    try {
      await clip.write([new ClipboardItem({ "text/plain": text.then((s) => new Blob([s], { type: "text/plain" })) })]);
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
    await clip.writeText(s);
    return "copied";
  } catch {
    return "refused";
  }
}

/** Copies words that may stand in the page (the note for an assistant). False when the browser did not let the page copy. */
export async function copyWords(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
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
