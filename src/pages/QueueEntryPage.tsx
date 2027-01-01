import { assistantNameAmong } from "../assistant-name";
import { useEffect, useRef, useState } from "preact/hooks";
import { useQueue } from "../leaving-queue";
import { api } from "../api";
import { CardLabel } from "../components/Cards";
import { DeepDive } from "../components/DeepDive";
import { ReportBody, queueTitle } from "../components/Panels";
import { Loading, Select, Sheet } from "../components/ui";
import { ago, t } from "../i18n";
import { errText, say, sayError, useBusy, useFront, useLoad } from "../lib";
import { QUEUE_PATH } from "../notes-list";
import { entryLeft, focusQueue, queueItemHref, queueLabelKey, queueSaidKey, queueStateOf, queueToneOf, takeEntryLeft, takeEntryPress } from "../queue-card";
import { go } from "../router";
import { canManage, refresh } from "../session";
import { useStore } from "../store";
import { entryWord } from "../thread-turns";
import type { Assistant, NoteSummary, QueueEntry } from "../types";

/** The sentence of an entry that is not in the queue: it names that page (one is on the screen at a time). */
const GONE_ID = "queue-entry-gone";

/** For when the assistant cannot save the note itself: the user pastes the result back. */
function PasteBack({ entry, able, preferred, gone = false, onTyped, onClose, onSaved }: { entry: QueueEntry; able: readonly Assistant[]; preferred: string | null; gone?: boolean; onTyped?: (words: boolean) => void; onClose: () => void; onSaved: (id: string) => void }) {
  const [title, setTitle] = useState(entry.title);
  const [body, setBody] = useState("");
  // The title the sheet opened with. Words of the person's own stand in the sheet when something is written in the
  // box, or when the title is not that one any more: a title changed and changed back is one that was not touched
  // (user experience, web#770).
  const [opened] = useState(entry.title);
  const typed = (nextTitle: string, nextBody: string) => {
    onTyped?.(nextBody.trim() !== "" || nextTitle !== opened);
  };
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<string | null>(null);
  const assistant = picked ?? (able.some((a) => a.id === preferred) ? preferred! : able[0]?.id);

  async function submit(ev: Event) {
    ev.preventDefault();
    // The item left the queue while this was being written (web#707): there is no entry to save it to.
    if (gone) return;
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
          <input type="text" value={title} maxLength={200} required onInput={(ev) => (setTitle(ev.currentTarget.value), typed(ev.currentTarget.value, body))} />
        </label>
        <label>
          <span class="label">{t("paste.note_body")}</span>
          <textarea
            rows={10}
            value={body}
            required
            onInput={(ev) => {
              setBody(ev.currentTarget.value);
              typed(title, ev.currentTarget.value);
            }}
          />
        </label>
        {able.length > 0 && (
          <label>
            <span class="label">{t("paste.assistant")}</span>
            <Select value={assistant ?? ""} onChange={(ev) => setPicked(ev.currentTarget.value)}>
              {able.map((a) => (
                <option key={a.id} value={a.id}>
                  {assistantNameAmong(a, able)}
                </option>
              ))}
            </Select>
          </label>
        )}
        {/* The item left the queue meanwhile (web#707): said here, where a save that failed is said, and what was
            written stays in the box to be taken elsewhere. Nothing can be sent from here any more. */}
        {(gone || fail) && <p class="sentence bad" role="alert" data-testid="paste-said">{gone ? t("queue.report_gone") : fail}</p>}
        <div class="row">
          <button class="btn" type="submit" disabled={busy || gone || !title.trim() || !body.trim()} aria-busy={busy}>
            {t("paste.save")}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

/**
 * What a card of the deep-dive queue opens (web#286): the entry's own page. On a phone it is a page, with the queue
 * as the way back; on a wide screen (`panel`) it is the column beside the queue. Everything that is pressed about an
 * entry is here, since its card has nothing to press.
 *
 * From the top (user experience, web#286 c8102169417):
 * - Read: the deep read. Not read yet, or not read: one sentence that says how it stands.
 * - The first button goes on in the item's own conversation, where the core has one for it; where it has none, and
 *   for an item that could not be read, to the item itself. Never an empty page. Under the conversation, "Open this
 *   item" is the second one: the item is one press away in every state, and its way back is this entry.
 * - With no assistant set to read ahead, or none to go to: "Connect an assistant", for whoever may connect one.
 * - The second way: the opening line for another assistant, when there is one that can deep dive.
 * - Pasting a result back, once the user went somewhere.
 * - Last: leaving the queue.
 */
export function QueueEntryView({ itemId, panel = false }: { itemId: string; panel?: boolean }) {
  const tick = useStore(refresh);
  // An item that is not in the queue (web#661): what there is of it is asked in the same read that finds it out of the
  // queue, so the page that says so is drawn once, with its sentence and what leads on from it. Its notes, newest
  // first, and whether the item itself is still there. A page whose entry is in the queue asks nothing more.
  const queue = useQueue(
    tick,
    async (): Promise<{ entries: QueueEntry[]; notes?: NoteSummary[]; itemThere?: boolean }> => {
      const q = await api.queue();
      if (q.entries.some((e) => e.item_id === itemId)) return q;
      const [notes, itemThere] = await Promise.all([
        api.notesOfItem(itemId).then((r) => r.notes, () => [] as NoteSummary[]),
        api.item(itemId).then(() => true, () => false),
      ]);
      return { ...q, notes, itemThere };
    },
    itemId,
  );
  // When the core put the item into the queue, as this page saw it while the entry was there. A note that came out of
  // the item since then is the one the deep dive was for; an older one is not, and with no entry seen there is no
  // telling (cto, web#661 c8112588965): only the first is said to have been saved just now.
  const queuedAt = useRef<{ id: string; at: string } | null>(null);
  const seen = queue.data?.entries.find((e) => e.item_id === itemId);
  if (seen) queuedAt.current = { id: itemId, at: seen.added_at };
  // For the page that says the item is not in the queue: its newest note, whether that one came since the item was
  // put into the queue, and whether the item is there.
  const note = queue.data?.notes?.[0];
  const since = queuedAt.current?.id === itemId ? queuedAt.current.at : null;
  const savedNow = !!note && !!since && Date.parse(note.created_at) >= Date.parse(since);
  const itemThere = queue.data?.itemThere === true;
  // Whether the item has a conversation is the item's to say; who can read or dive, the assistants'. Neither holds
  // the page up: until they are read the first button leads to the item, and the second way is not offered.
  const item = useLoad(() => api.item(itemId).catch(() => null), [itemId]);
  const canChat = item.data?.can_chat === true;
  const thread = useLoad(async () => (canChat ? api.itemThread(itemId).catch(() => null) : null), [itemId, canChat]);
  const who = useLoad(async () => {
    const [a, s] = await Promise.all([api.assistants(), api.settings()]);
    return { able: a.assistants.filter((x) => x.steps.includes("deep_dive")), preferred: s.roles.deep_dive ?? null };
  }, []);
  const [open, setOpen] = useState<null | "elsewhere" | "paste">(null);
  // What the queue last said of this entry, and whether words stand in the box of the sheet for pasting back (web#707).
  const lastEntry = useRef<QueueEntry | null>(null);
  const written = useRef(false);
  const staying = useRef(false);
  const listed = queue.data?.entries.find((e) => e.item_id === itemId);
  if (listed) lastEntry.current = listed;
  const stays = !!queue.data && !listed && open === "paste" && lastEntry.current?.item_id === itemId && (staying.current || written.current);
  staying.current = stays;
  const [busy, run] = useBusy();

  // Beside the queue the entry is a region with the entry's title for a name (cto, web#286 c8104780700; it is not a
  // dialog: the queue beside it stays in use). Opened by a press on its card, it takes the keyboard; closed, the
  // keyboard is back on that card. Reached with the up and down keys or by its address, the keyboard stays where it is.
  const box = useRef<HTMLDivElement>(null);
  // The entry's page is on the screen: its entry is in the queue, or it stays for what is being written (web#707).
  const there = !!listed || stays;
  useEffect(() => {
    if (panel && there && takeEntryPress(itemId)) box.current?.focus({ preventScroll: true });
  }, [panel, there, itemId]);
  // Closed, the keyboard is back on the card it was opened from (by its item: the list was drawn again); with that
  // card not there any more (the entry left the queue, or was not in it), on the queue's title, not on `<body>`
  // (web#655). However it is closed (the button, Escape, leaving the queue): whatever had the keyboard in here went
  // with the page. Where something else has the keyboard by then (a card of the list), it keeps it.
  useEffect(() => {
    if (!panel) return;
    return () =>
      void requestAnimationFrame(() => {
        const gone = takeEntryLeft(itemId);
        const at = document.activeElement;
        if (location.pathname + location.search !== QUEUE_PATH || (at && at !== document.body)) return;
        focusQueue(itemId, gone);
      });
  }, [panel, itemId]);
  const shut = () => go(QUEUE_PATH);
  // Taken out of the queue somewhere else while this page was behind something: at each coming back the queue is
  // asked for once, quietly (web#655), and the page follows what it says. The list beside it asks for itself.
  // What had the keyboard may go with the entry: a button of this page, or the sheet with the opening line (the
  // usual way an entry leaves: the line was copied here, the other assistant saved its note, and the person comes
  // back). The keyboard then goes to the page that says the entry is not in the queue any more, not to `<body>`
  // (web#660). A keyboard that was not in here is left where it is.
  // Whichever read finds the entry gone (web#706): the one of a coming back, the page's own after the line was copied,
  // the one a notification asks for. So it is noted here, as the page is drawn without the entry for the first time:
  // what had the keyboard is still on the page at this moment, and is gone when the drawing is done.
  const held = useRef(false);
  const was = useRef(there);
  if (was.current && !there && queue.data) {
    const at = document.activeElement;
    held.current = !!at && at !== box.current && box.current?.contains(at) === true;
  }
  was.current = there;
  useFront(!!queue.data, () => queue.poll());
  useEffect(() => {
    if (there || !held.current) return;
    held.current = false;
    const at = document.activeElement;
    if (!at || at === document.body) box.current?.focus({ preventScroll: true });
  }, [there]);
  const back = panel ? (
    <button class="btn quiet small item-shut" type="button" data-testid="panel-close" onClick={shut}>
      {t("common.close")}
    </button>
  ) : (
    <a class="link back" href={QUEUE_PATH} data-testid="entry-back">{`‹ ${t("notes.waiting")}`}</a>
  );
  if (!queue.data)
    return (
      <div class="page reading queue-entry">
        {!panel && back}
        <Loading error={queue.error} />
      </div>
    );
  // The entry left the queue while something was being written to paste back (web#707): the page and the sheet
  // stay as they are, with what was written, and the sheet says that the item is not in the queue. Once the person
  // has closed the sheet, the page says so in its place. With nothing written, the page says so at once, as before.
  const entry = listed ?? (stays ? lastEntry.current! : undefined);
  if (!entry)
    return (
      // Beside the queue it is a region as an entry's page is (web#655). There is no entry to name it by: its one
      // sentence is its name.
      // It can be given the keyboard on a phone too (web#660), where it is the whole page and has no role.
      <div class="page reading queue-entry" ref={box} role={panel ? "region" : undefined} aria-labelledby={panel ? GONE_ID : undefined} tabIndex={-1} data-testid="queue-entry" data-state="gone">
        {/* Beside the queue "Close" is where the column's other pages have it (web#692, web#768): on the first line, at
            the right end of what is read. On a phone the way back to the queue is at the left, as it was. */}
        <div class={panel ? "item-head-shut" : "row"}>{back}</div>
        {savedNow ? <p class="sentence" id={GONE_ID}>{t("queue.note_saved")}</p> : <p class="sentence" id={GONE_ID}>{t("queue.report_gone")}</p>}
        {/* What leads on from here: the newest note that came out of the item, and the item itself while it is there. */}
        {(note || itemThere) && (
          <div class="entry-acts">
            {note && (
              <a class="btn" href={`/notes/${encodeURIComponent(note.id)}`} data-testid="gone-note">
                {t("ask.see_note")}
              </a>
            )}
            {itemThere && (
              <a class={note ? "btn quiet" : "btn"} href={queueItemHref(itemId)} data-testid="gone-item">
                {t("queue.open_item")}
              </a>
            )}
          </div>
        )}
      </div>
    );

  const state = queueStateOf(entry);
  const able = who.data?.able ?? [];
  const title = queueTitle(entry);
  // The item itself, with this entry as its way back (cto, web#286 c8105686554).
  const itemHref = queueItemHref(itemId);
  // An item that could not be read has nothing to talk about or to hand to another assistant: its page leads to the
  // item itself, and has neither the second way nor the pasting back (user experience, web#286 c8102169417).
  const failed = state === "failed";
  const chats = canChat && !failed;
  // Whether the item can be talked about is known once it was read (or could not be).
  const known = item.data !== undefined || !!item.error;
  // Lists and the status bar elsewhere follow at once.
  const changed = () => {
    queue.reload();
    refresh.set((n) => n + 1);
  };
  const remove = () =>
    run("remove", async () => {
      await api.dequeue(itemId);
      entryLeft(itemId);
      go(QUEUE_PATH, true);
      refresh.set((n) => n + 1);
      say(t("queue.removed"), {
        label: t("saved.undo"),
        run: () =>
          void api.enqueue(itemId).then(() => {
            refresh.set((n) => n + 1);
            say(t("today.queued"));
          }, sayError),
      });
    });
  return (
    <div class="page reading queue-entry" ref={box} role={panel ? "region" : undefined} aria-label={panel ? title : undefined} tabIndex={panel ? -1 : undefined} data-testid="queue-entry" data-read={itemId} data-state={state}>
      {!panel && back}
      {/* Beside the queue "Close" has the line over the title to itself, at its right end, as on the item's page
          (web#692): the title is as wide as the page whatever its length. */}
      <div class={panel ? "sheet-head item-head-shut" : "sheet-head"}>
        <h1 class="item-title">{title}</h1>
        {panel && back}
      </div>
      <p class="entry-state">
        <CardLabel tone={queueToneOf(state)}>{t(queueLabelKey(state))}</CardLabel>
        {entry.went_at && <span class="quiet small">{t("queue.went", { when: ago(entry.went_at) })}</span>}
      </p>
      {state === "ready" ? (
        <ReportBody report={entry.report!} />
      ) : failed || known ? (
        <p class="sentence" data-testid="entry-said">{t(queueSaidKey(state, chats))}</p>
      ) : (
        // Which sentence it is depends on whether the item can be talked about: it is not said until that is known.
        <Loading error={null} />
      )}
      <div class="entry-acts">
        {!known && !failed ? null : chats ? (
          <>
            <a class="btn" href={`/item/${encodeURIComponent(itemId)}/chat`} data-testid="entry-chat">
              {t(entryWord(thread.data))}
            </a>
            {/* The item itself is one press away in every state: under the conversation it is the quieter one. */}
            <a class="btn quiet" href={itemHref} data-testid="entry-item">
              {t("queue.open_item")}
            </a>
          </>
        ) : (
          <a class="btn" href={itemHref} data-testid="entry-item">
            {t("queue.open_item")}
          </a>
        )}
        {/* Nobody reads ahead, or nobody to go to: the second thing is to connect an assistant. */}
        {who.data && (state === "none" || able.length === 0) && canManage() && (
          <a class="btn quiet" href="/assistants/connect" data-testid="entry-connect">
            {t("assistant.connect")}
          </a>
        )}
        {able.length > 0 && !failed && (
          <button class="btn quiet" type="button" data-testid="entry-elsewhere" onClick={() => setOpen("elsewhere")}>
            {t("dive.elsewhere")}
          </button>
        )}
      </div>
      <p class="entry-more">
        {entry.went_at && !failed && (
          <button class="link" type="button" data-testid="entry-paste" onClick={() => setOpen("paste")}>
            {t("queue.paste")}
          </button>
        )}
        {/* Leaving the queue is the user's at any time, not only after going to an assistant. */}
        <button class="link" type="button" data-testid="entry-remove" disabled={busy !== null} aria-busy={busy !== null} onClick={remove}>
          {t("queue.remove")}
        </button>
      </p>
      {open === "elsewhere" && <DeepDive itemId={itemId} able={able} preferred={who.data?.preferred} onClose={() => setOpen(null)} onWent={changed} />}
      {open === "paste" && (
        <PasteBack
          entry={entry}
          able={able}
          preferred={who.data?.preferred ?? null}
          gone={!listed}
          onTyped={(words) => (written.current = words)}
          onClose={() => {
            // Closed by the person after the entry left: the page that says so comes up, and takes the keyboard the
            // sheet had, as it does when an entry leaves under a button that had it (web#660).
            written.current = false;
            setOpen(null);
          }}
          onSaved={(id) => {
            setOpen(null);
            refresh.set((n) => n + 1);
            say(t("paste.saved"));
            go(`/notes/${id}`);
          }}
        />
      )}
    </div>
  );
}
