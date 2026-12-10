// What a line of a list of notes says about its note (project#8). Several answers kept from one item's conversation are
// notes with the item's title, so the title cannot tell them apart; the core says which question each was kept from
// (`NoteSummary.question`), and the lists show that. Nothing here reads how a note's body is written: a note without
// `question` (pasted back, handed in by an assistant, or from a core that does not send it) is shown by its title or its excerpt.
import { CORE_KIND_NAMES } from "./i18n/core-names";
import type { Item, LangText, NoteSummary } from "./types";

const said = (s: string | null | undefined) => (typeof s === "string" ? s.trim() : "");

/** The question the note was kept from, or "" when the core names none. */
export const questionOf = (n: Pick<NoteSummary, "question">) => said(n.question);

/** The most characters the core gives a note's title when it writes the item's title there (core `handlers/thread.ts`). */
const NOTE_TITLE_CHARS = 200;
/** As the core cuts (core `util.ts` `truncate`): by characters, not by code units, and nothing put at the end. */
function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  const chars = [...text];
  return chars.length <= max ? text : chars.slice(0, max).join("");
}

/**
 * Every way the item's title is written as a note's title, none of which tells a note of the item from another. A note
 * kept from the conversation, and the form that pastes a note back as it opens, carry what the core calls the item: its
 * title; for an item without one, the name of its kind (in the language of the moment, which may not be this page's), or
 * the sentence "content unavailable" when nothing was fetched; and any of them cut to 200 characters when it is longer.
 */
export function itemTitleForms(item: Pick<Item, "title" | "kind">, unavailable?: LangText): Set<string> {
  const names = [item.title ?? "", said(item.title), ...(CORE_KIND_NAMES[item.kind] ?? []), unavailable?.zh ?? "", unavailable?.en ?? ""];
  return new Set(names.flatMap((name) => [said(name), said(cut(name, NOTE_TITLE_CHARS))]).filter(Boolean));
}

/**
 * The main words of a note's line on its item's page, and where they come from. The item's title says nothing there: the
 * reader is on that item. So: the question when there is one; else the note's title when it is a title of its own (not
 * one of the ways the item's is written, `itemTitleForms`); else the excerpt; and the title only when there is nothing else.
 */
export function leadOfItemNote(
  n: Pick<NoteSummary, "title" | "excerpt" | "question">,
  item: Pick<Item, "title" | "kind">,
  unavailable?: LangText,
): { from: "question" | "title" | "excerpt"; text: string } {
  const question = questionOf(n);
  if (question) return { from: "question", text: question };
  const [title, excerpt] = [said(n.title), said(n.excerpt)];
  if (title && !itemTitleForms(item, unavailable).has(title)) return { from: "title", text: title };
  if (excerpt) return { from: "excerpt", text: excerpt };
  return { from: "title", text: title };
}

/** The second line of a note's row on the Notes page: the question it was kept from, in the place of the excerpt; else the excerpt. */
export const secondOfNote = (n: Pick<NoteSummary, "excerpt" | "question">) => questionOf(n) || said(n.excerpt);
