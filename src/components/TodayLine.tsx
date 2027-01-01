import type { ComponentChildren, RefObject } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { api } from "../api";
import { todayLine } from "../assistant-trouble";
import { t } from "../i18n";
import { assistantName } from "../assistant-name";
import { useLoad } from "../lib";
import { canManage, digestAsked, digestUnread, refresh, statusSeen } from "../session";
import { listCameFirst, listIsShown, mayComeLate, returned } from "../today-line-late";
import { useStore } from "../store";
import { caughtUpShown } from "../today-handled";
import type { Status } from "../types";

/**
 * The assistant that holds the daily digest role, while today's digest is due and not written
 * yet (QA #29): the sentences name it instead of speaking of "an assistant". Asked only then.
 */
export function useDigestWriter(s: Status | undefined): Status["assistants"][number] | null {
  const due = s?.no_digest_reason === "waiting_for_assistant";
  const settings = useLoad(() => (due ? api.settings() : Promise.resolve(null)), [due]);
  const id = due ? settings.data?.roles.digest : null;
  return (id && s?.assistants.find((a) => a.id === id)) || null;
}

/** Why there is no daily digest today, in one line that never says no assistant has come. */
export function noDigest(s: Status, writer: Status["assistants"][number] | null) {
  if (!s.no_digest_reason) return null;
  if (s.no_digest_reason === "waiting_for_assistant" && writer) return t("status.no_digest.waiting_for", { name: assistantName(writer.name) });
  return t(`status.no_digest.${s.no_digest_reason}`);
}

/**
 * No screen has a status bar to ask for the status (web#282, web#285), so the shell asks: when something is saved or handled,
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
 * The one line under Today's title (web#282 on a phone; web#285 at every width, at the top of the list's column on a
 * wide screen). Most of the time there is none, and it then takes no height: the status bar that stood here on every
 * visit is gone. Which line, and when: `todayLine`.
 * - The assistants are in trouble, or a daily digest is unread: a row that is pressed as a whole, the sentence and
 *   then the words that say where it leads. No dot in front.
 * - Today's daily digest is due and is not there: one quiet sentence that says why, not a row and not pressed.
 * - With nothing of today left to deal with, the unread digest has a button on the page and no line here (web#368).
 */
export function TodayLine() {
  const s = useStore(statusSeen);
  const unread = useStore(digestUnread);
  const tick = useStore(refresh);
  // How many items the unread digest has: asked only while one is unread, and the row waits for the number.
  const latest = useLoad(() => (unread ? api.digest("latest") : Promise.resolve(null)), [unread, tick]);
  const d = unread ? latest.data : null;
  const n = d && !d.read ? (d.counts?.saved ?? d.worth.length + d.rest.length) : null;
  // A digest is unread and nothing else takes the line: the row is there before its number is, with no words yet
  // and as high as it will be, so that the number does not move anything when it comes (web#532).
  const counting = unread && n === null && !latest.error && !todayLine(s, null);
  const line = todayLine(s, n) ?? (counting && s ? ({ kind: "digest", n: null } as const) : null);
  const writer = useDigestWriter(line?.kind === "no_digest" ? s! : undefined);
  // The day is done and the page says so with a button to the unread digest (web#368): this line would say the same
  // thing a second time, and is not there. The other two lines are.
  const caughtUp = useStore(caughtUpShown);
  const wanted = !!line && !(line.kind === "digest" && caughtUp);
  // Whether the line is drawn, and how it came (web#532, `today-line-late.ts`). It is decided once, at the first
  // answer of this visit: with the list not there yet, or there after an answer, the line is drawn as it is called
  // for. With the list there before the answer it comes late, growing into its place, or waits: for the person to be
  // back at the top of the page, or for the next visit.
  const back = useStore(returned);
  const digestKnown = useStore(digestAsked);
  const answered = !!s && digestKnown;
  const came = useRef<"no" | "plain" | "late" | "waits">("no");
  const seenBack = useRef(back);
  // Whether the core called for a line at the last drawing since the first answer: null before that answer. It is
  // the core's call that is kept, not whether the line is drawn: a line the page itself leaves out for a while (a
  // digest's, while the block of the day done says it) is back at once when the page has it again.
  const calledBefore = useRef<boolean | null>(null);
  if (answered && came.current === "no") came.current = !wanted ? "plain" : !listIsShown() || !listCameFirst() ? "plain" : mayComeLate() ? "late" : "waits";
  // A line called for later in the same stay, with none there before it (today's digest became due while the page
  // stood open): it goes by the lines of one that came late (ticket 970). Over a list that is on the page it grows
  // into its place, or waits; before, it was drawn at once and pushed the list down.
  else if (came.current !== "no" && wanted && calledBefore.current === false) came.current = !listIsShown() ? "plain" : mayComeLate() ? "late" : "waits";
  if (answered) calledBefore.current = !!line;
  if (came.current === "waits" && back !== seenBack.current && wanted && mayComeLate()) came.current = "late";
  seenBack.current = back;
  // A line that is on the page and is not called for any more (ticket 985; user experience, ticket 970
  // c8281928623): the other way round of a line that comes late. The list not pressed or scrolled, it closes over
  // `--ke-dur-base` and the list moves up with it. Pressed or scrolled, it stays as it is, and is pressed as before,
  // until the person is back at the top of the page, or for the next time Today is opened; with less motion, for
  // the next time Today is opened. What stays is the line as it was last drawn. Only a line the core has stopped
  // calling for: one the page leaves out itself (a digest's, while the block of the day done says it) goes at once.
  const last = useRef<{ body: ComponentChildren; late: boolean } | null>(null);
  const leaving = useRef(false);
  const [, redraw] = useState(0);
  if (line && wanted && came.current !== "no" && came.current !== "waits") {
    const late = came.current === "late";
    // A device that cannot manage has no settings to be sent to: it is told, and the row leads nowhere.
    const body =
      line.kind === "no_digest" ? (
        <p class="today-why" role="status" data-testid="today-no-digest" data-reason={line.reason}>
          {noDigest(s!, writer)}
        </p>
      ) : line.kind === "digest" ? (
        <Row kind="digest" href="/digest" text={line.n === null ? "" : t("today.line.digest", { n: line.n })} go={t("today.line.digest_go")} counting={line.n === null} />
      ) : (
        <Row kind="trouble" href={canManage() ? line.href : null} text={t("today.line.trouble")} go={t("today.line.trouble_go")} />
      );
    // A line that is still counting has nothing to keep: what would stay is a row with no words.
    last.current = line.kind === "digest" && line.n === null ? null : { body, late };
    leaving.current = false;
    return <Late on={late}>{body}</Late>;
  }
  if (line || !answered || !last.current) {
    last.current = null;
    leaving.current = false;
    return null;
  }
  if (!leaving.current && mayComeLate()) leaving.current = true;
  return (
    <Late
      on={last.current.late}
      leaving={leaving.current}
      onLeft={() => {
        last.current = null;
        leaving.current = false;
        redraw((n) => n + 1);
      }}
    >
      {last.current.body}
    </Late>
  );
}

/**
 * A line that came after the list was drawn (web#532): it grows into its place over `--ke-dur-base`, from no height
 * to its own, and the list moves down with it. The height is the line's own, measured before the first frame.
 * `leaving`: the line is not called for any more and closes the same way, from its own height to none (ticket 985);
 * `onLeft` when it has.
 */
function Late({ on, leaving = false, onLeft, children }: { on: boolean; leaving?: boolean; onLeft?: () => void; children: ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null);
  const left = useRef(onLeft);
  left.current = onLeft;
  useLayoutEffect(() => {
    const el = box.current;
    // The line's own height: the box around it is already growing from nothing, or is about to close.
    const line = el?.firstElementChild as HTMLElement | null;
    if (el && line) el.style.setProperty("--line-height", `${line.offsetHeight}px`);
  }, [on, leaving]);
  // A line that leaves is gone when it has closed; and half a second on at the latest, should the page not be
  // drawn meanwhile (a tab in the background) and the end of the closing never be told.
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => left.current?.(), LEAVE_AT_MOST_MS);
    return () => clearTimeout(timer);
  }, [leaving]);
  if (leaving)
    return (
      <div class="today-line-leaving" ref={box} data-testid="today-line-leaving" onAnimationEnd={(ev) => ev.target === ev.currentTarget && left.current?.()}>
        {children}
      </div>
    );
  if (!on) return <>{children}</>;
  return (
    <div class="today-line-late" ref={box} data-testid="today-line-late">
      {children}
    </div>
  );
}
/** How long a line that leaves may take before it is taken off the page whatever has been told of its closing. */
const LEAVE_AT_MOST_MS = 500;

/**
 * The row. The words that lead on follow the sentence, on the line the sentence ends on, be that its first or a later
 * one; when they do not fit there, they go to the next line as a whole, at the right (web#282 c7679023497: a sentence
 * of two lines used to send them to a third, whatever room its second line had left). Which of the two it is cannot
 * be said in the style sheet (it depends on the words and the width), so it is measured: with the words laid out
 * after the sentence, are they still on the line the sentence ends on? Measured again whenever the row's width or
 * its words change.
 */
function Row({ kind, href, text, go, counting = false }: { kind: "trouble" | "digest"; href: string | null; text: string; go: string; counting?: boolean }) {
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
      {href && !counting && <span class="today-line-go">{go} ›</span>}
    </>
  );
  return href ? (
    <a class="today-line" href={href} ref={row as RefObject<HTMLAnchorElement>} data-testid="today-line" data-line={kind} aria-busy={counting ? "true" : undefined}>
      {inside}
    </a>
  ) : (
    <p class="today-line" role="status" ref={row as RefObject<HTMLParagraphElement>} data-testid="today-line" data-line={kind} aria-busy={counting ? "true" : undefined}>
      {inside}
    </p>
  );
}
