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
