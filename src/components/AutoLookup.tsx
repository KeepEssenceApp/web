import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { LOOKUP_FIRST, lookupShown } from "../auto-lookup";
import { lang, t } from "../i18n";
import type { AutoLookupRules, ItemDetail } from "../types";

/**
 * What an automatic lookup found for this item (web#358): a card of its own under the reading, never inside
 * "Original", because none of it is the post's. Always open: the title and the sentence under it are what tells the
 * user that these are not the item's content, so they are never cut and never behind a press. Each entry is four
 * lines: its title (the link), where it was found (left out when the link says the same word, web#360), why it is
 * taken to be related, and how it begins. How sure the
 * lookup is and what kind of thing it found are not shown. Three entries at first, and one line that shows them all
 * in place. Nothing is drawn for an item without entries, for a core without the two sentences, or when no entry
 * has an http or https address (`src/auto-lookup.ts`).
 */
export function AutoLookup({ found, rules }: { found: ItemDetail["auto_lookup"]; rules: AutoLookupRules | undefined }) {
  const [every, setEvery] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  // The line that showed them all is gone once it was pressed: the first entry it brought takes the focus it had.
  // In a layout effect, so that it has it before the page is drawn: an effect runs a frame later, and for that frame
  // the focus was on nothing in the page.
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (!every || !opened.current) return;
    opened.current = false;
    list.current?.querySelectorAll<HTMLAnchorElement>("a")[LOOKUP_FIRST]?.focus({ preventScroll: true });
  }, [every]);
  const shown = lookupShown(found, rules, lang());
  if (!shown) return null;
  const { label, note, entries } = shown;
  return (
    <section class="lookup" aria-label={label} data-testid="auto-lookup">
      <h2 class="label">{label}</h2>
      <p class="quiet small" data-testid="auto-lookup-note">{note}</p>
      <ul class="lookup-list" ref={list}>
        {(every ? entries : entries.slice(0, LOOKUP_FIRST)).map((e, i) => (
          <li key={`${i} ${e.url}`} data-testid="auto-lookup-entry">
            <a class="lookup-link" href={e.url} target="_blank" rel="noopener noreferrer" title={e.title}>
              <span class="title-clip">{e.title}</span>
            </a>
            {e.source && <p class="lookup-source quiet small">{e.source}</p>}
            {e.reason && <p class="lookup-reason" title={e.reason}>{e.reason}</p>}
            {e.summary && <p class="lookup-summary quiet" title={e.summary}>{e.summary}</p>}
          </li>
        ))}
      </ul>
      {!every && entries.length > LOOKUP_FIRST && (
        <div>
          <button class="link small lookup-all" type="button" data-testid="auto-lookup-all" onClick={() => ((opened.current = true), setEvery(true))}>
            {t("item.lookup_all", { n: entries.length })}
          </button>
        </div>
      )}
    </section>
  );
}
