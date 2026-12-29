import type { ComponentChildren } from "preact";
import { useRef, useState } from "preact/hooks";
import { api } from "../api";
import { markWords } from "../destination";
import { lang, shared, t } from "../i18n";
import { isTouch, said, say, sayError, still } from "../lib";
import { forgetLeft, leaveWithNotice, staysInQueue } from "../leaving-queue";
import { destinationOf, forget, show, type Destination } from "../shown";
import { queueEntryHref } from "../queue-card";
import { meta, refresh, session } from "../session";
import { createStore, useStore } from "../store";
import { isHandledMark, isStandInTitle, labelOf, markOf, secondOf, titleAddressOf, untitledKey, whenOf, whereOf, type Mark, type PendingChange } from "../today-list";
import type { Analysis, Item, Signal } from "../types";
import { opens } from "./Split";
import { Icon, VerdictMark, WaitMark } from "./ui";
import { useLeaving } from "../leave";

/** What an action changes on an item, as the lists and the item page see it. */
export interface Change {
  signal?: Signal | null;
  in_queue?: boolean;
}
/**
 * The last change the user made to an item, wherever it was pressed. A list that shows the same
 * item elsewhere on the screen (the daily digest beside the item's panel) follows it at once,
 * without waiting for the core (QA #74).
 */
export const lastChange = createStore<{ id: string; change: Change; n: number } | null>(null);
/**
 * The changes that were pressed and that the lists have not read back from the core yet, by item: from the press until
 * the core has answered and the lists are told to read again (`settled` is that refresh). Today puts them over what it
 * has read (`withPending`), so a card follows a press in the panel beside it at once and a read asked meanwhile cannot
 * undo it (web#245, gate 4).
 */
export const pendingChanges = createStore<Record<string, PendingChange & { n: number }>>({});
/**
 * The item that was dealt with last (marked, or put into the deep-dive queue), and the sentence said about it (`said`
 * is that notice). While that sentence stands, Today keeps the item's card where it was pressed; once it has gone, the
 * card goes under "Handled" (web#368).
 */
export const lastHandled = createStore<{ id: string; said: number } | null>(null);
let presses = 0;
/** Shows a change before the core has answered. The core's answer (a reload) is what stays. */
export type Optimistic = (id: string, change: Change) => void;

/**
 * The user's actions on one analysis or one line of a daily digest. Each is shown and said in
 * one sentence the moment it is pressed, then sent to the core; when the core refuses, what was
 * shown is taken back and the reason is said. Each can be restored.
 */
export function itemActions(after: () => void, optimistic?: Optimistic) {
  const settle = () => {
    after();
    refresh.set((n) => n + 1);
  };
  // `place`: the group the sentence says the item is in now (`to`), and where its name stands in the sentence (internal-qa#145).
  const step = (id: string, change: Change, call: () => Promise<unknown>, sentence: string, undo?: { change: Change; call: () => Promise<unknown>; sentence: string; label?: string; first?: () => void }, place?: { label: string; at: number; to: Destination }) => {
    // Something else is done with an item: a group's name pressed in an earlier sentence and not met yet is void.
    forget();
    forgetLeft(id);
    optimistic?.(id, change);
    lastChange.set((p) => ({ id, change, n: (p?.n ?? 0) + 1 }));
    // On its way: a second press on the same item before the first is answered adds to it, and the later answer is the
    // one waited for.
    const mine = ++presses;
    pendingChanges.set((p) => ({ ...p, [id]: { change: { ...(p[id] && p[id].settled === undefined ? p[id].change : {}), ...change }, n: mine } }));
    // Answered, yes or no: the press stays over the list until the list has been read for the refresh that `settle`
    // starts next, the first one asked after the answer. A read asked before the answer may still hold the state from
    // before the write.
    const answered = () => pendingChanges.set((p) => (p[id]?.n === mine ? { ...p, [id]: { ...p[id], settled: refresh.get() + 1 } } : p));
    const sent = call().then(
      () => {
        answered();
        settle();
        return true;
      },
      (err) => {
        // Reloading puts back what the core really has.
        answered();
        settle();
        sayError(err);
        return false;
      },
    );
    const notice = say(
      sentence,
      undo && {
        label: undo.label ?? t("action.restore"),
        // A restore pressed before the core answered waits for that answer first. The mark is being taken back from the
        // moment it is pressed: the group's name pressed before it leads nowhere any more.
        run: () => {
          forget();
          undo.first?.();
          void sent.then((ok) => ok && step(id, undo.change, undo.call, undo.sentence));
        },
      },
      false,
      // The name leads to the item's row once this very mark has its answer: at once when the list has the row already,
      // with the core's answer when the row comes later, and not at all when the core refuses.
      place && { label: place.label, at: place.at, show: () => show(place.to, id, sent) },
    );
    // Dealt with: the card stays in its place for as long as this sentence does.
    if (change.signal || change.in_queue) lastHandled.set({ id, said: notice });
    return sent;
  };
  const leaveQueue = (id: string) => ({ change: { in_queue: false }, call: () => api.dequeue(id), sentence: t("queue.removed") });
  const clear = (id: string) => ({ change: { signal: null }, call: () => api.clearSignal(id), sentence: t("action.restored") });
  const mark = (id: string, signal: Signal, was?: Change) => {
    // Where the item is found from now on: asked of the lists on the screen before the mark is shown, since showing it
    // moves the item. The sentence names that group, and the name is pressed to be taken to the item's row in it. With
    // no list that holds the item, the sentence is the one from before and names nothing (internal-qa#145).
    const to = destinationOf(id);
    const words = markWords(signal, to, t);
    // An item in the queue leaves it with the mark, and not before the sentence about the mark has gone (web#717):
    // until then "Undo" has only the mark to take back, and the item's row in the queue was never touched. An item
    // that was leaving already, marked a moment ago, goes on leaving with this sentence instead of that one.
    const leaves = staysInQueue(id) || !!was?.in_queue;
    // The mark first, and out of the queue when the core has answered that (web#687): a page that goes away between
    // the two, or a second request that is refused, leaves the item marked and in the queue. Taken out first, it
    // would be out of the queue with no mark, back among what Today has not dealt with.
    const sent = step(
      id,
      { signal, in_queue: false },
      async () => {
        await api.signal(id, signal);
      },
      words.text,
      leaves ? { ...clear(id), change: { signal: null, in_queue: true }, first: () => void staysInQueue(id) } : clear(id),
      to && words.place ? { ...words.place, to } : undefined,
    );
    const notice = said.get()?.id;
    if (leaves && notice !== undefined) leaveWithNotice(id, notice, sent, settle);
    return sent;
  };
  return {
    /** Straight into the queue (the swipe). */
    queue: (id: string) => {
      // Leaving the queue and not gone yet (web#717): it stays, and there is nothing to ask of the queue.
      const stays = staysInQueue(id);
      return step(id, { in_queue: true }, async () => void (stays || (await api.enqueue(id))), t("today.queued"), leaveQueue(id));
    },
    /**
     * "Deep dive", pressed once (web#286): into the queue at once, with nothing to choose first. The sentence has
     * "Undo", which takes it out again. `was` is what the item was marked before: that mark goes, once the core has
     * the item in the queue (web#665). A page that goes away between the two requests leaves the item in the queue
     * with its mark; taken away first, the mark would be gone and the item in no queue.
     */
    dive: (id: string, was?: Change) => {
      // Pressed on an item that is leaving the queue and has not left it yet (web#717): it stays where it was in the
      // queue. Nothing is asked of the queue, and the mark goes as it does for any other item.
      const stays = staysInQueue(id);
      return step(
        id,
        { in_queue: true, signal: null },
        async () => {
          if (stays) return void (was?.signal && (await api.clearSignal(id)));
          await api.enqueue(id);
          if (was?.signal) await api.clearSignal(id);
        },
        t("today.queued"),
        { ...leaveQueue(id), label: t("saved.undo") },
      );
    },
    notInterested: (id: string, was?: Change) => mark(id, "not_interested", was),
    seen: (id: string, was?: Change) => mark(id, "seen", was),
    /** The way back from seen, not interested or the queue. */
    restore: (id: string, was: Change) => {
      // While the item is leaving the queue and has not left it yet, this is the "Undo" of the sentence that says so
      // (web#717): the mark is taken back, and the item is in the queue as it was.
      const stays = staysInQueue(id);
      return step(
        id,
        { signal: null, in_queue: stays },
        async () => {
          if (was.signal) await api.clearSignal(id);
          if (was.in_queue && !stays) await api.dequeue(id);
        },
        was.in_queue && !stays ? t("queue.removed") : t("action.restored"),
      );
    },
  };
}
export type ItemActions = ReturnType<typeof itemActions>;

/** On touch screens a card swipes: right adds to the deep-dive queue, left is not interested. */
export function Swipeable({ onRight, onLeft, children }: { onRight: () => void; onLeft: () => void; children: ComponentChildren }) {
  const [dx, setDx] = useState(0);
  // `dx` moves the card; `last` is the same distance kept outside rendering, so that a quick
  // swipe that ends before the next render is still measured correctly.
  const start = useRef<{ x: number; y: number; locked: boolean | null } | null>(null);
  const last = useRef(0);
  if (!isTouch()) return <>{children}</>;
  const end = () => {
    const d = last.current;
    start.current = null;
    last.current = 0;
    setDx(0);
    if (d > 96) onRight();
    else if (d < -96) onLeft();
  };
  return (
    <div class="swipe" data-swipe={dx > 0 ? "queue" : dx < 0 ? "no" : undefined}>
      <div class="swipe-under" aria-hidden="true">
        <span class="swipe-queue">{dx > 0 && t("today.swipe_queue")}</span>
        <span class="swipe-no">{dx < 0 && t("today.swipe_no")}</span>
      </div>
      <div
        class="swipe-top"
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: start.current ? "none" : undefined }}
        onTouchStart={(ev) => {
          const p = ev.touches[0];
          start.current = { x: p.clientX, y: p.clientY, locked: null };
          last.current = 0;
        }}
        onTouchMove={(ev) => {
          const s = start.current;
          if (!s) return;
          const p = ev.touches[0];
          const mx = p.clientX - s.x;
          const my = p.clientY - s.y;
          if (s.locked === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) s.locked = Math.abs(mx) > Math.abs(my);
          if (s.locked) {
            last.current = mx;
            setDx(mx);
          }
        }}
        onTouchEnd={end}
        onTouchCancel={() => {
          start.current = null;
          last.current = 0;
          setDx(0);
        }}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * The three actions, in one order wherever they stand (web#284): not interested, seen, deep dive. The one to press,
 * "Deep dive", is last: at the right end of a row, and on a line of its own, the whole width, where a row cannot hold
 * the three. `was` is the item's current state on the item page: the action that led to it is left out there (the state
 * itself is shown next to its way back), the others stay. An item in the queue has both marks whatever mark it carries:
 * its state's line says only that it is in the queue, and the mark it was given before it could be taken out is
 * pressed again to finish that (web#717). `lead` stands at the left end of the row, before the three
 * (the way to the original page, in the panel beside a list).
 *
 * "Deep dive" is pressed once (web#286): the item is in the queue, and nothing is asked first. In the queue already,
 * the button stays where it is and says so, on a fainter ground; pressed, it opens this item's entry of the queue
 * (cto, web#286 c8105686554), the same wherever the three stand. The way out is the state's line, and the sentence's "Undo".
 */
export function Actions({ itemId, act, was, lead }: { itemId: string; act: ItemActions; was?: Change; lead?: ComponentChildren }) {
  return (
    <div class="actions" data-of={itemId}>
      {lead}
      {(was?.in_queue || was?.signal !== "not_interested") && (
        <button class="btn quiet" type="button" data-act="not_interested" onClick={() => act.notInterested(itemId, was)}>
          <Icon name="no" />
          {t("action.not_interested")}
        </button>
      )}
      {(was?.in_queue || was?.signal !== "seen") && (
        <button class="btn quiet" type="button" data-act="seen" onClick={() => act.seen(itemId, was)}>
          <Icon name="tick" />
          {t("action.seen")}
        </button>
      )}
      {was?.in_queue ? (
        <a class="btn quiet" href={queueEntryHref(itemId)} data-act="deep_dive" data-queued="">
          <Icon name="dig" />
          {t("action.in_queue")}
        </a>
      ) : (
        <button class="btn" type="button" data-act="deep_dive" onClick={() => act.dive(itemId, was)}>
          <Icon name="dig" />
          {t("action.deep_dive")}
        </button>
      )}
    </div>
  );
}

/**
 * The four fixed fields of an analysis, in their fixed order, and the related hint. `beside`: the verdict and the key
 * fact stand in the narrow column beside the reading (a very wide screen, web#285) and are left out here. `notHad`: why
 * nothing of the item was had, where the core says why (web#415): an analysis that says only "could not be read" then
 * says that reason's sentence, not its own. Only the item's page gives it.
 */
export function AnalysisFields({ a, beside = false, notHad }: { a: Analysis; beside?: boolean; notHad?: { reason: string; said: string } }) {
  const rules = useStore(meta)?.shared_rules;
  return (
    <>
      {a.unavailable ? (
        <p class="summary" data-reason={notHad?.reason}>{notHad?.said ?? (a.summary || shared(rules?.content_unavailable))}</p>
      ) : (
        <dl class="fields">
          <div>
            <dt>{t("field.summary")}</dt>
            <dd class="summary">{a.summary}</dd>
          </div>
          {a.key_fact && !beside && (
            <div>
              <dt>{t("field.key_fact")}</dt>
              <dd>{a.key_fact}</dd>
            </div>
          )}
          {/* The field is always there (A11: four fixed fields). An analysis that came back without a key point says so; none is made up (QA #69). */}
          <div>
            <dt>{t("field.points")}</dt>
            <dd>
              {a.points?.length ? (
                <ul class="points">
                  {a.points.slice(0, 3).map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              ) : (
                <span class="quiet" data-testid="points-none">
                  {t("field.points_none")}
                </span>
              )}
            </dd>
          </div>
          {a.verdict && !beside && (
            <div>
              <dt>{t("field.verdict")}</dt>
              <dd>
                <VerdictMark verdict={a.verdict} />
              </dd>
            </div>
          )}
        </dl>
      )}
      {a.related_hint && (
        <div class="related">
          <span class="label">{t("field.related")}</span>
          <p data-testid="related-hint">{a.related_hint}</p>
        </div>
      )}
    </>
  );
}

/**
 * What a card's label says. Handled: how, in the words the actions have. Otherwise one of the four that say how far the
 * item got. An analysed item that has a verdict says the verdict alone (the core's words: "Worth a deep dive"), not
 * "Analysed" before it: a verdict is only there once the item is analysed, and the title needs the room (user
 * experience on web#249, gate 9). "Analysed" is for an analysis without a verdict.
 */
export function labelWordsOf(mark: Mark, rules: ReturnType<typeof meta.get>): string {
  switch (mark) {
    case "queued":
      return t("digest.in_queue");
    case "seen":
      return t("action.seen");
    case "not_interested":
      return t("action.not_interested");
    case "unreadable":
    case "working":
    case "received":
    case "analysed":
      return t(`today.label.${mark}`);
    default: {
      const verdict = shared(rules?.shared_rules.verdicts[mark]);
      return verdict || t("today.label.analysed");
    }
  }
}

/**
 * Today's cards, one for each item of the list, in the list's order (web#245). Drawn again only when the list, the
 * moment, the actions or the item open beside the list change: not for a key pressed in the search (web#247, gate 5).
 * Which cards the search leaves out is marked on the rows by the page itself (`data-out`, see `Today`), and is not
 * known here.
 */
export const TodayCards = still(function TodayCards({ list, now, act, selected }: { list: readonly Item[]; now: number; act: ItemActions; selected?: string }) {
  return (
    <>
      {list.map((i) => (
        <TodayCard key={i.id} item={i} now={now} act={act} selected={i.id === selected} />
      ))}
    </>
  );
});

/**
 * What was dealt with, under Today's line "Handled" (web#368): one line for each item, lower than a card. The title at
 * the left, cut with an ellipsis; at the right, in small words, what the user marked it, and after that the days an item
 * in the deep-dive queue has left when they are fewer than three (" · 2 days left"). The whole line is the link,
 * and opens what a card opens. Drawn again only when the list or the item open beside it change.
 */
export const HandledRows = still(function HandledRows({ list, now, selected }: { list: readonly Item[]; now: number; selected?: string }) {
  const about = useStore(meta);
  return (
    <>
      {list.map((i) => {
        const { mark, title, where, whereWords } = cardWordsOf(i, now, about);
        const href = `/item/${i.id}`;
        // In the deep-dive queue with fewer than three days left: the days follow what it was marked. Which words, and
        // when, is the card's own rule (`whereOf`): one or two days; an item the queue holds at no days has none.
        const left = mark === "queued" && where?.is === "life" ? whereWords : null;
        return (
          <li key={i.id} class="today-row tdone-row" data-item={i.id} data-mark={mark} data-label="handled" data-handled="">
            <a class="tdone" href={href} draggable={false} {...opens(href, i.id === selected)}>
              <span class="tdone-title" title={title}>{title}</span>
              <span class="tdone-note">
                <span class="tdone-mark" data-testid="mark">{t("action.you_marked", { what: labelWordsOf(mark, about) })}</span>
                {left && <span class="tdone-left" data-testid="left"> · {left}</span>}
              </span>
            </a>
          </li>
        );
      })}
    </>
  );
});

/** The five labels that have a colour (`--ke-st-*`); every other label is words alone. */
export type Tone = "received" | "working" | "known" | "worth" | "failed";

/** Which colour a mark's label has, if any. "Skippable", "analysed" and what the user handled have none. */
export const toneOf = (mark: Mark): Tone | undefined =>
  mark === "received" || mark === "working" ? mark : mark === "unreadable" ? "failed" : mark === "good_to_know" ? "known" : mark === "worth_deep_dive" ? "worth" : undefined;

/** The label's icon, 12 px, in the label's colour. "Being analysed" has the moving mark in its place. */
function ToneIcon({ tone }: { tone: Tone }) {
  // The moving mark: still when the system asks for less motion; the words stay.
  if (tone === "working") return <WaitMark as="tlabel-run" />;
  return (
    <svg class="tlabel-icon" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      {/* Received: an arrow down into a tray. */}
      {tone === "received" && <path d="M6 1.5v6M3.5 5.25L6 7.75l2.5-2.5M1.75 8.5v2h8.5v-2" />}
      {/* Good to know: a tick in a circle. */}
      {tone === "known" && <path d="M6 1a5 5 0 100 10A5 5 0 006 1zM3.75 6.25l1.5 1.5 3-3.25" />}
      {/* Worth a deep dive: an arrow that digs down to a line. */}
      {tone === "worth" && <path d="M6 1.25v6.5M3.25 5L6 7.75 8.75 5M2 10.75h8" />}
      {/* Could not be analysed: "!" in a circle. */}
      {tone === "failed" && <path d="M6 1a5 5 0 100 10A5 5 0 006 1zM6 3.5v3M6 8.5v.01" />}
    </svg>
  );
}

/**
 * The label at the right end of a list card's last line. With a `tone` it is an icon, the words and a faint fill in
 * that colour; without one it is the words alone. `done`: a tick before the words (what the user handled).
 */
export function CardLabel({ tone, done, children }: { tone?: Tone; done?: boolean; children: ComponentChildren }) {
  return (
    <span class="tlabel" data-tone={tone} data-testid="mark">
      {tone && <ToneIcon tone={tone} />}
      {done && <i class="tlabel-done" aria-hidden="true" />}
      {children}
    </span>
  );
}

/**
 * The list card (web#281): four blocks, the same wherever a list has cards (Today, the notes, the deep-dive queue).
 * The title, one line, cut with an ellipsis; what it is about, at most two lines and always two lines high; and the last
 * line, `meta` at the left (when, where) and `label` at the right. Every card is the same height. The whole card is the
 * link; nothing else on it is pressed.
 *
 * `selected`: the card is open beside the list (a wide screen): a dark frame. `edge`: the thin gold line of "worth a
 * deep dive". A card can have both. `aboutIs` names what the second block holds, for the checks. `picture`: a small
 * picture at the left of the first two blocks (a picture in the deep-dive queue, web#286); the card is no higher for it.
 */
export function ListCard({ href, title, titleIs, about, aboutIs, meta, label, selected = false, edge = false, picture }: { href: string; title: string; titleIs?: string; about: ComponentChildren; aboutIs?: string; meta: ComponentChildren; label: ComponentChildren; selected?: boolean; edge?: boolean; picture?: ComponentChildren }) {
  return (
    <a class="tcard" href={href} draggable={false} data-edge={edge ? "" : undefined} data-pic={picture ? "" : undefined} {...opens(href, selected)}>
      {picture}
      <span class="tcard-title" title={title} data-title={titleIs}>{title}</span>
      <span class="tcard-about" data-second={aboutIs}>{about}</span>
      <span class="tcard-foot">
        <span class="tcard-meta">{meta}</span>
        {label}
      </span>
    </a>
  );
}

/**
 * One item of Today (web#245, web#281): the same card for every item, whatever became of it: the list card, with the
 * time of saving and the site on its last line and, at the right end, one label that says how far the item got. What
 * each block says is decided in `today-list.ts`.
 *
 * `now` is the moment the list is drawn for: the time of saving is read against it.
 * `act` is there for a card that can be swiped (an analysis nobody handled yet): right into the deep-dive queue, left
 * not interested, as before.
 */
export function TodayCard({ item, now, act, selected = false }: { item: Item; now: number; act: ItemActions; selected?: boolean }) {
  const mark = markOf(item);
  // A card that was dealt with goes to the line under the list: its room closes, it is not gone in one jump.
  const going = useLeaving(() => (isHandledMark(mark) ? "row" : null));
  return (
    <li class="today-row" ref={going} data-item={item.id} data-mark={mark} data-label={labelOf(mark)} data-handled={isHandledMark(mark) ? "" : undefined}>
      <TodayCardFace item={item} now={now} act={act} selected={selected} />
    </li>
  );
}

/**
 * What a card of Today says, in words: the card draws them, and the card that comes up for the item on a phone says
 * the same ones (web#284). `about` is what the core says of itself (its rules), `now` the moment the list is drawn for.
 */
export function cardWordsOf(item: Item, now: number, about: ReturnType<typeof meta.get>) {
  const rules = about?.shared_rules;
  const mark = markOf(item);
  // A title that only stands in for one (the host, the kind's name): a link that waits or could not be read shows its
  // address there; anything else is said the way a notification says it.
  const address = titleAddressOf(item, rules?.content_unavailable);
  const title = address ?? ((isStandInTitle(item, rules?.content_unavailable) && shared(rules?.notifications[untitledKey(item.kind)])) || item.title);
  // The sentence about a video being read is the core's; a core that does not read videos has none, and no such item.
  const video = shared(rules?.video?.reading);
  const second = secondOf(video ? item : { ...item, video_state: null });
  const line2 = second.is === "summary" || second.is === "address" ? second.text : second.is === "video" ? video : t(`today.${second.is}`);
  const where = whereOf(item);
  const whereWords = !where ? null : where.is === "site" ? where.text : t(where.life.key, where.life.vars);
  const when = whenOf(item.created_at, now, session.get().user?.timezone, lang() === "zh" ? "zh-CN" : "en-GB");
  const whenWords =
    when.is === "just_now" ? t("common.just_now") : when.is === "minutes" ? t("today.when.minutes", { n: when.n }) : when.is === "date" ? when.date : t(`today.when.${when.is}`, { time: when.time });
  return { mark, title, address, second, line2, where, whereWords, whenWords };
}

/** What is on the card. Drawn again only when the item, the moment, the actions or "open beside the list" change. */
const TodayCardFace = still(function TodayCardFace({ item, now, act, selected }: { item: Item; now: number; act: ItemActions; selected: boolean }) {
  const about = useStore(meta);
  const { mark, title, address, second, line2, where, whereWords, whenWords } = cardWordsOf(item, now, about);
  const card = (
    <ListCard
      href={`/item/${item.id}`}
      title={title}
      titleIs={address ? "address" : undefined}
      about={line2}
      aboutIs={second.is}
      selected={selected}
      edge={mark === "worth_deep_dive"}
      meta={
        <>
          <span class="tcard-when">{whenWords}</span>
          {whereWords && <span class="tcard-sep" aria-hidden="true">·</span>}
          {whereWords && <span class="tcard-where" data-where={where!.is}>{whereWords}</span>}
        </>
      }
      label={
        <CardLabel tone={toneOf(mark)} done={isHandledMark(mark)}>
          {labelWordsOf(mark, about)}
        </CardLabel>
      }
    />
  );
  // Only an analysis nobody handled yet is swiped, as before: an item not analysed has nothing to judge by, and a
  // handled one is taken back on its own page.
  const swipes = !!item.analysis && !isHandledMark(mark);
  return swipes ? (
    <Swipeable onRight={() => act.queue(item.id)} onLeft={() => act.notInterested(item.id)}>
      {card}
    </Swipeable>
  ) : (
    card
  );
});
