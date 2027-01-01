import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { leavingQueue, sameRead, stamped, withLeaving } from "../leaving-queue";
import { ApiError, api } from "../api";
import { HandledRows, TodayCards, itemActions, lastHandled, pendingChanges } from "../components/Cards";
import { CaughtUp } from "../components/CaughtUp";
import { calendarHref } from "../calendar-link";
import { ItemSheet } from "../components/ItemSheet";
import { InstallCard } from "../components/InstallEntry";
import { LastSaveLine } from "../components/LastSaveLine";
import { TodaySearchBox, TodaySearchButton, useTodaySearch } from "../components/TodaySearch";
import { PageFoot, PageHead } from "../components/Shell";
import { Start } from "./StartPage";
import { Icon, Loading } from "../components/ui";
import { listReadFor, pressedHere } from "../front";
import { langStore, shared, t } from "../i18n";
import { PHONE, WIDE, said, say, useFront, useLoad, useMedia, useWatch } from "../lib";
import { setLeftOut, todayRows } from "../desk";
import { go, useRoute } from "../router";
import { partOf, usePart, wantedPart } from "../shown";
import { emptyToday, type CalendarState, type LoadState } from "../today-empty";
import { backToRow, closeSheet, enterCalendar, openSheet, useLeftAsItWas } from "../today-back";
import { todayGroups } from "../today-groups";
import { caughtUpOf, dayDone, foldsAtOnce, handledOpen, handledShownOpen, keepHandledOpen, leftOf, todayParts } from "../today-handled";
import { heldForLine, watchList } from "../today-line-late";
import { isHandledMark, labelOf, markOf, todayList, untitledKey, withPending } from "../today-list";
import { siftToday, type CardWords } from "../today-search";
import { canManage, deletedHere, meta, refresh, undone } from "../session";
import type { Item } from "../types";
import { useStore } from "../store";
import { useEntering } from "../enter";

/**
 * More cards than this, and the list is a long one: its rows far from the screen are not laid out until they come
 * near (`data-long`, `app.css`). Up to here the whole list is laid out as it always was.
 */
const LONG_LIST = 100;

/** How often the page is drawn again for the clock alone: "5 min ago" turns into 6. */
const CLOCK_EVERY_MS = 20_000;

/**
 * `selected` is the item open in the panel beside the list (wide screens). `open` is the item whose card is up over
 * the list (`/?item=…`, a screen with no panel, web#284). `slides`: between a phone and the two columns an item slides
 * in over this page from the right (`SlideOver`), and `selected` is that item: the page stays where it stands.
 */
/** "Handled · n": the number hops once each time it changes, and not when the line is first put on the page. */
function HandledCount({ n }: { n: number }) {
  const first = useRef(n);
  const words = t("today.done_n", { n });
  const at = words.indexOf(String(n));
  if (at < 0) return <span>{words}</span>;
  if (n !== first.current) first.current = NaN;
  return (
    <span>
      {words.slice(0, at)}
      <span class="tfold-n" key={n} data-hop={Number.isNaN(first.current) ? "" : undefined}>{n}</span>
      {words.slice(at + String(n).length)}
    </span>
  );
}

export function Today({ selected, open, slides = false }: { selected?: string; open?: string; slides?: boolean }) {
  const tick = useStore(refresh);
  // How many refreshes of the page this list raised itself for a list it had just read at a coming back (`told`, below).
  // The list is not read again for those: the read that raised it is the list, and a second read that failed took it away
  // again and showed an error for it (QA on web#140). Every other refresh reads the list, and shows a failure, as before.
  const own = useRef(0);
  // Which refresh each list that was read is the answer to (see `withPending` below). A list changed by hand keeps the
  // mark of the one it was made from.
  const readFor = useRef(new WeakMap<Item[], number>());
  const heldOnce = useRef(false);
  const readToday = () => {
    const at = refresh.get();
    const first = !heldOnce.current;
    heldOnce.current = true;
    const read = stamped(api.today()).then((list) => (readFor.current.set(list, at), list));
    // The first list of a visit waits a moment for what decides the line above it, so that the line is not put in
    // over a list that is already there (web#532). A list read again is drawn as it comes.
    return first ? read.then(heldForLine) : read;
  };
  const items = useLoad(readToday, [tick - own.current]);
  // The calendar answers for the load it was asked in (`tick`): what an older load found is shown, but it does not
  // decide what the empty list means (QA #44).
  const calLoad = useLoad(async () => ({ tick, calendar: await api.calendar() }), [tick]);
  const cal = { data: calLoad.data?.calendar, reload: calLoad.reload };
  const calendar: CalendarState = calLoad.data?.tick === tick ? "ready" : calLoad.error ? "failed" : "pending";
  // How many were saved today: the number the totals line shows (`saved_today` of the status), asked in the same load as the
  // list and the calendar and held to the calendar's rule, so an answer to an older load does not decide either (web#66).
  const savedLoad = useLoad(async () => ({ tick, status: await api.status() }), [tick]);
  const saved: LoadState = savedLoad.data?.tick === tick ? "ready" : savedLoad.error ? "failed" : "pending";
  const savedToday = saved === "ready" ? savedLoad.data!.status.saved_today : 0;
  // An action (a swipe) shows at once: the card changes its mark before the core has answered.
  const actNow = itemActions(items.reload, (id, change) => {
    if (!items.data) return;
    const next = sameRead(items.data.map((i) => (i.id === id ? { ...i, ...change } : i)), items.data);
    readFor.current.set(next, readFor.current.get(items.data) ?? -1);
    items.set(next);
  });
  // The cards are handed one set of actions for as long as the page stands, so that a card is not drawn again for a
  // drawing of the page that changes nothing on it (web#247, gate 5). Each one does what this drawing's would do.
  const acts = useRef(actNow);
  acts.current = actNow;
  const act = useMemo(() => {
    const steady = {} as Record<string, (...given: unknown[]) => unknown>;
    for (const name of Object.keys(actNow)) steady[name] = (...given) => (acts.current as unknown as typeof steady)[name](...given);
    return steady as unknown as typeof actNow;
  }, []);

  // What is pressed in the panel beside the list (a wide screen), or on a card, shows on the card at once, and stays
  // over whatever the list reads until the list has been read again after the core's answer: a read that was asked
  // while the write was on its way (the quiet ask) cannot put the old mark back for a moment (web#245, gate 4).
  const pending = useStore(pendingChanges);
  // An item that is leaving the deep-dive queue is out of it here, whatever a read says meanwhile (web#717).
  const leaving = useStore(leavingQueue);
  const read = items.data;
  // What a save's "Undo" has just deleted is off the page at once, before the list is read again (web#283).
  const gone = useStore(undone);
  const all = read ? withLeaving(withPending(read, pending, readFor.current.get(read) ?? -1), read, leaving).filter((i) => !gone.has(i.id)) : [];
  // The page is one list (web#245): every item of today, newest saved first, each a card of the same size. The
  // order is the moment of saving alone, so nothing moves when an analysis lands or a card is marked.
  const list = useMemo(() => todayList(all), [read, pending, gone]);
  // Its two parts (web#368): the cards of what was not dealt with, and under them the line "Handled", which holds what
  // was. A card that was marked a moment ago stays where it is for as long as the sentence about it stands at the top
  // (with its way back), and goes under the line when that sentence has gone: it does not jump away under the finger.
  const marked = useStore(lastHandled);
  const saidNow = useStore(said);
  const wideNow = useMedia(WIDE);
  const stays = marked && saidNow?.id === marked.said ? marked.id : null;
  // From 1024 px the last card does not stay: the column beside the list says the day is done at once, and so does this one.
  const staying = foldsAtOnce(list, stays, wideNow) ? null : stays;
  const { open: cards, done } = useMemo(() => todayParts(list, staying), [list, staying]);
  // How many are left to deal with, as the head says it (web#374): the card that stays for its sentence is not one of
  // them. The number goes down the moment the mark is made and up again the moment it is taken back.
  const left = useMemo(() => leftOf(cards), [cards]);
  // Every item of today was dealt with. The column beside the list is told what the day counts (it says so there).
  const allDone = list.length > 0 && cards.length === 0;
  useLayoutEffect(() => {
    dayDone.set(allDone ? caughtUpOf(list) : null);
  }, [allDone, list]);
  useEffect(() => () => dayDone.set(null), []);
  // The line is shut until it is pressed, and is as it was left for as long as this session lasts. Not pressed, it is
  // open from 1024 px once the day is done: the block that says so is in the other column, and this one has only the line.
  const [donePressed, setDonePressed] = useState(handledOpen);
  const doneOpen = handledShownOpen(donePressed, wideNow && allDone);
  const toggleDone = () => (keepHandledOpen(!doneOpen), setDonePressed(!doneOpen));
  // The search (web#247): the cards that have every word typed, in the same order. It is worked out from the list as
  // it is now at every drawing, so a list read again (the quiet ask, a save) is sifted by the same words, and the box,
  // its words and the caret are not touched. With nothing typed it is the list.
  const search = useTodaySearch();
  // The words the cards say in a title's place are looked through too, as the cards have them now.
  const rules = useStore(meta)?.shared_rules;
  const at = useStore(langStore);
  const cardWords = useMemo<CardWords>(
    () => ({
      untitled: Object.fromEntries((["link", "text", "image", "file"] as const).map((kind) => [kind, shared(rules?.notifications[untitledKey(kind)])])),
      unavailable: rules?.content_unavailable,
      video: !!shared(rules?.video?.reading),
    }),
    [rules, at],
  );
  const shown = useMemo(() => siftToday(list, search.words, cardWords), [list, search.words, cardWords]);
  const sifting = shown !== list;
  // What the words leave of what was dealt with: while they sift, the line is open on those, and gone with none.
  const doneShown = useMemo(() => {
    if (!sifting) return done.length;
    const kept = new Set(shown);
    return done.filter((i) => kept.has(i)).length;
  }, [done, shown, sifting]);
  // Nothing is left to deal with: the place of the cards says so (not while words sift the list). From 1024 px the
  // column beside the list says it, and here the line "Handled" stands right under the title.
  const caughtUp = allDone && !sifting;
  // The clock: the marks and the times of saving are read against the moment the list is drawn.
  const [beats, beat] = useState(0);
  useEffect(() => {
    const id = setInterval(() => beat((n) => n + 1), CLOCK_EVERY_MS);
    return () => clearInterval(id);
  }, []);
  // The moment is taken anew with the clock and with every list, not with a key pressed in the search: a card whose
  // item and moment are the same is not drawn again.
  const now = useMemo(() => Date.now(), [beats, list]);
  // The same sieve as before, for what the page says of an empty list and for what it asks again about: the analyses to
  // read, what could not be read, what nobody has analysed yet, what was handled. They are not groups on the page any more.
  const { analyses, unreadable, waiting } = todayGroups(all);
  // The notification about what could not be read was pressed, and it names no one item (or stands for several): it opens
  // Today with that part named in the address (`public/sw.js`). The asking is taken from the address, which goes back to
  // plain Today, so that a reload, or the same notification pressed again, starts from the same place.
  const route = useRoute();
  const asked = partOf(route.search);
  useEffect(() => {
    if (!asked) return;
    wantedPart.set({ part: asked, list: items.data });
    go(route.path, true);
  }, [asked]);
  // "Could not be read" has no heading of its own any more: the page goes to the newest card that says it.
  const listBox = useRef<HTMLUListElement>(null);
  // The cards the search's words leave out stay on the page, each in its place, marked as left out (`data-out`: no
  // height, not seen, not read out, not reached by the keyboard). The mark is put on the rows here, after every
  // drawing of the list and every change of the words, and no card is drawn again for it: with a thousand cards a key
  // pressed has to show in the list within a tenth of a second on a slow phone (web#247, gate 5). Each row is told by the item it
  // names (`li.today-row[data-item]`), not by where it stands among the list's children: the copy of a card that is
  // drawn going stands among them for a moment (`leave.ts`, web#386). The lines under "Handled" are marked the same
  // way (web#368).
  const doneBox = useRef<HTMLUListElement>(null);
  // The first time the page is entered its cards come in from the top down, one after another; never again after.
  // Not when the page is about to be put back by a row that was pressed (the browser's back, from farther than an item).
  const putBack = useRef(backToRow()).current;
  useEntering(listBox, !putBack && !!items.data && cards.length > 0 && !caughtUp, ":scope > li");
  useLayoutEffect(() => {
    // Words that are in no card would mark every row at once, and the words gone would unmark every one: the key
    // that costs the most in a long list. The list itself is marked instead (`data-none`: put away whole, the same
    // way a row is), and the rows keep whatever marks they had until words that leave some of them are there again.
    const none = sifting && shown.length === 0;
    // A row is told by the item it holds (`data-item`), never by where it stands among what the list holds: for a
    // moment a list also holds the copy of a card that is leaving it (`src/leave.ts`), which is no row (web#386).
    const kept = sifting ? new Set(shown.map((i) => i.id)) : null;
    const mark = (box: HTMLUListElement | null) => {
      if (!box) return;
      box.toggleAttribute("data-none", none);
      if (none) return;
      const rows = box.children;
      for (let n = 0; n < rows.length; n++) {
        const id = (rows[n] as HTMLElement).dataset.item;
        if (id !== undefined) rows[n].toggleAttribute("data-out", !!kept && !kept.has(id));
      }
    };
    mark(listBox.current);
    mark(doneBox.current);
  }, [cards, done, shown]);
  // The column beside the list (a wide screen, web#285) opens a card by itself and moves on after a mark: it is told
  // which cards are on the screen, in their order, which of them were dealt with and which have a reading. A list that could not
  // be read is no list. The order is the page's: the cards, then what is under "Handled" (web#368).
  useEffect(() => {
    todayRows.set(wideNow && items.data ? [...cards, ...done].map((i) => ({ id: i.id, handled: isHandledMark(markOf(i)), read: labelOf(markOf(i)) === "analysed" })) : null);
  }, [wideNow, cards, done, !!items.data]);
  // The cards a search leaves out are told apart from the rows: a key typed changes them and draws nothing beside the list.
  useEffect(() => {
    const kept = new Set(shown);
    setLeftOut(new Set(shown === list ? [] : list.filter((i) => !kept.has(i)).map((i) => i.id)));
  }, [list, shown]);
  useEffect(() => () => todayRows.set(null), []);
  // The card that is open beside the list is on the screen: when the column moves on by itself, when the page is
  // opened at an item far down the list, and when a narrow window is made wide again. A card already in view does
  // not move, so pressing one leaves the list where it is. What stands above the list (the status line, the last
  // save) arrives after the list and pushes it down: for a moment after the card is opened it is brought back into
  // view when that happens, until the list is moved by hand.
  useEffect(() => {
    if (!wideNow || !selected || !items.data) return;
    // A card that was asked for by name (a notification pressed: `usePart` below) keeps the list where it was put.
    const show = () => {
      const box = listBox.current;
      if (!box || box.querySelector("[data-found]")) return;
      box.querySelector<HTMLElement>(`[data-item="${CSS.escape(selected)}"]`)?.scrollIntoView({ block: "nearest" });
    };
    show();
    const page = pageBox.current;
    if (!page || typeof ResizeObserver === "undefined") return;
    const grown = new ResizeObserver(show);
    grown.observe(page);
    const stop = () => grown.disconnect();
    const BY_HAND = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
    for (const name of BY_HAND) page.addEventListener(name, stop, { passive: true, once: true });
    const timer = setTimeout(stop, 3000);
    return () => {
      stop();
      clearTimeout(timer);
      for (const name of BY_HAND) page.removeEventListener(name, stop);
    };
  }, [wideNow, selected, !!items.data]);
  const firstUnreadable = shown.find((i) => markOf(i) === "unreadable");
  usePart("unreadable", items.data, !!firstUnreadable, () => listBox.current?.querySelector<HTMLElement>(`[data-item="${CSS.escape(firstUnreadable?.id ?? "")}"]`) ?? null);
  // Once today's daily digest is written, what was saved today is in it and no longer listed
  // here. Say so instead of "nothing saved" (QA #44), and say nothing about it until the calendar has answered.
  const inDigest = calendar === "ready" && !!cal.data?.days.find((d) => d.day === cal.data!.today)?.has_digest;
  const fresh = !!items.data && calendar === "ready" && !!cal.data && all.length === 0 && !inDigest && cal.data.counts.saved === 0 && !cal.data.previous_month;
  const empty = emptyToday({ analyses: analyses.length, unreadable: unreadable.length, waiting: waiting.length, all: all.length, calendar, inDigest, fresh, saved, savedToday });
  // "Could not be read" is said for the calendar or for the day's count: trying again asks whichever did not answer.
  const retry = () => {
    if (calendar === "failed") cal.reload();
    if (saved === "failed") savedLoad.reload();
  };
  // While items wait, the list asks again quietly; an analysis that lands shows on its item's card, where the card
  // stands, without a reload (QA #26). The panel and the status bar are told.
  // An answer after none (the read had failed or kept moving, QA #116) is news too: the column beside Today, which does not
  // ask again by itself, may be showing that failure, and asks again with the rest of the page.
  const landed = (next: Item[], prev: Item[] | undefined) => {
    const was = new Set((prev ?? []).filter((i) => !i.analysis).map((i) => i.id));
    if (prev === undefined || next.some((i) => i.analysis && was.has(i.id))) refresh.set((n) => n + 1);
  };
  // Today's quiet ask is not silent when it fails (QA #116): a read that failed on any page, or kept moving for three rounds,
  // is no list, and the list from before, its counts and a "done" that came with it must not stay on the page as if it still
  // held. It takes them away and shows the load error, as a failed load does. Other pages' quiet asks stay silent (ItemPage).
  const askAgain = () => items.poll(landed, { showFailure: true });
  useWatch(waiting.length > 0, askAgain);
  // A failed read has no list, so no waiting row to keep the ask above going: ask again on its own until a read holds, which
  // brings the list back, clears the error and tells the column beside Today (`landed`: an answer after none).
  // Never on together with the one above: a failed read has no list.
  useWatch(!!items.error, askAgain);
  // With a list on the page and nothing in it waiting, neither ask above is on: what was saved from another app while this
  // page was behind it was not on the list until the page was loaded again (web#137). So each time the page comes back to
  // the front it asks for the list once, quietly: nothing says "loading", and what is typed or open stays as it is.
  // This ask IS silent when it fails (coming back with no network): the list from before stays and no error is shown. Until
  // now nothing asked about that list at all, so nothing is kept on the page that would have been taken away before.
  // A list that differs from the one shown is news for the whole page: the status line, the calendar and the column beside
  // Today ask again with it (`refresh`), as they do after a save made here. The list is the one thing not asked for again
  // at that refresh: this page keeps the one it has just read (`own`), and the column beside it is handed the same one
  // (`listReadFor`). One coming back is one read of the list, whatever it finds.
  // Never on together with the two above: each of them asks at a coming back itself, and shows a failure (QA #116).
  const told = (next: Item[]) => {
    const at = refresh.get() + 1;
    own.current++;
    listReadFor(at, next);
    refresh.set(at);
  };
  useFront(!!items.data && waiting.length === 0, () => items.poll(told));
  // A page that stays on the screen is at none of the moments above: with every item analysed nothing asks, and the
  // daily digest that takes the day's items off the list, or a save made elsewhere, left the list of the evening
  // before standing on it (web#413). Pressing "Today" in the row of pages while Today is open is going back to it:
  // the same one quiet ask as at a coming back. With something waiting, or after a failed read, the asks above are on.
  const pressed = useStore(pressedHere);
  const pressedWas = useRef(pressed);
  useEffect(() => {
    if (pressed === pressedWas.current) return;
    pressedWas.current = pressed;
    if (items.data && waiting.length === 0) items.poll(told);
  }, [pressed]);
  // A phone takes Today off the page for an item: coming back to it, the page is where it stood (`today-back.ts`,
  // web#230). Nothing on the list opens and shuts any more (web#245). Beside the panel the list stays.
  const pageBox = useRef<HTMLDivElement>(null);
  useLeftAsItWas(!useMedia(WIDE), !!items.data, pageBox, slides);
  // From the moment the list is drawn: whether it came before the line's answer, and whether it is pressed or scrolled (web#532).
  const listed = !!items.data;
  useLayoutEffect(() => (listed && pageBox.current ? watchList(pageBox.current) : undefined), [listed]);
  // On a phone a card of the list does not leave Today: the item comes up as a card from the bottom (web#284), under
  // an address and an entry of its own, so the phone's back closes it. The press is answered here, before the page's
  // own way to the item's page sees it (`useLeftAsItWas`).
  const phone = useMedia(PHONE);
  const pressCard = (ev: MouseEvent) => {
    if (!phone || ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    const id = ev.target instanceof Element ? ev.target.closest<HTMLElement>("li.today-row")?.dataset.item : undefined;
    if (!id || !(ev.target as Element).closest("a.tcard, a.tdone")) return;
    ev.preventDefault();
    openSheet(id);
  };
  const opened = open ? list.find((i) => i.id === open) : undefined;
  // The address names an item today's list does not hold (an older one, one deleted): its own page says what it is.
  const strayed = !!open && !!items.data && !opened;
  // The card was open on an item the list holds no more (web#857). Deleted, here on its own page or on another
  // device: the card closes on Today, where "Deleted." is said. Still there (the day's digest took it): its own page.
  // Every item whose card has been open on this Today, not the last one only: back on the first item's card
  // after another card was pressed, the first is still one whose card was open, and is asked about (web#875).
  const carded = useRef(new Set<string>());
  useEffect(() => {
    if (opened) carded.current.add(opened.id);
  }, [opened]);
  useEffect(() => {
    if (!strayed) return;
    const id = open!;
    const toItsPage = () => go(`/item/${encodeURIComponent(id)}`, true);
    if (!carded.current.has(id)) return toItsPage();
    if (deletedHere.has(id)) return closeSheet();
    let left = false;
    // The person may have gone on before the core answers (another card, another page): the answer is not theirs
    // any more, whatever it is, and they stay where they went (web#868).
    api.item(id).then(
      () => {
        if (!left) toItsPage();
      },
      (err) => {
        if (left) return;
        // The card closes on Today, whatever was answered. The core's own answer that there is no such item is a
        // deletion and is said. A 500, no connection, a 404 that is not the core's: nothing is known and nothing
        // is said; the person asked for nothing, and the item's page would only fail the same way (web#869).
        closeSheet();
        if (err instanceof ApiError && err.stated && err.status === 404) say(t("item.deleted"));
      },
    );
    return () => void (left = true);
  }, [strayed, open]);

  return (
    <div class="page today" ref={pageBox}>
      <PageHead title={t("nav.today")} page="today">
        {/* With nothing on the list there is nothing to look through, and no magnifier; a box that is open stays. */}
        {(list.length > 0 || search.open) && <TodaySearchButton search={search} />}
        {/* The way to the month: an icon beside the search's (web#282 on a phone; web#285 at every width). The month's
            faint dots are gone from the head, and with them the wait for the calendar's answer. */}
        <a class="today-cal today-cal-icon" href={calendarHref("today")} aria-label={t("calendar.open")} title={t("calendar.open")} onClick={enterCalendar}>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
            <path d="M8 3v4M16 3v4M3.5 10h17" />
            <circle cx="15.5" cy="15.5" r="1.1" fill="currentColor" stroke="none" />
          </svg>
        </a>
      </PageHead>
      {/* What became of the last save sent from another device: the first line of the page (web#224). */}
      <LastSaveLine tick={tick} />
      {/* The search's box: above the list, and it stays at the top of the screen while the list is moved under it. */}
      <TodaySearchBox search={search} />
      {/* The list (web#245). With anything in it, it stands above the install card: what was saved last is the first
          thing under the two lines above, whether or not the card is there. */}
      {list.length > 0 && (
        <section aria-label={t("nav.today")} data-part="list">
          {caughtUp ? (
            // Nothing is left to deal with (web#368): where the cards were, a tick, a sentence that says the day is
            // done and one that counts it, and the way to a daily digest that is not read yet. No card stands here.
            !wideNow && <CaughtUp day={caughtUpOf(list)} />
          ) : (
            <>
              {/* While words sift the list, the line says how many they leave, out of how many; otherwise how many are
                  left to deal with. */}
              <h2 class="label tlist-head" data-testid="today-list-head" aria-live={sifting ? "polite" : undefined} aria-hidden={!sifting && left === 0 ? "true" : undefined}>
                {sifting ? (
                  t("today.search.found", { n: shown.length, total: list.length })
                ) : left === 0 ? (
                  // The last one was marked a moment ago and its card stays for its sentence (web#374): the line says
                  // nothing, not "0 left", and keeps its height, so the card under it does not move up.
                  <span>{"\u00a0"}</span>
                ) : (
                  // One sentence, laid out as its two halves: the order at the left, how many at the right.
                  t("today.list_n", { n: left })
                    .split(" · ")
                    .flatMap((part, n) => [n > 0 && <span class="tlist-dot"> · </span>, <span>{part}</span>])
                )}
              </h2>
              {/* No card has the words: a sentence of its own, not the one of a day with nothing saved. */}
              {sifting && shown.length === 0 && (
                <p class="sentence" data-testid="today-search-none">
                  {t("today.search.none")}
                </p>
              )}
              {cards.length > 0 && (
                <ul class="today-list" ref={listBox} data-long={cards.length > LONG_LIST ? "" : undefined} onClick={pressCard}>
                  <TodayCards list={cards} now={now} act={act} selected={selected} />
                </ul>
              )}
            </>
          )}
          {/* What was dealt with (web#368): one line at the foot of the list, shut until it is pressed; open, a short
              line for each item. Its lines are on the page either way, so that the words of a search find them: while
              words sift the list the line is open on what they leave, and is not there when they leave none of it. */}
          {done.length > 0 && (
            <div class="tfold" data-testid="today-handled" hidden={sifting && doneShown === 0}>
              <button class="tfold-line" type="button" aria-expanded={sifting || doneOpen} aria-controls="today-handled-list" onClick={sifting ? undefined : toggleDone}>
                <HandledCount n={doneShown} />
                <Icon name="down" />
              </button>
              <ul class="tfold-list" id="today-handled-list" ref={doneBox} hidden={!(sifting || doneOpen)} onClick={pressCard}>
                <HandledRows list={done} now={now} selected={selected} />
              </ul>
            </div>
          )}
        </section>
      )}
      {/* On a phone: the way to put saving into its Share menu, until it is closed or done. Above the sentences of an
          empty list, as before; below a list that has anything in it. It is told whether the list has been read: the
          card that asks to install is not put in after that (web#429). */}
      <InstallCard listed={!!items.data} />
      {!items.data ? (
        <Loading error={items.error} />
      ) : (
        <>
          {/* An account that has never saved anything is shown how a day goes, not one bare sentence. */}
          {empty === "start" && <Start inline />}
          {/* The calendar has not answered: it is not yet known what an empty list means (QA #44). */}
          {empty === "pending" && (
            <p class="sentence quiet" aria-busy="true" data-testid="today-empty-pending">
              {t("common.loading")}
            </p>
          )}
          {empty === "unknown" && (
            <p class="sentence" role="status" data-testid="today-empty-unknown">
              {t("today.unknown")}{" "}
              <button class="link" type="button" onClick={retry}>
                {t("today.unknown_retry")}
              </button>
            </p>
          )}
          {(empty === "in_digest" || empty === "nothing" || empty === "none_left") && (
            <p class="sentence" data-testid="today-empty">
              {empty === "in_digest" ? (
                <>
                  {t("today.in_digest")} <a href="/digest">{t("today.open_digest")}</a>
                </>
              ) : empty === "none_left" ? t("today.none_left") : t(wideNow ? "today.nothing_desk" : "today.nothing_phone")}
            </p>
          )}
        </>
      )}
      {/* No screen has a rail. A device with the settings has the way in to Account in them (web#283, web#285); one
          without them (it may read, not manage) has no such page, and keeps the line here, below the lists (QA #28).
          The "+" that saves is in the row at the foot, on every page (the shell). */}
      {!canManage() && <PageFoot place="today" />}
      {opened && <ItemSheet key={opened.id} item={opened} now={now} act={act} onClose={closeSheet} />}
    </div>
  );
}
