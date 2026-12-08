import { Fragment, type ComponentChildren } from "preact";
import { useRef, useState } from "preact/hooks";
import { api } from "../api";
import { markWords } from "../destination";
import { shared, t } from "../i18n";
import { waitingLifeOf } from "../item-life";
import { isTouch, say, sayError } from "../lib";
import { destinationOf, forget, show, type Destination } from "../shown";
import { meta, refresh } from "../session";
import { createStore, useStore } from "../store";
import type { Analysis, Item, Signal } from "../types";
import { DeepDive } from "./DeepDive";
import { opens } from "./Split";
import { KindIcon, VerdictMark } from "./ui";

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
  const step = (id: string, change: Change, call: () => Promise<unknown>, sentence: string, undo?: { change: Change; call: () => Promise<unknown>; sentence: string }, place?: { label: string; at: number; to: Destination }) => {
    // Something else is done with an item: a group's name pressed in an earlier sentence and not met yet is void.
    forget();
    optimistic?.(id, change);
    lastChange.set((p) => ({ id, change, n: (p?.n ?? 0) + 1 }));
    const sent = call().then(
      () => {
        settle();
        return true;
      },
      (err) => {
        // Reloading puts back what the core really has.
        settle();
        sayError(err);
        return false;
      },
    );
    say(
      sentence,
      undo && {
        label: t("action.restore"),
        // A restore pressed before the core answered waits for that answer first. The mark is being taken back from the
        // moment it is pressed: the group's name pressed before it leads nowhere any more.
        run: () => {
          forget();
          void sent.then((ok) => ok && step(id, undo.change, undo.call, undo.sentence));
        },
      },
      false,
      // The name leads to the item's row once this very mark has its answer: at once when the list has the row already,
      // with the core's answer when the row comes later, and not at all when the core refuses.
      place && { label: place.label, at: place.at, show: () => show(place.to, id, sent) },
    );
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
    return step(
      id,
      { signal, in_queue: false },
      async () => {
        if (was?.in_queue) await api.dequeue(id);
        await api.signal(id, signal);
      },
      words.text,
      clear(id),
      to && words.place ? { ...words.place, to } : undefined,
    );
  };
  return {
    /** Straight into the queue (the swipe). */
    queue: (id: string) => step(id, { in_queue: true }, () => api.enqueue(id), t("today.queued"), leaveQueue(id)),
    /** The dialog already added it to the queue; `was` is what the item was marked before. */
    queued: (id: string, was?: Change) =>
      step(id, { in_queue: true, signal: null }, async () => void (was?.signal && (await api.clearSignal(id))), t("today.queued"), leaveQueue(id)),
    notInterested: (id: string, was?: Change) => mark(id, "not_interested", was),
    seen: (id: string, was?: Change) => mark(id, "seen", was),
    /** The way back from seen, not interested or the queue. */
    restore: (id: string, was: Change) =>
      step(
        id,
        { signal: null, in_queue: false },
        async () => {
          if (was.signal) await api.clearSignal(id);
          if (was.in_queue) await api.dequeue(id);
        },
        was.in_queue ? t("queue.removed") : t("action.restored"),
      ),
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
 * The three actions. `was` is the item's current state on the item page: the action that led to
 * it is left out there (the state itself is shown next to its way back), the others stay.
 */
export function Actions({ itemId, act, onSheet, was }: { itemId: string; act: ItemActions; onSheet: () => void; was?: Change }) {
  return (
    <div class="actions">
      {!was?.in_queue && (
        <button class="btn small" type="button" onClick={onSheet}>
          {t("action.deep_dive")}
        </button>
      )}
      {was?.signal !== "not_interested" && (
        <button class="btn quiet small" type="button" onClick={() => act.notInterested(itemId, was)}>
          {t("action.not_interested")}
        </button>
      )}
      {was?.signal !== "seen" && (
        <button class="btn quiet small" type="button" onClick={() => act.seen(itemId, was)}>
          {t("action.seen")}
        </button>
      )}
    </div>
  );
}

/** The four fixed fields of an analysis, in their fixed order, and the related hint. */
export function AnalysisFields({ a }: { a: Analysis }) {
  const rules = useStore(meta)?.shared_rules;
  return (
    <>
      {a.unavailable ? (
        <p class="summary">{a.summary || shared(rules?.content_unavailable)}</p>
      ) : (
        <dl class="fields">
          <div>
            <dt>{t("field.summary")}</dt>
            <dd class="summary">{a.summary}</dd>
          </div>
          {a.key_fact && (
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
          {a.verdict && (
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

/** One analysis: four fixed fields, the related hint when there is one, three actions. */
export function AnalysisCard({ item, act, selected = false }: { item: Item; act: ItemActions; selected?: boolean }) {
  const [sheet, setSheet] = useState(false);
  const a = item.analysis!;
  return (
    <>
    <Swipeable onRight={() => act.queue(item.id)} onLeft={() => act.notInterested(item.id)}>
      {/* A div with the article role: the opened item beside the list is the page's <article>. */}
      <div class="card analysis" role="article" data-item={item.id} {...opens(`/item/${item.id}`, selected)}>
        <header class="card-head">
          <KindIcon kind={item.kind} />
          <h3>
            <a class="title-clip" href={`/item/${item.id}`} title={item.title}>{item.title}</a>
          </h3>
          {item.url && (
            <a class="corner link" href={item.url} target="_blank" rel="noopener noreferrer">
              {t("action.original")}
            </a>
          )}
        </header>
        {item.site && <p class="quiet small">{item.site}</p>}
        <AnalysisFields a={a} />
        <footer class="card-foot">
          <Actions itemId={item.id} act={act} onSheet={() => setSheet(true)} />
          <span class="quiet small signed">{t("today.signed", { name: a.assistant.name })}</span>
        </footer>
      </div>
    </Swipeable>
    {sheet && <DeepDive itemId={item.id} onClose={() => setSheet(false)} onQueued={() => act.queued(item.id)} />}
    </>
  );
}

/** An item nobody has analysed yet: the same card, lighter. */
export function WaitingRow({ item, selected = false }: { item: Item; selected?: boolean }) {
  const rules = useStore(meta)?.shared_rules;
  const facts: string[] = [];
  // The video of the post is being read: the analysis waits for it, and the row says so (#103).
  const reading = item.video_state === "reading" ? shared(rules?.video?.reading) || null : null;
  // Received, and where it is: being worked on, or being read (web#139). The row names no assistant, whether one has
  // the item or not: who reads it is on the item's own page. Not sorted yet: how long it is kept is not decided, so no
  // number of days is shown (QA #32).
  facts.push(t(item.stage === "saved" ? "today.received_working" : "today.received_reading"));
  // Kept, the days left, its last day, or held by the deep-dive queue with no days left (web#82).
  const life = waitingLifeOf(item);
  if (life) facts.push(t(life.key, life.vars));
  const parts = [item.site, item.content_unavailable ? t("today.unreadable") : null, reading, ...facts].filter(
    (part): part is string => !!part,
  );
  return (
    <li class="waiting" data-item={item.id} {...opens(`/item/${item.id}`, selected)}>
      <KindIcon kind={item.kind} />
      <div>
        <a class="title-clip" href={`/item/${item.id}`} title={item.title}>{item.title}</a>
        <p class="quiet small facts">
          {/* A short word among the row's facts: the whole sentence is the item page's. Each fact (the site, where it
              is, how long it is kept) is one piece that goes to the next line whole when the line has no room for it:
              "30 days left" is never cut after "days" (web#139). The dot stays with the fact before it, and the text
              of the line reads as it did: the facts with " · " between them. */}
          {parts.map((part, n) => (
            <Fragment key={n}>
              {n > 0 && " "}
              <span class="fact">{n < parts.length - 1 ? `${part} ·` : part}</span>
            </Fragment>
          ))}
        </p>
      </div>
    </li>
  );
}
