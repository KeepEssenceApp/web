import { useEffect, useRef, useState } from "preact/hooks";
import { api } from "../api";
import { t } from "../i18n";
import { copyText, errText } from "../lib";
import type { Assistant, DeepDiveEntry } from "../types";
import { Loading, Sheet } from "./ui";

const isLink = (s: string) => /^https?:\/\/\S+$/i.test(s.trim());

/** The assistant a deep dive goes to when none was picked: the one set for it, if it still can; otherwise the first that can. */
export const diveTo = (able: readonly Pick<Assistant, "id">[], preferred: string | null | undefined): string | undefined =>
  able.some((a) => a.id === preferred) ? preferred! : able[0]?.id;

/**
 * Going to another assistant with one entry of the deep-dive queue (web#286): the second way, under the conversation
 * on the item's own page. Opened, it asks the core at once for the way there, with the assistant set for deep dives,
 * and shows the opening line to copy: nothing is chosen first. With more than one assistant that can, the other ones
 * are there to switch to, and switching asks again.
 *
 * `able`: the assistants that can do a deep dive (never empty: with none, this is not offered). `onWent`: the core
 * has written down that the user went.
 */
export function DeepDive({ itemId, able, preferred, onClose, onWent }: {
  itemId: string;
  able: readonly Pick<Assistant, "id" | "name" | "kind">[];
  preferred?: string | null;
  onClose: () => void;
  onWent?: () => void;
}) {
  const [chosen, setChosen] = useState(() => diveTo(able, preferred));
  const [entry, setEntry] = useState<DeepDiveEntry | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const went = useRef(onWent);
  went.current = onWent;
  useEffect(() => {
    let alive = true;
    setEntry(null);
    setFail(null);
    api.startDeepDive(itemId, chosen).then(
      (e) => {
        if (!alive) return;
        setEntry(e);
        went.current?.();
      },
      (err) => alive && setFail(errText(err)),
    );
    return () => void (alive = false);
  }, [itemId, chosen]);

  return (
    <Sheet title={t("dive.elsewhere")} onClose={onClose} testid="dive-elsewhere">
      <div class="stack">
        {able.length > 1 && (
          // The rows the dialog of "Deep dive" had (web#530, web#535 measure them): a name and its kind.
          <fieldset class="options">
            <legend class="label">{t("dive.pick")}</legend>
            {able.map((a) => (
              <label class="option" key={a.id}>
                <input type="radio" name="dive-assistant" checked={a.id === chosen} onChange={() => setChosen(a.id)} />
                <span>{a.name}</span>
                <span class="quiet small">{t(a.kind === "chat" ? "assistant.chat" : "assistant.scheduled")}</span>
              </label>
            ))}
          </fieldset>
        )}
        {!entry ? (
          <Loading error={fail} />
        ) : (
          <>
            <p class="label">{t("dive.opening")}</p>
            <p class="opening" data-testid="opening-line">{entry.opening_line}</p>
            <p class="quiet small">{t("dive.opening_hint", { name: entry.assistant.name })}</p>
            <div class="row">
              <button class="btn" type="button" data-testid="opening-copy" onClick={() => copyText(entry.opening_line)}>
                {t("common.copy")}
              </button>
              {entry.open_url && (
                <a class="btn quiet" href={entry.open_url} target="_blank" rel="noopener noreferrer">
                  {t("dive.open", { name: entry.assistant.name })}
                </a>
              )}
            </div>
            {entry.entry && (
              <div class="stack tight">
                <p class="label">{t("dive.entry", { name: entry.assistant.name })}</p>
                {isLink(entry.entry) ? (
                  <a class="link break" href={entry.entry.trim()} target="_blank" rel="noopener noreferrer">
                    {entry.entry.trim()}
                  </a>
                ) : (
                  <p class="break">{entry.entry}</p>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
