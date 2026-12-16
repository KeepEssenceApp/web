// Why the content of an item could not be had (`Item.unavailable_reason`, core#167, web#415).
//
// The core says it only of an item whose content was not had (`content_unavailable`), and only where it knows: today
// for the sources in its one list of sources a reader cannot get into. The contract names four values and says more
// may come: a client takes a value it does not know as no reason given, and without a reason it says what it said
// before. So everything here answers null for anything but the four, and whoever draws the sentence falls back to the
// one that was always there.
import type { Key } from "./i18n";
import type { Item } from "./types";

export const UNAVAILABLE_REASONS = ["video_only", "app_only", "login", "not_found"] as const;
export type UnavailableReason = (typeof UNAVAILABLE_REASONS)[number];

/** The reason this page knows how to say, or null: content that was had, no key, null, or a value from a newer core. */
export function reasonOf(i: Pick<Item, "content_unavailable" | "unavailable_reason">): UnavailableReason | null {
  if (i.content_unavailable !== true) return null;
  return UNAVAILABLE_REASONS.find((r) => r === i.unavailable_reason) ?? null;
}

/**
 * The sentence of each reason, as a key of the page's words (src/i18n).
 *
 * The words are KE v2 用户体验's and are not written yet (web#415): until they are, every reason says the sentence the
 * page has always said. When they come, each reason gets a key of its own here; nothing else changes.
 */
export const reasonWords: Record<UnavailableReason, Key> = {
  video_only: "item.unavailable_hint",
  app_only: "item.unavailable_hint",
  login: "item.unavailable_hint",
  not_found: "item.unavailable_hint",
};
