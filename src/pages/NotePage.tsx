import { useEffect, useRef, useState } from "preact/hooks";
import { assistantNameAmong } from "../assistant-name";
import { ApiError, DELETE_WITHIN_MS, api } from "../api";
import { notesNewest } from "../desk";
import { SavedFile } from "../components/SavedFile";
import { usePanelFoot } from "../components/Split";
import { Icon, Loading, Said, Sheet, State } from "../components/ui";
import { Markdown } from "../markdown";
import { dayName, shortDate, t } from "../i18n";
import { copyTextQuiet, downloadText, say, sayError, sayErrorOf, useLoad } from "../lib";
import { listPlaceOf } from "../notes-list";
import { go } from "../router";
import { canManage, refresh, session } from "../session";
import type { Note } from "../types";

/** The note as a Markdown file: used when the core does not hand one back itself. */
function asMarkdown(n: Note): string {
  const parts = [`# ${n.title}`, "", n.body.trim()];
  if (n.sources?.length) {
    parts.push("", `## ${t("notes.sources")}`, "");
    for (const s of n.sources) parts.push(s.url ? `- [${s.title ?? s.url}](${s.url})` : `- ${s.title ?? ""}`);
  }
  return parts.join("\n") + "\n";
}
const fileName = (title: string) => `${title.replace(/[\\/:*?"<>|\n\r]+/g, " ").trim().slice(0, 80) || "note"}.md`;

/**
 * The question before a note is deleted (ticket 295; user experience, c8303533293): it cannot be taken back, so the
 * keyboard starts on "Cancel", and Escape, a press outside and the card's own ways to close are all "Cancel". While
 * the core is asked (`busy`) neither button does anything and nothing closes the card: the note would be deleted all
 * the same. `ofItem`: the note came out of an item, which the second sentence is about.
 */
function DeleteNote({ ofItem, busy, onCancel, onDelete }: { ofItem: boolean; busy: boolean; onCancel: () => void; onDelete: () => void }) {
  const cancel = useRef<HTMLButtonElement>(null);
  // The card listens for Escape with what it was first given: what is so now is read when it asks.
  const now = useRef({ busy, onCancel });
  now.current = { busy, onCancel };
  const shut = () => void (now.current.busy || now.current.onCancel());
  return (
    <Sheet title={t("notes.delete.title")} onClose={shut} testid="note-delete" first={cancel}>
      <p class="key-sheet-words" data-testid="note-delete-body">
        {t(ofItem ? "notes.delete.body_item" : "notes.delete.body")}
      </p>
      <div class="key-acts ends asks">
        {/* Not to be pressed while the core is asked, and they say so and look it, but they keep the keyboard
            (`aria-disabled`, not `disabled`), as the two of an item's question do (tickets 807 and 814). */}
        <button ref={cancel} class="btn quiet" type="button" data-testid="note-delete-cancel" aria-disabled={busy || undefined} onClick={shut}>
          {t("common.cancel")}
        </button>
        <button class="btn danger" type="button" data-testid="note-delete-do" aria-disabled={busy || undefined} aria-busy={busy} onClick={() => void (busy || onDelete())}>
          {t("item.delete")}
        </button>
      </div>
    </Sheet>
  );
}

export function NotePage({ id, panel = false }: { id: string; panel?: boolean }) {
  const note = useLoad(() => api.note(id), [id]);
  const assets = useLoad(async () => Promise.all((note.data?.asset_ids ?? []).map(async (a) => ({ id: a, ...(await api.asset(a)) }))), [note.data?.id]);
  // The item the note came out of, to lead back to it (project#8 c7571761863): a note keeps the item's id after the item is
  // gone, so the item is asked for, and only one that is there is a link. Until it has answered, and when it is gone or
  // cannot be read, the line is the plain words it always was.
  const from = note.data?.origin?.item_id ?? null;
  const item = useLoad(async () => (from ? api.item(from).then(() => from, () => null) : null), [from]);
  // Beside the list (a wide screen, web#285) the note has a foot that stays at the bottom of the column: the sentence
  // about what just happened, and "Share" and "Download". The column always has a note open, so nothing closes it.
  usePanelFoot(panel);
  // Deleting it (ticket 295): asked first, and only a device that may (the manage tier), as for an item.
  const manage = canManage();
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const here = useRef(true);
  useEffect(() => () => void (here.current = false), []);
  const n = note.data;
  if (!n)
    return (
      <div class={`page reading${panel ? " beside" : ""}`}>
        {!panel && <Back />}
        {panel && (
          <div class="panel-foot">
            <Said at="panel" />
          </div>
        )}
        {note.status === 404 ? <p class="sentence">{t("notes.not_found")}</p> : <Loading error={note.error} />}
      </div>
    );

  const markdown = async () => (await api.noteMarkdown(id).catch(() => null)) ?? asMarkdown(n);
  const download = () => markdown().then((md) => downloadText(fileName(n.title), md), sayError);
  async function share() {
    const text = await markdown();
    // The system share sheet where there is one; otherwise the text goes to the clipboard.
    if (navigator.share) {
      try {
        await navigator.share({ title: n!.title, text });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === "AbortError") return;
      }
    }
    await copyTextQuiet(text);
    say(t("notes.share_copied"));
  }

  const remove = async () => {
    if (deleting) return;
    setDeleting(true);
    const pressedAt = location.pathname + location.search;
    try {
      await api.deleteNote(id, DELETE_WITHIN_MS);
    } catch (err) {
      // The core's own answer that there is no such note: it was deleted elsewhere before this came. That is what
      // was asked for, and it is said as a deletion. Anything else, an answer that did not come in its time
      // included: the note is still there, the question goes and the sentence names the note.
      if (!(err instanceof ApiError && err.stated && err.status === 404)) {
        if (here.current) {
          setDeleting(false);
          setAsking(false);
        }
        const offline = err instanceof ApiError && err.status === 0;
        sayErrorOf(n.title, (title) => t(offline ? "notes.not_deleted_offline" : "notes.not_deleted", { title }));
        return;
      }
    }
    // Nothing here remembers that a note of this id was deleted: an answer kept again is a note with the same id,
    // and is shown as any note. The lists are read again, and the column beside the list, which opens the newest
    // note by itself, waits for the list's answer when the newest was this one.
    if (notesNewest.get() === id) notesNewest.set(undefined);
    refresh.set((tick) => tick + 1);
    say(t("item.deleted"));
    // The person went elsewhere meanwhile (the browser's Back): they stay there.
    if (location.pathname + location.search !== pressedAt) return;
    // Back to the list. On a phone it stands where it stood when the note was opened from it.
    const y = panel ? null : listPlaceOf(id);
    go("/notes", true, y === null ? null : { notesY: y });
  };

  return (
    <div class={`page reading${panel ? " beside" : ""}`}>
      {!panel && <Back />}
      {asking && <DeleteNote ofItem={!!n.origin?.item_title} busy={deleting} onCancel={() => setAsking(false)} onDelete={remove} />}
      <article class="stack note" data-note={n.id}>
        <header class="stack tight">
          <div class="row spread wrap">
            <State dot="gold">
              <span class="quiet small">
                {[shortDate(n.created_at, session.get().user?.timezone), assistantNameAmong(n.assistant, null), n.assistant.submitted_by_user ? t("notes.saved_by_you") : null]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </State>
            {!panel && (
              <div class="row">
                <button class="btn quiet small" type="button" onClick={download}>
                  {t("notes.download")}
                </button>
                <button class="btn quiet small" type="button" onClick={share}>
                  {t("notes.share")}
                </button>
                {manage && (
                  <button class="btn quiet small danger" type="button" data-testid="note-delete-ask" onClick={() => setAsking(true)}>
                    <Icon name="trash" />
                    {t("item.delete")}
                  </button>
                )}
              </div>
            )}
          </div>
          <h1 class="note-title">{n.title}</h1>
        </header>
        <Markdown text={n.body} />
        {!!n.sources?.length && (
          <section class="stack tight">
            <h2 class="label">{t("notes.sources")}</h2>
            <ul class="sources">
              {n.sources.map((s, i) => (
                <li key={i}>
                  {s.url && /^https?:/i.test(s.url) ? (
                    <a class="link" href={s.url} target="_blank" rel="noopener noreferrer">
                      {s.title || s.url}
                    </a>
                  ) : (
                    s.title
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {!!assets.data?.length && (
          <section class="stack tight">
            <h2 class="label">{t("notes.attachments")}</h2>
            <ul class="sources">
              {assets.data.map((a, i) => (
                <li key={i}>
                  <SavedFile assetId={a.id} type={a.content_type} name={t("notes.attachment_n", { n: i + 1 })} label={t("notes.attachment_n", { n: i + 1 })} />
                </li>
              ))}
            </ul>
          </section>
        )}
        {n.origin && (n.origin.digest_day || n.origin.item_title) && (
          <div class="stack tight">
            {/* The item first: it is where the note was made. An item in a daily digest used to show the digest alone. */}
            {n.origin.item_title && (
              <p class="quiet small" data-testid="note-from-item">
                {item.data && item.data === n.origin.item_id ? (
                  <a class="link" href={`/item/${encodeURIComponent(item.data)}`}>
                    {t("notes.from_item", { title: n.origin.item_title })}
                  </a>
                ) : (
                  t("notes.from_item", { title: n.origin.item_title })
                )}
              </p>
            )}
            {n.origin.digest_day && (
              <p class="quiet small">
                <a class="link" href={`/digest/${n.origin.digest_day}`}>
                  {t("notes.from_digest_day", { day: dayName(n.origin.digest_day) })}
                </a>
              </p>
            )}
          </div>
        )}
        {panel && (
          <div class="panel-foot" data-testid="panel-foot">
            <Said at="panel" />
            <div class="panel-row">
              <div class="actions">
                <button class="btn quiet" type="button" data-testid="note-share" onClick={share}>
                  {t("notes.share")}
                </button>
                <button class="btn quiet" type="button" data-testid="note-download" onClick={download}>
                  {t("notes.download")}
                </button>
                {manage && (
                  <button class="btn quiet danger" type="button" data-testid="note-delete-ask" onClick={() => setAsking(true)}>
                    <Icon name="trash" />
                    {t("item.delete")}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </article>
    </div>
  );
}

function Back() {
  return (
    <a class="link back" href="/notes">
      {`‹ ${t("nav.notes")}`}
    </a>
  );
}
