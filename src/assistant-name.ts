// An assistant's name as the page says it (ticket 970).
//
// Every assistant is named by its owner, and the page says that name as it is. The built-in one is named by the
// core, in the account's language at the time, and a page in the other language said a name in the wrong one
// ("Daily digest by" and a Chinese name). The page says it in its own words (`i18n/built-in-name.ts`). A signature
// has a name and no mark that says "built in", so it is told by the name; an assistant of the user's own that was
// given exactly that name is said the same.
import { t } from "./i18n";
import { assistantNameIn } from "./i18n/built-in-name";

/** An assistant's name as this page says it. */
export const assistantName = (name: string) => assistantNameIn(name, t("assistant.built_in"));

/**
 * An assistant's name as a page that has read the assistants says it (tickets 976, 982 and 985). The one among
 * `known` with this id says whether it is the built-in one: that one has the page's own word, and any other its own
 * name, also when its owner gave it one of the built-in one's two names. An assistant that is not among them (it was
 * taken away, or they are not read yet, or could not be, or the page does not read them) has nothing but the name
 * it came with, and is told by that name.
 */
export const assistantNameAmong = (a: { id: string; name: string }, known: readonly { id: string; built_in?: boolean }[] | null | undefined) => {
  const listed = known?.find((x) => x.id === a.id);
  return listed && typeof listed.built_in === "boolean" ? (listed.built_in ? t("assistant.built_in") : a.name) : assistantName(a.name);
};
