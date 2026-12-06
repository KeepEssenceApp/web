import { useEffect, useRef, useState } from "preact/hooks";
import { api } from "./api";
import { useFront } from "./lib";
import { READ_EVERY_MS, READ_FOR_MS, mayGetTitle, noteTitleRead, readingSays, tooOld } from "./saved-title";
import type { Item } from "./types";

/**
 * The item under "saved", with the page's title once the core has it (web#150). `first` is the item as the page first
 * had it; what is given back is that item, or the same with the title (and site) that was read later, and whether it
 * is being read for now: in its first minute, with nothing yet said by the core. Only then is the name shown as one
 * that may change; after the minute, or once no title will come, it is a name like any other.
 *
 * Only a link that is called by its site and may still get a title is read (`mayGetTitle`). From the moment the page
 * first has it, for a minute, this one item is read every few seconds while the page is in front; the minute goes on
 * while the page is behind something else. After the minute it is read once, one request, each time the page comes
 * back to the front. Never once the item was saved ten minutes ago. It ends for good when a reading has another title
 * (taken) or says that none will come (`readingSays`). A reading that fails says nothing. Nothing is shown meanwhile:
 * no spinner, no "loading"; the name is the site's until it is the title.
 */
export function useSavedTitle(first: Item | null): [Item | null, boolean] {
  const [got, setGot] = useState<{ id: string; title: string; site?: string | null } | null>(null);
  // Whether it is being read every few seconds: the first minute, until a reading ends it.
  const [reading, setReading] = useState(false);
  const look = useRef<() => void>(() => undefined);
  const id = first?.id;
  useEffect(() => {
    if (!first || !mayGetTitle(first, Date.now())) return;
    let alive = true;
    let busy = false;
    let timer = 0;
    const began = Date.now();
    const end = () => {
      alive = false;
      window.clearInterval(timer);
      look.current = () => undefined;
      setReading(false);
    };
    look.current = async () => {
      if (!alive || busy) return;
      if (tooOld(first, Date.now())) return end();
      busy = true;
      try {
        const next = await api.item(first.id);
        if (!alive) return;
        const says = readingSays(first, next);
        if (says === "wait") return;
        end();
        if (says !== "title") return;
        // The list on the page (Today) shows it in the same drawing; it is not asked again for this.
        noteTitleRead(first.id, { from: first.title, title: next.title, site: next.site });
        setGot({ id: first.id, title: next.title, site: next.site });
      } catch {
        /* a reading that failed says nothing; the next one may */
      } finally {
        busy = false;
      }
    };
    timer = window.setInterval(() => {
      if (Date.now() - began > READ_FOR_MS) {
        setReading(false);
        return window.clearInterval(timer);
      }
      if (document.visibilityState === "visible") look.current();
    }, READ_EVERY_MS);
    setReading(true);
    return () => {
      alive = false;
      window.clearInterval(timer);
      look.current = () => undefined;
      setReading(false);
    };
    // The item as it was first read is what counts: a later copy of the same item does not start it over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  // Each coming back to the front, in the minute or after it: one reading. Once it has ended, `look` does nothing.
  useFront(true, () => look.current());
  if (!first || got?.id !== first.id) return [first, reading];
  return [{ ...first, title: got.title, site: got.site ?? first.site }, false];
}
