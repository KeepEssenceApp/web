import type { RefObject } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { api } from "../api";
import { todayLine } from "../assistant-trouble";
import { t } from "../i18n";
import { useLoad } from "../lib";
import { canManage, digestUnread, refresh, statusSeen } from "../session";
import { useStore } from "../store";
import { noDigest, useDigestWriter } from "./StatusBar";

/**
 * A phone has no status bar to ask for the status (web#282), so the shell asks: when something is saved or handled,
 * and once a minute, as the bar did. The answer goes where every place reads it (`statusSeen`, by `api.status`). A
 * read that fails changes nothing: what was known stays until a read answers.
 */
export function useStatusWatch(on: boolean) {
  const tick = useStore(refresh);
  useEffect(() => {
    if (!on) return;
    const ask = () => void api.status().catch(() => undefined);
    ask();
    const id = setInterval(ask, 60000);
    return () => clearInterval(id);
  }, [on, tick]);
}

/**
 * The one line under Today's title on a phone (web#282). Most of the time there is none: the status bar that stood
 * here on every visit is gone. Which line, and when: `todayLine`.
 * - The assistants are in trouble, or a daily digest is unread: a row that is pressed as a whole, the sentence and
 *   then the words that say where it leads. No dot in front.
 * - Today's daily digest is due and is not there: one quiet sentence that says why, not a row and not pressed.
 */
export function TodayLine() {
  const s = useStore(statusSeen);
  const unread = useStore(digestUnread);
  const tick = useStore(refresh);
  // How many items the unread digest has: asked only while one is unread, and the row waits for the number.
  const latest = useLoad(() => (unread ? api.digest("latest") : Promise.resolve(null)), [unread, tick]);
  const d = unread ? latest.data : null;
  const n = d && !d.read ? (d.counts?.saved ?? d.worth.length + d.rest.length) : null;
  const line = todayLine(s, n);
  const writer = useDigestWriter(line?.kind === "no_digest" ? s! : undefined);
  if (!line) return null;
  if (line.kind === "no_digest") {
    return (
      <p class="today-why" role="status" data-testid="today-no-digest" data-reason={line.reason}>
        {noDigest(s!, writer)}
      </p>
    );
  }
  if (line.kind === "digest") return <Row kind="digest" href="/digest" text={t("today.line.digest", { n: line.n })} go={t("today.line.digest_go")} />;
  // A device that cannot manage has no settings to be sent to: it is told, and the row leads nowhere.
  return <Row kind="trouble" href={canManage() ? line.href : null} text={t("today.line.trouble")} go={t("today.line.trouble_go")} />;
}

/**
 * The row. The words that lead on follow the sentence, on the line the sentence ends on, be that its first or a later
 * one; when they do not fit there, they go to the next line as a whole, at the right (web#282 c7679023497: a sentence
 * of two lines used to send them to a third, whatever room its second line had left). Which of the two it is cannot
 * be said in the style sheet (it depends on the words and the width), so it is measured: with the words laid out
 * after the sentence, are they still on the line the sentence ends on? Measured again whenever the row's width or
 * its words change.
 */
function Row({ kind, href, text, go }: { kind: "trouble" | "digest"; href: string | null; text: string; go: string }) {
  const row = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = row.current;
    const words = el?.querySelector<HTMLElement>(".today-line-go");
    if (!el || !words) return;
    const sentence = el.querySelector<HTMLElement>(".today-line-text")!;
    const measure = () => {
      el.removeAttribute("data-wrapped");
      // The line the sentence ends on, and where the words that lead on were put after it.
      const lines = sentence.getClientRects();
      const last = lines[lines.length - 1];
      const put = words.getBoundingClientRect();
      el.toggleAttribute("data-wrapped", !!last && put.top + put.height / 2 > last.bottom);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    // Only a change of width asks for a new measure: the measure itself changes the height.
    let width = el.offsetWidth;
    const seen = new ResizeObserver(() => {
      if (el.offsetWidth === width) return;
      width = el.offsetWidth;
      measure();
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, [text, go, href]);
  const inside = (
    <>
      <span class="today-line-text">{text}</span>
      {href && <span class="today-line-go">{go} ›</span>}
    </>
  );
  return href ? (
    <a class="today-line" href={href} ref={row as RefObject<HTMLAnchorElement>} data-testid="today-line" data-line={kind}>
      {inside}
    </a>
  ) : (
    <p class="today-line" role="status" ref={row as RefObject<HTMLParagraphElement>} data-testid="today-line" data-line={kind}>
      {inside}
    </p>
  );
}
