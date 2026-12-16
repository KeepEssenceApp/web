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
 * The two sentences of each reason, as keys of the page's words (src/i18n; the words are KE v2 用户体验's, web#415):
 * `said` stands where the page says that the content was not had, or that the item could not be analysed; `hint`
 * stands under it, where the page says what to do instead.
 */
export const reasonWords: Record<UnavailableReason, { said: Key; hint: Key }> = {
  video_only: { said: "item.unavailable.video_only", hint: "item.unavailable.video_only.hint" },
  app_only: { said: "item.unavailable.app_only", hint: "item.unavailable.app_only.hint" },
  login: { said: "item.unavailable.login", hint: "item.unavailable.login.hint" },
  not_found: { said: "item.unavailable.not_found", hint: "item.unavailable.not_found.hint" },
};
