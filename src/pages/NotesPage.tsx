import { useEffect, useState, useRef } from "preact/hooks";
import { useEntering } from "../enter";
import { api } from "../api";
import { DeepDive } from "../components/DeepDive";
import { CardLabel, ListCard } from "../components/Cards";
import { QUEUE_DOT, ReportBody, queueHref, queueTitle } from "../components/Panels";
import { opens } from "../components/Split";
import { PageHead } from "../components/Shell";
import { Loading, Select, Sheet, State, Unreadable } from "../components/ui";
import { ago, dateTime, t } from "../i18n";
import { questionOf, secondOfNote } from "../note-line";
import { QUEUE_PATH, emptyNotesKey, groupNotes, nobodyReadAhead, noteTitleOf, plainExcerpt } from "../notes-list";
import { WIDE, errText, say, sayError, useBusy, useLoad, useMedia } from "../lib";
import { go } from "../router";
import { notesNewest } from "../desk";
import { refresh, session } from "../session";
import { useStore } from "../store";
import type { NoteSummary, QueueEntry } from "../types";
import { rowUnreadable } from "../unreadable";

function Report({ entry, onClose }: { entry: QueueEntry; onClose: () => void }) {
  return (
    <Sheet title={queueTitle(entry)} onClose={onClose} wide>
      <ReportBody report={entry.report!} />
    </Sheet>
  );
}

/** For when the assistant cannot save the note itself: the user pastes the result back. */
function PasteBack({ entry, onClose, onSaved }: { entry: QueueEntry; onClose: () => void; onSaved: (id: string) => void }) {
  const who = useLoad(async () => {
    const [a, s] = await Promise.all([api.assistants(), api.settings()]);
    return { able: a.assistants.filter((x) => x.steps.includes("deep_dive")), preferred: s.roles.deep_dive ?? null };
  }, []);
  const [title, setTitle] = useState(entry.title);
  const [body, setBody] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<string | null>(null);
  const able = who.data?.able ?? [];
  const assistant = picked ?? (able.some((a) => a.id === who.data?.preferred) ? who.data!.preferred! : able[0]?.id);

  async function submit(ev: Event) {
    ev.preventDefault();
    setBusy(true);
    setFail(null);
    try {
      const note = await api.pasteNote({ title: title.trim(), body: body.trim(), item_id: entry.item_id, assistant_id: assistant });
      onSaved(note.id);
    } catch (err) {
      setFail(errText(err));
      setBusy(false);
    }
  }
  return (
    <Sheet title={t("paste.title")} onClose={onClose} wide typing>
      <form class="stack" onSubmit={submit}>
        <label>
          <span class="label">{t("paste.note_title")}</span>
          <input type="text" value={title} maxLength={200} required onInput={(ev) => setTitle(ev.currentTarget.value)} />
        </label>
        <label>
          <span class="label">{t("paste.note_body")}</span>
          <textarea rows={10} value={body} required onInput={(ev) => setBody(ev.currentTarget.value)} />
        </label>
        {able.length > 0 && (
          <label>
            <span class="label">{t("paste.assistant")}</span>
            <Select value={assistant ?? ""} onChange={(ev) => setPicked(ev.currentTarget.value)}>
              {able.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </label>
        )}
        {fail && <p class="sentence bad" role="alert">{fail}</p>}
        <div class="row">
          <button class="btn" type="submit" disabled={busy || !title.trim() || !body.trim()} aria-busy={busy}>
            {t("paste.save")}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

/** `beside`: a wide screen, where the deep read opens in the panel instead of a dialog. */
function QueueRow({ e, onChanged, beside, selected }: { e: QueueEntry; onChanged: () => void; beside: boolean; selected: boolean }) {
  const [open, setOpen] = useState<null | "report" | "dive" | "paste">(null);
  const [busy, run] = useBusy();
  // Lists and the status bar elsewhere follow at once.
  const changed = () => {
    onChanged();
    refresh.set((n) => n + 1);
  };
  const remove = () =>
    run("remove", async () => {
      await api.dequeue(e.item_id);
      changed();
      say(t("queue.removed"), {
        label: t("action.restore"),
        run: () =>
          void api.enqueue(e.item_id).then(() => {
            changed();
            say(t("today.queued"));
          }, sayError),
      });
    });
  // The whole row opens something (QA #34): the deep read when there is one, otherwise the
  // item. Beside the list that is the panel; on a narrow screen the deep read is a dialog and
  // the item its own page. The title is the row's link, so the keyboard reaches it too.
  const title = queueTitle(e);
  // The item under the queue's address: its way back is the queue, on a phone as beside the list.
  const itemHref = `${QUEUE_PATH}?item=${encodeURIComponent(e.item_id)}`;
  const openHere = () => (e.report ? setOpen("report") : go(itemHref));
  const onRow = (ev: MouseEvent) => {
    const target = ev.target as Element;
    if (ev.defaultPrevented || ev.button !== 0 || open !== null || target.closest("a, button, input, textarea, select, label") || String(getSelection() ?? "") !== "") return;
    openHere();
  };
  return (
    <li class="queue-row" data-item={e.item_id} data-state={e.deep_read} {...opens(beside ? queueHref(e) : null, selected)} onClick={beside ? undefined : onRow}>
      <div class="stack tight">
        <a
          class="queue-title title-clip"
          href={beside ? queueHref(e) : itemHref}
          title={title}
          onClick={(ev) => {
            if (beside || !e.report || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
            ev.preventDefault();
            setOpen("report");
          }}
        >
          {title}
        </a>
        <p class="row wrap small">
          <State dot={QUEUE_DOT[e.deep_read]}>{t(`queue.${e.deep_read}`)}</State>
          {/* The core says the item could not be read; one older than the field says nothing, and the row is as before. */}
          {rowUnreadable(e) && <Unreadable />}
          {e.went_at && <span class="quiet">{t("queue.went", { when: ago(e.went_at) })}</span>}
        </p>
      </div>
      <div class="row wrap">
        {e.report && (
          <button class="btn quiet small" type="button" aria-pressed={beside ? selected : undefined} onClick={() => (beside ? go(queueHref(e)) : setOpen("report"))}>
            {t("queue.report")}
          </button>
        )}
        <button class="btn small" type="button" onClick={() => setOpen("dive")}>
          {t("queue.start")}
        </button>
        {e.went_at && (
          <button class="link" type="button" onClick={() => setOpen("paste")}>
            {t("queue.paste")}
          </button>
        )}
        {/* Leaving the queue is the user's at any time, not only after going to an assistant. */}
        <button class="link" type="button" disabled={busy !== null} aria-busy={busy !== null} onClick={remove}>
          {t("queue.remove")}
        </button>
      </div>
      {open === "report" && <Report entry={e} onClose={() => setOpen(null)} />}
      {open === "dive" && <DeepDive itemId={e.item_id} nowOnly onClose={() => setOpen(null)} onWent={onChanged} />}
      {open === "paste" && (
        <PasteBack
          entry={e}
          onClose={() => setOpen(null)}
          onSaved={(id) => {
            setOpen(null);
            refresh.set((n) => n + 1);
            say(t("paste.saved"));
            go(`/notes/${id}`);
          }}
        />
      )}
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
  const queue = useLoad(api.queue, [tick]);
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

      <section aria-label={t("nav.notes")} class="note-groups" ref={groupsBox}>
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
 * The deep-dive queue, on a page of its own (`/notes/queue`): its entries as they were on the notes' page. On a wide
 * screen (`beside`) the deep read of an entry, or its item (`reading`), is in the panel.
 */
export function QueuePage({ beside = false, reading }: { beside?: boolean; reading?: string | null }) {
  const tick = useStore(refresh);
  const queue = useLoad(api.queue, [tick]);
  const entries = queue.data?.entries ?? [];
  return (
    <div class="page notes queue-page" data-testid="queue-page">
      <a class="link back" href="/notes">{`‹ ${t("nav.notes")}`}</a>
      <PageHead title={t("notes.waiting")} />
      {!queue.data ? (
        <Loading error={queue.error} />
      ) : entries.length === 0 ? (
        <p class="sentence" data-testid="queue-empty">{t("rest.queue_empty")}</p>
      ) : (
        <section aria-label={t("notes.queue")}>
          {nobodyReadAhead(entries) && <p class="queue-lead" data-testid="queue-lead">{t("queue.lead")}</p>}
          <ul class="queue">
            {entries.map((e) => (
              <QueueRow key={e.item_id} e={e} onChanged={queue.reload} beside={beside} selected={e.item_id === reading} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
