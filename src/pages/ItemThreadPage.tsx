import { useEffect, useRef, useState } from "preact/hooks";
import { ApiError, api } from "../api";
import { readSentence } from "../ask-turns";
import { AskDocument } from "../components/AskDocument";
import { Loading } from "../components/ui";
import { coreStore, deviceStore, forgetKept, storeFor, type Conversation, type ConversationStore } from "../conversation";
import { t } from "../i18n";
import { errText, useLoad } from "../lib";
import { Markdown } from "../markdown";
import { meta, refresh, session } from "../session";
import { useStore } from "../store";
import { askable, hasCaughtUp, isMade, shownTurns, type InFlight } from "../thread-turns";
import type { AskTurn, Assistant, ItemDetail, ThreadTurn } from "../types";

// Where a conversation is read and written. The page asks `storeFor` which one an item has and knows no more than that.
const STORES = {
  core: coreStore(api),
  device: deviceStore({
    api,
    storage: localStorage,
    userId: () => session.get().user?.id ?? null,
    now: () => Date.now(),
    maxHistory: () => Number(meta.get()?.limits.ask_history_max_messages) || 20,
    noteQuestion: (q) => t("ask.note_question", { q }),
    isGone: (err) => err instanceof ApiError && err.status === 404,
  }),
};

/**
 * How far the end of the turns lies below what is seen of the transcript (negative: it is in sight, or above). The small
 * print under the turns does not count: following the conversation means keeping the newest turn's end in sight.
 */
function belowLatest(el: HTMLElement): number {
  const after = el.querySelector<HTMLElement>(".chat-after");
  if (!after) return el.scrollHeight - el.clientHeight - el.scrollTop;
  return after.getBoundingClientRect().top - el.getBoundingClientRect().bottom;
}
/** Brings the end of the newest turn to the bottom of what is seen. */
function toLatest(el: HTMLElement) {
  el.scrollTop = Math.max(0, el.scrollTop + belowLatest(el));
}

/** How often the page asks what came of a question it is waiting for, when the store can say. */
const POLL_MS = 1000;

/**
 * The conversation about one item, on a screen of its own: entered from the item (its page, or "Deep dive"), held under the
 * item's address, and about this one item with one assistant. It is not an entry: nothing lists conversations across items.
 */
export function ItemThreadPage({ id }: { id: string }) {
  const item = useLoad(() => api.item(id), [id]);
  // The item is gone: what this browser kept of the conversations about it goes too.
  useEffect(() => {
    if (item.status === 404) forgetKept(localStorage, id, session.get().user?.id);
  }, [id, item.status]);
  const store = item.data ? storeFor(item.data, STORES) : null;
  if (store && item.data) return <Chat key={store.kept} id={id} item={item.data} store={store} />;
  return (
    <main class="item-chat" aria-label={t("thread.open")} data-testid="ask">
      <header class="chat-header">
        <div class="chat-inner">
          <a class="chat-back" href={`/item/${encodeURIComponent(id)}`}>{t("thread.back")}</a>
          <h1>{item.data?.title ?? t("thread.open")}</h1>
        </div>
      </header>
      <div class="chat-scroll">
        <div class="chat-inner chat-transcript">
          {item.data ? <p class="quiet" role="status" data-testid="ask-unavailable">{t("ask.cannot")}</p> : <Loading error={item.error} />}
        </div>
      </div>
    </main>
  );
}

/**
 * A question is shown as waiting the moment it is sent: the store answers when the answer is there. Where the store can
 * say meanwhile what came of it (the core keeps the conversation), the page asks now and then, so a page reloaded in the
 * middle of an answer, or a request whose answer was lost on the way, still ends with the answer.
 */
function Chat({ id, item, store }: { id: string; item: ItemDetail; store: ConversationStore }) {
  const [leftAfterDocument, setLeftAfterDocument] = useState<{ after: string | undefined; left: number } | null>(null);
  const limits = useStore(meta)?.limits;
  const maxQuestion = Number(limits?.ask_question_max_chars) || 2000;
  // Whom the user chose on this page. Until they choose, the store says whom this item was asked about last.
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const [thread, setThread] = useState<Conversation | null>(null);
  const [loadFail, setLoadFail] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const [draft, setDraft] = useState("");
  const [fail, setFail] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  // The question on its way, for the page (state) and for the answers that come back later (ref).
  const [sending, setSending] = useState<InFlight | null>(null);
  const flying = useRef<InFlight | null>(null);
  // A question that did not get through: it goes again under the same id, so it is recorded once however often it is sent.
  const unsent = useRef<InFlight | null>(null);
  // Which conversation is on the page: what comes back for another one, or from before a new conversation, is dropped.
  const view = useRef(0);
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);
  const page = useRef<HTMLElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const follow = useRef(true);
  // Following is left only by the reader's own scrolling: a wheel, a touch, a key, or the scroll bar dragged. While one of
  // those is at work (and for a moment after it, as a touch glides on) the scroll position says whether the reader is
  // still at the newest turn. What the page scrolls itself, and content that grows, never counts as the reader going up.
  const byHand = useRef(false);
  const handOver = useRef(0);
  const hand = () => {
    byHand.current = true;
    clearTimeout(handOver.current);
    handOver.current = window.setTimeout(() => (byHand.current = false), 400);
  };
  /** The reader asked (or asked again): back to following, whatever they were reading. */
  const followAgain = () => {
    follow.current = true;
    byHand.current = false;
    clearTimeout(handOver.current);
  };
  useEffect(() => {
    // Keys that move a page. They reach the window wherever the keyboard is; in the box they move the caret and scroll nothing.
    const keys = (ev: KeyboardEvent) => {
      if (["PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown", " "].includes(ev.key)) hand();
    };
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("keydown", keys);
      clearTimeout(handOver.current);
    };
  }, []);
  // Who can be asked. A core from before custom assistants has no limit for them, and then there is nobody to choose.
  const custom = typeof limits?.made_assistants_max === "number";
  const [listed, setListed] = useState(0);
  const others = useLoad(() => (custom ? api.assistants().then((r) => askable(r.assistants), () => [] as Assistant[]) : Promise.resolve([] as Assistant[])), [custom, listed]);

  useEffect(() => {
    // Safari's visual viewport shrinks and can shift when its keyboard opens.
    const viewport = window.visualViewport;
    if (!viewport) return;
    const reposition = () => {
      if (!page.current) return;
      page.current.style.height = `${viewport.height}px`;
      page.current.style.top = `${viewport.offsetTop}px`;
      const el = transcript.current;
      if (el && follow.current) toLatest(el);
    };
    reposition();
    viewport.addEventListener("resize", reposition);
    viewport.addEventListener("scroll", reposition);
    return () => {
      viewport.removeEventListener("resize", reposition);
      viewport.removeEventListener("scroll", reposition);
    };
  }, []);

  const fly = (f: InFlight | null) => {
    flying.current = f;
    if (alive.current) setSending(f);
  };
  const landed = (f: InFlight) => {
    if (flying.current === f) fly(null);
  };
  /** What the store says the conversation is now: shown, unless it is for another conversation or does not yet know of the question on its way. */
  const put = (next: Conversation, mine: number) => {
    if (!alive.current || mine !== view.current || !hasCaughtUp(next.turns, flying.current)) return;
    setThread(next);
  };
  const say = (err: unknown, mine: number) => {
    if (alive.current && mine === view.current) setFail(errText(err));
  };

  useEffect(() => {
    const mine = ++view.current;
    setThread(null);
    setLoadFail(null);
    store.load(id, chosen).then(
      (next) => {
        put(next, mine);
        // A question that never got its answer is offered again, in a box that holds nothing yet.
        if (alive.current && mine === view.current && next.draft) setDraft((d) => d || next.draft!);
      },
      (err) => {
        if (!alive.current || mine !== view.current) return;
        // The assistant that was chosen is gone (removed elsewhere): back to whoever the store says.
        if (chosen !== undefined && err instanceof ApiError && err.status === 404) {
          setChosen(undefined);
          // Who can be asked has changed: read the list again, so the one that is gone is no longer offered.
          setListed((n) => n + 1);
        }
        else setLoadFail(errText(err));
      },
    );
  }, [id, chosen, again]);

  const turns = shownTurns(thread?.turns ?? [], sending);
  const last = turns.at(-1);
  const waiting = turns.find((x) => x.status === "pending");
  const pending = !!waiting;
  const who = thread?.assistant;
  // Whether a question could be asked in the conversation last read on this page.
  const wasOpen = useRef(false);
  if (thread) wasOpen.current = !thread.unavailable;
  // Another assistant was chosen and its conversation is still being read. The box belongs to that assistant from the
  // moment it is chosen: it stays where it is with what was typed in it, and nothing can be sent until the conversation is there.
  const switching = thread === null && chosen !== undefined && loadFail === null;

  // While an answer is awaited, ask what came of it. A failed read is asked again at the next turn of the clock.
  useEffect(() => {
    if (!store.polls || !who || !pending) return;
    const mine = view.current;
    let over = false;
    let timer = 0;
    const next = () => {
      timer = window.setTimeout(async () => {
        try {
          const now = await store.load(id, who.id);
          if (!over) put(now, mine);
        } catch {
          /* asked again below */
        }
        if (!over) next();
      }, POLL_MS);
    };
    next();
    return () => {
      over = true;
      clearTimeout(timer);
    };
  }, [id, who?.id, pending, thread === null]);

  // The newest turn stays in sight while the reader has not scrolled away from it.
  useEffect(() => {
    const el = transcript.current;
    if (el && follow.current) toLatest(el);
  }, [last?.id, last?.status, turns.length]);

  async function ask(ev?: Event) {
    ev?.preventDefault();
    const question = draft.trim();
    if (!question || !thread || thread.unavailable || pending || flying.current) return;
    const mine = view.current;
    const after = thread.turns.at(-1)?.id ?? null;
    const before = unsent.current;
    const flight: InFlight =
      before && before.question === question && before.assistant === thread.assistant.id && before.after === after
        ? before
        : { turn_id: crypto.randomUUID(), attempt: 1, question, after, assistant: thread.assistant.id };
    unsent.current = null;
    fly(flight);
    setDraft("");
    setFail(null);
    setConfirming(false);
    followAgain();
    // The box keeps the keyboard, so the next question can be typed while this one is answered.
    box.current?.focus({ preventScroll: true });
    try {
      const next = await store.send(id, flight.assistant, { turn_id: flight.turn_id, after, question });
      landed(flight);
      put(next, mine);
    } catch (err) {
      // Whether the question was recorded is the store's to say: look before the question is offered again.
      const now = await store.load(id, flight.assistant).catch(() => null);
      landed(flight);
      if (now) put(now, mine);
      // It is there: the conversation shows what came of it, and nothing is said here.
      if (now?.turns.some((x) => x.id === flight.turn_id)) return;
      // It is not: the question goes back into the box, to be asked again as it is.
      unsent.current = flight;
      if (alive.current && mine === view.current) setDraft((d) => d || question);
      say(err, mine);
    }
  }

  /** The last question again, when it failed or was stopped. It waits as a question does. */
  async function retry(turn: ThreadTurn) {
    if (!thread || pending || flying.current || busy !== null) return;
    const mine = view.current;
    const flight: InFlight = { turn_id: turn.id, attempt: turn.attempt + 1, question: turn.question, after: null, assistant: thread.assistant.id };
    fly(flight);
    setFail(null);
    setConfirming(false);
    followAgain();
    try {
      const next = await store.act(id, flight.assistant, turn, "retry");
      landed(flight);
      put(next, mine);
    } catch (err) {
      const now = await store.load(id, flight.assistant).catch(() => null);
      landed(flight);
      if (now) put(now, mine);
      if (!now?.turns.some((x) => x.id === turn.id && x.attempt >= flight.attempt)) say(err, mine);
    }
  }

  /** Tells the store to stop waiting for this turn. A question still on its way to the core cannot be stopped before the core has it: tried again shortly. */
  async function stopped(turn: ThreadTurn, assistant: string): Promise<Conversation> {
    for (let tries = 0; ; tries++) {
      try {
        return await store.act(id, assistant, turn, "stop");
      } catch (err) {
        if (!(err instanceof ApiError && err.status === 404 && flying.current?.turn_id === turn.id && tries < 10)) throw err;
        await new Promise((r) => setTimeout(r, 300));
      }
    }
  }

  /** Stop waiting. An answer that comes later is not recorded. */
  async function stop(turn: ThreadTurn) {
    if (!who || busy !== null) return;
    const mine = view.current;
    setBusy("stop");
    setFail(null);
    try {
      const next = await stopped(turn, who.id);
      // The request that asked may still be held. Nothing waits for it any more: the next question can be asked.
      if (flying.current?.turn_id === turn.id) fly(null);
      put(next, mine);
      // Where a question without an answer is not kept, it goes back into the box.
      if (alive.current && mine === view.current && !next.turns.some((x) => x.id === turn.id)) setDraft((d) => d || turn.question);
    } catch (err) {
      say(err, mine);
    }
    if (alive.current) setBusy(null);
  }

  /** The user keeps one answer: it becomes a note of this item, signed by the assistant that answered. */
  async function keep(turn: ThreadTurn) {
    if (!who || busy !== null) return;
    const mine = view.current;
    setBusy(`keep:${turn.id}`);
    setFail(null);
    try {
      put(await store.act(id, who.id, turn, "keep"), mine);
      // A note that came back takes the item out of the deep-dive queue: the lists follow.
      refresh.set((n) => n + 1);
    } catch (err) {
      say(err, mine);
    }
    if (alive.current) setBusy(null);
  }

  /** A new conversation, after the user said so: a question still being answered is stopped first, then this conversation is cleared. */
  async function startNew() {
    if (!who || busy !== null) return;
    const mine = view.current;
    setBusy("new");
    setFail(null);
    try {
      if (waiting) await stopped(waiting, who.id);
      const next = await store.clear(id, who.id);
      if (!alive.current || mine !== view.current) return;
      // Nothing that was asked before this may show again: an answer still on its way belongs to what was cleared.
      view.current++;
      fly(null);
      unsent.current = null;
      setThread(next);
      setConfirming(false);
    } catch (err) {
      say(err, mine);
    } finally {
      if (alive.current) setBusy(null);
    }
  }

  function choose(next: string) {
    if (next === (who?.id ?? chosen)) return;
    unsent.current = null;
    setFail(null);
    setConfirming(false);
    // From the choice on, the page is the chosen assistant's (web#59). The conversation that was on it leaves in the same
    // draw as the choice, and with it everything that acts on it: the document button writes from the turns on the page,
    // and for about a frame (until the read below started) it wrote the conversation that had just been left, while the
    // selector showed the choice as not made. What is still on its way for the conversation that was left is dropped.
    view.current++;
    setThread(null);
    setLoadFail(null);
    setChosen(next);
  }

  const choices = others.data ?? [];
  // The choice is shown once the user has made an assistant of their own. Whoever this conversation is with can always be chosen.
  const some = custom && choices.some(isMade);
  const options = who && !choices.some((a) => a.id === who.id) ? [...choices.map((a) => ({ id: a.id, name: a.name })), who] : choices.map((a) => ({ id: a.id, name: a.name }));
  const open = !!thread && !thread.unavailable;
  // The box is on the page when a question can be asked, and stays while the conversation with the assistant just chosen is read.
  const boxed = open || (switching && wasOpen.current);
  const answered = turns.filter((x) => x.status === "answered" && x.answer);
  const lastAnswered = answered.at(-1);
  // A document counts as one of the day's questions: what is left is what it said, until the next answer says more.
  const left = leftAfterDocument?.after === lastAnswered?.id ? leftAfterDocument?.left : lastAnswered?.answer?.left_today;
  const back = `/item/${encodeURIComponent(id)}`;

  return (
    <main class="item-chat" ref={page} aria-label={t("thread.open")} data-testid="ask" data-kept={store.kept}>
      <header class="chat-header">
        <div class="chat-inner">
          <a class="chat-back" href={back} data-testid="ask-back">{t("thread.back")}</a>
          <h1>{thread?.title ?? t("thread.open")}</h1>
          <div class="chat-context small">
            {/* Who answers. Not changed while an answer is awaited: the question on its way belongs to the conversation on the page. */}
            {(who || switching) && some ? (
              <label class="chat-whom">
                <span>{t("ask.whom")}</span>
                <select value={who?.id ?? chosen} disabled={pending || busy !== null} onChange={(ev) => choose(ev.currentTarget.value)} data-testid="ask-assistant">
                  {options.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              who && <span data-testid="ask-with">{who.name}</span>
            )}
            {thread?.url && /^https?:\/\//i.test(thread.url) && (
              <a class="link" href={thread.url} target="_blank" rel="noopener noreferrer">{thread.site || t("action.original")}</a>
            )}
          </div>
        </div>
      </header>
      <div
        class="chat-scroll"
        ref={transcript}
        onWheel={hand}
        onTouchStart={hand}
        onTouchMove={hand}
        // The scroll bar belongs to the box itself: a press that lands on the box and on nothing inside it is a press on the bar.
        onPointerDown={(ev) => {
          if (ev.target === ev.currentTarget) hand();
        }}
        onScroll={(ev) => {
          if (!byHand.current) return;
          hand();
          follow.current = belowLatest(ev.currentTarget) < 80;
        }}
      >
        <div class="chat-inner chat-transcript">
          {!thread || !who ? (
            <>
              <Loading error={loadFail} />
              {loadFail && (
                <div>
                  <button class="btn quiet small" type="button" onClick={() => setAgain((n) => n + 1)} data-testid="ask-load-again">
                    {t("ask.load_again")}
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              {thread.unavailable && <p class="quiet" role="status" data-testid="ask-unavailable">{t(`ask.unavailable.${thread.unavailable}`)}</p>}
              {open && !thread.original_available && <p class="quiet small" data-testid="ask-no-original">{t("ask.no_original")}</p>}
              {turns.length === 0 && open && (
                <div class="chat-opening">
                  <p>{t("thread.opening")}</p>
                  <button
                    class="btn quiet"
                    type="button"
                    onClick={() => {
                      unsent.current = null;
                      setDraft(t("thread.suggested"));
                      box.current?.focus({ preventScroll: true });
                    }}
                  >
                    {t("thread.suggested")}
                  </button>
                </div>
              )}
              <ol class="ask-turns" data-testid="ask-turns">
                {turns.map((x) => (
                  <li class="ask-turn" key={x.id} data-turn={x.status}>
                    <p class="chat-question" data-testid="ask-question">
                      <span class="visually-hidden">{t("ask.you")} </span>
                      {x.question}
                    </p>
                    {x.answer ? (
                      <div class="chat-reply">
                        <div class="ask-answer" data-testid="ask-answer">
                          {/* The answer is made from a page the user saved: what it says is shown, a link in it cannot be pressed. */}
                          <Markdown text={x.answer.answer} links={false} />
                        </div>
                        <p class="quiet small" data-testid="ask-read">
                          {t("ask.signed", { name: x.answer.assistant.name })} · {readSentence(x.answer.read, t)}
                        </p>
                        {x.note_id ? (
                          <span class="small" data-testid="ask-kept">
                            {t("ask.kept")}{" "}
                            <a class="link" href={`/notes/${x.note_id}`}>
                              {t("ask.see_note")}
                            </a>
                          </span>
                        ) : (
                          <button class="link small" type="button" disabled={busy !== null} aria-busy={busy === `keep:${x.id}`} onClick={() => keep(x)} data-testid="ask-keep">
                            {t("ask.keep")}
                          </button>
                        )}
                      </div>
                    ) : x.status === "pending" ? (
                      <p class="quiet chat-reply" role="status" data-testid="ask-waiting">
                        {t("ask.waiting_name", { name: who.name })}
                      </p>
                    ) : (
                      <div class="chat-reply" data-testid="ask-failed">
                        <p class="quiet small" role="status">
                          {x.status === "stopped" ? t("ask.stopped") : x.failure || t("ask.no_answer")}
                        </p>
                        {/* Only the last question can be asked again: the conversation goes on from where it stands. */}
                        {x === last && open && (
                          <button class="link" type="button" disabled={busy !== null} onClick={() => retry(x)} data-testid="ask-retry">
                            {t("ask.retry")}
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
              {/* The conversation as one document to download (segment B). It is told where the conversation is kept by what it is
                  given: the turns when this browser keeps them, only the assistant when the core does and reads them itself.
                  Who answered is the conversation's own to say (web#60): an assistant the user made is named, whatever has
                  come of the list of who can be asked, which is read on its own and may come later or not at all. */}
              {who && (
                <AskDocument
                  item={item}
                  ready={open && answered.length > 0 && !turns.some((x) => x.status === "pending")}
                  {...(store.kept === "device" ? { turns: answered.flatMap((x): AskTurn[] => [{ role: "user", text: x.question }, { role: "assistant", text: x.answer!.answer }]) } : { rounds: answered.length })}
                  {...(store.kept === "core" || thread.made ? { assistant: who.id } : {})}
                  onLeft={(n) => setLeftAfterDocument({ after: lastAnswered?.id, left: n })}
                />
              )}
              {/* Under the turns, and scrolled with them: where the conversation is kept, and starting a new one. The box and
                  the line about what a question takes with it stay below, in sight. */}
              {who && (
                <div class="chat-after" data-testid="ask-after">
                  <div class="chat-more">
                    {/* Where this conversation is kept, in one line. */}
                    {open && (
                      <p class="quiet small" data-testid="ask-hint">
                        {t(`ask.kept.${store.kept}`)}
                        {typeof left === "number" && left <= 10 ? ` ${t("ask.left", { n: left })}` : ""}
                      </p>
                    )}
                    {/* A new conversation clears this one, so it asks first. */}
                    {turns.length > 0 && !confirming && (
                      <button class="link small" type="button" disabled={busy !== null} onClick={() => setConfirming(true)} data-testid="ask-new">
                        {t("ask.new")}
                      </button>
                    )}
                  </div>
                  {confirming && (
                    <div class="confirm" role="alertdialog" aria-label={t("ask.new")} data-testid="ask-new-confirm">
                      <p class="bad small">{t("ask.new_confirm", { name: who.name })}</p>
                      <div class="row">
                        <button class="btn danger small" type="button" disabled={busy !== null} aria-busy={busy === "new"} onClick={startNew} data-testid="ask-new-yes">
                          {t("ask.new_yes")}
                        </button>
                        <button class="btn quiet small" type="button" disabled={busy !== null} onClick={() => setConfirming(false)} data-testid="ask-new-no">
                          {t("common.cancel")}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      <footer class="chat-composer">
        <div class="chat-inner">
          {fail && (
            <p class="bad small" role="alert" data-testid="ask-fail">
              {fail}
            </p>
          )}
          {boxed && (
            <>
              <form class="ask-form" onSubmit={ask} aria-busy={switching}>
                <textarea
                  ref={box}
                  rows={2}
                  maxLength={maxQuestion}
                  value={draft}
                  placeholder={t("ask.placeholder")}
                  aria-label={t("ask.placeholder")}
                  aria-describedby="ask-sent"
                  data-testid="ask-box"
                  onInput={(ev) => {
                    setDraft(ev.currentTarget.value);
                    setFail(null);
                  }}
                  onKeyDown={(ev) => {
                    // Enter is a new line, as in any text box; with Ctrl or ⌘ it sends.
                    if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) ask(ev);
                  }}
                />
                {/* One question at a time: the next can be typed while the answer is awaited, and sent once it is there or the wait was stopped. */}
                {/* Two elements, never one that changes its type: the press that stopped a wait must not end as a press on "send". */}
                {waiting ? (
                  <button key="stop" class="btn quiet" type="button" disabled={busy !== null} aria-busy={busy === "stop"} onClick={() => stop(waiting)} data-testid="ask-stop">
                    {t("ask.stop")}
                  </button>
                ) : (
                  <button key="send" class="btn" type="submit" disabled={!draft.trim() || !open} data-testid="ask-send">
                    {t("thread.send")}
                  </button>
                )}
              </form>
              {/* Said before the first question: what a question takes with it to the model service. */}
              <p class="quiet small" id="ask-sent" data-testid="ask-sent">
                {t("ask.sent")}
              </p>
            </>
          )}
        </div>
      </footer>
    </main>
  );
}
