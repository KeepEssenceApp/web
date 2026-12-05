import { useEffect, useRef, useState } from "preact/hooks";
import { ApiError, api } from "../api";
import { DeepDive } from "../components/DeepDive";
import { MonthCard, QueueState, ReportBody, queueHref, queueMarks, queueTitle } from "../components/Panels";
import { opens } from "../components/Split";
import { PageHead } from "../components/Shell";
import { Loading, Sheet, State } from "../components/ui";
import { ago, shortDate, t } from "../i18n";
import { errText, say, sayError, useBusy, useLoad } from "../lib";
import { useQueue } from "../queue";
import { go } from "../router";
import { refresh, session } from "../session";
import { useStore } from "../store";
import type { QueueEntry } from "../types";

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
    <Sheet title={t("paste.title")} onClose={onClose} wide>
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
            <select value={assistant ?? ""} onChange={(ev) => setPicked(ev.currentTarget.value)}>
              {able.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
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

/**
 * `beside`: a wide screen, where the deep read opens in the panel instead of a dialog.
 * `sure`: the queue's last answer still stands (see `useQueue`). `landed`: the page was opened at this row.
 */
function QueueRow({ e, onChanged, beside, selected, sure, landed }: { e: QueueEntry; onChanged: () => void; beside: boolean; selected: boolean; sure: boolean; landed: boolean }) {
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
  const itemHref = `/item/${e.item_id}`;
  const openHere = () => (e.report ? setOpen("report") : go(itemHref));
  const onRow = (ev: MouseEvent) => {
    const target = ev.target as Element;
    if (ev.defaultPrevented || ev.button !== 0 || open !== null || target.closest("a, button, input, textarea, select, label") || String(getSelection() ?? "") !== "") return;
    openHere();
  };
  return (
    <li class="queue-row" {...queueMarks(e, sure)} data-landed={landed ? "true" : undefined} {...opens(beside ? queueHref(e) : null, selected)} onClick={beside ? undefined : onRow}>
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
          <QueueState e={e} sure={sure} />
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

/**
 * On a wide screen (`beside`) the opened note (`selected`) or the deep read of a queue entry
 * (`reading`) is in the panel, and so is the month card.
 * `at`: the page was opened at the row of this item in the queue (`queueRowHref`): the row is brought into view, its
 * title takes the focus and the row is marked. When the queue no longer has the item, one sentence says so.
 */
export function NotesPage({ beside = false, selected, reading, at }: { beside?: boolean; selected?: string; reading?: string | null; at?: string | null }) {
  const tick = useStore(refresh);
  const [find, setFind] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setQuery(find.trim()), 250);
    return () => clearTimeout(id);
  }, [find]);
  // Quick find looks through notes only. The queue and the month leave the list the moment
  // something is typed, not a quarter of a second later when the request goes out.
  const searching = find.trim() !== "";
  // The answer carries the words it was asked with, so an empty list is never explained with the
  // sentence of another question (QA #54).
  const notes = useLoad(() => api.notes(query || undefined).then((r) => ({ ...r, asked: query })), [query, tick]);
  const stale = notes.data ? notes.data.asked !== find.trim() : false;
  const queue = useQueue();
  const cal = useLoad(async () => (beside ? null : api.calendar()), [tick, beside]);
  // The row the page was opened at. Once for each address: reading the queue again does not move the page again.
  const rows = useRef<HTMLUListElement>(null);
  const arrived = useRef<string | null>(null);
  const entries = queue.data?.entries;
  useEffect(() => {
    if (!at || !entries || arrived.current === at) return;
    arrived.current = at;
    if (entries.some((e) => e.item_id === at)) {
      const row = [...(rows.current?.children ?? [])].find((el) => (el as HTMLElement).dataset.item === at) as HTMLElement | undefined;
      row?.querySelector<HTMLElement>("a.queue-title")?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "center" });
      return;
    }
    // Not among the rows. The item itself says whether it is in the queue: only when it is not (or is gone) is that said.
    // A queue longer than the list the core gives has rows this page cannot show, and of those nothing is said.
    api.item(at).then(
      (it) => void (it.in_queue || say(t("queue.row_gone"))),
      (err) => void (err instanceof ApiError && err.status === 404 && say(t("queue.row_gone"))),
    );
  }, [at, entries]);

  return (
    <div class="page notes">
      <PageHead title={t("nav.notes")} />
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

      {!searching && queue.data && queue.data.entries.length > 0 && (
        <section aria-label={t("notes.queue")}>
          <h2 class="label">{t("notes.queue")}</h2>
          <ul class="queue" ref={rows}>
            {queue.data.entries.map((e) => (
              <QueueRow key={e.item_id} e={e} onChanged={queue.reload} beside={beside} selected={e.item_id === reading} sure={queue.sure} landed={e.item_id === at} />
            ))}
          </ul>
        </section>
      )}

      <section aria-label={t("nav.notes")}>
        <h2 class="label">
          <State dot="gold">{t("notes.list")}</State>
        </h2>
        {!notes.data ? (
          <Loading error={notes.error} />
        ) : notes.data.notes.length === 0 && stale && !searching ? (
          // The search was just cleared and the full list is on its way: an empty search answer
          // says nothing about whether there are notes.
          <Loading error={null} />
        ) : notes.data.notes.length === 0 ? (
          <p class="sentence" data-testid="notes-empty">{searching ? t("notes.no_match") : t("notes.empty")}</p>
        ) : (
          <ul class="note-list">
            {notes.data.notes.map((n) => (
              <li key={n.id}>
                <a class="note-row" href={`/notes/${n.id}`} {...opens(`/notes/${n.id}`, n.id === selected)}>
                  <span class="stack tight">
                    <b class="title-clip" title={n.title}>{n.title}</b>
                    {n.excerpt && <span class="quiet small clamp">{n.excerpt}</span>}
                    <span class="quiet small">{shortDate(n.created_at, session.get().user?.timezone)}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      {!beside && !searching && cal.data && <MonthCard cal={cal.data} />}
    </div>
  );
}
