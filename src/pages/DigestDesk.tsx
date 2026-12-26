// The daily digest from 761 px wide (web#350). The list's column, top to bottom: the page's name, a month in which
// every day with a digest has a dot, the day with the ways to the days beside it, and the day's digest as rows: its
// summary, what is worth a deep dive, the rest, its question. What the chosen row holds is beside the list from 1024
// (`DigestPanel`, the item's own page), and slides in over it from the right below that.
import { useEffect, useRef, useState } from "preact/hooks";
import { useEntering } from "../enter";
import { api } from "../api";
import { lastChange } from "../components/Cards";
import { PageHead } from "../components/Shell";
import { Loading, State, Unreadable } from "../components/ui";
import { digestBeside, digestRows } from "../desk";
import { inDigest } from "../destination";
import { DAY, afterChange, asks, dayIn, digestBase, monthGrid, monthOf, monthSpan, neighbours, rowHref, rowsOf, shiftMonth, weekdaysFrom, type Picked } from "../digest-desk";
import { markedDay, needsReread, type DigestHistory, type OpenDigest } from "../digest-days";
import { dayAndWeekday, monthName, shortDay, t, weekdayNarrow } from "../i18n";
import { useBusy, useLoad } from "../lib";
import { go } from "../router";
import { digestUnread, refresh, session } from "../session";
import { useDestinations, useShown } from "../shown";
import { useStore } from "../store";
import { openSlide } from "../today-back";
import type { Digest, DigestRest, DigestWorth, Status } from "../types";
import { rowUnreadable } from "../unreadable";
import { NoDigest } from "./DigestPage";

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
 * and from 1024 it is the summary.
 */
export function DigestDesk({ day, picked, slides = false }: { day: string; picked: Picked | null; slides?: boolean }) {
  const tick = useStore(refresh);
  // Asked here, once for a refresh, and not again for every day that is opened.
  const status = useLoad(api.status, [tick]);
  // Every digest there is, with whether it is read: the dots of the month. `at`: the refresh this answer was asked for.
  const list = useLoad<DigestHistory>(() => api.allDigests().then((days) => ({ days, at: tick })), [tick]);
  const [shown, setShown] = useState<Shown | null>(null);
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
  const marked = markedDay(day, shown, days);
  const at = marked && DAY.test(marked) ? marked : undefined;
  // The days beside this one that have a digest: from the whole history, and from the digest itself when that could not be read.
  const beside = answer ? neighbours([...marks.keys()].map((d) => ({ day: d, read: true })), at) : { previous: shown?.previous ?? null, next: shown?.next ?? null };

  // The month on the page: the chosen day's, until it is turned; another day chosen brings its own month.
  const [turned, setTurned] = useState<string | null>(null);
  useEffect(() => setTurned(null), [at]);
  const month = turned ?? monthOf(at ?? today);

  // The left and right keys go to the day before and the day after that have a digest, wherever the keyboard is on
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
    const words = rel === "prev" ? `‹ ${t("digest.prev_day")}` : `${t("digest.next_day")} ›`;
    // Each side keeps its own element when the other one changes between a link and plain words (`key`): the link
    // that has the keyboard is then still the same link on the day it led to.
    return to ? (
      <a class="link" key={rel} href={`/digest/${to}`} rel={rel} data-testid={`day-${rel}`}>{words}</a>
    ) : (
      <span class="day-end" key={rel} aria-disabled="true" data-testid={`day-${rel}`}>{words}</span>
    );
  };

  return (
    <div class={`page digest digest-desk${slides ? " digest-desk-page" : ""}`} data-testid="digest-desk">
      <div class="desk-top">
        <PageHead title={t("nav.digest")} />
        <Month month={month} span={monthSpan(days, today)} marks={marks} today={today} selected={at} whole={!!answer} onTurn={(by) => setTurned(shiftMonth(month, by))} />
        {/* The history could not be read: said here, so that a month with no dots is not taken for a month with no digests. */}
        {!answer && list.error && <p class="small bad" role="alert" data-testid="month-error">{list.error}</p>}
        <nav class="day-pager" aria-label={t("nav.digest")}>
          {side(beside.previous, "prev")}
          <b class="day-now" aria-live="polite" data-testid="day-now">{dayAndWeekday(at ?? today)}</b>
          {side(beside.next, "next")}
        </nav>
      </div>
      <DayRows key={day} day={day} picked={picked} slides={slides} status={status.data} onShown={setShown} />
    </div>
  );
}

/**
 * One month, seven days to a row. A day with a digest has a dot (not read: solid; read: faint) and opens that digest;
 * a day without one is grey and opens nothing. Today has a ring, the chosen day a solid ground.
 */
function Month({ month, span, marks, today, selected, whole, onTurn }: { month: string; span: { first: string; last: string }; marks: Map<string, boolean>; today: string; selected: string | undefined; whole: boolean; onTurn: (by: number) => void }) {
  // How many digests the whole history has and how many of them are not read, once it has been read whole (`whole`):
  // what the dots of every month together say, for whoever checks them without turning through the months (QA #114).
  const all = whole ? { "data-digests": marks.size, "data-unread": [...marks.values()].filter((read) => !read).length } : {};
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
        {monthGrid(month, 1).map((d, i) => {
          if (!d) return <span key={`blank-${i}`} aria-hidden="true" />;
          const has = marks.has(d);
          const read = marks.get(d) === true;
          const said = `${shortDay(d)}: ${t(!has ? "digest.day_none" : read ? "calendar.mark.digest_read" : "calendar.mark.digest_unread")}`;
          const label = d === today ? t("calendar.today", { label: said }) : said;
          const cls = `dcal-day${d === today ? " is-today" : ""}`;
          const n = <span class="dcal-n">{Number(d.slice(8))}</span>;
          return (
            <div role="listitem" key={d}>
              {has ? (
                <a class={cls} href={`/digest/${d}`} data-day={d} data-read={String(read)} aria-current={d === selected ? "true" : undefined} aria-label={label} title={label}>
                  {n}
                  <i class="dcal-dot" aria-hidden="true" />
                </a>
              ) : (
                <span class={`${cls} is-none`} data-day={d} aria-disabled="true" aria-label={label} title={label}>{n}</span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** What a line of the rest says of its item: what the user did with it, said as such (QA #68), or that it is gone. */
function restState(r: DigestRest): string | null {
  const why = r.available === false ? t("digest.item_deleted") : r.in_queue ? t("digest.in_queue") : r.signal === "not_interested" ? t("action.not_interested") : r.signal === "seen" ? t("action.seen") : null;
  return why && r.available !== false && !r.in_queue ? t("action.you_marked", { what: why }) : why;
}

/**
 * The rows of one day's digest. Each day in the address is a list of its own (`key`): going to another day takes the
 * rows of the day that was left away at once, and the new day is read from nothing (QA #121).
 */
function DayRows({ day, picked, slides, status, onShown }: { day: string; picked: Picked | null; slides: boolean; status: Status | undefined; onShown: (d: Shown | null) => void }) {
  const base = digestBase(day);
  const tick = useStore(refresh);
  // `round`: the refresh this digest was asked for (QA #114).
  const digest = useLoad<Read>(() => api.digest(day).then((dg) => ({ ...dg, round: tick })), [day, tick]);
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
  const d = digest.data;
  const none = !d && digest.status === 404;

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
  // What is beside the rows (or slides in over them) is handed the digest this list has read, the way to mark it
  // read, and the rows in their order; it reads nothing itself.
  const reading = busy === "read";
  useEffect(() => {
    digestBeside.set(d ? { asked: day, digest: d, busy: reading, read: () => void markRead(d) } : none ? { asked: day, none: day === "latest" ? "all" : "day" } : null);
    digestRows.set(d ? rowsOf(d) : []);
  }, [d, reading, none]);
  useEffect(() => () => (digestBeside.set(null), digestRows.set([])), []);

  // 761 to 1023 px wide: a row's own entry is made here, marked as entered from this list, and the list stays where it stands.
  const enter = (ev: MouseEvent) => {
    if (!slides || !plain(ev)) return;
    const row = ev.target instanceof Element ? ev.target.closest<HTMLElement>("a[data-open]") : null;
    if (!row) return;
    ev.preventDefault();
    openSlide(row.dataset.open!);
  };

  if (!d)
    return (
      <div class="drows" data-testid="digest-rows">
        {none ? <NoDigest day={day} status={status} /> : <Loading error={digest.error} />}
      </div>
    );

  // With nothing named the summary is the open row from 1024; below that nothing is open.
  // An address that names the question of a digest that has none names nothing (web#382).
  const named = picked?.part === "question" && !asks(d) ? null : picked;
  const open: Picked | null = named ?? (slides ? null : { part: "summary" });
  const row = (to: Picked, selected: boolean) => {
    const href = rowHref(base, to, slides);
    return { href, "data-open": href, "aria-current": selected ? ("true" as const) : undefined };
  };
  const line = (x: DigestWorth | DigestRest, state: string | null) => {
    const title = (x.title ?? "").trim() || t("queue.untitled");
    const inner = (
      <>
        {/* Cut where the row ends: the whole title is the hint (QA #19). */}
        <span class="drow-title" title={title}>{title}</span>
        {rowUnreadable(x) && <Unreadable />}
        {state && <span class="quiet small" data-testid="rest-state">{state}</span>}
      </>
    );
    return (
      <li key={x.item_id} data-line={x.item_id}>
        {x.available === false ? (
          <span class="drow is-gone" data-item={x.item_id}>{inner}</span>
        ) : (
          <a class="drow" data-item={x.item_id} {...row({ part: "item", id: x.item_id }, open?.part === "item" && open.id === x.item_id)}>{inner}</a>
        )}
      </li>
    );
  };

  return (
    <nav class="drows" aria-label={t("calendar.day_digest")} data-day={d.day} data-testid="digest-rows" ref={box} onClick={enter}>
      <ul>
        <li>
          <a class="drow drow-part" data-row="summary" {...row({ part: "summary" }, open?.part === "summary")}>
            <span class="drow-title">{t("digest.summary")}</span>
            <span class="quiet small" data-testid="digest-read-state">{t(d.read ? "digest.is_read" : "digest.unread")}</span>
          </a>
        </li>
      </ul>
      <section data-part="worth">
        {/* One gold mark for the whole part: everything in it was judged worth a deep dive. */}
        <h2 class="label"><State dot="gold-ring">{t("digest.worth")}</State></h2>
        {d.worth.length ? (
          <ul>{d.worth.map((w) => line(w, w.available === false ? t("digest.item_deleted") : null))}</ul>
        ) : (
          // Nothing left in it: the part says so, and where the ones in the deep-dive queue are looked up (QA #127).
          <p class="quiet small">{t("digest.worth_none")}</p>
        )}
      </section>
      {d.rest.length > 0 && (
        <section data-part="rest">
          <h2 class="label">{t("digest.rest")}</h2>
          <ul>{d.rest.map((r) => line(r, restState(r)))}</ul>
        </section>
      )}
      {asks(d) && (
        <ul class="drows-last">
          <li>
            <a class="drow drow-part" data-row="question" {...row({ part: "question" }, open?.part === "question")}>
              <span class="drow-title">{t("digest.question")}</span>
            </a>
          </li>
        </ul>
      )}
    </nav>
  );
}
