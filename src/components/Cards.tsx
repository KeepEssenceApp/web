import type { ComponentChildren } from "preact";
import { useRef, useState } from "preact/hooks";
import { api } from "../api";
import { markWords } from "../destination";
import { focusBack, pressOf } from "../focus-back";
import { dateTime, shared, t } from "../i18n";
import { waitingLifeOf } from "../item-life";
import { isTouch, say, sayError } from "../lib";
import { destinationOf, forget, show, type Destination } from "../shown";
import { meta, refresh, session } from "../session";
import { createStore, useStore } from "../store";
import type { Analysis, Item, Signal } from "../types";
import { rowStage, type PendingChange } from "../today-rows";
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
/**
 * The changes that were pressed and that the lists have not read back from the core yet, by item: from the press until the
 * core has answered and the lists are told to read again (`settled` is that refresh). Today beside the panel puts them over
 * what it has read (`withPending`), so the row follows a press in the panel at once and a read asked meanwhile cannot undo it.
 */
export const pendingChanges = createStore<Record<string, PendingChange & { n: number }>>({});
let presses = 0;
/**
 * Shows a change before the core has answered. The core's answer (a reload) is what stays. It may give back the way to take
 * the change off the page again: that is called the moment the core refuses, so that a page beside a list takes its mark back
 * in the same instant as the list does, and not each when its own reload has answered.
 */
export type Optimistic = (id: string, change: Change) => void | (() => void);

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
  // `by`: the control of the item that was pressed, when it was a button (not a swipe, not the sentence's own way back).
  const step = (
    id: string,
    change: Change,
    call: () => Promise<unknown>,
    sentence: string,
    undo?: { change: Change; call: () => Promise<unknown>; sentence: string },
    place?: { label: string; at: number; to: Destination },
    by?: Element | null,
  ) => {
    // Something else is done with an item: a group's name pressed in an earlier sentence and not met yet is void.
    forget();
    // Read before the change is shown: showing it takes the pressed button off the page.
    const pressed = { press: pressOf(by), at: location.pathname + location.search, named: false };
    const takeBack = optimistic?.(id, change);
    lastChange.set((p) => ({ id, change, n: (p?.n ?? 0) + 1 }));
    // On its way: a second press on the same item before the first is answered adds to it, and the later answer is the one waited for.
    const mine = ++presses;
    pendingChanges.set((p) => ({ ...p, [id]: { change: { ...(p[id] && p[id].settled === undefined ? p[id].change : {}), ...change }, n: mine } }));
    // Taken: the press stays over the list until the list has been read for the refresh that `settle` starts next, the first
    // one asked after the answer. A read asked before the answer may still hold the state from before the write.
    const taken = () => pendingChanges.set((p) => (p[id]?.n === mine ? { ...p, [id]: { ...p[id], settled: refresh.get() + 1 } } : p));
    // Refused: nothing was written, so what the list has read is right as it is. The press goes at once, and with it what the
    // page that pressed had shown: both columns go back in the same instant, before either has read the core again.
    const refused = () => {
      pendingChanges.set((p) => {
        if (p[id]?.n !== mine) return p;
        const { [id]: _gone, ...rest } = p;
        return rest;
      });
      if (typeof takeBack === "function") takeBack();
    };
    const sent = call().then(
      () => {
        taken();
        settle();
        return true;
      },
      (err) => {
        // Reloading puts back what the core really has.
        refused();
        settle();
        sayError(err);
        // The button that was pressed went with the change that was shown, and the keyboard with it: it goes back to that
        // button, or to the item's row when the group's name was pressed since (internal-qa#145).
        focusBack(id, pressed, change.signal || change.in_queue ? "handled" : "open");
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
      place && {
        label: place.label,
        at: place.at,
        show: () => {
          pressed.named = true;
          show(place.to, id, sent);
        },
      },
    );
    return sent;
  };
  const leaveQueue = (id: string) => ({ change: { in_queue: false }, call: () => api.dequeue(id), sentence: t("queue.removed") });
  const clear = (id: string) => ({ change: { signal: null }, call: () => api.clearSignal(id), sentence: t("action.restored") });
  const mark = (id: string, signal: Signal, was?: Change, by?: Element | null) => {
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
      by,
    );
  };
  return {
    /** Straight into the queue (the swipe). */
    queue: (id: string) => step(id, { in_queue: true }, () => api.enqueue(id), t("today.queued"), leaveQueue(id)),
    /** The dialog already added it to the queue; `was` is what the item was marked before. */
    queued: (id: string, was?: Change) =>
      step(id, { in_queue: true, signal: null }, async () => void (was?.signal && (await api.clearSignal(id))), t("today.queued"), leaveQueue(id)),
    /** `by` (here and below): the button that was pressed. A swipe gives none. */
    notInterested: (id: string, was?: Change, by?: Element | null) => mark(id, "not_interested", was, by),
    seen: (id: string, was?: Change, by?: Element | null) => mark(id, "seen", was, by),
    /** The way back from seen, not interested or the queue. */
    restore: (id: string, was: Change, by?: Element | null) =>
      step(
        id,
        { signal: null, in_queue: false },
        async () => {
          if (was.signal) await api.clearSignal(id);
          if (was.in_queue) await api.dequeue(id);
        },
        was.in_queue ? t("queue.removed") : t("action.restored"),
        undefined,
        undefined,
        by,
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
      {/* `data-act`, `data-of`: which action of which item a button is, so that the keyboard finds the same button again when
          the core refuses and the button comes back (internal-qa#145). */}
      {was?.signal !== "not_interested" && (
        <button class="btn quiet small" type="button" data-act="not_interested" data-of={itemId} onClick={(ev) => act.notInterested(itemId, was, ev.currentTarget)}>
          {t("action.not_interested")}
        </button>
      )}
      {was?.signal !== "seen" && (
        <button class="btn quiet small" type="button" data-act="seen" data-of={itemId} onClick={(ev) => act.seen(itemId, was, ev.currentTarget)}>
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
  // Not sorted yet: how long it is kept is not decided, so no number of days is shown (QA #32).
  if (item.stage === "saved") facts.push(t("today.just_saved"));
  else if (item.dispatch_to) facts.push(t("today.given_to", { name: item.dispatch_to.name }));
  // Kept, the days left, its last day, or held by the deep-dive queue with no days left (web#82).
  const life = waitingLifeOf(item);
  if (life) facts.push(t(life.key, life.vars));
  return (
    <li class="waiting" data-item={item.id} {...opens(`/item/${item.id}`, selected)}>
      <KindIcon kind={item.kind} />
      <div>
        <a class="title-clip" href={`/item/${item.id}`} title={item.title}>{item.title}</a>
        <p class="quiet small">
          {[item.site, item.content_unavailable ? shared(rules?.content_unavailable) : null, reading, ...facts].filter(Boolean).join(" · ")}
        </p>
      </div>
    </li>
  );
}

/**
 * One item in Today's list beside the panel (the two-column layout, from 1100 px): the same row whether the item is not sorted yet,
 * is with the assistant that will analyse it, or is analysed. The title (one line), the source and the time it was saved, two lines
 * of preview and the state each have their place and their height, so the row is as high after its analysis lands as it was before,
 * and the rows under it do not move (internal-qa#145). The four fields of the analysis and the three actions are not here: they are in the
 * panel, for the selected item. On a touch screen a row with an analysis swipes as the card does (right: the queue, left: not
 * interested); a row without one has nothing to decide yet, as before.
 */
export function TodayRow({ item, act, selected = false }: { item: Item; act: ItemActions; selected?: boolean }) {
  const rules = useStore(meta)?.shared_rules;
  const a = item.analysis;
  const href = `/item/${item.id}`;
  const unavailable = shared(rules?.content_unavailable);
  // The video of the post is being read: the analysis waits for it, and the row says so (#103).
  const reading = item.video_state === "reading" ? shared(rules?.video?.reading) || null : null;
  // The preview is the start of the analysis's summary once there is one. Until then the list knows nothing of the item's text,
  // so the place holds the sentence the item's own page has there: nothing could be read, the video is being read, or not analysed yet.
  const preview = a
    ? ((a.unavailable ? a.summary || unavailable : a.summary) ?? "")
    : [item.content_unavailable ? unavailable : null, reading ?? t("item.not_analysed")].filter(Boolean).join(" ");
  // The state: who analysed it; or where it waits (not sorted yet, or with whom) and how long it is kept, as the lighter row said.
  const state: string[] = [];
  if (a) state.push(t("today.signed", { name: a.assistant.name }));
  else {
    if (item.stage === "saved") state.push(t("today.just_saved"));
    else if (item.dispatch_to) state.push(t("today.given_to", { name: item.dispatch_to.name }));
    const life = waitingLifeOf(item);
    if (life) state.push(t(life.key, life.vars));
  }
  const row = (
    <div class="today-row" data-item={item.id} data-stage={rowStage(item)} {...opens(href, selected)}>
      <KindIcon kind={item.kind} />
      <div class="today-row-text">
        <a class="title-clip" href={href} title={item.title}>{item.title}</a>
        <p class="today-row-line quiet small" data-part="source">
          {[item.site, t("item.saved_at", { when: dateTime(item.created_at, session.get().user?.timezone) })].filter(Boolean).join(" · ")}
        </p>
        <p class="today-row-preview" data-part="preview">{preview}</p>
        <p class="today-row-line quiet small" data-part="state">{state.join(" · ")}</p>
      </div>
    </div>
  );
  return <li>{a ? <Swipeable onRight={() => act.queue(item.id)} onLeft={() => act.notInterested(item.id)}>{row}</Swipeable> : row}</li>;
}
