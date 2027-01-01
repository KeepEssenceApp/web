import { assistantNameAmong } from "../assistant-name";
import { api } from "../api";
import { SavedFile } from "../components/SavedFile";
import { usePanelFoot } from "../components/Split";
import { Loading, Said, State } from "../components/ui";
import { Markdown } from "../markdown";
import { dayName, shortDate, t } from "../i18n";
import { copyTextQuiet, downloadText, say, sayError, useLoad } from "../lib";
import { session } from "../session";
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

  return (
    <div class={`page reading${panel ? " beside" : ""}`}>
      {!panel && <Back />}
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
