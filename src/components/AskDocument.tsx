import { useState } from "preact/hooks";
import { api } from "../api";
import { documentFileName } from "../ask-turns";
import { t } from "../i18n";
import { downloadText, errText, say } from "../lib";
import { meta } from "../session";
import { useStore } from "../store";
import type { AskTurn, ItemDetail } from "../types";

/**
 * The conversation about this item as one document: a press, a wait, and the browser downloads a Markdown file that
 * opens by itself. The core writes it (its built-in assistant, once) and keeps none of it; nothing is kept here either.
 *
 * Where the conversation lives is the caller's to say, and the file is the same either way:
 * - `turns`: the page holds the conversation (in memory, or in the browser) and it is sent with the request;
 * - no `turns`: the core keeps it for this item and `assistant`, and reads it itself.
 * `ready` is whether there is an answered question to write from: without one there is no button. `assistant` is the
 * id of the assistant that answered (absent: the built-in one). `rounds` is how many answered rounds the conversation
 * has when the core keeps it (with `turns` they are counted here).
 *
 * A document is written from twenty rounds at most (the contract's `document_max_messages`, project#4 7279357345): of
 * a longer conversation the page sends its latest twenty, the core reads its latest twenty, and a line under the
 * button says so either way.
 */
export function AskDocument({
  item,
  ready,
  turns,
  assistant,
  rounds: kept,
  onLeft,
}: {
  item: ItemDetail;
  ready: boolean;
  turns?: AskTurn[];
  assistant?: string;
  rounds?: number;
  onLeft?: (left: number) => void;
}) {
  const max = Number(useStore(meta)?.limits?.document_max_messages) || 40;
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<string | null>(null);
  const rounds = Math.floor(max / 2);
  // The core takes `max` turns from a page: a longer conversation gives its newest whole pairs, and the page says so.
  const sent = turns && turns.length > max ? turns.slice(turns.length - rounds * 2) : turns;
  const cut = turns ? turns.length > max : (kept ?? 0) > rounds;

  async function write() {
    if (busy || !ready) return;
    setBusy(true);
    setFail(null);
    try {
      const doc = await api.document(item.id, { ...(sent ? { turns: sent } : {}), ...(assistant ? { assistant } : {}) });
      const name = documentFileName(doc.title || item.title);
      downloadText(name, doc.markdown);
      say(t("ask.document_downloaded", { name }));
      onLeft?.(doc.left_today);
    } catch (err) {
      // Said here, beside the button, which can be pressed again as it is.
      setFail(errText(err));
    }
    setBusy(false);
  }

  if (!ready) return null;
  return (
    <div class="ask-document stack" data-testid="ask-document">
      <p>
        <button class="btn quiet small" type="button" disabled={busy} aria-busy={busy} aria-describedby="ask-document-hint" onClick={write} data-testid="ask-document-write">
          {t("ask.document")}
        </button>
      </p>
      {busy && (
        <p class="quiet small" role="status" data-testid="ask-document-waiting">
          {t("ask.document_waiting")}
        </p>
      )}
      {fail && (
        <p class="bad small" role="alert" data-testid="ask-document-fail">
          {fail}
        </p>
      )}
      <p class="quiet small" id="ask-document-hint" data-testid="ask-document-hint">
        {t("ask.document_hint")}
        {cut ? <span data-testid="ask-document-cut"> {t("ask.document_cut", { n: rounds })}</span> : null}
      </p>
    </div>
  );
}
