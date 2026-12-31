import { useEffect, useRef, useState } from "preact/hooks";
import { api } from "../api";
import { calendarHref, type CalendarFrom } from "../calendar-link";
import { monthView, readFor, type MonthRead } from "../calendar-month";
import { CalendarCounts, CalendarDots, dayLabel } from "../components/CalendarDots";
import { Split } from "../components/Split";
import { Loading, State, Stats, type DotKind } from "../components/ui";
import { dayName, monthName, monthPieces, t } from "../i18n";
import { errText, useLoad } from "../lib";
import { refresh } from "../session";
import { backFromCalendar, enterCalendar, toCalendar } from "../today-back";
import { useStore } from "../store";
import type { Calendar, DayMark } from "../types";
import { DigestPage } from "./DigestPage";

/**
 * The opened month: the month's name between the two paging controls, one dot a day (dots only,
 * seven to a row by date: the brand's calendar has no weekday columns and no printed numbers),
 * one line that names the day under the pointer or the keyboard, and the month's numbers.
 * On a wide screen (`wide`) the month is the list and the chosen day (`day`) shows in the panel
 * beside it; with no day chosen the panel shows today, or the month's numbers. `from` is the page it was
 * opened from (Today or Notes): its way back, and where the month's own links lead.
 *
 * The month in the address decides which month this is (web#68). While that month has not answered, nothing of the
 * month that was left is shown: the heading names the month in the address, the two paging controls cannot be pressed,
 * and the loading sentence stands where the dots will be. A read that fails says so for that month. The same month
 * asked again (a refresh) keeps what is shown until the answer, as before.
 */
export function CalendarPage({ month, wide = false, day, from = "notes" }: { month?: string; wide?: boolean; day?: string | null; from?: CalendarFrom }) {
  const tick = useStore(refresh);
  // Every read, success or failure, says which address it was asked for: `useLoad` keeps the last one until the next
  // answers, and after a change of month that one is the month that was left.
  const read = useLoad<MonthRead>(() => {
    const asked = month ?? null;
    return api.calendar(month).then(
      (cal) => ({ asked, cal }),
      (err) => ({ asked, error: errText(err) }),
    );
  }, [month, tick]);
  // The read the page goes by. An answer for a month that was just left can still come in when the page is back at
  // another month (see `readFor`): it was not asked for this address, so it does not take the place of the one that was.
  const mine = useRef<MonthRead | undefined>(undefined);
  mine.current = readFor(month, read.data, mine.current);
  const view = monthView(month, mine.current);
  const [pointed, setPointed] = useState<string | null>(null);
  const c = view.state === "ready" ? view.cal : undefined;
  // The month this page is: the one that answered, or, until it has, the one the address names.
  const heading = view.state === "ready" ? view.cal.month : view.month;
  const failed = view.state === "failed" ? view.error : null;
  // The paging control that had the keyboard goes with the month it was on (while the next month is awaited neither
  // can be pressed). When the month it led to has answered, the control of the same direction takes the keyboard, so
  // paging on with Enter still works; the other one where that direction has ended. Only when nothing else has it by
  // then, and without moving the page.
  const paged = useRef<{ rel: "prev" | "next"; to: string } | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const answered = view.state !== "waiting";
  useEffect(() => {
    if (!answered) return;
    const went = paged.current;
    paged.current = null;
    const held = document.activeElement;
    if (!went || went.to !== month || (held && held !== document.body)) return;
    const links = navRef.current;
    (links?.querySelector<HTMLElement>(`a[rel="${went.rel}"]`) ?? links?.querySelector<HTMLElement>("a"))?.focus({ preventScroll: true });
  }, [answered, month]);
  const turn = (ev: MouseEvent, rel: "prev" | "next", to: string) => {
    paged.current = document.activeElement === ev.currentTarget ? { rel, to } : null;
  };
  const todays = c?.days.find((d) => d.day === c.today);
  const named = c?.days.find((d) => d.day === pointed) ?? todays;
  const base = calendarHref(from, { month });
  // A day of this month that has come can be chosen; anything else in the address is ignored.
  const chosen = wide && c ? (c.days.find((d) => d.day === day && d.mark !== "future")?.day ?? null) : null;
  const page = (
    // Every entry the calendar makes (a month turned to, a day chosen) is made by `toCalendar`: it carries on how far
    // back Today is, for the way back below (web#237).
    <div class="page reading calendar-page" onClick={enterCalendar}>
      <a class="link back" href={from === "today" ? "/" : "/notes"} data-testid="calendar-back" onClick={from === "today" ? backFromCalendar : undefined}>
        ‹ {t(from === "today" ? "nav.today" : "nav.notes")}
      </a>
      {/* `data-month`: the month whose answer is shown. It is not set while the month in the address is awaited. */}
      <div class="stack loose" data-month={c?.month}>
        {heading && (
          <nav class="month-nav" aria-label={t("calendar.title")} ref={navRef}>
            <Step from={from} to={c?.previous_month} label={t("calendar.prev")} none={c ? t("calendar.no_earlier") : undefined} rel="prev" onTurn={turn} />
            <MonthHeading month={heading} />
            <Step from={from} to={c?.next_month} label={t("calendar.next")} none={c ? t("calendar.no_later") : undefined} rel="next" onTurn={turn} />
          </nav>
        )}
        {!c ? (
          <Loading error={failed} />
        ) : (
          <>
            <CalendarDots cal={c} size="large" onPoint={setPointed} select={wide ? (d) => calendarHref(from, { month, day: d }) : undefined} selected={chosen} />
            <p class="cal-readout quiet" data-testid="cal-readout" aria-live="polite">
              {named ? dayLabel(named, c.today) : ""}
            </p>
            <CalendarCounts cal={c} />
            {/* Every day has a dot; what kind of dot it is says what happened that day (QA #75). */}
            <ul class="cal-legend quiet small" data-testid="cal-legend" aria-label={t("calendar.legend")}>
              {(["empty", "saved", "digest_unread", "digest_read", "note"] as const).map((m) => (
                <li key={m} class={`mark-${m}`}>
                  <span class="cal-day"><i class="cal-dot" aria-hidden="true" /></span>
                  {t(`calendar.mark.${m}`)}
                </li>
              ))}
            </ul>
            <p class="quiet small">{t("calendar.rule")}</p>
          </>
        )}
      </div>
    </div>
  );
  if (!wide) return page;
  // Nothing chosen: today when this is the current month, the month's numbers otherwise.
  const shown = chosen ?? todays?.day ?? null;
  // "Close" goes back to what the panel shows with nothing chosen. When that is the very day
  // that is open (today), pressing it would change nothing on screen, so it is not offered (QA #57).
  const closable = !!chosen && chosen !== (todays?.day ?? null);
  return (
    <Split
      label={t("panel.day")}
      at={calendarHref(from, { month, day: chosen })}
      close={base}
      go={toCalendar}
      list={page}
      panel={!c ? null : shown ? <DayPanel key={shown} cal={c} day={shown} close={closable ? base : null} /> : <MonthRest cal={c} />}
    />
  );
}

/**
 * The month's name, as the heading between the two paging controls (web#72). A name of more than one piece (Chinese:
 * "2026年" and "11月") has each piece marked, and the style sheet keeps a piece on one line: the name goes to a
 * second line only between the year and the month, never between a number and its unit. The letters are the same as
 * `monthName`'s. A name of one piece (English) is the one plain text it always was.
 */
function MonthHeading({ month }: { month: string }) {
  const pieces = monthPieces(month);
  if (pieces.length < 2) return <h1 aria-live="polite">{monthName(month)}</h1>;
  // Going to another month changes one piece's text ("11月" to "12月"), and what is said of a change is by default
  // only what changed. `aria-atomic` has the whole name said, as it was when the name was one text.
  return (
    <h1 aria-live="polite" aria-atomic="true">
      {pieces.map((piece) => (
        <span class="month-piece">{piece}</span>
      ))}
    </h1>
  );
}

/**
 * One paging control. Where there is no month to go to it stays in place, visibly not pressable, and `none` says why.
 * It is also not pressable, with no reason given, while the month has not answered: where it leads is the core's to say.
 */
function Step({ from, to, label, none, rel, onTurn }: { from: CalendarFrom; to?: string | null; label: string; none?: string; rel: "prev" | "next"; onTurn: (ev: MouseEvent, rel: "prev" | "next", to: string) => void }) {
  const text = rel === "prev" ? `‹ ${label}` : `${label} ›`;
  return to ? (
    <a class="btn quiet small" href={calendarHref(from, { month: to })} rel={rel} onClick={(ev) => onTurn(ev, rel, to)}>
      {text}
    </a>
  ) : (
    <span class="btn quiet small" role="link" aria-disabled="true" title={none}>
      {text}
    </span>
  );
}

const MARK_DOT: Record<DayMark, DotKind> = { empty: "small", saved: "ring", digest_unread: "ring", digest_read: "solid", note: "gold", future: "small" };
const DAY_MS = 86400000;

/**
 * One day, in the panel beside the month: its date, what its dot means, what happened that day
 * as numbers, and the day's daily digest with its actions when it has one.
 */
function DayPanel({ cal, day, close }: { cal: Calendar; day: string; close: string | null }) {
  const tick = useStore(refresh);
  const today = cal.today ?? day;
  // The core counts back from today: ask for as many days as reach the first of this month.
  const span = Math.round((Date.parse(today) - Date.parse(`${cal.month}-01`)) / DAY_MS) + 1;
  const stats = useLoad(async () => (span >= 1 && span <= 366 ? api.stats(span) : null), [cal.month, today, tick]);
  const d = cal.days.find((x) => x.day === day)!;
  const counts = stats.data?.days.find((x) => x.day === day);
  return (
    <div class="page panel-rest day-panel" data-testid="day-panel" data-day={day}>
      {close && (
        <a class="link back" href={close} data-testid="panel-close" onClick={enterCalendar}>
          {t("common.close")}
        </a>
      )}
      <header class="stack tight">
        <h1 class="digest-day">{dayName(day)}</h1>
        <State dot={MARK_DOT[d.mark]}>
          <span data-testid="day-mark">{day === cal.today ? t("calendar.today", { label: t(`calendar.mark.${d.mark}`) }) : t(`calendar.mark.${d.mark}`)}</span>
        </State>
      </header>
      <section aria-label={t("calendar.day_counts")}>
        <h2 class="label">{t("calendar.day_counts")}</h2>
        {counts ? (
          <>
          <Stats
            testid="day-counts"
            cells={[
              { id: "saved", n: counts.saved, label: t("cal.saved") },
              { id: "analysed", n: counts.analysed, label: t("cal.analysed", { n: counts.analysed }) },
              { id: "digests", n: counts.digests, label: t("cal.digests", { n: counts.digests }) },
              { id: "notes", n: counts.notes, label: t("cal.notes", { n: counts.notes }) },
            ]}
          />
          <p class="quiet small stats-rule" data-testid="day-counts-rule">{t("calendar.rule")}</p>
          </>
        ) : stats.data !== undefined ? (
          <p class="quiet">{t("calendar.no_counts")}</p>
        ) : (
          <Loading error={stats.error} />
        )}
      </section>
      {d.has_digest && <DigestPage day={day} embedded />}
      {/* Nothing chosen: under today, the month in numbers, so the panel is not one short block. */}
      {/* The month's numbers stay under whichever day is shown (QA #45). */}
      <MonthCounts cal={cal} />
    </div>
  );
}

function MonthCounts({ cal }: { cal: Calendar }) {
  return (
    <section aria-label={t("calendar.month_counts")}>
      <h2 class="label">
        {t("calendar.month_counts")} · {monthName(cal.month)}
      </h2>
      <Stats
        testid="month-counts"
        cells={[
          { id: "saved", n: cal.counts.saved, label: t("cal.saved") },
          { id: "digests", n: cal.counts.digests, label: t("cal.digests", { n: cal.counts.digests }) },
          { id: "read", n: cal.counts.read, label: t("cal.read", { n: cal.counts.read }) },
          { id: "notes", n: cal.counts.notes, label: t("cal.notes", { n: cal.counts.notes }) },
        ]}
      />
    </section>
  );
}

/** A month other than this one, with no day chosen: the month's numbers. */
function MonthRest({ cal }: { cal: Calendar }) {
  return (
    <div class="page panel-rest" data-testid="month-rest" data-rest-month={cal.month}>
      <header class="stack tight">
        <h1 class="digest-day">{monthName(cal.month)}</h1>
        <p class="quiet">{t("calendar.pick")}</p>
      </header>
      <MonthCounts cal={cal} />
    </div>
  );
}
