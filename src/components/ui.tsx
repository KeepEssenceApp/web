import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { createStore, useStore } from "../store";
import { said } from "../lib";
import { meta } from "../session";
import { shared, t } from "../i18n";
import type { ItemKind, Verdict } from "../types";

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

// What Tab can stop at. Which of them it does stop at is decided where it is asked (`tabStops`).
const STOPS = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable=""], [contenteditable="true"]';
// A sentence that is read out when it changes. Out of reach it would say nothing, and it lies over a sheet, not behind it.
const SPOKEN = '[aria-live], [role="status"], [role="alert"]';
// What a press is meant for when it lands on it. A press anywhere else in a sheet is on the sheet's own ground.
const PRESSED = "a, button, input, textarea, select, label, summary";

const radioOf = (el: Element) => (el instanceof HTMLInputElement && el.type === "radio" && el.name ? el : null);
/** Radio buttons of one group are one stop: Tab goes to the chosen one and on from there. */
const oneStop = (a: Element, b: Element) => {
  const [x, y] = [radioOf(a), radioOf(b)];
  return !!x && !!y && x.name === y.name && x.form === y.form;
};
const shown = (el: HTMLElement) => (el.checkVisibility ? el.checkVisibility({ checkVisibilityCSS: true }) : el.getClientRects().length > 0);

/** Where Tab stops inside `root`, in the order of the page. */
function tabStops(root: HTMLElement): HTMLElement[] {
  const all = [...root.querySelectorAll<HTMLElement>(STOPS)].filter((el) => el.tabIndex >= 0 && !el.matches(":disabled") && !el.closest("[inert]") && shown(el));
  return all.filter((el) => !radioOf(el) || radioOf(el)!.checked || !all.some((other) => oneStop(el, other) && radioOf(other)!.checked));
}

/**
 * Tab (`back`: Shift+Tab) from where the focus is would leave `root`: no stop inside it is left that way. From outside it,
 * and from nowhere (a control that had the focus is gone), every Tab would.
 */
function leaves(root: HTMLElement, stops: HTMLElement[], at: Element | null, back: boolean): boolean {
  if (!at || !root.contains(at)) return true;
  const side = back ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
  return !stops.some((stop) => stop !== at && !oneStop(stop, at) && (at.compareDocumentPosition(stop) & side) !== 0);
}

/**
 * Puts the page around `layer` out of reach, for the keyboard, the pointer and a screen reader alike, and gives back what
 * undoes it. The layer's own ancestors hold it and stay; what is not this page's own (beside its root) is left alone.
 */
function holdPage(layer: HTMLElement): () => void {
  const held = new Set<HTMLElement>();
  const hold = (other: Node) => {
    if (!(other instanceof HTMLElement) || other.contains(layer) || other.inert || other.matches(SPOKEN)) return;
    other.inert = true;
    held.add(other);
  };
  // What is put into the page while the layer is up is behind it like the rest: a part that was still waiting for its
  // answer when the layer opened (the month card under the notes) would else be in reach of a `focus()` and of a screen
  // reader's cursor, and Enter on it would leave the page (internal-qa#105, Project 7388780241). It is held the moment
  // it is put in, before anything else can happen to it, and let go with the others.
  const watch = new MutationObserver((changes) => changes.forEach((change) => change.addedNodes.forEach(hold)));
  for (let el = layer; el.parentElement && el.parentElement !== document.body; el = el.parentElement) {
    [...el.parentElement.children].forEach(hold);
    watch.observe(el.parentElement, { childList: true });
  }
  return () => {
    watch.disconnect();
    held.forEach((el) => (el.inert = false));
  };
}

// How many sheets are open. While one is, the page around it is out of reach.
const sheets = createStore(0);
/** A sheet is open at this moment. */
export const sheetOpen = () => sheets.get() > 0;
/**
 * A sheet is open, so the page around it is out of reach. What the page would draw over it by itself meanwhile (the
 * inbox's box) is part of that page: drawn, it could be seen and not used. It waits until the sheet is gone.
 */
export function useSheetOpen(): boolean {
  const [open, setOpen] = useState(sheetOpen);
  useLayoutEffect(() => {
    const read = () => setOpen(sheetOpen());
    // Asked once more now that it listens: a sheet drawn in the same step has counted itself already.
    read();
    return sheets.subscribe(read);
  }, []);
  return open;
}

/**
 * A dialog: centred on wide screens, a bottom sheet on phones. While it is open the keyboard stays in it: Tab and
 * Shift+Tab go round its own controls, and the page behind it can be neither focused nor pressed (web#87, internal-qa#105).
 * Escape, Close and a press beside it close it, and the focus goes back to where it was before the sheet opened.
 *
 * `madeWay`: asked when the sheet goes. True when the user chose something in it that it made way for: where the focus
 * was before the sheet opened no longer counts then, and what was chosen takes the focus itself (Project 7388698920).
 */
export function Sheet({ title, onClose, children, wide, madeWay }: { title: string; onClose: () => void; children: ComponentChildren; wide?: boolean; madeWay?: () => boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const way = useRef(madeWay);
  way.current = madeWay;
  // In the same step in which the sheet is drawn: there is no moment in which it is up and a key still goes to the page.
  useLayoutEffect(() => {
    const sheet = ref.current!;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") return onClose();
      // Ctrl+Tab and Cmd+Tab are the browser's and the system's own. Option+Tab is Safari's Tab through every link.
      if (ev.key !== "Tab" || ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.isComposing) return;
      const back = ev.shiftKey;
      const round = () => (tabStops(sheet).at(back ? -1 : 0) ?? sheet).focus();
      // Between two of its stops the browser moves the focus as it always does. Only the step that would leave is taken here.
      if (leaves(sheet, tabStops(sheet), document.activeElement, back)) {
        ev.preventDefault();
        round();
        return;
      }
      // The browser's own step can still end outside: Safari's Tab passes over links, so from the last button before a
      // link it finds nothing more in the sheet. Once the step is made, a focus that is not in the sheet is brought round.
      setTimeout(() => sheet.isConnected && !sheet.contains(document.activeElement) && round());
    };
    document.addEventListener("keydown", onKey);
    const prev = document.activeElement as HTMLElement | null;
    const release = holdPage(sheet.parentElement!);
    sheets.set((n) => n + 1);
    sheet.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      // First the page is given back, then the focus: what is out of reach cannot take it.
      release();
      if (!way.current?.()) prev?.focus?.();
      // Last: what waited for the sheet to go is drawn on a page that is in reach again, and takes the focus after this.
      sheets.set((n) => n - 1);
    };
  }, []);
  return (
    <div
      class="scrim"
      onClick={(ev) => {
        // A press on the sheet's own ground, or beside it to close it, ends here. The page around the sheet does not take
        // it for a press on the row the sheet was opened from: a list beside a panel opened that row behind the sheet, and
        // a row in one column, drawn anew by the time the press came up to it, opened its deep read in place of the sheet.
        if (!(ev.target as Element).closest(PRESSED)) ev.preventDefault();
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div class={`sheet${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <div class="sheet-head">
          <h2>{title}</h2>
          <button class="btn quiet small" type="button" onClick={onClose}>
            {t("common.close")}
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** The one sentence said after an action, with its undo when there is one. */
export function Said() {
  const s = useStore(said);
  // Asked at every drawing, not when the sentence came: a sheet opened after the sentence, and a sentence said while a
  // sheet is open, are the same to it.
  const behind = useSheetOpen();
  if (!s) return null;
  // The group the sentence names is pressed where it stands in the sentence; the sentence stays, with its way back.
  // Not while a sheet is open: the name opens a group on the page behind the sheet and gives a row there the keyboard,
  // or leaves the page, which is what a sheet is there to keep from happening (Project 7390149067 ①). The sentence is
  // said and read out as it is, the name plain words in it, and the name is a button again once the sheet is gone. The
  // way back beside it only undoes what the user just did, and stays (Project 7388620948 ②).
  const place = !behind && s.place && s.text.startsWith(s.place.label, s.place.at) ? s.place : null;
  // A press on the words of the sentence is a press on nothing. While a sheet is open it would still take the keyboard
  // from the sheet (a press on what cannot hold the focus leaves the focus nowhere): it is kept where it is.
  const onWords = (ev: MouseEvent) => {
    if (!(ev.target as Element).closest(PRESSED)) ev.preventDefault();
  };
  return (
    <div class={`said${s.bad ? " bad" : ""}`} role="status" aria-live="polite" onMouseDown={behind ? onWords : undefined}>
      {place ? (
        <span>
          {s.text.slice(0, place.at)}
          <button class="link" type="button" data-testid="said-place" onClick={place.show}>
            {place.label}
          </button>
          {s.text.slice(place.at + place.label.length)}
        </span>
      ) : (
        <span>{s.text}</span>
      )}
      {s.action && (
        <button
          class="link"
          type="button"
          onClick={() => {
            s.action!.run();
            said.set(null);
          }}
        >
          {s.action.label}
        </button>
      )}
    </div>
  );
}

export function Loading({ error }: { error?: string | null }) {
  return error ? <p class="sentence bad" role="alert">{error}</p> : <p class="sentence quiet" aria-busy="true">{t("common.loading")}</p>;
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
      <span>{shown ? t("common.on") : t("common.off")}</span>
    </button>
  );
}
