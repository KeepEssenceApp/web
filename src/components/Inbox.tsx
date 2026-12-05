import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { useRoute } from "../router";
import { shared, t } from "../i18n";
import { looksSecret, PHONE, said, say, useMedia, useVisualViewport } from "../lib";
import { combine, imageLongEdge, PICKER_ACCEPT, saveFile, saveText, type Outcome } from "../save";
import { meta } from "../session";
import { createStore, useStore } from "../store";
import { sheetOpen, useSheetOpen } from "./ui";

/**
 * The two controls of the inbox that is on the page, for the first-run layer: it offers the same two presses and holds
 * no way to save of its own. Each is called within the user's press, so the browser treats it as that press.
 */
export const inboxControls: { paste?: () => void; open?: () => void } = {};

// Whether the box is drawn on the page at this moment.
const boxDrawn = createStore(false);
/**
 * The page's box is open: drawn, and the keyboard's. What would come over the page by itself meanwhile (the first-run
 * layer) waits for the box to be shut (Project 7390041935 ②).
 */
export function useBoxOpen(): boolean {
  const [drawn, setDrawn] = useState(boxDrawn.get);
  useLayoutEffect(() => {
    const read = () => setDrawn(boxDrawn.get());
    // Asked once more now that it listens: a box drawn in the same step has said so already.
    read();
    return boxDrawn.subscribe(read);
  }, []);
  return drawn;
}

const ext = (type: string) => (type.split("/")[1] ?? "png").replace(/[^a-z0-9]/gi, "").slice(0, 5) || "png";

/**
 * The web inbox: two controls at the foot of Today. The big one saves what is on the clipboard in one press;
 * the small round one opens a box to type or paste into (a sheet from the bottom on a phone, a popover beside the
 * button on a wide screen). One sentence back, at the top. What looks like a password is asked about first (B4),
 * whichever way it came in.
 *
 * The box is part of the page. While a sheet lies over the page the page is out of reach, and a box drawn then could be
 * seen and not used (web#87, Project 7388620948 B): it is not drawn until the sheet is gone. A read that found nothing
 * to save has nothing to keep and says its one sentence at the top instead; a question about a password, or what a
 * failed save left to try again, waits in the box and comes out with it.
 */
export function Inbox() {
  const rules = useStore(meta)?.shared_rules;
  const phone = useMedia(PHONE);
  /** The box is due: opened by the user, or by an answer that needs it. */
  const [open, setOpen] = useState(false);
  /** A sheet lies over the page. */
  const behind = useSheetOpen();
  /** The box is drawn, and has the keyboard. */
  const shown = open && !behind;
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  /** A save has been sent and has not answered. Only this says "Saving…" and holds Save back. */
  const [busy, setBusy] = useState(false);
  /** The big button is waiting for the browser to hand over the clipboard (in Zen: for the user's answer to a Paste menu). Nothing is being saved. */
  const [reading, setReading] = useState(false);
  /** Which read is the one being waited for. Letting a read go moves this on, and a read that is not this one does nothing when it ends. */
  const readId = useRef(0);
  const [asking, setAsking] = useState(false);
  const [over, setOver] = useState(false);
  /** An answer that has to stay where the user can read it and put it right: a refusal, an empty clipboard. */
  const [problem, setProblem] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const typer = useRef<HTMLButtonElement>(null);
  const paster = useRef<HTMLButtonElement>(null);
  /** The first-run layer has pressed the big button for the user and made way, and where the focus goes is still open. */
  const [handed, setHanded] = useState(false);
  const [anchor, setAnchor] = useState<{ left: number; bottom: number; origin: number } | null>(null);
  // On a phone the sheet is pinned to the visible part of the screen: above the keyboard, and not left behind when the
  // visible part moves sideways.
  const vv = useVisualViewport(shown && phone);
  // The sentence answers one save. It goes when the user moves on to something else (opens an item, comes back): later it
  // would speak of a save long past (QA #76). Other sentences, said for other things, stay.
  const route = useRoute();
  const at = `${route.path}${route.search}`;
  const firstAt = useRef(at);
  const notice = useRef(0);
  useEffect(() => {
    if (firstAt.current === at) return;
    firstAt.current = at;
    if (notice.current && said.get()?.id === notice.current) said.set(null);
  }, [at]);

  const add = (list: FileList | File[] | null | undefined) => {
    const next = [...(list ?? [])];
    if (next.length) {
      setFiles((f) => [...f, ...next]);
      setProblem(null);
    }
  };

  /** Opens the box. Only ever the result of the user's own press (B5): it takes the keyboard, nothing else does. */
  const openBox = () => {
    const b = typer.current?.getBoundingClientRect();
    if (b && !phone) {
      const width = Math.min(420, window.innerWidth - 24);
      const left = Math.min(Math.max(12, b.left + b.width / 2 - width / 2), window.innerWidth - width - 12);
      setAnchor({ left, bottom: Math.round(window.innerHeight - b.top + 10), origin: Math.max(24, Math.min(width - 24, b.left + b.width / 2 - left)) });
    } else setAnchor(null);
    setOpen(true);
  };
  const closeBox = () => {
    setOpen(false);
    setAsking(false);
    setProblem(null);
    typer.current?.focus();
  };
  /**
   * The user turns to the box while the big button is still waiting on the clipboard. That read is let go: whenever and however
   * it ends (a text, a refusal, never), it saves nothing, opens nothing and changes nothing in the box. The user can press the big
   * button again for a new read. Opening the box for the user's own reasons (a drop, the small button) and saving from it both do this.
   */
  const abandonRead = () => {
    readId.current++;
    setReading(false);
  };
  const openBoxByUser = () => {
    abandonRead();
    openBox();
  };
  /** Save, from the box: the user's own hand. What is in it is what is saved; a read still waiting is let go first. */
  const saveByHand = (confirmed = false) => {
    if (text.trim() || files.length) abandonRead();
    void send(text.trim(), files, confirmed, true);
  };
  // The box takes the keyboard once it is drawn. After the paint: whatever made way for it has let the page go by then.
  useEffect(() => {
    if (shown) box.current?.focus();
  }, [shown]);
  // Escape closes the box for exactly as long as it is drawn, set and taken away in the step that draws it. Taken away
  // later, the Escape that closes a sheet which has just come over the box would close the box behind it as well.
  // In that same step it is said that the box is drawn, and that it is not: nothing comes over it by itself meanwhile.
  useLayoutEffect(() => {
    if (!shown) return;
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && closeBox();
    document.addEventListener("keydown", onKey);
    boxDrawn.set(true);
    return () => {
      document.removeEventListener("keydown", onKey);
      boxDrawn.set(false);
    };
  }, [shown]);

  /**
   * Sends what is given. Nothing is sent, and nothing is dropped, before a password-looking text has been asked about.
   * `fromBox`: what is sent is what the box holds (Save in the box). Otherwise it came from the clipboard, and was never
   * in the box.
   */
  async function send(body: string, list: File[], confirmed = false, fromBox = false) {
    if (busy || (!body && !list.length)) return;
    if (body && !confirmed && looksSecret(body, rules)) {
      setText(body);
      setFiles(list);
      setAsking(true);
      if (!open) openBox();
      return;
    }
    setAsking(false);
    setBusy(true);
    setProblem(null);
    // The text and each file are saved one by one, and each has its own answer.
    const typed = body ? await saveText(body, "web-inbox") : null;
    const chosen: Outcome[] = [];
    for (const f of list) chosen.push(await saveFile(f, "web-inbox"));
    const all = combine([...(typed ? [typed] : []), ...chosen]);
    setBusy(false);
    if (all.ok) {
      notice.current = say(all.sentence);
      // Saved from the box: the box is emptied and shut. Saved from the clipboard: what the user left in the box, a text
      // or files, is theirs and was not what was saved, so it stays as it is, and so does the box, open or shut
      // (Project 7390149067 ③; it was emptied before, and a draft in a box that was shut went without a word).
      if (fromBox) {
        setText("");
        setFiles([]);
        if (open) closeBox();
      }
    } else {
      // The sentence speaks of every part. In the box stays only what the core has not confirmed, refused or not known,
      // so that it can be tried again. What it confirmed leaves the box: whatever is in the box is what Save sends, and
      // a confirmed part sent again would be saved a second time (web#49).
      setText(typed && !typed.ok ? body : "");
      setFiles(list.filter((_, i) => !chosen[i].ok));
      setProblem(all.sentence);
      if (!open) openBox();
    }
  }

  /**
   * The big button: what is on the clipboard is saved, text or a picture. Where the browser will not say what is there, the box opens.
   * Waiting for the browser is `reading`, not `busy`: the box the user opens meanwhile is theirs to use (web#36).
   * `byLayer`: the first-run layer pressed for the user and is making way; it is no sheet over the page for this read,
   * even when the browser answers before the layer is gone.
   */
  async function fromClipboard(byLayer = false) {
    if (busy || reading) return;
    const mine = ++readId.current;
    // False once this read was let go (abandonRead) or a newer one began: from then on nothing below may touch the page.
    const live = () => readId.current === mine;
    setReading(true);
    let body = "";
    const pictures: File[] = [];
    let readable = false;
    try {
      if (navigator.clipboard?.read) {
        try {
          for (const item of await navigator.clipboard.read()) {
            for (const type of item.types) {
              if (type.startsWith("image/")) pictures.push(new File([await item.getType(type)], `clipboard.${ext(type)}`, { type }));
              else if (type === "text/plain" && !body) body = (await (await item.getType(type)).text()).trim();
            }
          }
          readable = true;
        } catch {
          /* read() is refused or missing a type: readText() below may still answer */
        }
      }
      // A read that was let go does not ask the browser again: readText() could put a second Paste menu in front of the user.
      if (!live()) return;
      if (!body && !pictures.length && navigator.clipboard?.readText) {
        body = (await navigator.clipboard.readText()).trim();
        readable = true;
      }
    } catch {
      readable = false;
    }
    if (!live()) return;
    setReading(false);
    if (!body && !pictures.length) {
      // A sheet was opened while the browser was asked: there is nothing to keep, so no box is owed. The sentence is said
      // at the top, over the sheet, and the next press of either control is as any other. A refusal is said there
      // without a way on: no box is open to paste into, and nothing of the page is in reach to be named
      // (Project 7390139114). An empty clipboard is said in the same words either way.
      if (sheetOpen() && !byLayer) notice.current = say(t(readable ? "inbox.clipboard_empty" : "inbox.clipboard_blocked_said"), undefined, true);
      else {
        // The box is opened, and only then is the user sent to it.
        setProblem(t(readable ? "inbox.clipboard_empty" : "inbox.clipboard_blocked"));
        openBox();
      }
      return;
    }
    await send(body, pictures);
  }

  // The layer that pressed the big button is gone, and the focus it had with it. Once the read and the save have
  // answered, the focus goes to the button that stands for that press, where the user's own press here would have been.
  // Only when nothing has it: the box, when it had to open, keeps the keyboard, and so does whatever the user turned to.
  useEffect(() => {
    if (!handed || busy || reading) return;
    setHanded(false);
    const at = document.activeElement;
    if (!open && (!at || at === document.body)) paster.current?.focus();
  }, [handed, busy, reading, open]);

  inboxControls.paste = () => {
    setHanded(true);
    void fromClipboard(true);
  };
  inboxControls.open = openBoxByUser;
  useEffect(
    () => () => {
      delete inboxControls.paste;
      delete inboxControls.open;
    },
    [],
  );

  return (
    <section
      class={`inbox${over ? " over" : ""}`}
      aria-label={t("inbox.label")}
      onDragOver={(ev) => {
        ev.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(ev) => {
        ev.preventDefault();
        setOver(false);
        add(ev.dataTransfer?.files);
        const dropped = ev.dataTransfer?.getData("text/uri-list") || ev.dataTransfer?.getData("text/plain");
        if (!ev.dataTransfer?.files.length && dropped) setText((v) => (v ? `${v}\n${dropped}` : dropped));
        if (ev.dataTransfer?.files.length || dropped) openBoxByUser();
      }}
    >
      <div class="savebar">
        <button class="btn" type="button" ref={paster} data-testid="inbox-paste" aria-busy={reading || (busy && !shown)} disabled={busy || reading} onClick={() => void fromClipboard()}>
          {t("inbox.paste")}
        </button>
        <button class="savebar-type" type="button" ref={typer} data-testid="inbox-open" aria-label={t("inbox.type")} title={t("inbox.type")} aria-haspopup="dialog" aria-expanded={shown} onClick={openBoxByUser}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" />
          </svg>
        </button>
      </div>
      {shown && (
        <div class="compose-scrim" onClick={closeBox}>
          <div
            class="compose"
            role="dialog"
            aria-modal="true"
            aria-label={t("inbox.label")}
            data-testid="inbox-sheet"
            onClick={(ev) => ev.stopPropagation()}
            style={
              {
                ...(anchor ? { "--pop-left": `${anchor.left}px`, "--pop-bottom": `${anchor.bottom}px`, "--pop-origin": `${anchor.origin}px` } : {}),
                ...(phone && vv ? { "--vv-bottom": `${vv.bottom}px`, "--vv-height": `${vv.height}px`, "--vv-left": `${vv.left}px`, "--vv-width": `${vv.width}px` } : {}),
              } as Record<string, string>
            }
          >
            <div class="sheet-handle" aria-hidden="true" />
            <div class="sheet-head">
              <h2>{t("inbox.label")}</h2>
              <button class="btn quiet small" type="button" onClick={closeBox}>
                {t("common.close")}
              </button>
            </div>
            <div class="compose-box">
              <textarea
                ref={box}
                class="inbox-box"
                rows={4}
                value={text}
                placeholder={over ? t("inbox.drop") : t("inbox.placeholder")}
                aria-label={t("inbox.placeholder")}
                onInput={(ev) => {
                  setText(ev.currentTarget.value);
                  setProblem(null);
                  setAsking(false);
                }}
                onPaste={(ev) => {
                  if (ev.clipboardData?.files.length) {
                    ev.preventDefault();
                    add(ev.clipboardData.files);
                  }
                }}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) {
                    ev.preventDefault();
                    saveByHand();
                  }
                }}
              />
              <input
                ref={picker}
                type="file"
                hidden
                multiple
                accept={PICKER_ACCEPT}
                tabIndex={-1}
                data-testid="inbox-file"
                onChange={(ev) => {
                  add(ev.currentTarget.files);
                  // The same file can be chosen again after it was removed.
                  ev.currentTarget.value = "";
                }}
              />
              {files.length > 0 && (
                <ul class="inbox-files">
                  {files.map((f, i) => (
                    <li key={`${f.name}-${i}`}>
                      <span>{f.name || t(f.type.startsWith("image/") ? "kind.image" : "kind.file")}</span>
                      <button class="link" type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))}>
                        {t("inbox.remove")}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {/* What happens to a picture, said once beside the files that wait: not after each save, not as a question (QA #87). */}
              {files.some((f) => f.type.startsWith("image/")) && (
                <p class="quiet small" data-testid="inbox-image-note">
                  {t("inbox.image_note", { px: imageLongEdge() })}
                </p>
              )}
            </div>
            <p class={`inbox-result${problem ? " bad" : ""}`} role="status" aria-live="polite">
              {busy ? t("inbox.saving") : problem}
            </p>
            {asking ? (
              <div class="inbox-ask" role="alertdialog" aria-label={shared(rules?.save_messages.secret_like_question)}>
                <span>{shared(rules?.save_messages.secret_like_question)}</span>
                <div class="inbox-actions">
                  <button class="btn" type="button" onClick={() => saveByHand(true)}>
                    {t("inbox.save")}
                  </button>
                  <button
                    class="btn quiet"
                    type="button"
                    onClick={() => {
                      setAsking(false);
                      setText("");
                      setFiles([]);
                      say(shared(meta.get()?.shared_rules.save_messages.declined));
                      closeBox();
                    }}
                  >
                    {t("inbox.dont_save")}
                  </button>
                </div>
              </div>
            ) : (
              <div class="inbox-actions">
                {/* The way to add a file where nothing can be dragged (QA #95). The chosen files wait in the list; Save sends them. */}
                <button class="btn quiet" type="button" data-testid="inbox-pick" disabled={busy} onClick={() => picker.current?.click()}>
                  {t("inbox.pick")}
                </button>
                <button class="btn" type="button" data-testid="inbox-save" disabled={busy || (!text.trim() && !files.length)} onClick={() => saveByHand()}>
                  {t("inbox.save")}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
