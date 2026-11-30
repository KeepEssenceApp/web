import { useEffect, useRef, useState } from "preact/hooks";
import { api } from "../api";
import { historyOf, readSentence } from "../ask-turns";
import { t } from "../i18n";
import { errText } from "../lib";
import { AskDocument } from "./AskDocument";
import { Markdown } from "../markdown";
import { meta, refresh } from "../session";
import { createStore, useStore } from "../store";
import type { AskAnswer, ItemDetail } from "../types";

/** One question and what came of it. */
interface Exchange {
  question: string;
  answer: AskAnswer;
  /** The note this answer was saved as, once the user saved it. */
  noteId?: string;
}

/**
 * The item whose question box is to be brought into view and given the keyboard: set when the user chose "ask the built-in
 * assistant" in the deep-dive sheet (their own press, so the box may take the keyboard: B5), cleared once it has.
 */
export const askAt = createStore<{ id: string; at: number } | null>(null);
/** A press that never reached the item's page (the page did not load, the item could not be asked about) is forgotten after this long. */
const ASK_AT_MS = 10_000;

/**
 * Ask the built-in assistant about the item on this page: a question, its answer, the next question. The
 * conversation lives here and nowhere else: the core keeps none of it, and it is gone when the page is left
 * (the page gives this component a new key for another item). An answer stays only when the user saves it as a note.
 */
export function Ask({ item }: { item: ItemDetail }) {
  const limits = useStore(meta)?.limits;
  const maxQuestion = Number(limits?.ask_question_max_chars) || 2000;
  const maxHistory = Number(limits?.ask_history_max_messages) || 20;
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [draft, setDraft] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const [saving, setSaving] = useState<number | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  // A document is one of the day's questions: what is left after one is newer than what the last answer said.
  const [leftAfterDocument, setLeftAfterDocument] = useState<number | null>(null);
  const left = leftAfterDocument ?? exchanges.at(-1)?.answer.left_today;
  const wanted = useStore(askAt);
  useEffect(() => {
    if (wanted?.id !== item.id) return;
    askAt.set(null);
    // An old press does not take the keyboard on a later visit.
    if (Date.now() - wanted.at > ASK_AT_MS) return;
    box.current?.scrollIntoView({ block: "center" });
    box.current?.focus({ preventScroll: true });
  }, [wanted, item.id]);

  async function ask(ev?: Event) {
    ev?.preventDefault();
    const question = draft.trim();
    if (!question || asking !== null) return;
    setAsking(question);
    setFail(null);
    try {
      const answer = await api.ask(item.id, question, historyOf(exchanges, maxHistory));
      setExchanges((all) => [...all, { question, answer }]);
      setLeftAfterDocument(null);
      setDraft("");
    } catch (err) {
      // The question stays in the box, so that it can be asked again as it is.
      setFail(errText(err));
    }
    setAsking(null);
  }

  /** The user keeps one answer: it becomes a note of this item, signed by the assistant that answered. */
  async function keep(index: number) {
    const x = exchanges[index];
    if (!x || x.noteId || saving !== null) return;
    setSaving(index);
    setFail(null);
    try {
      const note = await api.pasteNote({
        title: item.title.slice(0, 200),
        body: `> ${t("ask.note_question", { q: x.question.replace(/\s*\n\s*/g, " ") })}\n\n${x.answer.answer}`,
        item_id: item.id,
        assistant_id: x.answer.assistant.id,
      });
      setExchanges((all) => all.map((e, i) => (i === index ? { ...e, noteId: note.id } : e)));
      // A note that came back takes the item out of the deep-dive queue: the lists follow.
      refresh.set((n) => n + 1);
    } catch (err) {
      setFail(errText(err));
    }
    setSaving(null);
  }

  return (
    <section class="ask stack" aria-label={t("ask.title")} data-testid="ask">
      <h2 class="label">{t("ask.title")}</h2>
      {exchanges.length > 0 && (
        <ol class="ask-turns" data-testid="ask-turns">
          {exchanges.map((x, i) => (
            <li class="ask-turn" key={i}>
              <p class="ask-question" data-testid="ask-question">
                <span class="visually-hidden">{t("ask.you")} </span>
                {x.question}
              </p>
              <div class="ask-answer" data-testid="ask-answer">
                {/* The answer is made from a page the user saved: what it says is shown, a link in it cannot be pressed. */}
                <Markdown text={x.answer.answer} links={false} />
              </div>
              <p class="quiet small" data-testid="ask-read">
                {t("ask.signed", { name: x.answer.assistant.name })} · {readSentence(x.answer.read, t)}
              </p>
              <p class="small">
                {x.noteId ? (
                  <span data-testid="ask-kept">
                    {t("ask.kept")}{" "}
                    <a class="link" href={`/notes/${x.noteId}`}>
                      {t("ask.see_note")}
                    </a>
                  </span>
                ) : (
                  <button class="link" type="button" disabled={saving !== null} aria-busy={saving === i} onClick={() => keep(i)} data-testid="ask-keep">
                    {t("ask.keep")}
                  </button>
                )}
              </p>
            </li>
          ))}
        </ol>
      )}
      {/* The whole conversation as one document to download: under the turns, above the next question. */}
      <AskDocument item={item} ready={exchanges.length > 0} turns={historyOf(exchanges, exchanges.length * 2)} onLeft={setLeftAfterDocument} />
      {asking !== null && (
        <div class="ask-turn" role="status" data-testid="ask-waiting">
          <p class="ask-question">{asking}</p>
          <p class="quiet">{t("ask.waiting")}</p>
        </div>
      )}
      <form class="ask-form" onSubmit={ask}>
        <textarea
          ref={box}
          rows={2}
          maxLength={maxQuestion}
          value={draft}
          placeholder={t("ask.placeholder")}
          aria-label={t("ask.placeholder")}
          aria-describedby="ask-sent"
          // While the answer is awaited the box cannot be changed, and keeps the keyboard if it had it: the next question
          // can be typed as soon as the answer is there (a disabled box would drop the keyboard each time).
          readOnly={asking !== null}
          aria-busy={asking !== null}
          data-testid="ask-box"
          onInput={(ev) => {
            setDraft(ev.currentTarget.value);
            setFail(null);
          }}
          onKeyDown={(ev) => {
            // Enter is a new line, as in any text box; with Ctrl or ⌘ it asks.
            if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) ask(ev);
          }}
        />
        <button class="btn" type="submit" disabled={asking !== null || !draft.trim()} aria-busy={asking !== null} data-testid="ask-send">
          {t("ask.send")}
        </button>
      </form>
      {fail && (
        <p class="bad small" role="alert" data-testid="ask-fail">
          {fail}
        </p>
      )}
      {/* Said before the first question, under the one box both ways in lead to: what a question takes with it to the model service. */}
      <p class="quiet small" id="ask-sent" data-testid="ask-sent">
        {t("ask.sent")}
      </p>
      <p class="quiet small" data-testid="ask-hint">
        {t("ask.hint")}
        {typeof left === "number" && left <= 10 ? ` ${t("ask.left", { n: left })}` : ""}
      </p>
    </section>
  );
}
