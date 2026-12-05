import { useEffect, useRef } from "preact/hooks";
import { api } from "../api";
import { AnalysisCard, WaitingRow, itemActions } from "../components/Cards";
import { calendarHref } from "../calendar-link";
import { CalendarDots } from "../components/CalendarDots";
import { FirstRun, useFirstRun } from "../components/FirstRun";
import { Inbox } from "../components/Inbox";
import { InstallCard } from "../components/InstallEntry";
import { AccountLink, HelpLinks, PageHead } from "../components/Shell";
import { opens } from "../components/Split";
import { Loading } from "../components/ui";
import { inToday } from "../destination";
import { t } from "../i18n";
import { say, useLoad, useWatch } from "../lib";
import { useDestinations, useShown } from "../shown";
import { emptyToday, type CalendarState, type LoadState } from "../today-empty";
import { refresh } from "../session";
import type { Item } from "../types";
import { useStore } from "../store";

const newest = (a: { created_at: string }, b: { created_at: string }) => (a.created_at < b.created_at ? 1 : -1);

/** `selected` is the item open in the panel beside the list (wide screens). */
export function Today({ selected }: { selected?: string }) {
  const tick = useStore(refresh);
  const items = useLoad(api.today, [tick]);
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
  // Handled ones (not interested, seen, queued) leave Today; they wait in the daily digest's rest.
  const analyses = all
    .filter((i) => i.analysis && !i.signal && !i.in_queue)
    .sort((a, b) => newest({ created_at: a.analysis!.created_at ?? a.created_at }, { created_at: b.analysis!.created_at ?? b.created_at }));
  const waiting = all.filter((i) => !i.analysis).sort(newest);
  // What was handled is still here, one line each, until the daily digest takes it into its rest.
  const handled = all.filter((i) => i.analysis && (i.signal || i.in_queue));
  // An item of this list that is marked, here or in the panel beside it, is found in that group from then on: the list says
  // so to whoever marks it, and when the group's name is pressed in the sentence about the mark, the group opens here and
  // the item's row is brought into view (internal-qa#145). On a wide screen too this is the one place the group is listed
  // (internal-qa#146): the column beside Today only counts it.
  useDestinations((id) => inToday(items.data, id));
  const handledBox = useRef<HTMLDetailsElement>(null);
  useShown("handled", (id) => handled.some((i) => i.id === id), handledBox, (id) => `[data-handled="${CSS.escape(id)}"]`);
  // Once today's daily digest is written, what was saved today is in it and no longer listed
  // here. Say so instead of "nothing saved" (QA #44), and say nothing about it until the calendar has answered.
  const inDigest = calendar === "ready" && !!cal.data?.days.find((d) => d.day === cal.data!.today)?.has_digest;
  // An account that has never saved anything: the core says so (`ever_saved` of the status, read in this very load), and
  // nothing else can. Not the calendar's `previous_month`, which goes by the month the account was made in; not this month's
  // or today's count, which a new month empties; not the list, which a deletion empties (internal-qa#105 F06). A core that
  // does not say is not taken to have said "never".
  const fresh = !!items.data && all.length === 0 && saved === "ready" && savedLoad.data!.status.ever_saved === false;
  const empty = emptyToday({ analyses: analyses.length, waiting: waiting.length, all: all.length, calendar, inDigest, fresh, saved, savedToday });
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
  // An account that has never saved anything is led to its first save by a layer of its own, not by the list
  // (internal-qa#105 F06). What ends the first run is that the core has the first item, wherever it was saved, so while
  // the layer has not been closed the page asks the core again quietly: its word (`ever_saved`), not the list. The list
  // cannot say it: an item saved on another device and deleted there leaves the list as empty as before, and the layer
  // would go on asking for a first save that was made. Once the core says the account has saved, everything is read
  // anew, and the sentence is said only when the item is there to be seen. A save made on this page says its own
  // sentence and reloads the page itself: by then the page is no longer in its first run, and this stays out of it.
  const run = useFirstRun(empty === "start");
  const inFirstRun = useRef(false);
  inFirstRun.current = empty === "start";
  const here = useRef(true);
  useEffect(() => () => void (here.current = false), []);
  const firstOver = useRef(false);
  const askFirst = async () => {
    try {
      if (firstOver.current || !(await api.status()).ever_saved) return;
      if (firstOver.current || !here.current || !inFirstRun.current) return;
      firstOver.current = true;
      const listed = await api.today().then((list) => list.length > 0, () => false);
      if (!here.current) return;
      if (listed && inFirstRun.current) say(t("first.arrived"));
      refresh.set((n) => n + 1);
    } catch {
      /* a quiet ask: one that fails says nothing, and the next one asks again */
    }
  };
  useWatch(run.view.view !== "none", () => void askFirst());
  // The install card and the first-run layer are not on the page together (UX final of 2026-12-05): while the layer is
  // up the card is not drawn, and it is back once the layer is closed or has made way. Nothing is kept about that: the
  // card's own "not now" is not pressed by closing the layer. Whether the layer comes is known only once the list, and
  // for an empty list the calendar and the status, have answered, so the card waits for that first answer: it is not
  // drawn first and then taken away. From then on only the layer itself holds it back.
  const layerKnown = useRef(false);
  layerKnown.current ||= !!items.error || (!!items.data && empty !== "pending");
  const cardShows = layerKnown.current && !run.up;

  return (
    <div class="page today">
      <PageHead title={t("nav.today")} page="today">
        {cal.data && (
          <a class="today-cal" href={calendarHref("today")} aria-label={t("calendar.open")}>
            <CalendarDots cal={cal.data} size="faint" />
          </a>
        )}
      </PageHead>
      {/* On a phone: the way to put saving into its Share menu, until it is closed or done. */}
      {cardShows && <InstallCard />}
      {!items.data ? (
        <Loading error={items.error} />
      ) : (
        <>
          {/* An account that has never saved anything: the list says so in one sentence and stays clear. How to save
              the first item is the first-run layer's to say, and Getting started holds the whole guide. */}
          {empty === "start" && (
            <p class="sentence" data-testid="today-empty">
              {t("today.never")}
            </p>
          )}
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
          {waiting.length > 0 && (
            <section aria-label={t("today.waiting")}>
              <h2 class="label">
                {/* One run of text, so the space before the dot cannot be lost (QA #72). */}
                {t("today.waiting") + count(waiting.length)}
              </h2>
              <ul class="waiting-list">
                {waiting.map((i) => (
                  <WaitingRow key={i.id} item={i} selected={i.id === selected} />
                ))}
              </ul>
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
      {/* The first-run layer lies over the page; the two controls below stay where they always are, and it presses them. */}
      <FirstRun run={run} />
      {/* The two ways to save stay at the foot of the screen, where a thumb is: a bar of its own, above the phone's. */}
      <Inbox />
    </div>
  );
}
