// Asking the built-in assistant about an item: what goes with a question, and the sentence under an answer. No page
// and no browser here, so that both can be checked on their own.
import type { AskAnswer, AskTurn } from "./types";

/**
 * The earlier turns as the core takes them: a question, its answer, the next question ... never more than `max`
 * of them, so a long conversation drops its oldest pairs. `max` is rounded down to a whole number of pairs.
 */
export function historyOf(exchanges: { question: string; answer: { answer: string } }[], max: number): AskTurn[] {
  const pairs = Math.max(0, Math.floor(max / 2));
  return exchanges.slice(Math.max(0, exchanges.length - pairs)).flatMap((x): AskTurn[] => [
    { role: "user", text: x.question },
    { role: "assistant", text: x.answer.answer },
  ]);
}

/** The name a document is downloaded under: the item's title without what a file name cannot hold, and never empty. */
export function documentFileName(title: string): string {
  const name = title
    .replace(/[\\/:*?"<>|\n\r\t]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s.]+|[\s.]+$/g, "");
  return `${[...name].slice(0, 80).join("").trim() || "document"}.md`;
}

type ReadKey = "ask.read" | "ask.read_item" | "ask.read_analysis" | "ask.read_deep_read" | "ask.read_rules" | "ask.read_preference" | "ask.read_notes" | "ask.sep";

/** What the assistant was given for an answer, in one sentence: always the item, then what else there was. `t` is the interface's own words. */
export function readSentence(read: AskAnswer["read"], t: (key: ReadKey, vars?: Record<string, string | number>) => string): string {
  const parts = [
    t("ask.read_item"),
    read.analysis ? t("ask.read_analysis") : "",
    read.deep_read ? t("ask.read_deep_read") : "",
    read.rules ? t("ask.read_rules") : "",
    read.preference ? t("ask.read_preference") : "",
    read.notes.length > 0 ? t("ask.read_notes", { n: read.notes.length, titles: read.notes.map((n) => n.title).join(t("ask.sep")) }) : "",
  ].filter(Boolean);
  return t("ask.read", { what: parts.join(t("ask.sep")) });
}
