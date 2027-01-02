import { useCallback, useEffect, useLayoutEffect, useMemo, useState, useRef } from "preact/hooks";
import { useQueue } from "../leaving-queue";
import { useEntering } from "../enter";
import { api } from "../api";
import { CardLabel, ListCard } from "../components/Cards";
import { PageHead } from "../components/Shell";
import { Loading, Unreadable } from "../components/ui";
import { dateTime, lang, t } from "../i18n";
import { questionOf, secondOfNote } from "../note-line";
import { QUEUE_PATH, emptyNotesKey, groupNotes, keepListPlace, nobodyReadAhead, noteTitleOf, plainExcerpt } from "../notes-list";
import { queueIdleDays } from "../item-life";
import { QUEUE_READS_AT_ONCE, limited } from "../item-reads";
import { WIDE, useFront, useLoad, useMedia } from "../lib";
import { focusQueue, onEntryPress, queueAddedOf, queueCardOf, queueEntryHref, queueLabelKey, queueStateOf, queueToneOf } from "../queue-card";
import { notesNewest } from "../desk";
import { meta, refresh, session } from "../session";
import { useStore } from "../store";
import type { ItemDetail, NoteSummary, QueueEntry } from "../types";
import { rowUnreadable } from "../unreadable";

/** The file of an image item, small, on its card: a frame until it is there, and the frame alone when it cannot be had. */
function CardPicture({ id }: { id: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    api.asset(id).then((a) => alive && setSrc(a.download_url), () => {});
    return () => void (alive = false);
  }, [id]);
  return <span class="tcard-pic" data-testid="card-picture">{src && <img src={src} alt="" onError={() => setSrc(null)} />}</span>;
}

/**
 * One entry of the deep-dive queue: the list card (web#286). Nothing on it is pressed; the whole card opens the
 * entry's own page (`QueueEntryView`), where everything about it is done. Its label says how far the deep read got.
 * `item`: the item itself, read apart from the queue, for what the entry does not carry (the summary, a picture);
 * absent, the card has the title and the label, and is as high as any other.
 */
function QueueCard({ e, item, selected, onSeen }: { e: QueueEntry; item: ItemDetail | null | undefined; selected: boolean; onSeen: (itemId: string) => void }) {
  // `item`: undefined while it is being read, null when it could not be read.
  // The item is asked for when the card is on the screen, not before (cto, web#286 c8104780700): a long queue reads
  // the rows that are looked at. Once is enough: the card is not watched after that.
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const watch = new IntersectionObserver((seen) => {
      if (!seen.some((s) => s.isIntersecting)) return;
      watch.disconnect();
      onSeen(e.item_id);
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [e.item_id, onSeen]);
  const rules = useStore(meta)?.shared_rules;
  const state = queueStateOf(e);
  const { title, about, picture } = queueCardOf(e, item, t("queue.untitled"), rules?.content_unavailable);
  const added = queueAddedOf(e.added_at, Date.now(), session.get().user?.timezone, lang() === "zh" ? "zh-CN" : "en-GB");
  return (
    <li class="queue-item" ref={row} data-item={e.item_id} data-state={state}>
      <ListCard
        href={queueEntryHref(e.item_id)}
        title={title}
        // Until the item is read the second block holds its place with two faint bars: the words do not jump in
        // over an empty card, and the card is as high before as after.
        about={item === undefined ? <span class="tcard-wait" aria-hidden="true" /> : about}
        aboutIs={item === undefined ? "wait" : about ? "summary" : "none"}
        selected={selected}
        picture={picture && <CardPicture id={picture} />}
        meta={
          <>
            <span class="tcard-when">{t(added.key, "vars" in added ? added.vars : undefined)}</span>
            {/* A deep read there is, of an item that could not be read: the card says so, as its row did. */}
            {rowUnreadable(e) && state !== "failed" && <span class="tcard-sep" aria-hidden="true">·</span>}
            {rowUnreadable(e) && state !== "failed" && <Unreadable />}
          </>
        }
        label={<CardLabel tone={queueToneOf(state)}>{t(queueLabelKey(state))}</CardLabel>}
      />
    </li>
  );
}

/** One note of the list: the list card (web#281). Its title without the words put before a deep-dive note's, its excerpt as plain words. */
function NoteCard({ n, selected }: { n: NoteSummary; selected: boolean }) {
  const title = noteTitleOf(n.title);
  // The second block: the question the note was kept from, in the place of the excerpt, when the core names one.
  const question = questionOf(n);
  return (
    <li class="note-item" data-note={n.id}>
      <ListCard
        href={`/notes/${n.id}`}
        title={title}
        about={question || plainExcerpt(secondOfNote(n))}
        aboutIs={question ? "question" : "excerpt"}
        selected={selected}
        meta={<span class="tcard-when">{dateTime(n.created_at, session.get().user?.timezone)}</span>}
        label={<CardLabel>{t("action.deep_dive")}</CardLabel>}
      />
    </li>
  );
}

/**
 * The notes' first screen (web#281, part 2). From the top: the box that finds, one line that leads to the deep-dive
 * queue when anything waits there, and the notes as cards, those of this week and the earlier ones. With no note there
 * is one sentence and no box; when the notes could not be read there is the red "!" with one sentence, a way to try
 * again, and no box. On a wide screen the opened note (`selected`) is in the panel beside the list.
 */
export function NotesPage({ selected }: { selected?: string }) {
  const tick = useStore(refresh);
  const wideNow = useMedia(WIDE);
  const [find, setFind] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setQuery(find.trim()), 250);
    return () => clearTimeout(id);
  }, [find]);
  // Quick find looks through notes only. The line to the queue leaves the page the moment something is typed, not a
  // quarter of a second later when the request goes out.
  const searching = find.trim() !== "";
  // The answer carries the words it was asked with, so an empty list is never explained with the
  // sentence of another question (QA #54).
  const notes = useLoad(() => api.notes(query || undefined).then((r) => ({ ...r, asked: query })), [query, tick]);
  const stale = notes.data ? notes.data.asked !== find.trim() : false;
  const queue = useQueue(tick);
  const queued = queue.data?.entries.length ?? 0;
  const list = notes.data?.notes ?? [];
  // Read, and not one note: nothing to look through. A search that found nothing still has its box.
  const none = !!notes.data && list.length === 0 && !searching && !stale;
  const failed = !notes.data && !!notes.error;
  const groups = groupNotes(list, Date.now(), session.get().user?.timezone);
  // The column beside the list (a wide screen, web#285) opens the newest note by itself: it is told which one that
  // is, from the whole list and not from what a search has found.
  const newest = (groups.week[0] ?? groups.earlier[0])?.id ?? null;
  // The first time the page is entered its notes come in from the top down, one after another.
  const groupsBox = useRef<HTMLElement>(null);
  useEntering(groupsBox, list.length > 0, ".note-list > *");
  const whole = !!notes.data && !searching && !stale;
  useEffect(() => {
    if (whole) notesNewest.set(newest);
  }, [whole, newest]);
  useEffect(() => () => notesNewest.set(undefined), []);
  // A phone's list, come back to from a note that was just deleted (ticket 295): it stands where it stood when that
  // note was opened from it. Once, when the list is drawn with what stands above it (the line to the queue comes with
  // the queue's answer, and is as high as a row); the address keeps nothing of it afterwards.
  const drawn = !!notes.data && (!!queue.data || !!queue.error);
  useLayoutEffect(() => {
    const state = history.state as { notesY?: unknown } | null;
    if (!drawn || typeof state?.notesY !== "number") return;
    if (!wideNow) window.scrollTo(0, state.notesY);
    history.replaceState(null, "");
  }, [drawn]);

  return (
    <div class="page notes">
      <PageHead title={t("nav.notes")}>
        {list.length > 0 && !searching && !stale && <span class="page-count" data-testid="notes-count">{t("notes.count", { n: list.length })}</span>}
      </PageHead>
      {!none && !failed && (
        <input
          class="find"
          type="text"
          inputMode="text"
          value={find}
          placeholder={t("notes.find_placeholder")}
          aria-label={t("notes.find")}
          onInput={(ev) => setFind(ev.currentTarget.value)}
          // Whatever emptied or filled the box without an input event (a clear button, a tool that
          // sets the value) is still read: the list follows what the box holds (QA #55).
          onChange={(ev) => setFind(ev.currentTarget.value)}
          onKeyUp={(ev) => setFind(ev.currentTarget.value)}
          onBlur={(ev) => setFind(ev.currentTarget.value)}
        />
      )}

      {/* The deep-dive queue is a page of its own: one line leads there, and says how many wait. */}
      {!searching && queued > 0 && (
        <a class="go-row" href={QUEUE_PATH} data-testid="notes-queue-row">
          <span>{t("notes.waiting")}</span>
          <span class="go-row-n">{t("notes.waiting_n", { n: queued })}</span>
        </a>
      )}

      <section
        aria-label={t("nav.notes")}
        class="note-groups"
        ref={groupsBox}
        // Where the list stands as a note is opened from it, before the page goes to the note (ticket 295).
        onClickCapture={(ev) => {
          const opened = (ev.target as Element | null)?.closest?.<HTMLElement>("li.note-item[data-note]")?.dataset.note;
          if (opened) keepListPlace(opened, window.scrollY);
        }}
      >
        {failed ? (
          <div class="load-failed" role="alert" data-testid="notes-failed">
            <p class="load-failed-said">{t("notes.failed")}</p>
            <button class="btn quiet" type="button" onClick={notes.reload}>
              {t("notes.retry")}
            </button>
          </div>
        ) : !notes.data ? (
          <Loading error={null} />
        ) : list.length === 0 && stale && !searching ? (
          // The search was just cleared and the full list is on its way: an empty search answer
          // says nothing about whether there are notes.
          <Loading error={null} />
        ) : list.length === 0 ? (
          <p class="sentence" data-testid="notes-empty">{searching ? t("notes.no_match") : t(emptyNotesKey(queued, wideNow))}</p>
        ) : (
          ([["this_week", groups.week], ["earlier", groups.earlier]] as const).map(
            ([name, group]) =>
              group.length > 0 && (
                <div class="note-group" key={name} data-group={name}>
                  <h2 class="label">{t(`notes.${name}`)}</h2>
                  <ul class="note-list">
                    {group.map((n) => (
                      <NoteCard key={n.id} n={n} selected={n.id === selected} />
                    ))}
                  </ul>
                </div>
              ),
          )
        )}
      </section>
    </div>
  );
}

/**
 * The deep-dive queue, on a page of its own (`/notes/queue`): its entries as cards (web#286), the same card Today and
 * the notes have. On a wide screen (`beside`) the entry that is open (`reading`) is in the column beside the list.
 */
export function QueuePage({ beside = false, reading }: { beside?: boolean; reading?: string | null }) {
  const tick = useStore(refresh);
  const about = useStore(meta);
  const queue = useQueue(tick);
  const entries = queue.data?.entries ?? [];
  // An entry taken out somewhere else while this page was behind something stood here as a card until the page was
  // loaded again: at each coming back the queue is asked for once, quietly (web#655).
  // The card that had the keyboard may be the one that is gone: the keyboard goes to the queue's title then, as it
  // does when an entry's page is closed with its card gone, and not to `<body>` (web#660).
  // Whichever read finds it gone (web#706): noted as the list is drawn without it, while the card is still on the page.
  const lost = useRef<string | null>(null);
  {
    const id = document.activeElement?.closest<HTMLElement>('[data-testid="queue-page"] li.queue-item[data-item]')?.dataset.item;
    if (id && queue.data && !entries.some((e) => e.item_id === id)) lost.current = id;
  }
  useFront(!!queue.data, () => queue.poll());
  useEffect(() => {
    const id = lost.current;
    lost.current = null;
    const at = document.activeElement;
    if (id && (!at || at === document.body)) focusQueue(id, true);
  }, [queue.data]);
  // What a card says besides the title is the item's own: each is read once, when its card is on the screen, at most
  // four at a time (cto, web#286 c8104780700), and a card does not wait for it. An item that was not asked for yet,
  // or not answered, is "not read yet" (the card holds its place); one that could not be read is null.
  const read = useMemo(() => limited(QUEUE_READS_AT_ONCE, (id: string) => api.item(id)), []);
  const asked = useRef(new Set<string>());
  const [items, setItems] = useState<ReadonlyMap<string, ItemDetail | null>>(new Map());
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);
  const see = useCallback(
    (id: string) => {
      if (asked.current.has(id)) return;
      asked.current.add(id);
      read(id)
        .catch(() => null)
        .then((got) => alive.current && setItems((was) => new Map(was).set(id, got)));
    },
    [read],
  );
  return (
    <div class="page notes queue-page" data-testid="queue-page" data-beside={beside ? "" : undefined}>
      <a class="link back" href="/notes">{`‹ ${t("nav.notes")}`}</a>
      <PageHead title={t("notes.waiting")} />
      {!queue.data ? (
        <Loading error={queue.error} />
      ) : entries.length === 0 ? (
        <p class="sentence" data-testid="queue-empty">{t("rest.queue_empty")}</p>
      ) : (
        <section aria-label={t("notes.queue")}>
          {nobodyReadAhead(entries) && <p class="queue-lead" data-testid="queue-lead">{t("queue.lead")}</p>}
          <ul class="queue note-list" onClick={onEntryPress}>
            {entries.map((e) => (
              <QueueCard key={e.item_id} e={e} item={items.get(e.item_id)} selected={e.item_id === reading} onSeen={see} />
            ))}
          </ul>
          {/* For the whole queue, and good to know only: small, after the last card (user experience, web#286 c8102424229). */}
          <p class="queue-idle" data-testid="queue-idle">{t("queue.idle", { days: queueIdleDays(about) })}</p>
        </section>
      )}
    </div>
  );
}
