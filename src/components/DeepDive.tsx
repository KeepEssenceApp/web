import { useState } from "preact/hooks";
import { api } from "../api";
import { t } from "../i18n";
import { copyText, errText, useLoad } from "../lib";
import { go } from "../router";
import { entryWord } from "../thread-turns";
import { canManage, meta } from "../session";
import { useStore } from "../store";
import { queueHintOf, queueIdleDays } from "../item-life";
import type { DeepDiveEntry } from "../types";
import { Icon, Loading, Sheet } from "./ui";

const isLink = (s: string) => /^https?:\/\/\S+$/i.test(s.trim());

/**
 * What "Deep dive" opens: add to the queue (a deep read first), or go to an assistant now.
 * `nowOnly` is the queue's "Start a deep dive", where the first choice is already made.
 * `chat` is what the page that opens it has already read about the item's conversation (the item's own page has): whether
 * the item can be asked about, and its conversation as far as it is read. Given, neither is read here a second time.
 */
export function DeepDive({ itemId, nowOnly, chat, onClose, onQueued, onWent }: {
  itemId: string;
  nowOnly?: boolean;
  chat?: { can: boolean; thread: { turns: unknown[] } | null | undefined };
  onClose: () => void;
  onQueued?: () => void;
  onWent?: () => void;
}) {
  const { data, error } = useLoad(async () => {
    // Whether the built-in assistant can be asked about the item on its own page: the core says so with the item
    // (`can_chat` true; false, absent or unread: no such choice). A page that has the item says it, and the item is not read again.
    const [a, s, item] = await Promise.all([api.assistants(), api.settings(), chat ? null : api.item(itemId).catch(() => null)]);
    const able = a.assistants.filter((x) => x.steps.includes("deep_dive"));
    // The deep read is done by the assistant chosen for it, and only while it still may.
    const reader = a.assistants.some((x) => x.id === s.roles.deep_read && x.steps.includes("deep_read"));
    return { able, reader, canChat: item?.can_chat === true, preferred: s.roles.deep_dive ?? null };
  }, []);
  // Whether there is a conversation already decides the word on the choice. It is read apart from the choices, which do
  // not wait for it: until it is read (and when it cannot be), the word is the one for a first time.
  const canChat = chat ? chat.can : data?.canChat === true;
  const read = useLoad(async () => (canChat && !chat ? api.itemThread(itemId).catch(() => null) : null), [itemId, canChat, !chat]);
  const thread = chat ? chat.thread : read.data;
  const [picked, setPicked] = useState<string | null>(null);
  const [entry, setEntry] = useState<DeepDiveEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<string | null>(null);

  const able = data?.able ?? [];
  const idleDays = queueIdleDays(useStore(meta));
  // What queueing does for this user's setup, said plainly.
  const hint = queueHintOf(Boolean(data?.reader), able.length > 0, idleDays);
  const queueHint = t(hint.key, hint.vars);
  const connect = canManage() && (
    <a class="link" href="/assistants/connect">
      {t("assistant.connect")}
    </a>
  );
  const chosen = picked ?? (able.some((a) => a.id === data?.preferred) ? data!.preferred! : able[0]?.id);

  async function queue() {
    setBusy(true);
    try {
      await api.enqueue(itemId);
      onQueued?.();
      onClose();
    } catch (err) {
      setFail(errText(err));
      setBusy(false);
    }
  }
  /** Ask here: the item's own conversation, on its full screen. Nothing is registered: the core is told only when a question is asked. */
  function askHere() {
    onClose();
    go(`/item/${encodeURIComponent(itemId)}/chat`);
  }
  async function start() {
    setBusy(true);
    setFail(null);
    try {
      setEntry(await api.startDeepDive(itemId, chosen));
      onWent?.();
    } catch (err) {
      setFail(errText(err));
    }
    setBusy(false);
  }

  return (
    <Sheet title={t("dive.title")} onClose={onClose}>
      {!data ? (
        <Loading error={error} />
      ) : entry ? (
        <div class="stack">
          <p class="label">{t("dive.opening")}</p>
          <p class="opening" data-testid="opening-line">{entry.opening_line}</p>
          <p class="quiet small">{t("dive.opening_hint", { name: entry.assistant.name })}</p>
          <div class="row">
            <button class="btn" type="button" onClick={() => copyText(entry.opening_line)}>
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
        </div>
      ) : (
        <div class="stack">
          {canChat && (
            <div class="choice">
              <button class="btn" type="button" disabled={busy} onClick={askHere} data-testid="dive-ask">
                <Icon name="chat" />
                {t(entryWord(thread))}
              </button>
              <p class="quiet small">{t("dive.ask_hint")}</p>
            </div>
          )}
          {!nowOnly && (
            <div class="choice">
              <button class={canChat ? "btn quiet" : "btn"} type="button" disabled={busy} aria-busy={busy} onClick={queue}>
                {t("dive.queue")}
              </button>
              <p class="quiet small" data-testid="queue-hint">{queueHint}</p>
              {/* With nobody to read it or to go to, the way forward is to connect an assistant. */}
              {!data.reader && able.length === 0 && connect}
            </div>
          )}
          {/* "Go now" is only there when there is somewhere to go. */}
          {able.length > 0 ? (
            <div class="choice">
              <fieldset class="options">
                <legend class="label">{t("dive.pick")}</legend>
                {able.map((a) => (
                  <label class="option" key={a.id}>
                    <input type="radio" name="dive-assistant" checked={a.id === chosen} onChange={() => setPicked(a.id)} />
                    <span>{a.name}</span>
                    <span class="quiet small">{t(a.kind === "chat" ? "assistant.chat" : "assistant.scheduled")}</span>
                  </label>
                ))}
              </fieldset>
              <button class={nowOnly && !canChat ? "btn" : "btn quiet"} type="button" disabled={busy} aria-busy={busy} onClick={start}>
                {t("dive.now")}
              </button>
              <p class="quiet small">{t("dive.now_hint")}</p>
            </div>
          ) : (
            (nowOnly || data.reader) && (
              <div class="choice">
                <p class={nowOnly ? "sentence" : "quiet small"} data-testid="no-diver">{t("dive.no_assistant")}</p>
                {connect}
              </div>
            )
          )}
          {fail && <p class="sentence bad" role="alert">{fail}</p>}
        </div>
      )}
    </Sheet>
  );
}
