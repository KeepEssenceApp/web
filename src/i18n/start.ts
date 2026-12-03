import type { Lang } from "../types";

const known = (value: string | null | undefined): value is Lang => value === "zh" || value === "en";

/**
 * The language the app starts in, before anyone is signed in (web#85). In this order:
 * 1. the language this browser has kept (`ke.lang`): it was chosen in Account, is the account's, or came in as 2;
 * 2. `?lang=zh` or `?lang=en` in the address the app was opened with. The site's pages lead here with it, so that
 *    the sign-in page is in the language the visitor picked there. `keep` says it is to be kept, so that a reload
 *    stays in it, with or without the parameter;
 * 3. the browser's language.
 * Any other value of the parameter is as good as no parameter, and so is a kept value that is not a language.
 * Once signed in, the account's language takes over (`App`).
 */
export function startLang(kept: string | null, search: string, browser: string | undefined): { lang: Lang; keep: boolean } {
  if (known(kept)) return { lang: kept, keep: false };
  const asked = new URLSearchParams(search).get("lang");
  if (known(asked)) return { lang: asked, keep: true };
  return { lang: (browser || "en").toLowerCase().startsWith("zh") ? "zh" : "en", keep: false };
}
