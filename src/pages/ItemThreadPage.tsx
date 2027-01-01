import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { ApiError, api } from "../api";
import { Loading } from "../components/ui";
import { t } from "../i18n";
import { assistantName } from "../assistant-name";
import { errText, useLoad } from "../lib";
import { Markdown } from "../markdown";
import { meta } from "../session";
import { useStore } from "../store";
import { hasCaughtUp, holds, readAgain, readSentence, shownTurns, unknownOutcome, type InFlight } from "../thread-turns";
import type { ItemThread, ThreadTurn } from "../types";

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

/** How far, at the least, the "new conversation" question keeps its buttons above the box's edge (project#8 c7579953441). */
const CONFIRM_GAP = 12;
/**
 * The "new conversation" question lies under the turns, in the part that scrolls. While it is asked its buttons are in
 * sight, their lower edge at least `CONFIRM_GAP` above where the composer begins: asked with the transcript not at its
 * end, the red button was cut by the composer's edge (S23, the English page). Only ever scrolls further down.
 */
function confirmInSight(el: HTMLElement) {
  const row = el.querySelector<HTMLElement>(".chat-after .confirm .row");
  if (!row) return;
  const over = row.getBoundingClientRect().bottom + CONFIRM_GAP - el.getBoundingClientRect().bottom;
  if (over > 0) el.scrollTop += Math.ceil(over);
}
/** What the page scrolls by itself: to the newest turn while the reader follows it, and never with the question's buttons cut. */
function settle(el: HTMLElement, follow: boolean) {
  if (follow) toLatest(el);
  confirmInSight(el);
}

/** How often the page asks what came of a question it is waiting for. */
const POLL_MS = 1000;
/** How long "new conversation" waits for the delete, and then for the read that says what came of it (web#260 c7570360585). */
const CLEAR_MS = 10_000;
/**
 * A question's request was cut, or answered by something that is not the core (a gateway's 502), and the conversation
 * cannot be read either: how long the page goes on reading before it says so. The core may be changing over, which
 * takes seconds; the question is recorded meanwhile, and its answer is written when it comes (project#8 c7567717741).
 */
const REREAD_MS = 20_000;
/** How long one of those reads may take before it is taken back and made again. */
const READ_MS = 10_000;

const isGone = (err: unknown) => err instanceof ApiError && err.status === 404;
/** Whether a failed request leaves open what the core did with it (`unknownOutcome`): anything that is not the core's 4xx. */
const unknown = (err: unknown) => unknownOutcome(err instanceof ApiError ? err.status : undefined);

/**
 * The conversation about one item with the built-in assistant, on a screen of its own: entered from the item (its page,
 * or "Deep dive"), held under the item's address. It is not an entry: nothing lists conversations across items. The core
 * keeps the conversation; nothing of it is kept in this browser.
 */
export function ItemThreadPage({ id }: { id: string }) {
  const item = useLoad(() => api.item(id), [id]);
  // The way in is there only when the core says the conversation is on (`can_chat` true; absent counts as false).
  if (item.data?.can_chat === true) return <Chat id={id} />;
  if (item.status === 404) return <Gone />;
  return (
    <Frame id={id} title={item.data?.title}>
      {item.data ? <p class="quiet" role="status" data-testid="ask-unavailable">{t("ask.cannot")}</p> : <Loading error={item.error} />}
    </Frame>
  );
}

/** The screen without a conversation on it: the way back to the item, and one sentence. */
function Frame({ id, title, children }: { id: string; title?: string; children: ComponentChildren }) {
  return (
    <main class="item-chat" aria-label={t("thread.open")} data-testid="ask">
      <header class="chat-header">
        <div class="chat-inner">
          <a class="chat-back" href={`/item/${encodeURIComponent(id)}`} data-testid="ask-back">{t("thread.back")}</a>
          <h1>{title ?? t("thread.open")}</h1>
        </div>
      </header>
      <div class="chat-scroll">
        <div class="chat-inner chat-transcript">{children}</div>
      </div>
    </main>
  );
}

/**
 * The item is not there any more (the core's 404, from whichever request): the page's own sentence in the ordinary colour,
 * since it is nobody's mistake, and the way to Today. Not back to the item, which is gone.
 */
function Gone({ title }: { title?: string }) {
  return (
    <main class="item-chat" aria-label={t("thread.open")} data-testid="ask">
      <header class="chat-header">
        <div class="chat-inner">
          <a class="chat-back" href="/" data-testid="ask-back">{t("thread.gone_back")}</a>
          {title && <h1>{title}</h1>}
        </div>
      </header>
      <div class="chat-scroll">
        <div class="chat-inner chat-transcript">
          <p class="sentence" role="status" data-testid="ask-gone">{t("thread.gone")}</p>
        </div>
      </div>
    </main>
  );
}

/**
 * A question is shown as waiting the moment it is sent: the core answers when the answer is there. Meanwhile the page
 * asks now and then what came of it, so a page reloaded in the middle of an answer, or a request whose answer was lost
 * on the way, still ends with the answer.
 *
 * What came of a question is read from the conversation the core returns, never from the 200 alone. An answer the core
 * refuses (409) says only that the conversation is not as the page thought: the page reads it again and shows what is
 * there. 404, from whichever request, says the item is gone, and the page says that and nothing else.
 *
 * A question whose request was cut or answered 502 is not "no answer": the core goes on with it. The conversation is
 * read again and shown as read: the answer, the wait, or the core's "no answer" with "ask again". While it cannot be
 * read either, the question goes on waiting on the page and the read is made again, for `REREAD_MS`; only then does the
 * page say the request failed, and the question is the user's again.
 */
function Chat({ id }: { id: string }) {
  const limits = useStore(meta)?.limits;
  const maxQuestion = Number(limits?.ask_question_max_chars) || 2000;
  const [thread, setThread] = useState<ItemThread | null>(null);
  // The conversation on the page, for what comes back later: whether it already has a question is asked there.
  const shown = useRef<ItemThread | null>(null);
  const show = (next: ItemThread | null) => {
    shown.current = next;
    setThread(next);
  };
  const [loadFail, setLoadFail] = useState<string | null>(null);
  // The item is gone (the core's 404): the page says that and nothing else.
  const [gone, setGone] = useState(false);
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
  // Which conversation is on the page: what comes back from before a new conversation is dropped.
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

  useEffect(() => {
    // Safari's visual viewport shrinks and can shift when its keyboard opens.
    const viewport = window.visualViewport;
    if (!viewport) return;
    const reposition = () => {
      if (!page.current) return;
      page.current.style.height = `${viewport.height}px`;
      page.current.style.top = `${viewport.offsetTop}px`;
      const el = transcript.current;
      if (el) settle(el, follow.current);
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
  const here = (mine: number) => alive.current && mine === view.current;
  /** What the core says the conversation is now: shown, unless it is from before a new conversation or does not yet know of the question on its way. */
  const put = (next: ItemThread, mine: number) => {
    if (!here(mine) || !hasCaughtUp(next.turns, flying.current)) return;
    show(next);
  };
  /** The item is gone: nothing that was on its way matters any more, and nothing else is said. */
  const itemGone = (mine: number) => {
    if (!here(mine)) return;
    view.current++;
    fly(null);
    unsent.current = null;
    setFail(null);
    setConfirming(false);
    setGone(true);
  };
  /**
   * A request about the conversation failed. Whatever the core said, what is true now is read from the conversation
   * itself: read again and shown. Gone on the way (the failure itself, or the reading): the page says only that. Returns
   * the conversation as read, or null when it could not be read or the item is gone.
   *
   * `patient` (a question whose outcome is not known, `unknown`): a read that fails is made again, a second apart,
   * until one answers, the conversation on the page has the question (the read that asks what came of it got through),
   * `REREAD_MS` has passed, or the browser says the device is offline. The question stays on its way meanwhile, so the
   * page shows it waiting.
   */
  const reread = async (err: unknown, mine: number, flight?: InFlight, patient = false): Promise<ItemThread | null> => {
    const gone = () => {
      if (flight) landed(flight);
      itemGone(mine);
      return null;
    };
    if (isGone(err)) return gone();
    const now = await readAgain<ItemThread>({
      read: () => api.itemThread(id, patient ? READ_MS : undefined),
      gone: isGone,
      // No use reading on: this is no longer the conversation on the page, the page already has the question, or this
      // device has no network at all (that is said at once, as it was).
      enough: () => !here(mine) || (!!flight && onPage(flight)) || navigator.onLine === false,
      everyMs: POLL_MS,
      forMs: patient ? REREAD_MS : 0,
    });
    if (now === "gone") return gone();
    if (flight) landed(flight);
    if (now) put(now, mine);
    return now;
  };
  /** Whether the conversation on the page has the question that was sent. */
  const onPage = (flight: InFlight) => !!shown.current && holds(shown.current.turns, flight);
  const say = (err: unknown, mine: number) => {
    if (here(mine)) setFail(errText(err));
  };
  /** The core refused because the conversation is not as the page thought (409): its sentence is shown beside what was read again. */
  const refused = (err: unknown) => err instanceof ApiError && err.status === 409;

  useEffect(() => {
    const mine = ++view.current;
    show(null);
    setLoadFail(null);
    api.itemThread(id).then(
      (next) => put(next, mine),
      (err) => {
        if (!here(mine)) return;
        if (isGone(err)) itemGone(mine);
        else setLoadFail(errText(err));
      },
    );
  }, [id, again]);

  const turns = shownTurns(thread?.turns ?? [], sending);
  const last = turns.at(-1);
  const pending = turns.some((x) => x.status === "pending");

  // While an answer is awaited, ask what came of it. A failed read is asked again at the next turn of the clock; the
  // item gone meanwhile ends the wait.
  useEffect(() => {
    if (!thread || !pending) return;
    const mine = view.current;
    let over = false;
    let timer = 0;
    const next = () => {
      timer = window.setTimeout(async () => {
        try {
          const now = await api.itemThread(id);
          if (!over) put(now, mine);
        } catch (err) {
          if (!over && isGone(err)) return itemGone(mine);
        }
        if (!over) next();
      }, POLL_MS);
    };
    next();
    return () => {
      over = true;
      clearTimeout(timer);
    };
  }, [id, pending, thread === null]);

  // The newest turn stays in sight while the reader has not scrolled away from it.
  useEffect(() => {
    const el = transcript.current;
    if (el) settle(el, follow.current);
  }, [last?.id, last?.status, turns.length]);

  // "New conversation" asks first, under the turns. The question's buttons stay clear of the composer when the question
  // comes up and whenever the room for the transcript changes while it is asked: the keyboard, a line added over the box,
  // the screen turned.
  useLayoutEffect(() => {
    const el = transcript.current;
    if (!el || !confirming) return;
    confirmInSight(el);
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => confirmInSight(el));
    watch.observe(el);
    const asked = el.querySelector(".chat-after .confirm");
    if (asked) watch.observe(asked);
    return () => watch.disconnect();
  }, [confirming]);

  async function ask(ev?: Event) {
    ev?.preventDefault();
    const question = draft.trim();
    // While "new conversation" is deleting the old one, nothing is asked and the words stay in the box: a question sent
    // now would go to the conversation being deleted, and be lost with it. The gate is here and not only on the button:
    // Ctrl / ⌘ + Enter does not go through the button.
    if (!question || !thread || thread.unavailable || pending || flying.current || busy === "new") return;
    const mine = view.current;
    const after = thread.turns.at(-1)?.id ?? null;
    const before = unsent.current;
    const flight: InFlight = before && before.question === question && before.after === after ? before : { turn_id: crypto.randomUUID(), attempt: 1, question, after };
    unsent.current = null;
    fly(flight);
    setDraft("");
    setFail(null);
    setConfirming(false);
    followAgain();
    // The box keeps the keyboard, so the next question can be typed while this one is answered.
    box.current?.focus({ preventScroll: true });
    const back = () => {
      if (here(mine)) setDraft((d) => d || question);
    };
    try {
      const next = await api.sendThreadQuestion(id, { turn_id: flight.turn_id, after, question });
      landed(flight);
      put(next, mine);
      // Answered 200 and the question is not in what came back: the conversation was started anew elsewhere meanwhile.
      // What came back is shown as it is, nothing is said, and the question is the user's again.
      if (!holds(next.turns, flight)) back();
    } catch (err) {
      const now = await reread(err, mine, flight, unknown(err));
      if (!here(mine)) return;
      // Refused (409): what was read again is on the page, with the core's sentence; a question that is not in it is the user's again.
      if (refused(err)) {
        if (!now || !holds(now.turns, flight)) back();
        return say(err, mine);
      }
      // It is there after all (the request was cut, or its answer lost on the way): the conversation shows what came of
      // it, the answer, the wait or the core's "no answer", and nothing is said of the request.
      if (now ? holds(now.turns, flight) : onPage(flight)) return;
      // It is not, or the conversation could not be read in all that time: the question goes back into the box, to be
      // asked again as it is (under the same id, so it is recorded once).
      unsent.current = flight;
      back();
      say(err, mine);
    }
  }

  /** The last question again, when it failed or was stopped. It waits as a question does. */
  async function retry(turn: ThreadTurn) {
    if (!thread || pending || flying.current || busy !== null) return;
    const mine = view.current;
    const flight: InFlight = { turn_id: turn.id, attempt: turn.attempt + 1, question: turn.question, after: null };
    fly(flight);
    setFail(null);
    setConfirming(false);
    followAgain();
    try {
      const next = await api.updateThreadTurn(id, turn, "retry");
      landed(flight);
      put(next, mine);
    } catch (err) {
      const now = await reread(err, mine, flight, unknown(err));
      if (!here(mine)) return;
      // Asked again after all (the request was cut, or its answer lost): the conversation shows what came of it.
      if (refused(err) || !(now ? holds(now.turns, flight) : onPage(flight))) say(err, mine);
    }
  }

  /** The user keeps one answer: it becomes a note of this item, signed by the assistant that answered. */
  async function keep(turn: ThreadTurn) {
    if (busy !== null) return;
    const mine = view.current;
    setBusy(`keep:${turn.id}`);
    setFail(null);
    try {
      put(await api.updateThreadTurn(id, turn, "keep"), mine);
    } catch (err) {
      await reread(err, mine);
      say(err, mine);
    }
    if (alive.current) setBusy(null);
  }

  /**
   * A new conversation, after the user said so: this one is deleted, with a question that is still being answered.
   *
   * The delete is given `CLEAR_MS`; past it the request is taken back, so it cannot arrive later, after the user's next
   * question. A delete that failed or got no answer may have been carried out all the same, so what the page says is
   * decided by the conversation read again (given `CLEAR_MS` too, so the send button always comes back): the turns from
   * before are still there, and the page says it was not cleared; they are not, and it was cleared after all, with
   * nothing to say; it could not be read, and the page says only that, since it does not know which.
   */
  async function startNew() {
    if (busy !== null) return;
    const mine = view.current;
    const before = new Set((thread?.turns ?? []).map((x) => x.id));
    if (flying.current) before.add(flying.current.turn_id);
    // Nothing that was asked before this may show again: an answer still on its way belongs to what was cleared.
    const cleared = (next: ItemThread) => {
      view.current++;
      fly(null);
      unsent.current = null;
      show(next);
      setConfirming(false);
    };
    setBusy("new");
    setFail(null);
    try {
      const next = await api.clearThread(id, CLEAR_MS);
      if (here(mine)) cleared(next);
    } catch (err) {
      if (isGone(err)) itemGone(mine);
      else {
        try {
          const now = await api.itemThread(id, CLEAR_MS);
          if (!here(mine)) return;
          if (now.turns.some((x) => before.has(x.id))) {
            put(now, mine);
            setFail(t("ask.not_cleared"));
          } else cleared(now);
        } catch (readErr) {
          if (isGone(readErr)) itemGone(mine);
          else say(readErr, mine);
        }
      }
    } finally {
      if (alive.current) setBusy(null);
    }
  }

  if (gone) return <Gone title={thread?.title} />;

  const open = !!thread && !thread.unavailable;
  const lastAnswered = turns.filter((x) => x.status === "answered" && x.answer).at(-1);
  const left = lastAnswered?.answer?.left_today;

  return (
    <main class="item-chat" ref={page} aria-label={t("thread.open")} data-testid="ask">
      <header class="chat-header">
        <div class="chat-inner">
          <a class="chat-back" href={`/item/${encodeURIComponent(id)}`} data-testid="ask-back">{t("thread.back")}</a>
          <h1>{thread?.title ?? t("thread.open")}</h1>
          {thread?.url && /^https?:\/\//i.test(thread.url) && (
            <div class="chat-context small">
              <a class="link" href={thread.url} target="_blank" rel="noopener noreferrer">{thread.site || t("action.original")}</a>
            </div>
          )}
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
          {!thread ? (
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
              {thread.unavailable && (
                <p class="quiet" role="status" data-testid="ask-unavailable">
                  {thread.unavailable === "off" ? t("ask.cannot") : t(`ask.unavailable.${thread.unavailable}`)}
                </p>
              )}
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
                          {t("ask.signed", { name: assistantName(x.answer.assistant.name) })} · {readSentence(x.answer.read, t)}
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
                        {t("ask.waiting")}
                      </p>
                    ) : (
                      <div class="chat-reply" data-testid="ask-failed">
                        {/* Why there is no answer is the core's to say (`failure`): the page writes no sentence of its own for it. */}
                        {(x.status === "stopped" || x.failure) && (
                          <p class="quiet small" role="status" data-testid="ask-failure">
                            {x.status === "stopped" ? t("ask.stopped") : x.failure}
                          </p>
                        )}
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
              {/* Under the turns, and scrolled with them: what a question takes with it to the model service (said before the
                  first question, on a page with no turn yet), how many are left today, and starting a new conversation. */}
              <div class="chat-after" data-testid="ask-after">
                <div class="chat-more">
                  {open && (
                    <p class="quiet small" id="ask-sent" data-testid="ask-sent">
                      {t("ask.sent")}
                    </p>
                  )}
                  {open && typeof left === "number" && left <= 10 && (
                    <p class="quiet small" data-testid="ask-left">
                      {t("ask.left", { n: left })}
                    </p>
                  )}
                  {/* A new conversation deletes this one, so it asks first. */}
                  {turns.length > 0 && !confirming && (
                    <button class="link small" type="button" disabled={busy !== null} onClick={() => setConfirming(true)} data-testid="ask-new">
                      {t("ask.new")}
                    </button>
                  )}
                </div>
                {confirming && (
                  <div class="confirm" role="alertdialog" aria-label={t("ask.new")} data-testid="ask-new-confirm">
                    <p class="bad small">{t("ask.new_confirm")}</p>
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
          {/* The old conversation is being deleted: said where the page says what came of a request, and gone with the wait. */}
          {open && busy === "new" && (
            <p class="quiet small" role="status" data-testid="ask-clearing">
              {t("ask.clearing")}
            </p>
          )}
          {open && (
            <>
              <form class="ask-form" onSubmit={ask}>
                <textarea
                  ref={box}
                  rows={2}
                  maxLength={maxQuestion}
                  value={draft}
                  placeholder={t("ask.placeholder")}
                  aria-label={t("ask.placeholder")}
                  aria-describedby="ask-sent chat-kept"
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
                {/* One question at a time: the next can be typed while the answer is awaited, and sent once it is there.
                    The same while the old conversation is being deleted: the box stays open, the button cannot be pressed. */}
                <button class="btn" type="submit" disabled={!draft.trim() || pending || busy === "new"} data-testid="ask-send">
                  {t("thread.send")}
                </button>
              </form>
              {/* Right under the box, always there while a question can be asked: where this conversation is kept. */}
              <p class="chat-kept" id="chat-kept" data-testid="chat-kept">
                {t("chat.kept")}
              </p>
            </>
          )}
        </div>
      </footer>
    </main>
  );
}
