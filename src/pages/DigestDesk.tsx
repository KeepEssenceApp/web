// The daily digest from 761 px wide (web#350). The list's column, top to bottom: the page's name, a month in which
// every day with a digest has a dot, the day with the ways to the days beside it, and the day's digest as rows: its
// summary, what is worth a deep dive, the rest, its question. What the chosen row holds is beside the list from 1024
// (`DigestPanel`, the item's own page), and slides in over it from the right below that.
import { stamped, useRestLeft } from "../leaving-queue";
import { useEffect, useRef, useState } from "preact/hooks";
import { useEntering } from "../enter";
import { api } from "../api";
import { lastChange } from "../components/Cards";
import { PageHead } from "../components/Shell";
import { Icon, Loading, State, Unreadable } from "../components/ui";
import { cameAttrs, digestBeside, digestRows, forgetDay, useCame } from "../desk";
import { dealtWithInRest, inDigest } from "../destination";
import { DAY, PHONE_CALENDAR, afterChange, dayIn, daysBeside, digestBase, monthGrid, monthOf, monthSpan, rowHref, rowsOf, shiftMonth, weekOf, weekdaysFrom, type Picked } from "../digest-desk";
import { markedDay, needsReread, type DigestHistory, type OpenDigest } from "../digest-days";
import { dayAndWeekday, dayAndWeekdayShort, monthName, monthShort, shortDay, t, weekdayNarrow } from "../i18n";
import { useBusy, useLoad } from "../lib";
import { go } from "../router";
import { digestUnread, refresh, session } from "../session";
import { useDestinations, useShown } from "../shown";
import { useStore } from "../store";
import { openSlide } from "../today-back";
import type { Digest, DigestRest, DigestWorth, Status } from "../types";
import { rowUnreadable } from "../unreadable";
import { DigestEmpty, emptyKindOf, emptySentence } from "./DigestEmpty";
import { DayDigest } from "./DigestPage";

/** A digest as it was read, with the refresh it was asked for. */
type Read = Digest & { round: number };
/** The digest the rows are of, as the column's top has to know it. */
type Shown = OpenDigest & { previous: string | null; next: string | null };

const TYPING = "input, textarea, select, [contenteditable]";
/** What the left and right keys already do something in: there they are left alone. */
const OWN_KEYS = "audio, video, [role=radio], [role=tab], [role=slider], [role=listbox], [role=option], [role=menuitem]";
const plain = (ev: MouseEvent) => !ev.defaultPrevented && ev.button === 0 && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey;

/**
 * `day`: the day in the address, "latest" when it names none. `picked`: the row the address names. `slides`: 761 to
 * 1023 px wide, where the list is the page and a row's content slides in over it; nothing named is then nothing open,
 * and from 1024 it is the summary. `phone`: up to 760 px wide (ticket 904): under the page's name the week of the
 * chosen day, or the whole month when the button beside the name opens it; then the two ways to the days beside;
 * then the day's digest as one page.
 */
export function DigestDesk({ day, picked, slides = false, phone = false }: { day: string; picked: Picked | null; slides?: boolean; phone?: boolean }) {
  const tick = useStore(refresh);
  // Asked here, once for a refresh, and not again for every day that is opened.
  const status = useLoad(api.status, [tick]);
  // Every digest there is, with whether it is read: the dots of the month. `at`: the refresh this answer was asked for.
  const list = useLoad<DigestHistory>(() => api.allDigests().then((days) => ({ days, at: tick })), [tick]);
  const [shown, setShown] = useState<Shown | null>(null);
  // Left, the page forgets which day it showed: the day shown first when it is come back to does not move in.
  useEffect(() => forgetDay, []);
  // The digest under the month is read when the address changes, the month when something is saved or handled. A
  // month that has no dot for that digest, or has it read the other way, is read once more (QA #114): once for each
  // digest, read state and refresh, so a core that keeps disagreeing is not asked for ever.
  const tried = useRef("");
  const answer = list.data;
  useEffect(() => {
    if (!shown || !needsReread(shown, answer, tick)) return;
    const key = `${tick}|${shown.day}|${shown.read}`;
    if (tried.current === key) return;
    tried.current = key;
    list.reload();
  }, [answer, shown, tick]);

  const days = answer?.days ?? [];
  // What the digest on the page says of itself goes over what the month read earlier, and not over what the month
  // read for a later refresh: a digest the page showed before this refresh is what this refresh's history corrects.
  const marks = new Map(days.map((d) => [d.day, d.read]));
  if (shown && (!answer || shown.at >= answer.at)) marks.set(shown.day, shown.read);
  const today = dayIn(session.get().user?.timezone);
  // A day in the address that has not come (only a hand can write one) is taken as today: the address becomes
  // today's, in place of this entry, and the page is today's (ticket 904, user experience c8239621631).
  const ahead = DAY.test(day) && day > today;
  useEffect(() => {
    if (ahead) go(`/digest/${today}`, true);
  }, [ahead, today]);
  const marked = markedDay(day, shown, days);
  // The day the page is on: the one in the address, the latest digest's when the address names none, and today when
  // there is no digest to be the latest.
  const at = marked && DAY.test(marked) ? marked : day === "latest" && answer && !days.length ? today : undefined;
  // The day before and the day after, one day at a time, whether they have a digest or not (ticket 904): forward as
  // far as today, back as far as the first digest. With the history not read, nothing is known that stops the way back.
  const first = answer ? (days.length ? days.reduce((a, d) => (d.day < a ? d.day : a), days[0].day) : null) : undefined;
  const beside = daysBeside(at, first, today);

  // The month on the page: the chosen day's, until it is turned; another day chosen brings its own month.
  const [turned, setTurned] = useState<string | null>(null);
  useEffect(() => setTurned(null), [at]);
  const month = turned ?? monthOf(at ?? today);

  // The left and right keys go to the day before and the day after, as the two buttons do, wherever the keyboard is on
  // the page, except in a field and in what uses those keys itself. As with the rows, a day reached with the keys
  // takes the place of the entry before it.
  const sides = useRef(beside);
  sides.current = beside;
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") || ev.defaultPrevented || ev.altKey || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
      const target = ev.target instanceof Element ? ev.target : document.body;
      if (target.closest(TYPING) || target.closest(OWN_KEYS) || document.querySelector(".scrim, .compose-scrim, .slide-scrim")) return;
      const to = ev.key === "ArrowLeft" ? sides.current.previous : sides.current.next;
      if (!to) return;
      ev.preventDefault();
      go(`/digest/${to}`, true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const side = (to: string | null, rel: "prev" | "next") => {
    const words = rel === "prev" ? <><Icon name="left" />{t("digest.prev_day")}</> : <>{t("digest.next_day")}<Icon name="right" /></>;
    // Each side keeps its own element when the other one changes between a link and plain words (`key`): the link
    // that has the keyboard is then still the same link on the day it led to.
    // At its end a side says why it goes no further, to whoever points at it or has it read out.
    const end = t(rel === "prev" ? "digest.first_day" : "digest.last_day");
    return to ? (
      <a class={`day-side day-${rel}`} key={rel} href={`/digest/${to}`} rel={rel} data-testid={`day-${rel}`}>{words}</a>
    ) : (
      <span class={`day-side day-${rel} day-end`} key={rel} aria-disabled="true" title={end} aria-description={end} data-testid={`day-${rel}`}>{words}</span>
    );
  };

  // A phone: the whole month is open or it is not. A day chosen in it closes it, when the week is what the page
  // opens with, and so does its button. Previous day and Next day do not (web#911): closed, the month takes some
  // 200 px away from over the two ways, and the next press of someone going back a few days fell on a card. The
  // month open follows the day, over the end of a month too.
  const [open, setOpen] = useState(PHONE_CALENDAR === "month");
  const chosenInMonth = (ev: MouseEvent) => {
    if (PHONE_CALENDAR === "week" && ev.target instanceof Element && ev.target.closest("a.dcal-day")) setOpen(false);
  };
  if (ahead) return <div class="page digest" data-testid="digest-ahead" />;
  if (phone) {
    const all = answer ? { "data-digests": marks.size, "data-unread": [...marks.values()].filter((read) => !read).length } : {};
    return (
      <div class="page reading digest digest-phone" data-testid="digest-phone" data-calendar={open ? "month" : "week"} {...all}>
        <PageHead title={t("nav.digest")}>
          <button class="month-btn" type="button" aria-expanded={open} aria-controls="digest-calendar" aria-label={open ? undefined : t("calendar.open")} data-testid="month-toggle" onClick={() => setOpen(!open)}>
            <Icon name="calendar" />
            <span>{open ? t("digest.month_close") : monthShort(month)}</span>
            <Icon name={open ? "up" : "down"} />
          </button>
        </PageHead>
        <div id="digest-calendar">
          {open ? (
            <div class="dcal-card" onClick={chosenInMonth}>
              <Month month={month} span={monthSpan(days, today)} marks={marks} today={today} selected={at} whole={!!answer} onTurn={(by) => setTurned(shiftMonth(month, by))} />
            </div>
          ) : (
            <Week days={weekOf(at ?? today)} marks={marks} today={today} selected={at} />
          )}
        </div>
        {!answer && list.error && <p class="small quiet" role="alert" data-testid="month-error">{t("digest.marks_failed")}</p>}
        <nav class="day-pager" aria-label={t("nav.digest")}>
          {side(beside.previous, "prev")}
          <b class="day-now" aria-live="polite" data-testid="day-now">{dayAndWeekdayShort(at ?? today)}</b>
          {side(beside.next, "next")}
        </nav>
        <DayDigest key={day} day={day} status={status.data} onShown={setShown} />
      </div>
    );
  }

  return (
    <div class={`page digest digest-desk${slides ? " digest-desk-page" : ""}`} data-testid="digest-desk">
      <div class="desk-top">
        <PageHead title={t("nav.digest")} />
        <Month month={month} span={monthSpan(days, today)} marks={marks} today={today} selected={at} whole={!!answer} onTurn={(by) => setTurned(shiftMonth(month, by))} />
        {/* The history could not be read: said here, so that a month with no dots is not taken for a month with no digests. */}
        {!answer && list.error && <p class="small quiet" role="alert" data-testid="month-error">{t("digest.marks_failed")}</p>}
        <nav class="day-pager" aria-label={t("nav.digest")}>
          {side(beside.previous, "prev")}
          <b class="day-now" aria-live="polite" data-testid="day-now">{dayAndWeekday(at ?? today)}</b>
          {side(beside.next, "next")}
        </nav>
      </div>
      <DayRows key={day} day={day} today={today} picked={picked} slides={slides} status={status.data} onShown={setShown} />
    </div>
  );
}

/**
 * One month, seven days to a row. A day with a digest has a dot (not read: gold; read: faint) and opens that digest;
 * a day without one is grey, has no dot, and opens the screen that says there is none (ticket 904). A day that has
 * not come opens nothing. Today has a ring, the chosen day a solid ground. Under the month one line says what the
 * three kinds of day are.
 */
/** One day of the month or of the week: see `Month`. */
function DayCell({ d, marks, today, selected }: { d: string; marks: Map<string, boolean>; today: string; selected: string | undefined }) {
  const has = marks.has(d);
  const read = marks.get(d) === true;
  const said = `${shortDay(d)}: ${t(!has ? "digest.day_none" : read ? "calendar.mark.digest_read" : "calendar.mark.digest_unread")}`;
  const label = d === today ? t("calendar.today", { label: said }) : said;
  const cls = `dcal-day${d === today ? " is-today" : ""}${has ? "" : " is-none"}`;
  const n = <span class="dcal-n">{Number(d.slice(8))}</span>;
  return (
    <div role="listitem">
      {d > today ? (
        <span class={`${cls} is-future`} data-day={d} aria-disabled="true" aria-label={`${shortDay(d)}: ${t("calendar.mark.future")}`} title={`${shortDay(d)}: ${t("calendar.mark.future")}`}>{n}</span>
      ) : (
        <a class={cls} href={`/digest/${d}`} data-day={d} data-read={has ? String(read) : undefined} aria-current={d === selected ? "true" : undefined} aria-label={label} title={label}>
          {n}
          {has && <i class="dcal-dot" aria-hidden="true" />}
        </a>
      )}
    </div>
  );
}

/**
 * A phone's week: the seven days of the chosen day's week in one row, each as in the month (ticket 904). The days of
 * another month at either end are days like the rest.
 */
function Week({ days, marks, today, selected }: { days: string[]; marks: Map<string, boolean>; today: string; selected: string | undefined }) {
  const at = selected ? days.indexOf(selected) : -1;
  return (
    <section class="dcal dcal-one-week" aria-label={t("calendar.title")} data-testid="digest-week">
      <div class="dcal-grid" aria-hidden="true">
        {days.map((d) => (
          <span class="dcal-week" key={d}>{weekdayNarrow(d)}</span>
        ))}
      </div>
      <div class="dcal-grid" role="list">
        {at >= 0 && <i class="dcal-mark" aria-hidden="true" style={{ "--day-col": at, "--day-row": 0 }} />}
        {days.map((d) => (
          <DayCell key={d} d={d} marks={marks} today={today} selected={selected} />
        ))}
      </div>
    </section>
  );
}

function Month({ month, span, marks, today, selected, whole, onTurn }: { month: string; span: { first: string; last: string }; marks: Map<string, boolean>; today: string; selected: string | undefined; whole: boolean; onTurn: (by: number) => void }) {
  // How many digests the whole history has and how many of them are not read, once it has been read whole (`whole`):
  // what the dots of every month together say, for whoever checks them without turning through the months (QA #114).
  const all = whole ? { "data-digests": marks.size, "data-unread": [...marks.values()].filter((read) => !read).length } : {};
  const grid = monthGrid(month, 1);
  const at = selected ? grid.indexOf(selected) : -1;
  return (
    <section class="dcal" aria-label={t("calendar.title")} data-month={month} data-testid="digest-month" {...all}>
      <div class="dcal-head">
        <button class="dcal-turn" type="button" aria-label={t("calendar.prev")} title={t("calendar.prev")} disabled={month <= span.first} onClick={() => onTurn(-1)}>‹</button>
        <h2 class="dcal-name" aria-live="polite">{monthName(month)}</h2>
        <button class="dcal-turn" type="button" aria-label={t("calendar.next")} title={t("calendar.next")} disabled={month >= span.last} onClick={() => onTurn(1)}>›</button>
      </div>
      <div class="dcal-grid" aria-hidden="true">
        {weekdaysFrom(1).map((d) => (
          <span class="dcal-week" key={d}>{weekdayNarrow(d)}</span>
        ))}
      </div>
      <div class="dcal-grid" role="list">
        {/* The solid ground of the chosen day: when another day is chosen it goes over to that day's place, so that
            what is seen is this one ground changing its day (ticket 904). The day's own cell is solid as well. */}
        {at >= 0 && <i class="dcal-mark" aria-hidden="true" style={{ "--day-col": at % 7, "--day-row": Math.floor(at / 7) }} />}
        {grid.map((d, i) => (d ? <DayCell key={d} d={d} marks={marks} today={today} selected={selected} /> : <span key={`blank-${i}`} aria-hidden="true" />))}
      </div>
      <p class="dcal-legend" data-testid="month-legend">
        <span><i class="dcal-key" aria-hidden="true" />{t("digest.unread")}</span>
        <span><i class="dcal-key is-read" aria-hidden="true" />{t("digest.is_read")}</span>
        <span><i class="dcal-key is-none" aria-hidden="true" />{t("digest.day_none")}</span>
      </p>
    </section>
  );
}

/** What a line of the rest says of its item: what the user did with it, said as such (QA #68). A line whose item is gone says nothing here: `line`. */
function restState(r: DigestRest): string | null {
  const why = r.available === false ? null : r.in_queue ? t("digest.in_queue") : r.signal === "not_interested" ? t("action.not_interested") : r.signal === "seen" ? t("action.seen") : null;
  return why && !r.in_queue ? t("action.you_marked", { what: why }) : why;
}

/**
 * The rows of one day's digest. Each day in the address is a list of its own (`key`): going to another day takes the
 * rows of the day that was left away at once, and the new day is read from nothing (QA #121).
 */
function DayRows({ day, today, picked, slides, status, onShown }: { day: string; today: string; picked: Picked | null; slides: boolean; status: Status | undefined; onShown: (d: Shown | null) => void }) {
  const base = digestBase(day);
  const tick = useStore(refresh);
  // `round`: the refresh this digest was asked for (QA #114).
  const digest = useLoad<Read>(() => stamped(api.digest(day).then((dg) => ({ ...dg, round: tick }))), [day, tick]);
  const [busy, run] = useBusy();
  // A mark made beside the list (the item's column) shows in the rows at once: an item worth a deep dive goes to the
  // rest, a line of the rest says its mark (QA #74).
  const elsewhere = useStore(lastChange);
  const applied = useRef(elsewhere?.n ?? 0);
  useEffect(() => {
    const now = digest.data;
    if (!elsewhere || elsewhere.n === applied.current || !now) return;
    applied.current = elsewhere.n;
    const next = afterChange(now, elsewhere.id, elsewhere.change);
    if (next) digest.set(next);
  }, [elsewhere, digest.data]);
  const d = useRestLeft(digest.data);
  const none = !d && digest.status === 404;
  // Read and failed, in any other way than "there is none": said as that, with the way to read it again.
  const failed = !d && !none && digest.error !== null;

  // The column's top hears which digest this is and whether it is read, from here and not from what the month read earlier.
  const dDay = d?.day;
  const dRead = d?.read;
  const dRound = d?.round;
  const dPrev = d?.previous_day ?? null;
  const dNext = d?.next_day ?? null;
  useEffect(() => {
    onShown(dDay === undefined || dRound === undefined ? null : { day: dDay, read: !!dRead, at: dRound, previous: dPrev, next: dNext });
  }, [dDay, dRead, dRound, dPrev, dNext]);
  useEffect(() => () => onShown(null), []);

  // A marked item of this digest is found in the rest from then on: the digest says so to whoever marks it, and when
  // "The rest" is pressed in the sentence about the mark, the item's row is brought into view (internal-qa#145).
  const box = useRef<HTMLElement>(null);
  // The first time the page is entered the day's rows come in from the top down, one after another.
  useEntering(box, !!d, ".drow");
  useDestinations((id) => inDigest(digest.data, id));
  useShown("rest", (id) => !!d?.rest.some((r) => r.item_id === id && r.available !== false), box as never, (id) => `li[data-line="${CSS.escape(id)}"]`);

  const markRead = (dg: Read) =>
    run("read", async () => {
      await api.markRead(dg.day);
      digest.set({ ...dg, read: true });
      if (!dg.next_day) digestUnread.set(false);
      refresh.set((n) => n + 1);
    });
  // Going to an earlier day, the day's content comes in from the left; to a later one, from the right (ticket 904).
  const came = useCame(d ? d.day : none || failed ? (day === "latest" ? today : day) : null);
  // What is beside the rows (or slides in over them) is handed the digest this list has read, the way to mark it
  // read, and the rows in their order; it reads nothing itself.
  const reading = busy === "read";
  useEffect(() => {
    digestBeside.set(d ? { asked: day, came, digest: d, busy: reading, read: () => void markRead(d) } : none ? { asked: day, came, none: emptyKindOf(day, today), status } : failed ? { asked: day, came, none: "failed", status, retry: digest.reload } : null);
    digestRows.set(d ? rowsOf(d) : []);
  }, [d, reading, none, failed, status, today, came]);
  useEffect(() => () => (digestBeside.set(null), digestRows.set([])), []);

  // 761 to 1023 px wide: a row's own entry is made here, marked as entered from this list, and the list stays where it stands.
  const enter = (ev: MouseEvent) => {
    if (!slides || !plain(ev)) return;
    const row = ev.target instanceof Element ? ev.target.closest<HTMLElement>("a[data-open]") : null;
    if (!row) return;
    ev.preventDefault();
    openSlide(row.dataset.open!);
  };

  if (!d) {
    const kind = none ? emptyKindOf(day, today) : failed ? ("failed" as const) : null;
    return (
      <div class="drows" data-testid="digest-rows" data-empty={kind ?? undefined} {...cameAttrs(kind ? came : null)}>
        {!kind ? (
          <Loading error={null} />
        ) : slides ? (
          // 761 to 1023 px wide nothing is beside the list: what the day has to say is here, whole.
          <DigestEmpty kind={kind} status={status} retry={digest.reload} />
        ) : (
          // From 1024 the list's column keeps the one sentence: why, and what to press, are beside it.
          <p class="drows-none quiet" data-testid="digest-none-short">{emptySentence(kind, status)}</p>
        )}
      </div>
    );
  }

  // With nothing named the summary is the open row from 1024; below that nothing is open.
  const open: Picked | null = picked ?? (slides ? null : { part: "summary" });
  const row = (to: Picked, selected: boolean) => {
    const href = rowHref(base, to, slides);
    return { href, "data-open": href, "aria-current": selected ? ("true" as const) : undefined };
  };
  const line = (x: DigestWorth | DigestRest, state: string | null) => {
    // The item is gone (ticket 997; user experience, c8303559524): one sentence where the title stood, and nothing
    // else. Not the title the line had, which a core from before core ticket 149 still sends. Nothing to press.
    if (x.available === false)
      return (
        <li key={x.item_id} data-line={x.item_id}>
          <span class="drow is-gone" data-item={x.item_id}>
            <span class="drow-title" data-testid="row-gone">{t("digest.item_deleted")}</span>
          </span>
        </li>
      );
    const title = (x.title ?? "").trim() || t("queue.untitled");
    // Where the item came from, at the row's end; what was done with the item is said there instead when there is that.
    const site = !state ? (x.site ?? "").trim() : "";
    const inner = (
      <>
        {/* Cut where the row ends: the whole title is the hint (QA #19). */}
        <span class="drow-title" title={title}>{title}</span>
        {rowUnreadable(x) && <Unreadable />}
        {state && <span class="quiet small" data-testid="rest-state">{state}</span>}
        {site && <span class="quiet small drow-site" data-testid="row-site">{site}</span>}
      </>
    );
    return (
      <li key={x.item_id} data-line={x.item_id}>
        <a class="drow" data-item={x.item_id} {...row({ part: "item", id: x.item_id }, open?.part === "item" && open.id === x.item_id)}>{inner}</a>
      </li>
    );
  };

  return (
    <nav class="drows" aria-label={t("calendar.day_digest")} data-day={d.day} data-testid="digest-rows" ref={box} onClick={enter} {...cameAttrs(came)}>
      <ul>
        <li>
          <a class="drow drow-part" data-row="summary" {...row({ part: "summary" }, open?.part === "summary")}>
            <Icon name="doc" />
            <span class="drow-title">{t("digest.summary")}</span>
            <span class="quiet small" data-testid="digest-read-state">{t(d.read ? "digest.is_read" : "digest.unread")}</span>
          </a>
        </li>
      </ul>
      {/* With nothing in it the part is there only when a line of the rest says the user dealt with one (ticket 999). */}
      {(d.worth.length > 0 || dealtWithInRest(d)) && (
        <section data-part="worth">
          {/* One gold mark for the whole part: everything in it was judged worth a deep dive. */}
          <h2 class="label"><State dot="gold-ring">{t("digest.worth")}</State></h2>
          {d.worth.length ? (
            <ul>{d.worth.map((w) => line(w, null))}</ul>
          ) : (
            // Nothing left in it: the part says so, and where the ones in the deep-dive queue are looked up (QA #127).
            <p class="quiet small">{t("digest.worth_none")}</p>
          )}
        </section>
      )}
      {d.rest.length > 0 && (
        <section data-part="rest">
          <h2 class="label">{t("digest.rest")}</h2>
          <ul>{d.rest.map((r) => line(r, restState(r)))}</ul>
        </section>
      )}
      <ul class="drows-last">
        <li>
          <a class="drow drow-part" data-row="question" {...row({ part: "question" }, open?.part === "question")}>
            <Icon name="moon" />
            <span class="drow-title">{t("digest.question")}</span>
          </a>
        </li>
      </ul>
    </nav>
  );
}
