import { useLayoutEffect, useRef } from "preact/hooks";
import { lang, t } from "../i18n";
import { say, sayError } from "../lib";
import { howToHere } from "../notify-how";
import { settingsKeyHere, type SettingsSentence } from "../notify-settings";
import { StillOnItsWay, askAndSubscribe, broken, decline, hush, pressed, saidAt, settling, type Place } from "../push";
import { session } from "../session";
import { useStore } from "../store";
import type { Device } from "../types";

/** Sentences that follow one another on one line: English sets a space between two, Chinese nothing. */
export function Sentences({ parts }: { parts: string[] }) {
  const gap = lang() === "en" ? " " : "";
  return <>{parts.map((s, i) => (i ? gap + s : s))}</>;
}

/**
 * One of the three sentences that send the user to "the settings", in the wording for this page as it runs now: the
 * browser's settings, or, in the installed copy on a phone or a tablet, nobody's by name (`notify-settings.ts`, the
 * one place that chooses). The strip and Notifications say these three through here and in no other way.
 */
export const settingsSentence = (key: SettingsSentence): string => t(settingsKeyHere(key));

/**
 * What is said when the browser does not allow notifications: that they are off and where they are turned on (in
 * whose settings, `settingsSentence` chooses: the installed copy on a phone does not name the browser's);
 * how to get there, for a browser that is known for sure (`notify-how.ts`); and what comes after:
 * - `reconnects`, for a device that had them on: they come back by themselves once they are allowed;
 * - `press`, for a device that never had them on, or whose user said "No thanks": nothing connects by itself for
 *   those, so the sentence names the button to press.
 */
export function offSentences(then: "reconnects" | "press"): string[] {
  const how = howToHere(lang());
  return [settingsSentence("notify.off_here"), ...(how ? [how] : []), t(then === "reconnects" ? "notify.off_after" : "notify.off_then_press")];
}

/**
 * Said in Notifications, at the button, when a button was pressed again in the same opening of the page and the
 * browser still says "not asked": its box was closed, never came up, or waits where the user did not look. (On the
 * shell's strip the same sentence takes the place of the strip's own; pressed there, it is said here as well once the
 * user is on this page, which has no strip.)
 */
export function NotOnYet() {
  if (saidAt("settings", useStore(pressed)) !== "not_yet") return null;
  return (
    <p class="quiet small" data-testid="notify-not-yet" aria-live="polite">
      {t("notify.not_on_yet")}
    </p>
  );
}

/**
 * What a press that did not work is told. What could not be subscribed or handed in is said the way every failed call
 * is. A press whose button waited its whole time (`WAIT_MS`) while that was still on its way got no answer in time:
 * it is told the sentence for no connection, which is there already (cto, web#187: a press is never left without a
 * word; no new words for it).
 */
export const sayFailedPress = (err: unknown) => (err instanceof StillOnItsWay ? say(t("common.offline"), undefined, true) : sayError(err));

/**
 * The press of "Notify me", of "Turn notifications back on" and of "Connect notifications". The browser's question is
 * the first thing this very press does: nothing is waited for before `askAndSubscribe`, and it waits for nothing
 * before the question. The button does not wait for the browser's answer, which may come much later or never: it can
 * be pressed again at once, and waits only while a press is subscribing and handing in (`settling`), for `WAIT_MS` at
 * most. A press that did not work is told so (`sayFailedPress`).
 */
export function useTurnOn(device: Device | null, place: Place): [boolean, () => void] {
  const busy = useStore(settling);
  const press = () => {
    if (device) askAndSubscribe(device, place).catch(sayFailedPress);
  };
  return [busy, press];
}

/**
 * The button of "one more step" (`one_more`): "Connect notifications", and "Connecting…" while it waits, for the page
 * connecting by itself and for a press alike. A waiting button that only turned grey would not say that anything is
 * being done (user experience). Its own words say that it waits, so the "…" every other waiting button is given by
 * the style sheet is left off this one (`waits-in-words`).
 */
export function ConnectButton({ busy, press, small }: { busy: boolean; press: () => void; small?: boolean }) {
  return (
    <button class={`btn${small ? " small" : ""} waits-in-words`} type="button" data-testid="notify-connect" disabled={busy} aria-busy={busy} onClick={press}>
      {t(busy ? "notify.connecting" : "notify.connect")}
    </button>
  );
}

type Says = "stopped" | "off" | "stays_off" | "back" | "one_more";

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
 * - that sentence still there when the user is back from the browser's settings, having allowed them: "one more
 *   step", with "Connect notifications" (waiting, "Connecting…", while the page connects by itself) and "No thanks",
 *   as under "stopped". "No thanks" is the same refusal; the cell is then the Notifications page's (`decline`);
 * - "back on" for a few seconds, once, after the load that connected by itself a device whose browser had said
 *   "not allowed" the time before: the user went and allowed them, as the strip told them to.
 */
export function NotifyStrip() {
  const stopped = useStore(broken);
  const said = useStore(pressed);
  const device = useStore(session).device ?? null;
  const [busy, reopen] = useTurnOn(device, "strip");
  const box = useRef<HTMLDivElement>(null);
  const mine = saidAt("strip", said);
  const says: Says | null = !device
    ? null
    : mine === "back" || mine === "stays_off" || mine === "one_more"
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
        : [says === "back" ? t("notify.back_on") : says === "one_more" ? t("notify.one_more") : settingsSentence("notify.stays_off")];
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
      {says === "one_more" && <ConnectButton busy={busy} press={reopen} small />}
      {says !== "back" && (
        <button
          class="link notify-strip-close"
          type="button"
          onClick={() => (says === "stays_off" ? pressed.set(null) : says === "stopped" || says === "one_more" ? void decline(device) : hush(device))}
        >
          {t(says === "stopped" || says === "one_more" ? "notify.no_thanks" : "notify.got_it")}
        </button>
      )}
    </div>
  );
}
