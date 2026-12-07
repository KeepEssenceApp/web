import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { useStore } from "../store";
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

/** A dialog: centred on wide screens, a bottom sheet on phones. */
export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ComponentChildren; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, []);
  return (
    <div class="scrim" onClick={(ev) => ev.target === ev.currentTarget && onClose()}>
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
  if (!s) return null;
  // The group the sentence names is pressed where it stands in the sentence; the sentence stays, with its way back.
  const place = s.place && s.text.startsWith(s.place.label, s.place.at) ? s.place : null;
  return (
    <div class={`said${s.bad ? " bad" : ""}`} role="status" aria-live="polite">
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
      {/* The word keeps the room of the wider of the two words, whichever is shown: the other one (`data-other`) is laid
          under it by the style sheet, unseen, not read out and not in the page's text, and only lends its width. The
          switch is therefore one width on and off, and where a row pushes it to the right its track stays where it is
          when it is turned (web#191: in English "On" and "Off" are not one width). */}
      <span class="switch-word" data-other={shown ? t("common.off") : t("common.on")}>{shown ? t("common.on") : t("common.off")}</span>
    </button>
  );
}
