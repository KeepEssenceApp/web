// The card that comes up from the bottom of a phone when a card of Today is pressed (web#284): the item's title, where
// it is from, when it was saved and how long it has left, then its analysis (summary, key points, verdict), the three
// actions, and under them the way to the item's whole page (key facts, the original, the conversation).
//
// It says what the list has read for the item and reads nothing itself: the card is there the moment it is pressed, and
// follows the list (an analysis that lands, a mark) while it is open.
import { useState } from "preact/hooks";
import { t } from "../i18n";
import { waitingLifeOf } from "../item-life";
import { go } from "../router";
import { meta } from "../session";
import { useStore } from "../store";
import { sheetFromToday } from "../today-back";
import type { Item } from "../types";
import { Actions, CardLabel, cardWordsOf, labelWordsOf, toneOf, type ItemActions } from "./Cards";
import { DeepDive } from "./DeepDive";
import { Sheet, State } from "./ui";

export function ItemSheet({ item, now, act, onClose }: { item: Item; now: number; act: ItemActions; onClose: () => void }) {
  const about = useStore(meta);
  const [diving, setDiving] = useState(false);
  const w = cardWordsOf(item, now, about);
  const life = waitingLifeOf(item);
  const a = item.analysis && w.second.is === "summary" ? item.analysis : null;
  const was = { signal: item.signal ?? null, in_queue: !!item.in_queue };
  const state = item.in_queue ? t("digest.in_queue") : item.signal === "not_interested" ? t("action.not_interested") : item.signal === "seen" ? t("action.seen") : null;
  const href = `/item/${encodeURIComponent(item.id)}`;
  // A mark closes the card: the list under it shows the mark, and the sentence at the top has the way back.
  const marked: ItemActions = {
    ...act,
    notInterested: (id, before) => (onClose(), act.notInterested(id, before)),
    seen: (id, before) => (onClose(), act.seen(id, before)),
  };
  // "Deep dive" asks its question in the card's place; closed without an answer, this card is there again.
  if (diving)
    return (
      <DeepDive
        itemId={item.id}
        onClose={() => setDiving(false)}
        onQueued={() => {
          onClose();
          void act.queued(item.id, was);
        }}
      />
    );
  return (
    <Sheet
      title={w.title}
      onClose={onClose}
      testid="item-sheet"
      under={
        <p class="sheet-under" data-testid="item-sheet-meta">
          {[item.site, w.whenWords, life && t(life.key, life.vars)].filter(Boolean).join(" · ")}
        </p>
      }
      foot={
        <>
          {/* What the user can do, and only what is true of this item, as on its page: nothing to decide before it is read. */}
          {item.analysis && (
            <div class="sheet-acts" role="group" aria-label={t("item.state")}>
              {state && (
                <p class="item-state" data-testid="item-state">
                  <State dot="solid">{state}</State>
                  <button class="link" type="button" onClick={() => act.restore(item.id, was)}>
                    {item.in_queue ? t("queue.remove") : t("action.restore")}
                  </button>
                </p>
              )}
              <Actions itemId={item.id} act={marked} was={was} onSheet={() => setDiving(true)} />
            </div>
          )}
          {/* The whole page takes this card's place in the browser's history: its way back is Today. */}
          <a
            class="sheet-more"
            href={href}
            data-testid="item-sheet-full"
            onClick={(ev) => {
              if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
              ev.preventDefault();
              go(href, true, sheetFromToday() ? { fromToday: true } : null);
            }}
          >
            {t("sheet.full")}
          </a>
        </>
      }
    >
      {a ? (
        <>
          <section class="isheet-part">
            <h3 class="isheet-label">{t("field.summary")}</h3>
            <p class="isheet-summary" data-testid="item-sheet-summary">{a.summary}</p>
          </section>
          {!!a.points?.length && (
            <section class="isheet-part">
              <h3 class="isheet-label">{t("field.points")}</h3>
              <ul class="isheet-points" data-testid="item-sheet-points">
                {a.points.slice(0, 3).map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </section>
          )}
          {a.verdict && (
            <section class="isheet-verdict">
              <h3 class="isheet-label">{t("field.verdict")}</h3>
              <CardLabel tone={toneOf(a.verdict)}>{labelWordsOf(a.verdict, about)}</CardLabel>
            </section>
          )}
        </>
      ) : (
        // Not read yet, or could not be read: the sentence the card in the list says, with its label.
        <section class="isheet-verdict">
          <p class="isheet-summary" data-testid="item-sheet-said" data-second={w.second.is}>{w.line2}</p>
          {!state && <CardLabel tone={toneOf(w.mark)}>{labelWordsOf(w.mark, about)}</CardLabel>}
        </section>
      )}
    </Sheet>
  );
}
