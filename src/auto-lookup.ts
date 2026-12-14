// What an automatic lookup found for an item (`ItemDetail.auto_lookup`, web#358): which entries the item's page
// shows, and what each line of an entry says. The block's title and the sentence under it are the core's
// (`shared_rules.auto_lookup`); without them nothing is shown, so the entries never stand without their warning.
import type { AutoLookupEntry, AutoLookupRules, ItemDetail, Lang } from "./types";

/** How many entries are listed before the line that shows them all. */
export const LOOKUP_FIRST = 3;

/** One entry as the page shows it. A line that is null is not drawn. */
export interface LookupLine {
  url: string;
  /** The words of the link: the entry's title, or the host of its address. */
  title: string;
  /**
   * Where it was found: the entry's own word, or the host of its address. Null when that is what the link already
   * says (web#360): an entry without a title has the host as its link, and the same word under it reads as a mistake.
   */
  source: string | null;
  reason: string | null;
  summary: string | null;
}
export interface LookupShown {
  label: string;
  note: string;
  entries: LookupLine[];
}

const words = (v: unknown) => (typeof v === "string" ? v.trim() : "");
/** The same words to a reader: what is around them and their case set aside. */
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The address as a link may hold it: http or https only, anything else (`javascript:`, `data:`, no address) is null. */
export function lookupUrl(raw: unknown): URL | null {
  const text = words(raw);
  if (!text) return null;
  try {
    const url = new URL(text);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname ? url : null;
  } catch {
    return null;
  }
}

/** The entries that can be shown, in the core's order. `kind` and `confidence` play no part. */
export function lookupLines(items: unknown): LookupLine[] {
  if (!Array.isArray(items)) return [];
  const out: LookupLine[] = [];
  for (const raw of items as (AutoLookupEntry | null)[]) {
    if (!raw || typeof raw !== "object") continue;
    const url = lookupUrl(raw.url);
    if (!url) continue;
    const host = url.hostname;
    const title = words(raw.title) || host;
    const source = words(raw.source) || host;
    out.push({ url: url.href, title, source: same(title, source) ? null : source, reason: words(raw.reason) || null, summary: words(raw.summary) || null });
  }
  return out;
}

/**
 * The whole block, or null when there is none to show: an item without the field, a core whose shared rules do not
 * have the title and the sentence in this language, or no entry left with an address a link may hold.
 */
export function lookupShown(found: ItemDetail["auto_lookup"], rules: AutoLookupRules | undefined, lang: Lang): LookupShown | null {
  const label = words(rules?.label?.[lang] ?? rules?.label?.en);
  const note = words(rules?.note?.[lang] ?? rules?.note?.en);
  if (!label || !note) return null;
  const entries = lookupLines(found?.items);
  return entries.length ? { label, note, entries } : null;
}
