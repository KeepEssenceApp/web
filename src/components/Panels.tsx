// What the panel beside a list shows on a wide screen when the opened thing is not an item or a
// note, or when nothing is open.
import { api } from "../api";
import { digestBeside } from "../desk";
import { asks, bylineOf, worthLine } from "../digest-desk";
import { QUEUE_PATH } from "../notes-list";
import { dayName, monthName, shared, t } from "../i18n";
import { useLoad } from "../lib";
import { go } from "../router";
import { closeSlide, enterCalendar, toCalendar } from "../today-back";
import { meta, refresh } from "../session";
import { useStore } from "../store";
import type { Calendar, Digest, QueueEntry } from "../types";
import { calendarHref, type CalendarFrom } from "../calendar-link";
import { rowUnreadable } from "../unreadable";
import { CalendarCounts, CalendarDots } from "./CalendarDots";
import { dayDone } from "../today-handled";
import { CaughtUp } from "./CaughtUp";
import { usePanelFoot } from "./Split";
import { Loading, Said, State, Stats, Unreadable, type DotKind } from "./ui";

/**
 * The card opens the month. Pressed on one of its days, it opens the month with that day
 * chosen (QA #73); a narrow screen has no day panel and shows the month. Either way the calendar's entry is made by
 * `toCalendar`: beside Today it says that Today is the entry before it (web#237).
 */
const openDay = (from: CalendarFrom) => (ev: MouseEvent) => {
  if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
  const day = (ev.target as HTMLElement | null)?.closest<HTMLElement>("[data-day]")?.dataset.day;
  if (!day) return enterCalendar(ev);
  ev.preventDefault();
  ev.stopPropagation();
  toCalendar(calendarHref(from, { day }));
};

/** The month as a card: one dot a day and the month's numbers. Pressing it opens the month. */
export function MonthCard({ cal }: { cal: Calendar }) {
  return (
    <a class="card month-card" href={calendarHref("notes")} aria-label={t("calendar.open")}>
      <span class="label">
        {t("calendar.title")} · {monthName(cal.month)}
      </span>
      <CalendarDots cal={cal} size="card" />
      <CalendarCounts cal={cal} />
    </a>
  );
}

const monthCells = (cal: Calendar) => [
  { id: "saved", n: cal.counts.saved, label: t("cal.saved") },
  { id: "digests", n: cal.counts.digests, label: t("cal.digests") },
  { id: "read", n: cal.counts.read, label: t("cal.read") },
  { id: "notes", n: cal.counts.notes, label: t("cal.notes") },
];

/** The month in a panel: the dots, and beside them the month's numbers as a grid. It opens the month, from the page the panel is beside. */
export function MonthPanel({ cal, from }: { cal: Calendar; from: CalendarFrom }) {
  return (
    <a class="card month-card month-wide" href={calendarHref(from)} aria-label={t("calendar.open")} data-testid="month-panel" onClick={openDay(from)}>
      <span class="label">
        {t("calendar.title")} · {monthName(cal.month)}
      </span>
      <span class="month-body">
        <CalendarDots cal={cal} size="card" />
        <Stats cells={monthCells(cal)} testid="month-counts" />
      </span>
    </a>
  );
}

/**
 * The column beside Today's list with no item open in it (web#285): never a blank. "empty": nothing is on the list,
 * one sentence. "done": every item of it was dealt with; the column says so in its middle, with the tick, the count
 * of the day and the way to an unread daily digest (web#368). "wait": the list is not read yet; when it could not be
 * read the list's own column says so, and this one says nothing a second time.
 */
export function TodayNone({ why }: { why: "wait" | "empty" | "done" }) {
  const day = useStore(dayDone);
  return (
    <div class="page panel-none" data-testid="panel-none" data-why={why}>
      {why === "wait" ? (
        <p class="sentence quiet" aria-busy="true">{t("common.loading")}</p>
      ) : why === "done" ? (
        <CaughtUp day={day} />
      ) : (
        <p class="sentence quiet">{t("desk.none")}</p>
      )}
    </div>
  );
}

/** The dot of a queue entry's state. */
export const QUEUE_DOT: Record<QueueEntry["deep_read"], DotKind> = { waiting: "ring", reading: "grey", ready: "solid", none: "small" };
/** A queue entry is never shown without a name (QA #34): the item's title, or a plain stand-in. */
export const queueTitle = (e: QueueEntry) => (e.title ?? "").trim() || t("queue.untitled");
/**
 * What a queue entry opens beside Notes on a wide screen: its deep read when there is one,
 * otherwise the item itself. Every entry opens something.
 */
export const queueHref = (e: QueueEntry) => `${QUEUE_PATH}?${e.report ? "read" : "item"}=${encodeURIComponent(e.item_id)}`;

/**
 * Notes with nothing open: one sentence, the deep-dive queue in short, and the month. Beside the queue's own page
 * (`queue: false`) the queue is not listed a second time.
 */
export function NotesRest({ queue: listed = true }: { queue?: boolean }) {
  const tick = useStore(refresh);
  const cal = useLoad(() => api.calendar(), [tick]);
  const queue = useLoad(api.queue, [tick]);
  if (!cal.data || !queue.data) return <div class="page"><Loading error={cal.error ?? queue.error} /></div>;
  const entries = queue.data.entries;
  return (
    <div class="page panel-rest" data-testid="panel-rest">
      <p class="sentence">{t("notes.pick")}</p>
      <div class="panel-grid">
        {listed && <section aria-label={t("notes.queue")} data-testid="queue-summary">
          {/* The count is of the rows below, from the same answer; an empty queue has its sentence instead. */}
          <h2 class="label">{entries.length === 0 ? t("notes.queue") : t("rest.queue_n", { n: entries.length })}</h2>
          {entries.length === 0 ? (
            <p class="quiet">{t("rest.queue_empty")}</p>
          ) : (
            <ul class="rows rest-rows">
              {/* One row an entry: its title first, its state under it. The whole row is the link. */}
              {entries.map((e) => (
                <li key={e.item_id} class="queue-line" data-item={e.item_id} data-state={e.deep_read}>
                  <a class="stack tight" href={queueHref(e)}>
                    <b class="title-clip" title={queueTitle(e)}>{queueTitle(e)}</b>
                    <span class="small quiet">
                      <State dot={QUEUE_DOT[e.deep_read]}>{t(`queue.${e.deep_read}`)}</State>
                      {/* One run of small text: the mark follows the state the way a row's facts follow each other. */}
                      {rowUnreadable(e) && <>{" · "}<Unreadable /></>}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>}
        <MonthPanel cal={cal.data} from="notes" />
      </div>
    </div>
  );
}

/**
 * Over an item opened from a daily digest's row (web#352): the sentence the digest has for it, when it is one of
 * those worth a deep dive. Nothing at all without the sentence: an item of the rest has none, nor has one that a
 * mark has moved there.
 */
export function DigestSaid({ day, id }: { day: string; id: string }) {
  const held = useStore(digestBeside);
  const line = held && held.asked === day ? worthLine(held.digest, id) : null;
  if (!line) return null;
  return (
    <section class="stack tight digest-said" data-testid="digest-said">
      <h2 class="label">{t("digest.said")}</h2>
      <p>{line}</p>
    </section>
  );
}

/**
 * The small line under a digest's heading that says who wrote it. For a short version (spec#62) it is the contract's
 * label, "Short version" (`x-shared-rules.digest_short.label`; this page's own copy of the two words when the core's
 * `/v1/meta` has none), drawn as the line that names an assistant is.
 */
export function DigestByline({ d }: { d: Pick<Digest, "short" | "assistant"> }) {
  const rules = useStore(meta)?.shared_rules;
  const by = bylineOf(d);
  if (!by) return null;
  return (
    <p class="quiet small" data-testid="digest-byline" data-short={by.short ? "true" : undefined}>
      {by.short ? shared(rules?.digest_short?.label) || t("digest.short") : t("digest.signed", { name: by.name })}
    </p>
  );
}

/**
 * What a row of a daily digest holds that is not an item (web#350), beside the digest's rows or slid in over them
 * (`slide`). "summary": the day's summary whole, its question, and at the foot "Read. Good night". "question": the
 * question alone. With no digest for the day it is one sentence: the list beside it says why. A digest with no
 * question (web#382) has no such part: the summary is shown without it, also under an address that names it.
 */
export function DigestPanel({ day, part: asked, slide = false }: { day: string; part: "summary" | "question"; slide?: boolean }) {
  // The digest is the one the list has read: nothing is read a second time here. Only the one read for the day in
  // the address (`day`): what the list held for the day that was left is not this day's.
  const held = useStore(digestBeside);
  const shown = held && held.asked === day ? held : null;
  const d = shown?.digest;
  usePanelFoot(!slide && !!d);
  const shut = (ev: MouseEvent) => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    ev.preventDefault();
    closeSlide();
  };
  const close = slide && (
    <a class="link back" href={location.pathname} data-testid="panel-close" onClick={shut}>
      {t("common.close")}
    </a>
  );
  if (!shown || !d)
    return (
      <div class="page panel-none" data-testid="panel-none" data-why={shown ? shown.none : "wait"}>
        {close}
        {shown ? <p class="sentence quiet">{t(shown.none === "all" ? "digest.none" : "digest.none_day")}</p> : <p class="sentence quiet" aria-busy="true">{t("common.loading")}</p>}
      </div>
    );
  const busy = shown.busy;
  const question = asks(d);
  const part = question ? asked : "summary";
  return (
    <div class="page reading beside digest-beside" data-testid="digest-beside" data-day={d.day} data-shows={part}>
      {close}
      <article class="stack loose" data-day={d.day}>
        <header class="stack tight">
          <h1 class="item-title">{t("digest.title_day", { day: dayName(d.day) })}</h1>
          {part === "summary" && (
            <>
              <p class="quiet small" data-testid="digest-header">{t("digest.header", { saved: d.counts?.saved ?? d.worth.length + d.rest.length, worth: d.counts?.worth ?? d.worth.length })}</p>
              {/* What the number above counts, apart from what was saved that day (QA #110). Closed until asked. */}
              <details class="scope" data-testid="digest-scope">
                <summary class="quiet small">{t("digest.scope")}</summary>
                <p class="quiet small" data-testid="digest-scope-body">{t("digest.scope_body")}</p>
                {/* What the second number leaves out: an item added to the deep-dive queue (QA #127). */}
                <p class="quiet small" data-testid="digest-count-note">{t("digest.count_note")}</p>
              </details>
            </>
          )}
          <DigestByline d={d} />
        </header>
        {part === "summary" && (
          <section class="stack tight" data-part="summary">
            <h2 class="label">{t("digest.summary")}</h2>
            <p class="digest-summary" data-testid="beside-summary">{d.summary}</p>
          </section>
        )}
        {question && (
          <section class="stack tight" data-part="question">
            <h2 class="label">{t("digest.question")}</h2>
            <p class="digest-question">{d.question}</p>
          </section>
        )}
        <div class="panel-foot" data-testid="panel-foot">
          {!slide && <Said at="panel" />}
          {part === "summary" && (
            <div class="panel-row">
              <div class="actions">
                {d.read ? (
                  <State dot="solid"><span data-testid="digest-read-done">{t("digest.read_done")}</span></State>
                ) : (
                  <button class="btn" type="button" disabled={busy} aria-busy={busy} onClick={shown.read}>
                    {t("digest.read")}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </article>
    </div>
  );
}

/** What the deep read of a queue entry says: what was read, what else was found, what to ask next. */
export function ReportBody({ report: r }: { report: NonNullable<QueueEntry["report"]> }) {
  return (
    <div class="stack report">
      <section>
        <h3 class="label">{t("queue.report_read")}</h3>
        <p class="pre">{r.read}</p>
      </section>
      {r.found && (
        <section>
          <h3 class="label">{t("queue.report_found")}</h3>
          <p class="pre">{r.found}</p>
        </section>
      )}
      {r.questions.length > 0 && (
        <section>
          <h3 class="label">{t("queue.report_questions")}</h3>
          <ul class="points">
            {r.questions.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ul>
        </section>
      )}
      {r.assistant && <p class="quiet small">{r.assistant.name}</p>}
    </div>
  );
}

/** The deep read of one queue entry, in the panel beside Notes. */
export function DeepReadPanel({ itemId }: { itemId: string }) {
  const tick = useStore(refresh);
  const queue = useLoad(api.queue, [tick]);
  if (!queue.data) return <div class="page reading"><Loading error={queue.error} /></div>;
  const entry = queue.data.entries.find((e) => e.item_id === itemId);
  const close = (
    <button class="btn quiet small" type="button" data-testid="panel-close" onClick={() => go(QUEUE_PATH)}>
      {t("common.close")}
    </button>
  );
  if (!entry?.report)
    return (
      <div class="page reading">
        <div class="row">{close}</div>
        <p class="sentence">{t("queue.report_gone")}</p>
      </div>
    );
  return (
    <div class="page reading" role="dialog" aria-label={entry.title} data-read={itemId}>
      <div class="sheet-head">
        <h1 class="item-title">{entry.title}</h1>
        {close}
      </div>
      <ReportBody report={entry.report} />
    </div>
  );
}
