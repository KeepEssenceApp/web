// What a line of a list of notes says about its note (project#8). Several answers kept from one item's conversation are
// notes with the item's title, so the title cannot tell them apart; the core says which question each was kept from
// (`NoteSummary.question`), and the lists show that. Nothing here reads how a note's body is written: a note without
// `question` (pasted back, handed in by an assistant, or from a core that does not send it) is shown by its title or its excerpt.
import type { NoteSummary } from "./types";

const said = (s: string | null | undefined) => (typeof s === "string" ? s.trim() : "");

/** The question the note was kept from, or "" when the core names none. */
export const questionOf = (n: Pick<NoteSummary, "question">) => said(n.question);

/**
 * The main words of a note's line on its item's page, and where they come from. The item's title says nothing there: the
 * reader is on that item. So: the question when there is one; else the note's title when it is a title of its own; else
 * the excerpt; and the title only when there is nothing else.
 */
export function leadOfItemNote(n: Pick<NoteSummary, "title" | "excerpt" | "question">, itemTitle: string): { from: "question" | "title" | "excerpt"; text: string } {
  const question = questionOf(n);
  if (question) return { from: "question", text: question };
  const [title, excerpt] = [said(n.title), said(n.excerpt)];
  if (title && title !== said(itemTitle)) return { from: "title", text: title };
  if (excerpt) return { from: "excerpt", text: excerpt };
  return { from: "title", text: n.title };
}

/** The second line of a note's row on the Notes page: the question it was kept from, in the place of the excerpt; else the excerpt. */
export const secondOfNote = (n: Pick<NoteSummary, "excerpt" | "question">) => questionOf(n) || said(n.excerpt);
