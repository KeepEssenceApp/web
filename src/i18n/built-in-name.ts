// The built-in assistant's two names (ticket 970). The core names it once, in the account's language at the time,
// with one of the two names the dictionaries have for it under `assistant.built_in`. Nothing here touches the page.
import { en } from "./en";
import { zh } from "./zh";

const BUILT_IN = [zh["assistant.built_in"], en["assistant.built_in"]];

/** `name` as a page whose word for the built-in assistant is `word` says it: that word for either of its two names, and any other name as it is. */
export const assistantNameIn = (name: string, word: string) => (BUILT_IN.includes(name) ? word : name);
