import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { useRoute } from "../router";
import { shared, t } from "../i18n";
import { looksSecret, notice, PHONE, renotice, said, say, useMedia, useVisualViewport, viewportVars, WIDE } from "../lib";
import { combine, HOLD_MS, imageLongEdge, PICKER_ACCEPT, saveFile, saveText, undoSaved, type Outcome } from "../save";
import { iosDevice, platformOf } from "../install-entry";
import { canManage, meta, sessionTurn } from "../session";
import { useStore } from "../store";
import { useLeaving } from "../leave";

/** How long the bottom row's "+" is held before the layer opens instead of the clipboard being read (web#335). */
export const PLUS_HOLD_MS = 500;

const ext = (type: string) => (type.split("/")[1] ?? "png").replace(/[^a-z0-9]/gi, "").slice(0, 5) || "png";

/**
 * The web inbox: two controls at the foot of Today. The big one saves what is on the clipboard in one press;
 * the small round one opens a box to type or paste into (on a phone the layer that comes down from the top, where the
 * keyboard does not cover it, web#280; a popover beside the button on a wide screen). One sentence back, at the top. What looks like a password is asked about first (B4),
 * whichever way it came in.
 *
 * `dock` (a phone's bottom row, web#283): one round "+" beside the four entries, on every page. It saves what is on
 * the clipboard and says at the top what it read, never the words themselves: a link by its host, a text by its length,
 * a picture as a picture. With it, "Undo" (the items this press made are deleted; one that was there before never is)
 * and "Write something", which opens the layer. Held for half a second it opens the layer and reads nothing
 * (web#335). Nothing is opened unasked: an empty or unreadable clipboard is one
 * quiet sentence with the way to the layer in it, and a save that failed is said at the top with "Try again", which
 * sends what was read once more, under the same key.
 *
 * The row is one and the same at every width (web#285), so its "+" and the box it opened stay where they are in the
 * page when a window is made narrower or wider, with what was being written in it: only the box's place on the
 * screen changes (the layer at the top on a phone, beside the "+" otherwise).
 *
 * From 1024 px, by the width alone and not by whether there is a touch screen, a press on the "+" opens the box and
 * reads nothing: whoever is at a keyboard pastes with it, a hold or the other button is not looked for, and a press
 * that saved the clipboard unasked would also bring the browser's question about it. Holding it and the mouse's other
 * button open the same box. The box's first button there is "Save from clipboard", the only thing that reads it.
 * Below 1024 px nothing is changed.
 */
export function Inbox({ dock = false }: { dock?: boolean }) {
  const rules = useStore(meta)?.shared_rules;
  const phone = useMedia(PHONE);
  const going = useLeaving("layer");
  /** The bottom row's "+" opens the box instead of reading the clipboard: a desktop, told by its width. */
  const desk = useMedia(WIDE) && dock;
  const [open, setOpen] = useState(false);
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
  // The sentence about the clipboard (nothing on it, or not readable here) is not something the user did wrong: it is
  // said in the colour of the box's other explanations, not in red.
  const [plain, setPlain] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const typer = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<{ left: number; bottom: number; origin: number } | null>(null);
  // On a phone the layer is pinned to the top of the visible part of the screen and is no higher than it: the keyboard
  // comes up under it, and it is not left behind when the visible part moves.
  const vv = useVisualViewport(open && phone);
  // The sentence answers one save. It goes when the user moves on to something else (opens an item, comes back): later it
  // would speak of a save long past (QA #76). Other sentences, said for other things, stay.
  const route = useRoute();
  const at = `${route.path}${route.search}`;
  const firstAt = useRef(at);
  const noteId = useRef(0);
  useEffect(() => {
    if (firstAt.current === at) return;
    firstAt.current = at;
    if (noteId.current && said.get()?.id === noteId.current) said.set(null);
  }, [at]);
  /** The sentence that asks for the system's "Paste" while a read waits (an iPhone), and the wait before it is said. */
  const pasteNote = useRef(0);
  const pasteTimer = useRef(0);
  const endPasteNote = () => {
    clearTimeout(pasteTimer.current);
    if (pasteNote.current && said.get()?.id === pasteNote.current) said.set(null);
    pasteNote.current = 0;
  };

  const add = (list: FileList | File[] | null | undefined) => {
    const next = [...(list ?? [])];
    if (next.length) {
      // What the user puts in the box is theirs: a read of the clipboard asked for in the box and not answered is let go.
      abandonRead();
      setFiles((f) => [...f, ...next]);
      setProblem(null);
    }
  };

  /** Puts the box where this width has it: beside the "+" (true), or the layer at the top on a phone (false). */
  const placeBox = () => {
    const b = typer.current?.getBoundingClientRect();
    if (b && !window.matchMedia(PHONE).matches) {
      const width = Math.min(420, window.innerWidth - 24);
      const left = Math.min(Math.max(12, b.left + b.width / 2 - width / 2), window.innerWidth - width - 12);
      setAnchor({ left, bottom: Math.round(window.innerHeight - b.top + 10), origin: Math.max(24, Math.min(width - 24, b.left + b.width / 2 - left)) });
      return true;
    }
    setAnchor(null);
    return false;
  };
  /** Opens the box. Only ever the result of the user's own press (B5): it takes the keyboard, nothing else does. */
  const openBox = () => {
    // The layer comes down where a notice stands: one said before it opened would lie over its head (web#280).
    if (!placeBox()) said.set(null);
    setOpen(true);
  };
  const closeBox = () => {
    // A read asked for in the box (a desktop's "Save from clipboard") goes with the box: nothing is saved after it shut.
    abandonRead();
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
    endPasteNote();
  };
  const openBoxByUser = () => {
    abandonRead();
    // A desktop's "+" opens the box for the next save: the sentence about the one before goes, as it does below
    // 1024 px, where the press that leads here says a new one. It would stand beside what the box says of this save.
    if (desk && noteId.current && said.get()?.id === noteId.current) said.set(null);
    openBox();
  };
  const inBox = useRef({ open, text, files });
  inBox.current = { open, text, files };
  useEffect(
    () => () => {
      // A sentence that waits for the system's "Paste" has nobody left to take it away.
      endPasteNote();
      // And a read that still waits has nobody left to answer to: whatever it brings later, nothing is saved. This
      // one is taken away when the page signs out, and the next to press a "+" may be somebody else.
      readId.current++;
    },
    [],
  );
  // The window is made narrower or wider while the box is open: the row at the foot moves (a phone's foot, the middle
  // of the screen's, the foot of the list's column), and the box is put where that width has it: the layer at the top
  // on a phone, beside the "+" otherwise, measured anew. What is in it is not touched.
  useEffect(() => {
    if (!open) return;
    const again = () => void placeBox();
    window.addEventListener("resize", again);
    return () => window.removeEventListener("resize", again);
  }, [open]);
  /** Save, from the box: the user's own hand. What is in it is what is saved; a read still waiting is let go first. */
  const saveByHand = (confirmed = false) => {
    if (text.trim() || files.length) abandonRead();
    void send(text.trim(), files, confirmed);
  };

  /**
   * "Undo" on the notice of a save (web#283): the items that press made are deleted. Which of the two sentences is said
   * is the page's to work out, and it errs towards "may have been read": the span runs from before the first request
   * that could have saved them to the moment the delete was answered, which is never shorter than what the core counts.
   */
  const undo = async (ids: string[], since: number, turn: number) => {
    // The items are those of the sign-in that saved them. The notice goes with that sign-in, so this is not reached
    // from another; held all the same, before the delete and after its answer, which may come once the page signed out.
    if (sessionTurn() !== turn) return;
    const again = { id: "undo", label: t("saved.undo"), run: () => void undo(ids, since, turn) };
    renotice(noteId.current, { actions: said.get()?.actions?.map((a) => (a.id === "undo" ? { ...a, busy: true } : a)) });
    const gone = await undoSaved(ids);
    if (sessionTurn() !== turn) return;
    // Undone, the way to write is still there (web#335): whoever pressed the "+" to write, and undid what it saved
    // instead, does not have to press it again and have the clipboard saved a second time.
    noteId.current = gone
      ? notice({ text: t(performance.now() - since < HOLD_MS ? "undo.fresh" : "undo.late"), actions: [{ id: "write", label: t("saved.write"), run: openBoxByUser }] })
      : notice({ text: t("undo.failed"), bad: true, actions: [again] });
  };
  /** What a save from the bottom row came to, said at the top: what it was, and what can be done next. */
  const noteSaved = (outcomes: Outcome[], sentence: string) => {
    const made = outcomes.flatMap((o) => (o.saved ? [o.saved] : []));
    const ids = made.flatMap((m) => (m.item_id ? [m.item_id] : []));
    // One thing, saved plainly, is named. Several at once, a file, or a save the core had more to say about keep the core's sentence.
    const one = outcomes.length === 1 && made.length === 1 ? made[0] : null;
    const words = !one
      ? sentence
      : one.duplicate
        ? t("saved.before")
        : !one.plain
          ? sentence
          : one.what.kind === "link"
            ? t("saved.link", { host: one.what.host })
            : one.what.kind === "text"
              ? t("saved.text", { n: one.what.n })
              : one.what.kind === "image"
                ? t("saved.image")
                : sentence;
    const since = Math.min(...made.map((m) => m.since));
    const turn = sessionTurn();
    const write = { id: "write", label: t("saved.write"), run: openBoxByUser };
    // Deleting an item takes the manage tier (the contract): a device without it is not offered an undo the core would refuse.
    const acts = ids.length && canManage() ? [{ id: "undo", label: t("saved.undo"), run: () => void undo(ids, since, turn) }, write] : [write];
    noteId.current = notice({ text: words, actions: acts });
  };
  // Escape and the keyboard are the box's from the moment it is on the page, not from a frame later (as the card of
  // `Sheet`, web#326, and the item that slides in, web#325): a key pressed in between went to nobody (web#330).
  useLayoutEffect(() => {
    if (!open) return;
    box.current?.focus();
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && closeBox();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  /**
   * Sends what is given. Nothing is sent, and nothing is dropped, before a password-looking text has been asked about.
   * `via`: read off the clipboard by the bottom row's "+", or put into the box by hand.
   */
  async function send(body: string, list: File[], confirmed = false, via: "clipboard" | "box" = "box") {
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
    // What is saved is saved for the sign-in that asked. Once the page has signed out or in, the parts not yet sent
    // are not sent (they would go with no credential, or into the next account), and nothing is said of the parts
    // that were: the notice would stand on the sign-in page, or before somebody else, with buttons that are not theirs.
    const turn = sessionTurn();
    const mine = () => sessionTurn() === turn;
    // The text and each file are saved one by one, and each has its own answer.
    const typed = body ? await saveText(body, "web-inbox") : null;
    const chosen: Outcome[] = [];
    for (const f of list) {
      if (!mine()) break;
      chosen.push(await saveFile(f, "web-inbox"));
    }
    setBusy(false);
    if (!mine()) return;
    const all = combine([...(typed ? [typed] : []), ...chosen]);
    if (all.ok) {
      setText("");
      setFiles([]);
      if (dock) noteSaved([...(typed ? [typed] : []), ...chosen], all.sentence);
      else noteId.current = say(all.sentence);
      if (open) closeBox();
    } else if (dock && via === "clipboard" && !open) {
      // Read off the clipboard and not saved: said at the top, and what the core has not confirmed is kept for "Try
      // again", which sends it under the key it had (nothing is saved twice). What it confirmed is not sent again.
      const left = typed && !typed.ok ? body : "";
      const leftFiles = list.filter((_, i) => !chosen[i].ok);
      const failures = [...(typed ? [typed] : []), ...chosen].filter((o) => !o.ok);
      noteId.current = notice({
        text: failures.every((o) => o.offline) ? t("saved.offline") : all.sentence,
        bad: true,
        actions: [{ id: "retry", label: t("saved.retry"), run: () => mine() && void send(left, leftFiles, true, "clipboard") }],
      });
    } else {
      // The sentence speaks of every part. In the box stays only what the core has not confirmed, refused or not known,
      // so that it can be tried again. What it confirmed leaves the box: whatever is in the box is what Save sends, and
      // a confirmed part sent again would be saved a second time (web#49).
      setText(typed && !typed.ok ? body : "");
      setFiles(list.filter((_, i) => !chosen[i].ok));
      setPlain(false);
      setProblem(all.sentence);
      if (!open) openBox();
    }
  }

  /**
   * The big button: what is on the clipboard is saved, text or a picture. Where the browser will not say what is there, the box opens.
   * Waiting for the browser is `reading`, not `busy`: the box the user opens meanwhile is theirs to use (web#36).
   */
  async function fromClipboard() {
    if (busy || reading) return;
    const mine = ++readId.current;
    // False once this read was let go (abandonRead), a newer one began, or this "+" was taken off the page (a sign-out
    // does that): from then on nothing below may touch the page, and nothing it brings is saved.
    const live = () => readId.current === mine;
    setReading(true);
    // An iPhone puts its own "Paste" beside the button and hands nothing over until that is pressed (web#283). The
    // sentence that says so comes after a moment: a read that is answered at once (what was copied on this very page)
    // shows no "Paste" and needs no sentence.
    const iphone = dock && platformOf(navigator.userAgent, navigator.maxTouchPoints) === "iphone";
    if (iphone) {
      // The sentence names the device this is, an iPhone or an iPad; where that cannot be told it names neither.
      const device = iosDevice(navigator.userAgent, navigator.maxTouchPoints);
      pasteTimer.current = window.setTimeout(() => {
        if (live()) pasteNote.current = notice({ text: device ? t("saved.paste_wait", { device }) : t("saved.paste_wait_plain"), waiting: true }, null);
      }, 200);
    }
    let body = "";
    const pictures: File[] = [];
    let readable = false;
    let refused = false;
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
          refused = true;
        }
      }
      // A read that was let go does not ask the browser again: readText() could put a second Paste menu in front of the user.
      if (!live()) return;
      // Nor does the "+" on an iPhone once read() was refused: there both go through the same "Paste", and a second
      // one after the first was not pressed would ask again for what the user has just declined. A read that was
      // allowed and brought nothing this page takes is as before: readText() may still have the words.
      if (!body && !pictures.length && navigator.clipboard?.readText && !(iphone && refused)) {
        body = (await navigator.clipboard.readText()).trim();
        readable = true;
      }
    } catch {
      readable = false;
    }
    if (!live()) return;
    setReading(false);
    endPasteNote();
    if (!body && !pictures.length) {
      if (dock && inBox.current.open) {
        // Asked for in the box (a desktop): said in the box, where the way to write already is.
        setPlain(true);
        setProblem(t(readable ? "inbox.clipboard_empty" : "inbox.clipboard_blocked"));
        box.current?.focus();
        return;
      }
      if (dock) {
        // Nothing there, or nothing this page may read (the system's "Paste" was not pressed): not an error and no red.
        // One sentence, with the way to write instead; the layer is opened by the user's press, not by this.
        noteId.current = notice({ text: t("saved.nothing"), actions: [{ id: "write", label: t("inbox.write"), run: openBoxByUser }] });
        return;
      }
      setPlain(true);
      setProblem(t(readable ? "inbox.clipboard_empty" : "inbox.clipboard_blocked"));
      openBox();
      return;
    }
    await send(body, pictures, false, "clipboard");
  }
  /**
   * The "+" held for half a second opens the layer and reads nothing (web#335): a phone's clipboard nearly always has
   * something on it, and a press would save that first, before a word is written. A press is as it was. The same by
   * what the system makes of a long press (`contextmenu`: Android's own long press, a screen reader's, the menu key,
   * the mouse's other button), which is the way for whoever cannot hold a finger still for half a second; the
   * system's own menu is not shown for it.
   */
  const hold = useRef({ timer: 0, x: 0, y: 0, lifted: -Infinity });
  const endHold = () => clearTimeout(hold.current.timer);
  /**
   * The finger that held comes off, wherever it is by then. The browser may make a press of that: on the "+", or on
   * what lies behind the layer that has just opened under the finger, which would shut it. Neither is one; the hold
   * was the whole of it. What comes within a moment of the lift is that press, and is left alone.
   */
  const lifted = () => {
    hold.current.lifted = performance.now();
    document.removeEventListener("pointerup", lifted, true);
    document.removeEventListener("pointercancel", lifted, true);
  };
  const ofTheHold = () => {
    if (performance.now() - hold.current.lifted >= 400) return false;
    // There is one such press at most: the next is the user's own.
    hold.current.lifted = -Infinity;
    // That press would take the focus to what it fell on. It stays in the box.
    box.current?.focus();
    return true;
  };
  useEffect(
    () => () => {
      endHold();
      document.removeEventListener("pointerup", lifted, true);
      document.removeEventListener("pointercancel", lifted, true);
    },
    [],
  );
  const heldOpen = (down: boolean) => {
    endHold();
    if (down) {
      // Until it is known when the finger comes off, anything is of the hold.
      hold.current.lifted = Infinity;
      document.addEventListener("pointerup", lifted, true);
      document.addEventListener("pointercancel", lifted, true);
    }
    if (!inBox.current.open) openBoxByUser();
  };
  const down = useRef(false);
  const holdDown = (ev: PointerEvent) => {
    endHold();
    hold.current = { ...hold.current, timer: 0, x: ev.clientX, y: ev.clientY };
    down.current = true;
    if (ev.button !== 0 || !ev.isPrimary) return;
    hold.current.timer = window.setTimeout(() => heldOpen(true), PLUS_HOLD_MS);
  };
  const holdUp = () => {
    endHold();
    down.current = false;
  };
  /** A finger that slides away is not holding the "+". */
  const holdMove = (ev: PointerEvent) => {
    if (Math.hypot(ev.clientX - hold.current.x, ev.clientY - hold.current.y) > 10) endHold();
  };
  /**
   * The finger comes off after a hold. The box took the focus when it opened, half a second into the hold, and that
   * was not a press: a phone may keep its keyboard down for it. This is one, so the focus is given again here.
   */
  const holdLift = () => {
    if (performance.now() - hold.current.lifted >= 400 || !box.current) return;
    box.current.blur();
    box.current.focus();
  };
  /** The "+" of the bottom row. Pressed again while a read still waits, it lets that read go and opens the layer: the way out of a wait that may never end. */
  const plus = () => {
    if (ofTheHold()) return;
    if (desk || reading) openBoxByUser();
    else void fromClipboard();
  };

  return (
    <section
      class={`inbox${over ? " over" : ""}${dock ? " inbox-dock" : ""}`}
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
      {dock ? (
        <button
          class="dock-plus"
          type="button"
          ref={typer}
          data-testid="dock-plus"
          aria-label={t(desk ? "inbox.plus_name_desk" : "inbox.plus_name")}
          // What a mouse resting on it is told: the same words.
          title={t(desk ? "inbox.plus_name_desk" : "inbox.plus_name")}
          aria-haspopup={desk ? "dialog" : undefined}
          aria-expanded={desk ? open : undefined}
          aria-busy={reading || (busy && !open)}
          disabled={busy}
          onClick={plus}
          onPointerDown={holdDown}
          onPointerMove={holdMove}
          onPointerUp={holdUp}
          onPointerCancel={holdUp}
          onPointerLeave={endHold}
          onTouchEnd={holdLift}
          onContextMenu={(ev) => {
            ev.preventDefault();
            heldOpen(down.current);
          }}
        >
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
            <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </button>
      ) : (
        <div class="savebar">
          <button class="btn" type="button" data-testid="inbox-paste" aria-busy={reading || (busy && !open)} disabled={busy || reading} onClick={() => void fromClipboard()}>
            {t("inbox.paste")}
          </button>
          <button class="savebar-type" type="button" ref={typer} data-testid="inbox-open" aria-label={t("inbox.type")} title={t("inbox.type")} aria-haspopup="dialog" aria-expanded={open} onClick={openBoxByUser}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" />
            </svg>
          </button>
        </div>
      )}
      {open && (
        <div
          class="compose-scrim"
          ref={going}
          onClick={() => !ofTheHold() && closeBox()}
          onContextMenu={
            phone
              ? (ev) => {
                  // The finger that held the "+" is on this layer from the moment it opens, and the phone's own long
                  // press comes a tenth of a second later, here and not on the "+" (web#341). Its menu is not shown:
                  // not for that finger wherever it is, and not for a long press on anything but the box, where the
                  // menu is how one pastes. The mouse's other button keeps its menu.
                  const ofTheFinger = hold.current.lifted === Infinity;
                  const inBoxItself = ev.target instanceof Element && !!ev.target.closest("textarea, input");
                  const mouse = "pointerType" in ev && ev.pointerType === "mouse";
                  if (ofTheFinger || (!mouse && !inBoxItself)) ev.preventDefault();
                }
              : undefined
          }
        >
          <div
            class="compose toplayer"
            role="dialog"
            aria-modal="true"
            aria-label={t("inbox.write")}
            data-testid="inbox-sheet"
            onClick={(ev) => ev.stopPropagation()}
            style={
              {
                ...(anchor ? { "--pop-left": `${anchor.left}px`, "--pop-bottom": `${anchor.bottom}px`, "--pop-origin": `${anchor.origin}px` } : {}),
                ...(phone ? viewportVars(vv) : {}),
              } as Record<string, string>
            }
          >
            <div class="sheet-head">
              <h2>{t("inbox.write")}</h2>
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
                  abandonRead();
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
            <p class={`inbox-result${busy || !problem ? "" : plain ? " quiet" : " bad"}`} role="status" aria-live="polite">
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
              <div class={`inbox-actions${desk ? " inbox-actions-desk" : ""}`}>
                {/* A desktop: the one thing that reads the clipboard, and only when pressed. What is read is saved as
                    it is, so it is not offered once something is in the box: that is what Save sends. */}
                {desk && (
                  <button
                    class="btn quiet"
                    type="button"
                    data-testid="inbox-clipboard"
                    aria-busy={reading}
                    disabled={busy || reading || !!text.trim() || files.length > 0}
                    onClick={() => void fromClipboard()}
                  >
                    {t("inbox.paste")}
                  </button>
                )}
                {/* The way to add a file where nothing can be dragged (QA #95). The chosen files wait in the list; Save sends them. */}
                <button class="btn quiet" type="button" data-testid="inbox-pick" disabled={busy} onClick={() => picker.current?.click()}>
                  {t("inbox.pick")}
                </button>
                <button class="btn" type="button" data-testid="inbox-save" disabled={busy || (!text.trim() && !files.length)} onClick={() => saveByHand()}>
                  {t("inbox.save")}
                </button>
              </div>
            )}
            <div class="sheet-handle" aria-hidden="true" />
          </div>
        </div>
      )}
    </section>
  );
}
