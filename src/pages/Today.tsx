import { useEffect, useRef } from "preact/hooks";
import { api } from "../api";
import { AnalysisCard, WaitingRow, itemActions } from "../components/Cards";
import { calendarHref } from "../calendar-link";
import { CalendarDots } from "../components/CalendarDots";
import { Inbox } from "../components/Inbox";
import { InstallCard } from "../components/InstallEntry";
import { LastSaveLine } from "../components/LastSaveLine";
import { AccountLink, HelpLinks, PageHead } from "../components/Shell";
import { Start } from "./StartPage";
import { opens } from "../components/Split";
import { Loading, Unreadable } from "../components/ui";
import { inToday } from "../destination";
import { listReadFor } from "../front";
import { t } from "../i18n";
import { WIDE, useFront, useLoad, useMedia, useWatch } from "../lib";
import { go, useRoute } from "../router";
import { partOf, useDestinations, usePart, useShown, wantedPart } from "../shown";
import { emptyToday, type CalendarState, type LoadState } from "../today-empty";
import { useLeftAsItWas } from "../today-back";
import { todayGroups } from "../today-groups";
import { refresh } from "../session";
import type { Item } from "../types";
import { useStore } from "../store";
import { itemUnreadable } from "../unreadable";

/** How many of the items just saved are listed before the line that holds the others (web#139). */
const JUST_SAVED_SHOWN = 3;

/** `selected` is the item open in the panel beside the list (wide screens). */
export function Today({ selected }: { selected?: string }) {
  const tick = useStore(refresh);
  // How many refreshes of the page this list raised itself for a list it had just read at a coming back (`told`, below).
  // The list is not read again for those: the read that raised it is the list, and a second read that failed took it away
  // again and showed an error for it (QA on web#140). Every other refresh reads the list, and shows a failure, as before.
  const own = useRef(0);
  const items = useLoad(api.today, [tick - own.current]);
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
  // An action shows at once: the card leaves the list before the core has answered.
  const act = itemActions(items.reload, (id, change) => {
    if (items.data) items.set(items.data.map((i) => (i.id === id ? { ...i, ...change } : i)));
  });

  const all = items.data ?? [];
  // The list in its groups (`today-groups.ts`): the analyses; below them what could not be read, which is not counted
  // among the analyses; what nobody has analysed yet. Handled ones (not interested, seen, queued) leave those three: they
  // are still here, one line each, until the daily digest takes them into its rest.
  const { analyses, unreadable, waiting, handled } = todayGroups(all);
  // An item of this list that is marked, here or in the panel beside it, is found in that group from then on: the list says
  // so to whoever marks it, and when the group's name is pressed in the sentence about the mark, the group opens here and
  // the item's row is brought into view (internal-qa#145). On a wide screen too this is the one place the group is listed
  // (internal-qa#146): the column beside Today only counts it.
  useDestinations((id) => inToday(items.data, id));
  const handledBox = useRef<HTMLDetailsElement>(null);
  useShown("handled", (id) => handled.some((i) => i.id === id), handledBox, (id) => `[data-handled="${CSS.escape(id)}"]`);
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
  const unreadableHead = useRef<HTMLHeadingElement>(null);
  usePart("unreadable", items.data, unreadable.length > 0, unreadableHead);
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
  const count = (n: number) => ` · ${t("today.n", { n })}`;
  // While items wait, the list asks again quietly; an analysis that lands moves its item up
  // into the analyses without a reload (QA #26). The panel and the status bar are told.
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
  // A phone takes Today off the page for an item: coming back to it, the parts that open and shut (the line that holds
  // the older just-saved items, the group of what was handled) are as the reader left them and the page is where it
  // stood (`today-back.ts`, web#230). Beside the panel the list stays.
  const pageBox = useRef<HTMLDivElement>(null);
  const moreBox = useRef<HTMLDetailsElement>(null);
  useLeftAsItWas(!useMedia(WIDE), !!items.data, pageBox, useRef({ waiting: moreBox, handled: handledBox }).current);

  return (
    <div class="page today" ref={pageBox}>
      <PageHead title={t("nav.today")} page="today">
        {cal.data && (
          <a class="today-cal" href={calendarHref("today")} aria-label={t("calendar.open")}>
            <CalendarDots cal={cal.data} size="faint" />
          </a>
        )}
      </PageHead>
      {/* What became of the last save sent from another device: the first line of the page (web#224). */}
      <LastSaveLine tick={tick} />
      {/* What was just saved and nobody has analysed yet: the first thing under the status line, above the install card,
          the sentence of an empty list and the analyses, so that whoever has just saved sees it without scrolling
          (web#139). Newest first. More than JUST_SAVED_SHOWN: the newest ones, and the others behind one line that is shut
          until it is pressed. It is a <details> the page does not steer: the quiet asks and an analysis that lands draw
          the list again and leave it as the reader left it; a reload of the page shuts it. On a phone, coming back
          from an item opens it again if it was open (`today-back.ts`, web#230). */}
      {waiting.length > 0 && (
        <section aria-label={t("today.waiting")} data-part="waiting">
          <h2 class="label">{t("today.waiting")}</h2>
          <ul class="waiting-list">
            {waiting.slice(0, JUST_SAVED_SHOWN).map((i) => (
              <WaitingRow key={i.id} item={i} selected={i.id === selected} />
            ))}
          </ul>
          {waiting.length > JUST_SAVED_SHOWN && (
            <details class="rest more-waiting" ref={moreBox}>
              <summary class="label">{t("today.more_waiting", { n: waiting.length - JUST_SAVED_SHOWN })}</summary>
              <ul class="waiting-list">
                {waiting.slice(JUST_SAVED_SHOWN).map((i) => (
                  <WaitingRow key={i.id} item={i} selected={i.id === selected} />
                ))}
              </ul>
            </details>
          )}
        </section>
      )}
      {/* On a phone: the way to put saving into its Share menu, until it is closed or done. */}
      <InstallCard />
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
          {(empty === "all_done" || empty === "in_digest" || empty === "nothing" || empty === "none_left") && (
            <p class="sentence" data-testid="today-empty">
              {empty === "all_done" ? t("today.all_done") : empty === "in_digest" ? (
                <>
                  {t("today.in_digest")} <a href="/digest">{t("today.open_digest")}</a>
                </>
              ) : empty === "none_left" ? t("today.none_left") : t("today.nothing")}
            </p>
          )}
          {analyses.length > 0 && (
            <section aria-label={t("today.analyses")}>
              <h2 class="label">
                {/* One run of text, so the space before the dot cannot be lost (QA #72). */}
                {t("today.analyses") + count(analyses.length)}
              </h2>
              <div class="cards">
                {analyses.map((i) => (
                  <AnalysisCard key={i.id} item={i} act={act} selected={i.id === selected} />
                ))}
              </div>
            </section>
          )}
          {/* What could not be read: a part of its own below the analyses, the same cards. The number is the one a notification about them carries. */}
          {unreadable.length > 0 && (
            <section aria-label={t("today.unreadable")} data-part="unreadable">
              <h2 class="label" ref={unreadableHead}>
                {t("today.unreadable_n", { n: unreadable.length })}
              </h2>
              <div class="cards">
                {unreadable.map((i) => (
                  <AnalysisCard key={i.id} item={i} act={act} selected={i.id === selected} />
                ))}
              </div>
            </section>
          )}
          {handled.length > 0 && (
            <section data-part="handled">
              <details class="rest handled" ref={handledBox}>
                <summary class="label">{t("today.handled_n", { n: handled.length })}</summary>
                <ul>
                  {handled.map((i) => (
                    <li class="rest-line" key={i.id} data-handled={i.id} {...opens(`/item/${i.id}`, i.id === selected)}>
                      <span class="rest-title">
                        <a class="title-clip" href={`/item/${i.id}`} title={i.title}>{i.title}</a>
                      </span>
                      {/* The line has the title and no analysis: that the item could not be read is said here, in words. */}
                      {itemUnreadable(i) && <Unreadable />}
                      <span class="quiet small">{i.in_queue ? t("digest.in_queue") : t("action.you_marked", { what: i.signal === "not_interested" ? t("action.not_interested") : t("action.seen") })}</span>
                      <button class="link" type="button" onClick={() => act.restore(i.id, { signal: i.signal, in_queue: i.in_queue })} title={i.in_queue ? undefined : t("action.restore_hint", { what: i.signal === "not_interested" ? t("action.not_interested") : t("action.seen") })}>
                        {i.in_queue ? t("queue.remove") : t("action.restore")}
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            </section>
          )}
        </>
      )}
      {/* Phones have no rail: the way in to Account is here, below the lists (QA #28). */}
      <p class="today-foot">
        <AccountLink place="today" />
        <HelpLinks place="today" />
      </p>
      {/* The two ways to save stay at the foot of the screen, where a thumb is: a bar of its own, above the phone's. */}
      <Inbox />
    </div>
  );
}
