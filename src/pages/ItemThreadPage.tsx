import { useEffect, useRef, useState } from "preact/hooks";
import { ApiError, api } from "../api";
import { readSentence } from "../ask-turns";
import { Loading } from "../components/ui";
import { t } from "../i18n";
import { errText } from "../lib";
import { Markdown } from "../markdown";
import { meta, refresh } from "../session";
import { useStore } from "../store";
import type { ItemThread, ThreadTurn } from "../types";

export function ItemThreadPage({ id }: { id: string }) {
  const [thread, setThread] = useState<ItemThread | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [load, setLoad] = useState(0);
  const last = thread?.turns.at(-1);
  const pending = last?.status === "pending";
  const limit = Number(useStore(meta)?.limits.ask_question_max_chars) || 2000;
  const page = useRef<HTMLElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const follow = useRef(true);
  const locked = useRef(false);
  const outbound = useRef<{ turn_id: string; after: string | null; question: string } | null>(null);

  useEffect(() => {
    // Safari's visual viewport shrinks and can shift when its keyboard opens.
    const viewport = window.visualViewport;
    if (!viewport) return;
    const reposition = () => {
      if (!page.current) return;
      page.current.style.height = `${viewport.height}px`;
      page.current.style.top = `${viewport.offsetTop}px`;
      const el = transcript.current;
      if (el && follow.current) el.scrollTop = el.scrollHeight;
    };
    reposition();
    viewport.addEventListener("resize", reposition);
    viewport.addEventListener("scroll", reposition);
    return () => {
      viewport.removeEventListener("resize", reposition);
      viewport.removeEventListener("scroll", reposition);
    };
  }, []);

  useEffect(() => {
    if (busy || (thread && !pending && load === 0)) return;
    let active = true;
    let timer: number;
    async function check() {
      try {
        const next = await api.itemThread(id);
        if (!active || locked.current) return;
        setThread(next);
        setError(null);
        setLoad(0);
        if (next.turns.at(-1)?.status === "pending") timer = window.setTimeout(check, 750);
      } catch (e) {
        if (!active || locked.current) return;
        setError(errText(e));
        if (pending && !(e instanceof ApiError && [401, 403, 404].includes(e.status))) timer = window.setTimeout(check, 2500);
      }
    }
    void check();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, busy, load, pending, !!thread]);

  useEffect(() => {
    const el = transcript.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [last?.id, last?.status]);

  async function run(operation: () => Promise<ItemThread>, success?: () => void) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(null);
    try {
      setThread(await operation());
      success?.();
    } catch (e) {
      setError(errText(e));
      if (e instanceof ApiError && (e.status === 0 || e.status === 409)) {
        // Find out whether the question reached Core before offering another send.
        const current = await api.itemThread(id).catch(() => null);
        if (current) {
          setThread(current);
          if (outbound.current && current.turns.some((turn) => turn.id === outbound.current?.turn_id)) {
            outbound.current = null;
            setDraft("");
            setError(null);
          }
          if (e.status === 409) outbound.current = null;
        }
      }
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  function send(ev: Event) {
    ev.preventDefault();
    const question = draft.trim();
    if (!question || pending || thread?.unavailable || locked.current) return;
    const request = outbound.current?.question === question
      ? outbound.current
      : { turn_id: crypto.randomUUID(), after: last?.id ?? null, question };
    outbound.current = request;
    composer.current?.focus({ preventScroll: true });
    follow.current = true;
    void run(() => api.sendThreadQuestion(id, request), () => {
      outbound.current = null;
      setDraft("");
    });
  }

  function change(turn: ThreadTurn, action: "retry" | "stop" | "keep") {
    if (action === "retry") follow.current = true;
    void run(() => api.updateThreadTurn(id, turn, action), action === "keep" ? () => refresh.set((n) => n + 1) : undefined);
  }

  const back = `/item/${encodeURIComponent(id)}`;
  const disabled = !thread || !!thread.unavailable;
  return (
    <main class="item-chat" ref={page} aria-label={t("thread.open")}>
      <header class="chat-header">
        <div class="chat-inner">
          <a class="chat-back" href={back}>{t("thread.back")}</a>
          <h1>{thread?.title ?? t("thread.open")}</h1>
          <div class="chat-context small">
            <span>{t("assistant.built_in")}</span>
            {thread?.url && /^https?:\/\//i.test(thread.url) && (
              <a class="link" href={thread.url} target="_blank" rel="noreferrer">{thread.site || t("action.original")}</a>
            )}
          </div>
        </div>
      </header>
      <div class="chat-scroll" ref={transcript} onScroll={(ev) => {
        const el = ev.currentTarget;
        follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 80;
      }}>
        <div class="chat-inner chat-transcript">
          {!thread ? <Loading error={error} /> : (
            <>
              {thread.unavailable && <p class="quiet" role="status">{t(`thread.unavailable.${thread.unavailable}`)}</p>}
              {!thread.unavailable && !thread.original_available && <p class="quiet small">{t("thread.no_original")}</p>}
              {thread.turns.length === 0 && !thread.unavailable && (
                <div class="chat-opening">
                  <p>{t("thread.opening")}</p>
                  <button class="btn quiet" type="button" onClick={() => {
                    outbound.current = null;
                    setDraft(t("thread.suggested"));
                    composer.current?.focus({ preventScroll: true });
                  }}>{t("thread.suggested")}</button>
                </div>
              )}
              <ol class="ask-turns" data-testid="thread-turns">
                {thread.turns.map((turn) => (
                  <li class="ask-turn" key={turn.id}>
                    <p class="chat-question" data-testid="thread-question"><span class="visually-hidden">{t("ask.you")} </span>{turn.question}</p>
                    {turn.answer ? (
                      <div class="chat-reply">
                        <p class="quiet small">{turn.answer.assistant.name}</p>
                        <div class="ask-answer" data-testid="thread-answer"><Markdown text={turn.answer.answer} links={false} /></div>
                        <p class="quiet small">{readSentence(turn.answer.read, t)}</p>
                        {turn.note_id
                          ? <a class="link small" href={`/notes/${turn.note_id}`}>{t("ask.see_note")}</a>
                          : <button class="link small" type="button" disabled={busy} onClick={() => change(turn, "keep")}>{t("ask.keep")}</button>}
                      </div>
                    ) : turn.status === "pending" ? (
                      <p class="quiet chat-reply" role="status">{t("ask.waiting")}</p>
                    ) : (
                      <div class="chat-reply">
                        <p class="quiet small" role="status">{turn.failure || t("thread.stopped")}</p>
                        {turn === last && !disabled && <button class="link" type="button" disabled={busy} onClick={() => change(turn, "retry")}>{t("thread.retry")}</button>}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      </div>
      <footer class="chat-composer">
        <div class="chat-inner">
          {error && thread && <p class="bad small" role="alert">{error}</p>}
          {error && !thread && <button class="btn quiet" type="button" onClick={() => setLoad((n) => n + 1)}>{t("thread.retry")}</button>}
          {!disabled && (
            <>
              <form class="ask-form" onSubmit={send}>
                <textarea
                  ref={composer}
                  rows={2} maxLength={limit} value={draft} placeholder={t("ask.placeholder")}
                  aria-label={t("ask.placeholder")} aria-describedby="thread-sent"
                  readOnly={busy && !pending}
                  onInput={(ev) => { setDraft(ev.currentTarget.value); setError(null); }}
                  onKeyDown={(ev) => {
                    if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing && ev.keyCode !== 229) send(ev);
                  }}
                />
                {pending
                  ? <button class="btn quiet" type="button" disabled={busy} onClick={() => change(last!, "stop")}>{t("thread.stop")}</button>
                  : <button class="btn" type="submit" disabled={busy || !draft.trim()}>{t("thread.send")}</button>}
              </form>
              <p class="quiet small" id="thread-sent">{t("thread.sent")}</p>
            </>
          )}
        </div>
      </footer>
    </main>
  );
}
