import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { stamped, useRestLeft } from "../leaving-queue";
import { useEntering } from "../enter";
import { api } from "../api";
import { Actions, Swipeable, itemActions, lastChange, type ItemActions } from "../components/Cards";
import { opens } from "../components/Split";
import { Icon, Loading, State, Unreadable } from "../components/ui";
import { dealtWithInRest, inDigest } from "../destination";
import { cameAttrs, useCame } from "../desk";
import { dayIn } from "../digest-desk";
import type { OpenDigest } from "../digest-days";
import { lang, shared, t } from "../i18n";
import { assistantName } from "../assistant-name";
import { go } from "../router";
import { useBusy, useLoad } from "../lib";
import { digestUnread, meta, refresh, session } from "../session";
import { useDestinations, useShown } from "../shown";
import { useStore } from "../store";
import type { Digest, DigestRest, DigestWorth, Signal, Status } from "../types";
import { rowUnreadable } from "../unreadable";
import { DigestEmpty, emptyKindOf } from "./DigestEmpty";

/** Where a line's item opens: beside its day's digest when the digest is in the calendar's panel (`beside`), on its own page otherwise. */
const itemHref = (id: string, beside?: string) => (beside ? `${beside}?item=${encodeURIComponent(id)}` : `/item/${id}`);

/**
 * A line whose item is gone: deleted, or its term ran out (ticket 997; user experience, c8303559524). One sentence
 * where the title stood, in the secondary colour, and nothing else: not the title the line had (a core from before
 * core ticket 149 still sends it), not the digest's sentence about the item, no verdict, no site, no button. It
 * cannot be pressed and does not take the keyboard. The same among those worth a deep dive as among the rest:
 * `row`, on a phone, where a line of the rest is a row.
 */
function GoneLine({ id, as: Tag, row }: { id: string; as: "li" | "div"; row?: boolean }) {
  const said = <span class="rest-title" data-testid="row-gone">{t("digest.item_deleted")}</span>;
  return (
    <Tag class="rest-line is-gone" data-item={id}>
      {row ? <span class="rest-row is-gone">{said}</span> : said}
    </Tag>
  );
}

function WorthCard({ w, act, beside, selected, phone }: { w: DigestWorth; act: ItemActions; beside?: string; selected: boolean; phone?: string }) {
  const rules = useStore(meta)?.shared_rules;
  const href = itemHref(w.item_id, beside ?? phone);
  const site = (w.site ?? "").trim();
  if (w.available === false) return <GoneLine id={w.item_id} as="div" row={!!phone} />;
  const card = (
    <article class="card worth" data-item={w.item_id} {...opens(beside ? href : null, selected)}>
      {/* A phone's card is under "Worth a deep dive" already: where the verdict stood is the site the item came from,
          and nothing when there is none (ticket 904). */}
      {phone && (site || rowUnreadable(w)) && (
        <p class="quiet small card-site">
          {site && <span data-testid="row-site">{site}</span>}
          {site && rowUnreadable(w) && " · "}
          {rowUnreadable(w) && <Unreadable />}
        </p>
      )}
      {w.title && <h3><a class="title-clip" href={href} title={w.title} data-from-digest={phone ? "" : undefined}>{w.title}</a></h3>}
      <p class="summary">{w.line}</p>
      {!phone && (
        <p class="quiet small">
          {shared(rules?.verdicts[w.verdict ?? "worth_deep_dive"])}
          {/* The card has the digest's line about the item, not the item's analysis: that it could not be read is said here. */}
          {rowUnreadable(w) && <>{" · "}<Unreadable /></>}
        </p>
      )}
      <Actions itemId={w.item_id} act={act} />
    </article>
  );
  return (
    <>
      <Swipeable onRight={() => act.queue(w.item_id)} onLeft={() => act.notInterested(w.item_id)}>
        {card}
      </Swipeable>
    </>
  );
}

function RestLine({ r, onRestore, beside, selected }: { r: DigestRest; onRestore: () => void; beside?: string; selected: boolean }) {
  if (r.available === false) return <GoneLine id={r.item_id} as="li" />;
  const why = r.in_queue ? t("digest.in_queue") : r.signal === "not_interested" ? t("action.not_interested") : r.signal === "seen" ? t("action.seen") : null;
  // What the user did with it, said as such: it is not the assistant's verdict (QA #68).
  const shown = why && !r.in_queue ? t("action.you_marked", { what: why }) : why;
  return (
    <li class="rest-line" data-item={r.item_id} {...opens(beside ? itemHref(r.item_id, beside) : null, selected)}>
      {/* Beside the digest a line opens its item; on a narrow screen the line is only a line. */}
      <span class="rest-title">{beside ? <a href={itemHref(r.item_id, beside)}>{r.title}</a> : r.title}</span>
      {rowUnreadable(r) && <Unreadable />}
      {shown && <span class="quiet small" data-testid="rest-state">{shown}</span>}
      {r.can_restore && (
        <button class="link" type="button" onClick={onRestore} title={why ? t("action.restore_hint", { what: why }) : undefined}>
          {t("action.restore")}
        </button>
      )}
    </li>
  );
}

/**
 * A line of the rest on a phone (ticket 904): one row, 48 high, that opens the item. At its end what was done with
 * the item, or the site it came from when nothing was. A row whose item is gone is `GoneLine`. What was done with an
 * item can be taken back here as before, with the button after the row.
 */
function RestRow({ r, to, onRestore }: { r: DigestRest; to: string; onRestore: () => void }) {
  if (r.available === false) return <GoneLine id={r.item_id} as="li" row />;
  const why = r.in_queue ? t("digest.in_queue") : r.signal === "not_interested" ? t("action.not_interested") : r.signal === "seen" ? t("action.seen") : null;
  // What the person did with it is said as theirs, not the assistant's verdict (QA #68). In English that sentence
  // took the room of the title on a phone, and the title is what the item is known by: there the row says the mark
  // alone, "Not interested" or "Seen" (web#913). Chinese says the whole sentence. In both the mark is said whole
  // at the row's end and the title is cut in the room that is left (tickets 970 and 985: at 360 and 320 wide the
  // Chinese sentence was the one cut).
  const marked = !!why && !r.in_queue;
  const alone = marked && lang() === "en";
  const shown = marked && !alone ? t("action.you_marked", { what: why }) : why;
  const site = !shown ? (r.site ?? "").trim() : "";
  const inner = (
    <>
      <span class="rest-title" title={r.title}>{r.title}</span>
      {rowUnreadable(r) && <Unreadable />}
      {shown && <span class="quiet small" data-testid="rest-state">{shown}</span>}
      {site && <span class="quiet small rest-site" data-testid="row-site">{site}</span>}
      <Icon name="right" />
    </>
  );
  return (
    <li class="rest-line" data-item={r.item_id}>
      <a class={`rest-row${marked ? " title-first" : ""}`} href={itemHref(r.item_id, to)} data-from-digest="">{inner}</a>
      {r.can_restore && (
        <button class="link rest-undo" type="button" onClick={onRestore} title={why ? t("action.restore_hint", { what: why }) : undefined}>
          {t("action.restore")}
        </button>
      )}
    </li>
  );
}

/** A digest as it was read, with the refresh it was asked for. */
type Read = Digest & { round: number };

interface DigestProps {
  day: string;
  selected?: string | null;
  embedded?: boolean;
}

/**
 * One day's digest inside the calendar's panel: see `DayDigest`. The daily digest's own page is `DigestDesk`, which
 * has `DayDigest` under its week on a phone (ticket 904).
 */
export function DigestPage(props: DigestProps) {
  const tick = useStore(refresh);
  // Asked here, once for a refresh, and not again for every day that is opened.
  const status = useLoad(api.status, [tick]);
  return <DayDigest key={props.day} {...props} status={status.data} />;
}

/**
 * One daily digest: four parts in a fixed order, then "Read. Good night". On a phone it is the page under the week
 * and the two ways to the days beside (`DigestDesk`); `embedded`, it is in the calendar's panel.
 *
 * Each day in the address is one of these of its own (`key`): going to another day takes the day that was shown away
 * at once, with everything that can be pressed on it, and the new day is read from nothing (QA #121). The same day
 * asked again (a refresh) is the same one and keeps its article until the answer.
 *
 * `onShown`: the page's top hears which digest this is and whether it is read, as it does from the rows of a desk.
 */
export function DayDigest({ day, selected, embedded = false, status, onShown }: DigestProps & { status: Status | undefined; onShown?: (d: (OpenDigest & { previous: string | null; next: string | null }) | null) => void }) {
  // `embedded`: one day's digest inside the calendar's panel. The day is named above it, there
  // is no page head and no paging, and a line's item opens beside that day's digest.
  const base = embedded ? (day === "latest" ? "/digest" : `/digest/${day}`) : undefined;
  const tick = useStore(refresh);
  const digest = useLoad<Read>(() => stamped(api.digest(day).then((dg) => ({ ...dg, round: tick }))), [day, tick]);
  const [busy, run] = useBusy();
  // An action shows at once: the card moves to the rest before the core has answered.
  const act = itemActions(digest.reload, (id, change) => {
    const now = digest.data;
    const w = now?.worth.find((x) => x.item_id === id);
    if (!now || !w || !(change.signal || change.in_queue)) return;
    digest.set({
      ...now,
      worth: now.worth.filter((x) => x !== w),
      rest: [...now.rest, { item_id: id, title: w.title ?? "", signal: change.signal ?? null, in_queue: !!change.in_queue, available: true, can_restore: true }],
    });
  });
  // A line of the rest that was marked (or taken back) in the item's panel shows it at once (QA #74).
  const elsewhere = useStore(lastChange);
  const applied = useRef(elsewhere?.n ?? 0);
  useEffect(() => {
    const now = digest.data;
    if (!elsewhere || elsewhere.n === applied.current || !now) return;
    applied.current = elsewhere.n;
    const { id, change } = elsewhere;
    if (!now.rest.some((r) => r.item_id === id && r.available !== false)) return;
    digest.set({
      ...now,
      rest: now.rest.map((r) => {
        if (r.item_id !== id) return r;
        const signal = change.signal !== undefined ? change.signal : (r.signal ?? null);
        const in_queue = change.in_queue !== undefined ? change.in_queue : !!r.in_queue;
        return { ...r, signal, in_queue, can_restore: !!signal || in_queue };
      }),
    });
  }, [elsewhere, digest.data]);
  const d = useRestLeft(digest.data);
  // The line that is open in the panel is shown: the rest unfolds for it (and is never folded for the user).
  const restRef = useRef<HTMLDetailsElement>(null);
  const inRest = !!selected && !!d?.rest.some((r) => r.item_id === selected);
  useEffect(() => {
    if (inRest && restRef.current) restRef.current.open = true;
  }, [inRest]);
  // An item of this digest that is marked, on its card or in the panel beside the digest, is found in the rest from then
  // on: the digest says so to whoever marks it, and when "The rest" is pressed in the sentence about the mark, the rest
  // opens and the item's line is brought into view (internal-qa#145).
  useDestinations((id) => inDigest(digest.data, id));
  useShown("rest", (id) => !!d?.rest.some((r) => r.item_id === id && r.available !== false), restRef, (id) => `.rest-line[data-item="${CSS.escape(id)}"]`);

  const articleRef = useRef<HTMLElement>(null);
  // The first time the page is entered its parts come in from the top down, one after another: the head, the
  // summary, each card of what is worth a deep dive, the rest, the question.
  useEntering(articleRef, !!d, ':scope > header, :scope > section:not([data-part="worth"]), :scope > [data-part="worth"] > h3, :scope > [data-part="worth"] > p, :scope > [data-part="worth"] > .cards > *');
  const today = dayIn(session.get().user?.timezone);
  const none = !d && digest.status === 404;
  const failed = !d && !none && digest.error !== null;
  // The page's top hears which digest this is and whether it is read.
  const dDay = d?.day, dRead = d?.read, dRound = d?.round, dPrev = d?.previous_day ?? null, dNext = d?.next_day ?? null;
  useEffect(() => {
    onShown?.(dDay === undefined || dRound === undefined ? null : { day: dDay, read: !!dRead, at: dRound, previous: dPrev, next: dNext });
  }, [dDay, dRead, dRound, dPrev, dNext]);
  useEffect(() => () => onShown?.(null), []);
  // Going to an earlier day the day's content comes in from the left; to a later one, from the right (ticket 904).
  const came = useCame(embedded ? null : d ? d.day : none || failed ? (day === "latest" ? today : day) : null);
  // A phone: an item opened from here is an entry of its own, marked as entered from this digest, and where the page
  // stood is kept on this entry; come back to, the page stands there again (ticket 904).
  const enter = (ev: MouseEvent) => {
    if (embedded || ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    const a = ev.target instanceof Element ? ev.target.closest<HTMLAnchorElement>("a[data-from-digest]") : null;
    const href = a?.getAttribute("href");
    if (!href) return;
    ev.preventDefault();
    history.replaceState({ ...(history.state as object | null), digestY: window.scrollY }, "");
    go(href, false, { fromDigest: true });
  };
  useLayoutEffect(() => {
    if (embedded || !dDay) return;
    const y = (history.state as { digestY?: number } | null)?.digestY;
    if (typeof y !== "number") return;
    const { digestY: _, ...rest } = history.state as { digestY?: number };
    history.replaceState(rest, "");
    window.scrollTo(0, y);
  }, [dDay]);

  const restore = (r: DigestRest) => act.restore(r.item_id, { signal: (r.signal as Signal | null) ?? null, in_queue: r.in_queue });
  const markRead = (dg: Read) =>
    run("read", async () => {
      await api.markRead(dg.day);
      digest.set({ ...dg, read: true });
      if (!dg.next_day) digestUnread.set(false);
      refresh.set((n) => n + 1);
    });

  const to = d ? `/digest/${d.day}` : "";
  return (
    <div class={embedded ? "digest digest-embedded" : "digest-of-day"} data-testid={embedded ? undefined : "digest-day"} {...(d || none || failed ? cameAttrs(came) : {})} onClick={enter}>
      {!d ? (
        none ? (
          embedded ? (
            <p class="quiet">{t("digest.none_day")}</p>
          ) : (
            <DigestEmpty kind={emptyKindOf(day, today)} status={status} phone />
          )
        ) : failed && !embedded ? (
          <DigestEmpty kind="failed" status={status} retry={digest.reload} />
        ) : (
          <Loading error={digest.error} />
        )
      ) : (
        <article class="stack loose" data-day={d.day} ref={articleRef}>
          <header class="stack tight">
            <div class="row spread">
              {/* A phone has the day between the two ways above; here, whether it is read and who wrote it. */}
              {embedded && <h2 class="label">{t("calendar.day_digest")}</h2>}
              <State dot={d.read ? "solid" : "ring"}>{d.read ? t("digest.is_read") : t("digest.unread")}</State>
              {!embedded && <span class="quiet small" data-testid="digest-signed">{t("digest.signed", { name: assistantName(d.assistant.name) })}</span>}
            </div>
            <p class="digest-counts" data-testid="digest-header">
              {t("digest.header", { saved: d.counts?.saved ?? d.worth.length + d.rest.length, worth: d.counts?.worth ?? d.worth.length })}
            </p>
            {/* What the number above counts, apart from what was saved that day (QA #110). Closed until asked. */}
            <details class="scope" data-testid="digest-scope">
              <summary class="quiet small">{t("digest.scope")}</summary>
              <p class="quiet small" data-testid="digest-scope-body">{t("digest.scope_body")}</p>
              {/* What the second number of the line above leaves out: an item added to the deep-dive queue, whose deep read may not be done (QA #127). */}
              <p class="quiet small" data-testid="digest-count-note">{t("digest.count_note")}</p>
            </details>
            {embedded && <p class="quiet small">{t("digest.signed", { name: assistantName(d.assistant.name) })}</p>}
          </header>

          <section data-part="summary">
            <h3 class="label">{t("digest.summary")}</h3>
            <p class="digest-summary">{d.summary}</p>
          </section>

          {/* With nothing in it the part is there only when a line of the rest says the user dealt with one (ticket 999). */}
          {(d.worth.length > 0 || dealtWithInRest(d)) && (
            <section data-part="worth">
              <h3 class="label">
                {/* One gold mark for the whole part: everything in it was judged worth a deep dive. */}
                <State dot="gold-ring">{t("digest.worth")}</State>
              </h3>
              {d.worth.length ? (
                <div class="cards two">
                  {d.worth.map((w) => (
                    <WorthCard key={w.item_id} w={w} act={act} beside={base} selected={w.item_id === selected} phone={embedded ? undefined : to} />
                  ))}
                </div>
              ) : (
                <p class="quiet">{t("digest.worth_none")}</p>
              )}
            </section>
          )}

          <section data-part="rest">
            {embedded ? (
              <details class="rest" ref={restRef}>
                <summary class="label">{t("digest.rest_n", { n: d.rest.length })}</summary>
                <ul>
                  {d.rest.map((r) => (
                    <RestLine key={r.item_id} r={r} onRestore={() => restore(r)} beside={base} selected={r.item_id === selected} />
                  ))}
                </ul>
              </details>
            ) : (
              // A phone: the rest is open, a row to each, and a row opens its item (ticket 904).
              <>
                <h3 class="label">{t("digest.rest_n", { n: d.rest.length })}</h3>
                <ul class="rest-rows" ref={restRef as never}>
                  {d.rest.map((r) => (
                    <RestRow key={r.item_id} r={r} to={to} onRestore={() => restore(r)} />
                  ))}
                </ul>
              </>
            )}
          </section>

          <section data-part="question">
            <h3 class="label">{t("digest.question")}</h3>
            <p class="digest-question">{d.question}</p>
          </section>

          <div class="row">
            {d.read ? (
              // Where the "Read. Good night" button was: a whole sentence, so it does not read as a stray label (QA #89).
              <State dot="solid"><span data-testid="digest-read-done">{t("digest.read_done")}</span></State>
            ) : (
              <button class="btn" type="button" disabled={busy === "read"} aria-busy={busy === "read"} onClick={() => markRead(d)}>
                {!embedded && <Icon name="moon" />}
                {t("digest.read")}
              </button>
            )}
          </div>
        </article>
      )}
    </div>
  );
}
