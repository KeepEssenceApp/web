import type { ComponentChildren, JSX } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { useStore } from "../store";
import { endSaid, holdSaid, PHONE, releaseSaid, said, SAID_UNDER, saidUnder, swipeEndsSaid, tapEndsSaid, useMedia, useVisualViewport, viewportVars } from "../lib";
import { meta } from "../session";
import { shared, t } from "../i18n";
import type { ItemKind, Verdict } from "../types";
import { useLeaving } from "../leave";

/** The brand mark, from the brand's own files: black on light, white on dark (the style sheet
    shows the one that fits the theme). `size` is its height; under 28 the small variant is due. */
export function Logo({ size = 32 }: { size?: number }) {
  const width = Math.round((size * 720) / 644);
  return (
    <span class="logo" role="img" aria-label="KeepEssence">
      <img class="logo-on-light" src="/icons/mark-black.svg" alt="" width={width} height={size} />
      <img class="logo-on-dark" src="/icons/mark-white.svg" alt="" width={width} height={size} />
    </span>
  );
}

export type DotKind = "solid" | "ring" | "grey" | "small" | "gold" | "gold-ring" | "danger";
/** A state is a dot plus words, never a chip. */
export function State({ dot, children, title }: { dot: DotKind; children?: ComponentChildren; title?: string }) {
  return (
    <span class="state" title={title}>
      <i class={`dot ${dot}`} aria-hidden="true" />
      {children}
    </span>
  );
}

/**
 * The small words on a row whose item could not be read (`unreadable.ts` says which rows). Words, never a colour or a
 * dot: the row's title does not say it, and the words are the same wherever such a row is listed.
 */
export function Unreadable() {
  return <span class="quiet small" data-testid="unreadable-mark">{t("today.unreadable")}</span>;
}

/** A few numbers, each over its name, laid out as a grid that fills the width it is given. */
export function Stats({ cells, testid }: { cells: { id: string; n: number | string; label: string }[]; testid?: string }) {
  return (
    <dl class="stats" data-testid={testid}>
      {cells.map((c) => (
        <div key={c.id} data-stat={c.id}>
          <dt class="stat-label">{c.label}</dt>
          <dd class="stat-n">{c.n}</dd>
        </div>
      ))}
    </dl>
  );
}

const VERDICT_DOT: Record<Verdict, DotKind> = { worth_deep_dive: "gold-ring", good_to_know: "solid", skippable: "small" };
export function VerdictMark({ verdict }: { verdict: Verdict }) {
  const rules = useStore(meta)?.shared_rules;
  // "Worth a deep dive" is the one word in gold ink: the hint to look closer. The dot says it as well, and the words always.
  const words = shared(rules?.verdicts[verdict]);
  return <State dot={VERDICT_DOT[verdict]}>{verdict === "worth_deep_dive" ? <span class="verdict-worth">{words}</span> : words}</State>;
}

export function KindIcon({ kind }: { kind: ItemKind }) {
  const label = t(`kind.${kind}`);
  return (
    <svg class="kind" viewBox="0 0 16 16" width="16" height="16" role="img" aria-label={label}>
      <title>{label}</title>
      <g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square">
        {kind === "link" && <path d="M6.5 9.5l3-3M5 7L3.5 8.5a2.1 2.1 0 003 3L8 10M11 9l1.5-1.5a2.1 2.1 0 00-3-3L8 6" />}
        {kind === "text" && <path d="M3 4h10M3 8h10M3 12h6" />}
        {kind === "image" && <path d="M2.5 3h11v10h-11zM2.5 11l3.5-3.5 3 3 2-2 2.5 2.5" />}
        {kind === "file" && <path d="M4 2.5h5.5L12 5v8.5H4zM9.5 2.5V5H12" />}
      </g>
    </svg>
  );
}

/**
 * The line pictures that stand beside words (web#427): drawn as the row at the foot is, lines alone with round ends,
 * 16 px, in the colour of the words. Never read out: the words say it.
 * - `out`: an arrow up and to the right, on what leaves for another site.
 * - `chat`: a speech bubble, on the way to the conversation about an item.
 * - `trash`: a bin, on "Delete".
 * - `down`: one arrow down, at the right of a select and on a line that opens where it stands.
 * - `tick`: a tick with no circle, on "Seen" (the label "Good to know" has the one in a circle).
 * - `no`: a circle with a stroke across it, on "Not interested". Not a bin: that is "Delete".
 * - `left`, `right`: one arrow to the side, on the ways to the day before and the day after (ticket 904).
 * - `moon`: on the daily digest's question, on "Read. Good night" and on the way to a digest.
 * - `doc`: a sheet with two lines, on the digest's summary.
 * - `stack`: two cards, on the way to Today.
 * - `retry`: an arrow that comes round, on "Try again".
 * - `dig`: an arrow that digs down to a line, on "Deep dive": the picture of the label "Worth a deep dive".
 */
const ICONS = {
  out: "M5 11l6-6M6 5h5v5",
  chat: "M4.5 3h7A1.5 1.5 0 0 1 13 4.5v5a1.5 1.5 0 0 1-1.5 1.5H7l-2.5 2.5V11A1.5 1.5 0 0 1 3 9.5v-5A1.5 1.5 0 0 1 4.5 3z",
  trash: "M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8M6.8 7.2v3.6M9.2 7.2v3.6",
  down: "M4 6.5l4 4 4-4",
  tick: "M3.25 8.5l3 3 6.5-7",
  no: "M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM4.1 4.1l7.8 7.8",
  dig: "M8 1.75v8.5M4.5 6.75L8 10.25l3.5-3.5M2.75 14.25h10.5",
  left: "M10 3.5L5.5 8l4.5 4.5",
  right: "M6 3.5L10.5 8 6 12.5",
  moon: "M13 9.2A5.5 5.5 0 0 1 6.8 3 5.5 5.5 0 1 0 13 9.2z",
  doc: "M4.5 2.5H9l2.5 2.5v8.5h-7zM6.5 8.5h3M6.5 10.75h3",
  stack: "M3.5 3.5h9V7h-9zM3.5 9h9v3.5h-9z",
  retry: "M12.75 8a4.75 4.75 0 1 1-1.5-3.45M12.75 3.25V6H10",
  up: "M4 9.5l4-4 4 4",
  calendar: "M3 4.5h10v8.5H3zM3 7h10M5.75 2.75v3M10.25 2.75v3",
} as const;
export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg class="icon" data-icon={name} viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d={ICONS[name]} />
    </svg>
  );
}

/**
 * A select with the frame of this app (web#427): the system draws only the list that opens. The arrow at its right
 * is a picture beside it, not pressed and not read out.
 */
export function Select(props: JSX.IntrinsicElements["select"]) {
  return (
    <span class="select">
      <select {...props} />
      <Icon name="down" />
    </span>
  );
}

/**
 * The mark of something under way: the two lines of Today's icon, 12 px (20 over "Loading…"), in the colour of the words beside it (the
 * style sheet moves them, and holds them still when less motion is asked for). `late`: it says "wait", and is put up
 * only once the wait has lasted `--ke-wait-show`. `as`: a name of its own for the style sheet.
 */
export function WaitMark({ late, as, size = 12 }: { late?: boolean; as?: string; size?: 12 | 20 }) {
  return (
    <svg class={`wait-mark${size === 20 ? " wait-big" : ""}${late ? " wait-late" : ""}${as ? ` ${as}` : ""}`} viewBox="0 0 12 12" width={size} height={size} aria-hidden="true">
      <path d="M2.5 3.5h7" />
      <path d="M2.5 8.5h7" />
    </svg>
  );
}

/** How far down a bottom card is pulled before letting go closes it. */
const PULL_SHUT = 80;

/** How many bottom cards of a phone are on the page. */
let bottomCards = 0;

/**
 * A dialog, centred on wide screens. On a phone it is one of the two layers of web#280:
 * - nothing is typed in it (a confirmation, details, a choice): a card that comes up from the bottom, its handle on
 *   top (pressed, it closes), its title in the middle;
 * - `typing`: something is typed in it: a layer that comes down from the top and stays in the upper part of the
 *   screen, its handle at the bottom, so that the keyboard does not cover it and does not move the page.
 *
 * `shaken`: how many times what was asked in it did not go through (web#434). Each time the card shakes its head,
 * three times and once, as a notice about something gone wrong does; what went wrong is said in the card.
 *
 * `first`: what has the keyboard when the card opens, in place of the card itself: the safe answer of a question
 * that cannot be taken back (ticket 295).
 *
 * `under`: what stands under the title and stays there. `foot`: what stays at the bottom of the card (its buttons); with
 * a foot, only what is between the head and the foot scrolls when the card is as high as it may be.
 */
export function Sheet({ title, onClose, children, wide, typing, under, foot, testid, shaken = 0, first }: { title: string; onClose: () => void; children: ComponentChildren; wide?: boolean; typing?: boolean; under?: ComponentChildren; foot?: ComponentChildren; testid?: string; shaken?: number; first?: { current: HTMLElement | null } }) {
  const ref = useRef<HTMLDivElement>(null);
  const phone = useMedia(PHONE);
  // A bottom card is pulled down to close it (web#284): it follows the finger, and let go more than `PULL_SHUT` px
  // down it closes; let go sooner, it goes back. Only a pull that starts where nothing inside can be scrolled up any
  // more, and that goes more down than across.
  const pull = useRef<{ x: number; y: number; on: boolean | null } | null>(null);
  const [down, setDown] = useState(0);
  const pulled = useRef(0);
  const pulls = phone && !typing;
  // Closed by a pull, it goes on down from where the finger left it; closed any other way, from its place.
  const byPull = useRef(false);
  const going = useLeaving(() => (byPull.current ? "pulled" : "layer"));
  const letGo = (shut: boolean) => {
    pull.current = null;
    pulled.current = 0;
    byPull.current = shut;
    // Let go short of closing, it goes back (the style sheet springs it); let go past it, it stays where it is and
    // is closed from there.
    if (shut) onClose();
    else setDown(0);
    // Whatever was asked to close it did not: it goes back.
    if (shut) window.setTimeout(() => setDown(0), 400);
  };
  // The row at the foot and the "+" are not drawn under a bottom card, and come back as the dark behind it clears
  // (internal-qa#209; the style sheet, `data-under-card`). Said to the page before the card is first drawn, and
  // unsaid in the step that takes the card off it, so the copy that goes and their coming back start together.
  useLayoutEffect(() => {
    if (!pulls) return;
    const root = document.documentElement;
    if (++bottomCards === 1) root.dataset.underCard = "";
    return () => {
      if (--bottomCards === 0) delete root.dataset.underCard;
    };
  }, [pulls]);
  // The shake is played again each time: the animation is taken off and put back on.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !shaken) return;
    el.classList.remove("shakes");
    void el.offsetWidth;
    el.classList.add("shakes");
  }, [shaken]);
  const vv = useVisualViewport(!!typing && phone);
  // The layer comes down where a notice stands: one said before it opened would lie over its head.
  useEffect(() => {
    if (typing && phone) said.set(null);
  }, [typing, phone]);
  // Escape and the focus are the card's from the moment it is on the page, not from a frame later (web#326): a key
  // pressed in between went to nobody and the card stayed.
  useLayoutEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.activeElement as HTMLElement | null;
    (first?.current ?? ref.current)?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, []);
  return (
    <div class="scrim" ref={going} onClick={(ev) => ev.target === ev.currentTarget && onClose()}>
      {/* A phone's bottom card has its own colour on under its foot (the style sheet draws it as a shadow, and a
          shadow is not pressed): this stands where that colour is, so a press there is a press on the card and
          closes nothing (web#386). Nothing is drawn by it. */}
      {!typing && <div class="sheet-below" aria-hidden="true" />}
      <div
        class={`sheet${wide ? " wide" : ""}${typing ? " toplayer" : ""}${foot ? " ends" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={ref}
        data-testid={testid}
        data-shaken={shaken || undefined}
        style={typing && phone ? viewportVars(vv) : down ? { translate: `0 ${down}px`, transition: "none" } : undefined}
        onTouchStart={
          pulls
            ? (ev) => {
                const p = ev.touches[0];
                // Inside something that is scrolled down, the finger scrolls it back up first.
                let el = ev.target as HTMLElement | null;
                for (; el && el !== ev.currentTarget; el = el.parentElement) if (el.scrollTop > 0) return;
                if (ev.currentTarget.scrollTop > 0) return;
                pull.current = { x: p.clientX, y: p.clientY, on: null };
              }
            : undefined
        }
        onTouchMove={
          pulls
            ? (ev) => {
                const s = pull.current;
                if (!s) return;
                const p = ev.touches[0];
                const dy = p.clientY - s.y;
                const dx = p.clientX - s.x;
                if (s.on === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) s.on = dy > 0 && Math.abs(dy) > Math.abs(dx);
                if (!s.on) return;
                pulled.current = Math.max(0, dy);
                setDown(pulled.current);
              }
            : undefined
        }
        onTouchEnd={pulls ? () => letGo(pulled.current > PULL_SHUT) : undefined}
        onTouchCancel={pulls ? () => letGo(false) : undefined}
      >
        {/* Shown on a phone only, where it is the way to close a bottom card; the words "Close" are the way elsewhere. */}
        {!typing && <button class="sheet-handle" type="button" aria-label={t("common.close")} data-testid="sheet-handle" onClick={onClose} />}
        <div class="sheet-head">
          <h2>{title}</h2>
          <button class="btn quiet small sheet-close" type="button" onClick={onClose}>
            {t("common.close")}
          </button>
        </div>
        {under}
        {/* With a foot the card has three parts: the head and the foot stay, what is between them scrolls. */}
        {foot ? <div class="sheet-body">{children}</div> : children}
        {foot && <div class="sheet-foot">{foot}</div>}
        {typing && <div class="sheet-handle" aria-hidden="true" />}
      </div>
    </div>
  );
}

/** Where the mouse last moved on a notice. */
let mouseAt = { x: 0, y: 0 };
/** The mouse lay on a notice's place when that place was taken off the page: the notice that stood then, and where the mouse lay. */
let lain: { id: number; x: number; y: number } | null = null;
/**
 * The one sentence said after an action, with its undo when there is one. `at`: where it stands. "top" (everywhere
 * today): it floats at the top of the screen and slides down into place. "panel": it stands in the page where it is
 * drawn, as wide as what is around it, the words at the left and the way back at the right, and fades in; that is for
 * the right-hand column of the two-column desktop (web#285), above its row of buttons.
 *
 * It does not go while it is held (web#283): a finger on it, a press under way, the focus inside it. Let go, it counts
 * again from the start (`holdSaid`, `releaseSaid`). On a phone the held finger has to stay the page's for that
 * (web#338): once the browser makes something of its own of a long press (a word selected, a menu), it takes the
 * finger from the page (`pointercancel`) and tells nothing when it lifts. So there the notice's words are not
 * selected (the style sheet) and the system's menu for a long press is not shown.
 *
 * On a phone, at the top, it is also taken away by hand (web#283 c7679248461): a tap on it anywhere but on what is
 * pressed in it, or a finger moved up on it. It goes on the click and not when the finger lifts: taken away sooner,
 * the click that follows would land on what was under it.
 *
 * At the top it stands under the page's first row, not over it (web#328; `SAID_UNDER`): how far down that row reaches
 * is read here and given to the style sheet as `--said-under`. It is read when the notice comes, before it is first
 * drawn, and again with every frame the browser draws for as long as the notice stands: the row moves when the page is
 * scrolled, when another page or an item that slides in takes its place, when the window changes size, and when
 * something above it arrives late or grows (the strip about notifications, a conversation's title). None of these
 * tells the notice, and some tell nobody, so it looks. It stands for seconds, and a look is a few rows measured.
 */
export function Said({ at = "top" }: { at?: "top" | "panel" }) {
  const s = useStore(said);
  const phone = useMedia(PHONE);
  /** When the press under way began, to tell a tap from a finger held on the notice. */
  const pressed = useRef<number | null>(null);
  /** Where the finger was put down, while one finger is on the notice. */
  const finger = useRef<{ x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const going = useLeaving("layer");
  /** The mouse is on the notice, and has moved there (web#680). A finger is not: it is on it only while it presses. */
  const over = useRef(false);
  /** The notice this place showed last. */
  const showed = useRef<number | undefined>(undefined);
  showed.current = s?.id;
  // One function for as long as the notice's place stands: a new one each time would be told "gone" each time.
  // The notice's place can be taken off the page from under the mouse (the column beside a list is drawn anew when it
  // turns to the next item): no "left" is told then. The notice this place showed is let go of here, as when the
  // mouse leaves. A newer one that stands by then was never this place's: its time is its own, and is not touched
  // (web#743). Either way the mouse lies where it lay: a place drawn under it for the notice that stands takes the
  // mouse to be on it, as the same place does for a notice that takes another's place.
  const boxRef = useMemo(
    () => (el: HTMLDivElement | null) => {
      box.current = el;
      const now = said.get();
      if (!el && over.current) {
        over.current = false;
        if (now?.id === showed.current) releaseSaid();
        lain = now ? { id: now.id, ...mouseAt } : null;
      } else if (el && lain) {
        // The column is drawn more than once on its way to the next item, and not each time in the same place.
        const r = el.getBoundingClientRect();
        if (lain.id !== now?.id) lain = null;
        else if (lain.x >= r.left && lain.x <= r.right && lain.y >= r.top && lain.y <= r.bottom) {
          over.current = true;
          lain = null;
        }
      }
      going(el);
    },
    [],
  );
  const shown = !!s;
  // A notice with something to press does not go while the mouse is on it or the keyboard is in it (web#680): the
  // one who is on their way to "Undo" has it still there. Let go of in one way, it is still kept in the other; with
  // neither, it counts again as it always did. A notice with nothing to press goes under a mouse as before.
  const pressable = !!(s && (s.action || s.actions?.length || s.place));
  const kept = () => (pressable && over.current) || !!box.current?.contains(document.activeElement);
  const letGo = () => void (kept() || releaseSaid());
  // A notice that takes the place of another under a mouse that has not moved is kept as well.
  const id = s?.id;
  useEffect(() => {
    if (id !== undefined && pressable && over.current) holdSaid();
  }, [id, pressable]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || at !== "top") return;
    let frame = 0;
    let was = NaN;
    const place = () => {
      const under = saidUnder([...document.querySelectorAll(SAID_UNDER)].map((row) => row.getBoundingClientRect()));
      if (under !== was) el.style.setProperty("--said-under", `${(was = under)}px`);
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [shown, at]);
  if (!s) return null;
  const byHand = (phone && at === "top") || !!s.tap;
  // The group the sentence names is pressed where it stands in the sentence; the sentence stays, with its way back.
  const place = s.place && s.text.startsWith(s.place.label, s.place.at) ? s.place : null;
  return (
    <div
      class={`said${s.bad ? " bad" : ""}${s.whole ? " whole" : ""}${s.cut ? " named" : ""}${s.waiting ? " waiting" : ""}${s.actions?.length ? " acts" : ""}`}
      data-at={at}
      data-testid="said"
      ref={boxRef}
      role="status"
      aria-live="polite"
      onPointerDown={(ev) => {
        pressed.current = ev.timeStamp;
        holdSaid();
      }}
      onPointerMove={(ev) => {
        // The mouse moved on it. A notice drawn under a mouse that lies still is not kept for that: nobody is on
        // their way to it (and the browser tells "entered" of such a one, which is why this does not listen to that).
        if (ev.pointerType !== "mouse") return;
        mouseAt = { x: ev.clientX, y: ev.clientY };
        if (over.current) return;
        over.current = true;
        if (pressable) holdSaid();
      }}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onPointerLeave={() => {
        over.current = false;
        letGo();
      }}
      onFocusCapture={holdSaid}
      onBlurCapture={letGo}
      onClick={
        byHand
          ? (ev) => {
              const began = pressed.current;
              pressed.current = null;
              const onButton = !!(ev.target as Element).closest("button, a");
              if (tapEndsSaid(onButton, began === null ? null : ev.timeStamp - began)) endSaid(s.id);
            }
          : undefined
      }
      onTouchStart={
        byHand
          ? (ev) => {
              const p = ev.touches[0];
              finger.current = ev.touches.length === 1 && p ? { x: p.clientX, y: p.clientY } : null;
            }
          : undefined
      }
      onTouchMove={
        byHand
          ? (ev) => {
              const from = finger.current;
              const p = ev.touches[0];
              if (!from || !p || !swipeEndsSaid(p.clientX - from.x, p.clientY - from.y)) return;
              finger.current = null;
              endSaid(s.id);
            }
          : undefined
      }
      onTouchEnd={byHand ? () => (finger.current = null) : undefined}
      onTouchCancel={byHand ? () => (finger.current = null) : undefined}
      onContextMenu={
        byHand
          ? (ev) => {
              // A long press, by a finger or as a screen reader makes one. The mouse's other button keeps its menu;
              // a browser that does not say what pressed is taken for a phone's.
              if (!("pointerType" in ev) || ev.pointerType !== "mouse") ev.preventDefault();
            }
          : undefined
      }
    >
      {s.waiting && <WaitMark late as="said-turn" />}
      {place ? (
        <span>
          {s.text.slice(0, place.at)}
          <button class="link" type="button" data-testid="said-place" onClick={place.show}>
            {place.label}
          </button>
          {s.text.slice(place.at + place.label.length)}
        </span>
      ) : s.cut ? (
        // One line: the part that gives way is cut with an ellipsis, the words around it are whole (web#828). A
        // sentence that follows is whole too, and on a phone goes under when the line has not the room for both.
        <span class={`said-line${s.cut.folds ? " folds" : ""}`}>
          <span class="said-first">
            {s.text.slice(0, s.cut.at)}
            <span class="said-cut">{s.text.slice(s.cut.at, s.cut.at + s.cut.length)}</span>
            {s.text.slice(s.cut.at + s.cut.length, s.cut.rest)}
          </span>
          {s.cut.rest !== undefined && <span class="said-rest">{s.text.slice(s.cut.rest)}</span>}
        </span>
      ) : (
        <span>{s.text}</span>
      )}
      {s.action && (
        <button
          class="link"
          type="button"
          data-said-action=""
          onClick={() => {
            s.action!.run();
            said.set(null);
          }}
        >
          {s.action.label}
        </button>
      )}
      {s.actions && s.actions.length > 0 && (
        <span class="said-acts">
          {s.actions.map((a) => (
            <button
              key={a.id}
              class="said-act"
              type="button"
              data-testid={`said-${a.id}`}
              aria-busy={a.busy || undefined}
              disabled={a.busy}
              onClick={() => {
                a.run();
                // What it did may have put another notice here, or changed this one: then that is what stands.
                if (said.get() === s) said.set(null);
              }}
            >
              {a.label}
            </button>
          ))}
        </span>
      )}
    </div>
  );
}

/**
 * Opening the app is one wait, said in one place (web#396): the screen that holds nothing else waits for the account,
 * then the page waits for what it shows. The page's "Loading…" goes on where the first was: in the middle of the
 * screen, with no new wait of `--ke-wait-show`, no new fade, and its two lines where they were in their round. It
 * takes the wait over when the first is on the page as it comes, or left it within a frame; one takes it over, once.
 * The first stands there by the same rule as the one that takes over (`wait-whole`, `wait-held`), not by its screen's
 * height (web#404).
 */
const first = { since: 0, up: false, gone: -Infinity, taken: true };
const WAIT_JOINS = 20;

function Wait({ whole }: { whole?: boolean }) {
  const [ago] = useState(() => {
    const now = performance.now();
    if (whole) return Object.assign(first, { since: now, taken: false }) && 0;
    if (first.taken || !(first.up || now - first.gone <= WAIT_JOINS)) return 0;
    first.taken = true;
    return Math.max(1, Math.round(now - first.since));
  });
  useLayoutEffect(() => {
    if (!whole) return;
    first.up = true;
    return () => Object.assign(first, { up: false, gone: performance.now() });
  }, []);
  return (
    <p class={`sentence quiet loading wait-late${whole ? " wait-whole" : ago ? " wait-held" : ""}`} aria-busy="true" style={ago ? { "--wait-ago": `${ago}ms` } : undefined}>
      <WaitMark size={20} />
      {t("common.loading")}
    </p>
  );
}

/** `whole`: it is all the screen holds (the app is starting); what waits next goes on in its place. */
export function Loading({ error, whole }: { error?: string | null; whole?: boolean }) {
  return error ? <p class="sentence bad" role="alert">{error}</p> : <Wait whole={whole} />;
}

/**
 * A switch moves the moment it is pressed and shows that it is waiting; when the core refuses,
 * it goes back to where it was (the caller says why).
 */
export function Switch({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: (next: boolean) => unknown; disabled?: boolean }) {
  const [waiting, setWaiting] = useState<boolean | null>(null);
  const shown = waiting ?? on;
  const press = () => {
    const next = !on;
    setWaiting(next);
    Promise.resolve(onChange(next)).then(
      () => setWaiting(null),
      () => setWaiting(null),
    );
  };
  return (
    <button class={`switch${shown ? " on" : ""}`} type="button" role="switch" aria-checked={shown} aria-label={label} aria-busy={waiting !== null} disabled={disabled || waiting !== null} onClick={press}>
      <span class="switch-knob" aria-hidden="true" />
      {/* The word keeps the room of the wider of the two words, whichever is shown: the other one (`data-other`) is laid
          under it by the style sheet, unseen, not read out and not in the page's text, and only lends its width. The
          switch is therefore one width on and off, and where a row pushes it to the right its track stays where it is
          when it is turned (web#191: in English "On" and "Off" are not one width). */}
      <span class="switch-word" data-other={shown ? t("common.off") : t("common.on")}>{shown ? t("common.on") : t("common.off")}</span>
    </button>
  );
}
