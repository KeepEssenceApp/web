import { assistantNameAmong } from "../assistant-name";
import { useEffect, useRef, useState } from "preact/hooks";
import { api } from "../api";
import { t } from "../i18n";
import { copyText, errText, sayError } from "../lib";
import type { Assistant, DeepDiveEntry } from "../types";
import { Loading, Sheet } from "./ui";

const isLink = (s: string) => /^https?:\/\/\S+$/i.test(s.trim());

/** How long "Copied." stays before a refusal of the core takes its place (user experience, web#715). */
const COPIED_STAYS = 1500;

/** The assistant a deep dive goes to when none was picked: the one set for it, if it still can; otherwise the first that can. */
export const diveTo = (able: readonly Pick<Assistant, "id">[], preferred: string | null | undefined): string | undefined =>
  able.some((a) => a.id === preferred) ? preferred! : able[0]?.id;

/**
 * Going to another assistant with one entry of the deep-dive queue (web#286): the second way, under the conversation
 * on the item's own page. Opened, it asks the core at once for the way there, with the assistant set for deep dives,
 * and shows the opening line to copy: nothing is chosen first. With more than one assistant that can, the other ones
 * are there to switch to, and switching asks again.
 *
 * Looking is not going (web#651). What is shown is the core's preview, which writes nothing down: the line, the
 * assistant's name, the way to open it and what it attached are there as soon as the dialog is, for one assistant
 * after another. The core is told that the user went when the line is copied or the assistant is opened (by its
 * button, by the middle one too, or by what it attached where that is an address to follow; words that cannot be
 * pressed tell nothing), with the assistant chosen at that moment, unless the last telling of this opening of the
 * dialog was of that same one. The line is the core's, as it gave it.
 *
 * `able`: the assistants that can do a deep dive (never empty: with none, this is not offered). `onWent`: the core
 * has written down that the user went.
 */
export function DeepDive({ itemId, able, preferred, onClose, onWent }: {
  itemId: string;
  able: readonly Pick<Assistant, "id" | "name" | "kind" | "built_in">[];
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
    api.previewDeepDive(itemId, chosen).then(
      (e) => alive && setEntry(e),
      (err) => alive && setFail(errText(err)),
    );
    return () => void (alive = false);
  }, [itemId, chosen]);
  // What this opening of the dialog has told the core (or is telling it), in the order of the presses. A press tells
  // when the assistant chosen is not the one of the last telling: what the core holds is then the one the user went
  // to last, also when that is one gone to before (user experience, web#715). A telling that failed does not count:
  // it is taken out, and the last one is again the one before it. The core's refusals are its own to say: the item
  // has left the user's lists (404) or the assistant can no longer deep dive (409) since the line was shown.
  const told = useRef<{ to: string | undefined }[]>([]);
  // "Copied." of the last press on Copy: when it was said, once the clipboard has the line. A refusal that comes
  // sooner than `COPIED_STAYS` after it waits for the rest, so that the user reads that the line was copied before
  // the notice turns to what the core refused (web#715). One that comes later is said at once.
  const copied = useRef<Promise<number> | null>(null);
  const refused = async (err: unknown) => {
    // Looked at again after each wait: Copy may have been pressed once more meanwhile.
    for (;;) {
      const at = await copied.current;
      const rest = at == null ? 0 : at + COPIED_STAYS - performance.now();
      if (rest <= 0) break;
      await new Promise((done) => setTimeout(done, rest));
    }
    sayError(err);
  };
  const go = () => {
    const to = chosen;
    const last = told.current.at(-1);
    if (last && last.to === to) return;
    const mine = { to };
    told.current.push(mine);
    api.startDeepDive(itemId, to).then(
      () => went.current?.(),
      (err) => {
        told.current = told.current.filter((one) => one !== mine);
        void refused(err);
      },
    );
  };
  const copy = (line: string) => {
    // The clipboard is written first and is not kept waiting for the core.
    copied.current = copyText(line).then(() => performance.now());
    go();
  };
  // The middle button opens the address in a new tab as the left one does: that is going too. No other button is.
  const aux = (ev: MouseEvent) => void (ev.button === 1 && go());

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
                <span>{assistantNameAmong(a, able)}</span>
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
            <p class="quiet small">{t("dive.opening_hint", { name: assistantNameAmong(entry.assistant, able) })}</p>
            <div class="row">
              <button class="btn" type="button" data-testid="opening-copy" onClick={() => copy(entry.opening_line)}>
                {t("common.copy")}
              </button>
              {entry.open_url && (
                <a class="btn quiet" href={entry.open_url} target="_blank" rel="noopener noreferrer" data-testid="opening-open" onClick={go} onAuxClick={aux}>
                  {t("dive.open", { name: assistantNameAmong(entry.assistant, able) })}
                </a>
              )}
            </div>
            {entry.entry && (
              <div class="stack tight">
                <p class="label">{t("dive.entry", { name: assistantNameAmong(entry.assistant, able) })}</p>
                {isLink(entry.entry) ? (
                  <a class="link break" href={entry.entry.trim()} target="_blank" rel="noopener noreferrer" data-testid="opening-entry" onClick={go} onAuxClick={aux}>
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
