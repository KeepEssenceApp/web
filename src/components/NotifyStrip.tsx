import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { lang, t } from "../i18n";
import { sayError } from "../lib";
import { howToHere } from "../notify-how";
import { askAndSubscribe, broken, decline, hush, pressed, saidAt, settling, type Place } from "../push";
import { session } from "../session";
import type { Store } from "../store";
import type { Device } from "../types";

/**
 * A store's value for a component, and a new drawing whenever it is written. The store is read once more when the
 * component starts to listen: what a load of the page finds out about notifications can be written between a
 * component's first drawing and that moment, and the strip would then never come up. `useStore` on main does not do
 * this yet (web#92; web#93 puts it right there): once it does, this is `useStore`.
 */
export function useLive<T>(store: Store<T>): T {
  const [, tick] = useState(0);
  const value = store.get();
  const drawn = useRef(value);
  drawn.current = value;
  useEffect(() => {
    const again = () => tick((n) => n + 1);
    const stop = store.subscribe(again);
    if (!Object.is(store.get(), drawn.current)) again();
    return stop;
  }, [store]);
  return value;
}

/** Sentences that follow one another on one line: English sets a space between two, Chinese nothing. */
export function Sentences({ parts }: { parts: string[] }) {
  const gap = lang() === "en" ? " " : "";
  return <>{parts.map((s, i) => (i ? gap + s : s))}</>;
}

/**
 * What is said when the browser does not allow notifications: that they are off and where they are turned on;
 * how to get there, for a browser that is known for sure (`notify-how.ts`); and what comes after:
 * - `reconnects`, for a device that had them on: they come back by themselves once they are allowed;
 * - `press`, for a device that never had them on, or whose user said "No thanks": nothing connects by itself for
 *   those, so the sentence names the button to press.
 */
export function offSentences(then: "reconnects" | "press"): string[] {
  const how = howToHere(lang());
  return [t("notify.off_here"), ...(how ? [how] : []), t(then === "reconnects" ? "notify.off_after" : "notify.off_then_press")];
}

/**
 * Said in Notifications, at the button, when a button was pressed again in the same opening of the page and the
 * browser still says "not asked": its box was closed, never came up, or waits where the user did not look. (On the
 * shell's strip the same sentence takes the place of the strip's own; pressed there, it is said here as well once the
 * user is on this page, which has no strip.)
 */
export function NotOnYet() {
  if (saidAt("settings", useLive(pressed)) !== "not_yet") return null;
  return (
    <p class="quiet small" data-testid="notify-not-yet" aria-live="polite">
      {t("notify.not_on_yet")}
    </p>
  );
}

/**
 * The press of "Notify me" and of "Turn notifications back on". The browser's question is the first thing this
 * very press does: nothing is waited for before `askAndSubscribe`, and it waits for nothing before the question.
 * The button does not wait for the browser's answer, which may come much later or never: it can be pressed again
 * at once, and waits only while a press is subscribing and handing in (`settling`). What cannot be subscribed or
 * handed in is said the way every failed call is.
 */
export function useTurnOn(device: Device | null, place: Place): [boolean, () => void] {
  const busy = useLive(settling);
  const press = () => {
    if (device) askAndSubscribe(device, place).catch(sayError);
  };
  return [busy, press];
}

type Says = "stopped" | "off" | "stays_off" | "back";

/**
 * Notifications stopped on this device: one thin strip at the top of the main column, on every page that has the
 * shell but Notifications in settings, which says the same itself (`Shell`). A sentence, at most one button, one
 * word that closes it. It is not a dialog: it lies in the flow, covers nothing, takes no focus and does not hold the
 * page still. It hangs on the shell, so it stays while the pages under it change, until notifications are on again
 * or it is closed. Someone who never had notifications on never sees it; `/save` has no shell.
 * - not asked, or allowed and not put right: the sentence, "Turn notifications back on", "No thanks". "No thanks"
 *   is a refusal (`decline`): the strip does not come back, and nothing is connected by itself any more. Pressed
 *   again in the same opening with the browser still at "not asked", the sentence gives way to one that says so;
 *   the two buttons stay;
 * - not allowed: where it has to be turned on, no button (one here could do nothing), "Got it", which only puts
 *   the strip away while the browser goes on saying so (`hush`);
 * - after a press here: "back on" for a few seconds; or, the user having told the browser no, one sentence that
 *   stays until it is closed. What a press in Notifications came to is said there, not here;
 * - "back on" for a few seconds, once, after the load that connected by itself a device whose browser had said
 *   "not allowed" the time before: the user went and allowed them, as the strip told them to.
 */
export function NotifyStrip() {
  const stopped = useLive(broken);
  const said = useLive(pressed);
  const device = useLive(session).device ?? null;
  const [busy, reopen] = useTurnOn(device, "strip");
  const box = useRef<HTMLDivElement>(null);
  const mine = saidAt("strip", said);
  const says: Says | null = !device
    ? null
    : mine === "back" || mine === "stays_off"
      ? mine
      : stopped && !stopped.hushed
        ? stopped.permission === "denied"
          ? "off"
          : "stopped"
        : null;
  // The pages that fill the screen exactly (a list with what is open beside it; Today) are told how much of it the
  // strip takes, so that they still end where the screen ends.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const root = document.documentElement;
    const tell = () => root.style.setProperty("--strip-h", `${el.offsetHeight}px`);
    tell();
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(tell);
    watch?.observe(el);
    return () => {
      watch?.disconnect();
      root.style.removeProperty("--strip-h");
    };
  }, [says]);
  if (!says || !device) return null;
  const parts =
    says === "stopped"
      ? [t(mine === "not_yet" ? "notify.not_on_yet" : "notify.stopped")]
      : says === "off"
        ? offSentences("reconnects")
        : [t(says === "back" ? "notify.back_on" : "notify.stays_off")];
  return (
    <div class="notify-strip" ref={box} role="region" aria-label={t("set.notify")} data-testid="notify-strip" data-says={says}>
      <p class="notify-strip-text" data-testid="notify-strip-text" aria-live="polite">
        <Sentences parts={parts} />
      </p>
      {says === "stopped" && (
        <button class="btn small" type="button" disabled={busy} aria-busy={busy} onClick={reopen}>
          {t("notify.reopen")}
        </button>
      )}
      {says !== "back" && (
        <button
          class="link notify-strip-close"
          type="button"
          onClick={() => (says === "stays_off" ? pressed.set(null) : says === "stopped" ? void decline(device) : hush(device))}
        >
          {t(says === "stopped" ? "notify.no_thanks" : "notify.got_it")}
        </button>
      )}
    </div>
  );
}
