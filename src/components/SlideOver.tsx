import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import { closeSlide } from "../today-back";
import { useLeaving } from "../leave";

const TYPING = "input, textarea, select, [contenteditable]";

/**
 * Between a phone and the two columns (761 to 1023 px wide, web#285): one column, and an item of Today slides in over
 * it from the right, min(560 px, 45 %) wide. Today stays on the page under it, where it stood. Escape closes it, and
 * so does a press outside it; the keyboard goes into it when it opens and back to where it was when it closes. Made
 * wider, the window shows the same item in the column beside the list: the address is the item's own.
 */
export function SlideOver({ label, children }: { label: string; children: ComponentChildren }) {
  const ref = useRef<HTMLElement>(null);
  const going = useLeaving("layer");
  // Escape and the focus are its own from the moment it is on the page, not from a frame later (as the card of
  // `Sheet`, web#326): a key pressed in between went to nobody and the item stayed.
  useLayoutEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || ev.defaultPrevented) return;
      // A dialog over it closes itself first; Escape in a field belongs to the field.
      if (document.querySelector(".scrim, .compose-scrim") || (ev.target as Element | null)?.closest?.(TYPING)) return;
      closeSlide();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus?.({ preventScroll: true });
    };
  }, []);
  return (
    <div class="slide-scrim" data-testid="slide-scrim" ref={going} onClick={(ev) => ev.target === ev.currentTarget && closeSlide()}>
      <aside class="slide" role="dialog" aria-label={label} tabIndex={-1} ref={ref} data-testid="slide">
        {children}
      </aside>
    </div>
  );
}
