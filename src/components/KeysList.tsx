// "Settings › Devices": the list "Your keys" under the block that connects an assistant (design `static-key-1217`).
//
// One row for a key: its name, its kind, who used it last. Opened: what stands in place of the key, when it was made,
// where it comes from, and what can be done with it (rename, copy, revoke), then the record of its use, which the user
// can clear a line at a time or all at once. A revoked key stays listed for as long as a line of its record is left:
// one sentence, the record, and nothing to do but clear it.
//
// Two things here are asked before they are done, in a card: revoking a key, and clearing its whole record. What goes
// wrong while a card is open is said in the card; anything else is said in the app's one notice.
import { useEffect, useRef, useState } from "preact/hooks";
import { api, ApiError } from "../api";
import { lang, t } from "../i18n";
import { daysBack, drawnLines, listedKeys, nameMaxOf, nameUnusable, revokeAskOf, standingOf, stillListed } from "../keys";
import { errText, refusedIn, sayError, unsayError } from "../lib";
import { meta, session } from "../session";
import type { Key, KeyLine, KeyList, KeySwitches } from "../types";
import { KeyPicture, kindWord, lastUseSaid, whenSaid } from "./KeysBlock";
import { Sheet } from "./ui";

const zone = () => session.get().user?.timezone;
const locale = () => (lang() === "zh" ? "zh-CN" : "en-GB");
const safely = (options: Intl.DateTimeFormatOptions, at: number) => {
  try {
    return new Intl.DateTimeFormat(options.hour ? "en-GB" : locale(), {
      ...options,
      timeZone: zone(),
    }).format(at);
  } catch {
    return new Intl.DateTimeFormat(options.hour ? "en-GB" : locale(), options).format(at);
  }
};
/** The account's day a moment falls on, `YYYY-MM-DD`. */
const dayOf = (at: number) => {
  const parts = Object.fromEntries(
    (() => {
      try {
        return new Intl.DateTimeFormat("en-CA", {
          timeZone: zone(),
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).formatToParts(at);
      } catch {
        return new Intl.DateTimeFormat("en-CA", {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).formatToParts(at);
      }
    })().map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
};
/** A date as Today writes one: "12月14日", "14 Dec", with the year when it is not this year. */
export function dateSaid(at: number, now = Date.now()): string {
  const sameYear = dayOf(at).slice(0, 4) === dayOf(now).slice(0, 4);
  return safely(
    lang() === "zh"
      ? {
          month: "long",
          day: "numeric",
          ...(sameYear ? {} : { year: "numeric" }),
        }
      : {
          day: "numeric",
          month: "short",
          ...(sameYear ? {} : { year: "numeric" }),
        },
    at,
  );
}
const timeSaid = (at: number) => safely({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, at);
/** The day of a merged line: "Today", "Yesterday", then the date. */
function daySaid(day: string, now = Date.now()): string {
  const back = daysBack(day, dayOf(now));
  return back === 0 ? t("keys.log.today") : back === 1 ? t("keys.log.yesterday") : dateSaid(Date.parse(`${day}T12:00:00Z`), now);
}
const limit = (name: string, otherwise: number) => {
  const v = meta.get()?.limits?.[name];
  return typeof v === "number" ? v : otherwise;
};

/** What was done, as it stands after the name of who did it; with no name before it, it begins the line (in English, with a capital). */
const after = (who: string | undefined, words: string) => (who ? words : words.charAt(0).toUpperCase() + words.slice(1));

/** What a line says was done. A merged line has how often and when last; a line of its own names its item under it. */
function LineWords({ line }: { line: KeyLine }) {
  const who = line.client?.trim();
  if (line.type === "daily")
    return (
      <span class="key-line-what">
        {who && <b>{who}</b>}
        {who && " "}
        {after(
          who,
          t(line.action === "analyze" ? "keys.log.analyze" : "keys.log.read", {
            n: line.count,
          }),
        )}
        {" · "}
        {t("keys.log.last", { time: timeSaid(Date.parse(line.last_at)) })}
      </span>
    );
  // A copy was made here, by the user, on a device: the line names the device and no one else.
  if (line.action === "copy") return <span class="key-line-what">{t("keys.log.copy", { device: who ?? "" })}</span>;
  return (
    <span class="key-line-what">
      {who && <b>{who}</b>}
      {who && " "}
      <span class={line.action === "delete" ? "key-line-del" : undefined}>{after(who, t(`keys.log.${line.action}`))}</span>
      {line.title && (
        <>
          <br />
          <span class="key-line-title">{line.title}</span>
          {line.action === "delete" && t("keys.log.title_only")}
        </>
      )}
    </span>
  );
}

/** Every line of a key's record, read page after page (the record is short: thirty days, merged by day). */
async function readLines(id: string): Promise<KeyLine[]> {
  const all: KeyLine[] = [];
  let cursor: string | null | undefined;
  for (let i = 0; i < 20; i++) {
    const page = await api.keyActivity(id, cursor);
    all.push(...page.entries);
    cursor = page.next_cursor;
    if (!cursor) break;
  }
  return all;
}

function ClearAll({ k, onDone, onClose }: { k: Key; onDone: () => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [shaken, setShaken] = useState(0);
  const clear = () => {
    if (busy) return;
    setBusy(true);
    api.clearKeyActivity(k.id).then(onDone, (err) => {
      setBusy(false);
      setFailed(errText(err));
      setShaken((n) => n + 1);
    });
  };
  return (
    <Sheet title={t("keys.clear.title")} onClose={onClose} testid="key-clear" shaken={shaken}>
      <p class="key-sheet-words">{t("keys.clear.lead", { name: k.name })}</p>
      {failed && (
        <p class="key-sheet-words bad" role="alert" data-testid="key-clear-failed">
          {failed}
        </p>
      )}
      <div class="key-acts ends">
        <button class="btn quiet" type="button" onClick={onClose}>
          {t("keys.clear.keep")}
        </button>
        <button class="btn danger" type="button" disabled={busy} aria-busy={busy} data-testid="key-clear-do" onClick={clear}>
          {t("keys.clear.do")}
        </button>
      </div>
    </Sheet>
  );
}

/**
 * How long a request to revoke a key may take, and how long the reading of the list that follows one with no answer
 * may take (web#534).
 */
export const REVOKE_WITHIN_MS = 10_000;

/**
 * Asks before a key is revoked. A request that gets no answer in time is not waited for any longer, and nothing is
 * said of the key from that: the list is read once, and by it the key was revoked (the list no longer has it as one
 * that works: `onDone`, with that list) or was not (said in the card, as when revoking fails). Only when the list
 * cannot be read either is it said that it is not known, with a button that reads the list again, which never sends
 * the request to revoke a second time, and one that closes the card. The core's own answer that there is no such key
 * is what was asked for: the key was revoked (a request that came late, or another device). A 404 that is not the
 * core's says nothing of the key and goes the way of a request with no answer. While the list is read the button
 * says that it is being looked at; the card can be closed all the while.
 */
function RevokeKey({ k, put, onDone, onClose }: { k: Key; put: (list: KeyList) => void; onDone: (list?: KeyList) => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [unsure, setUnsure] = useState(false);
  // The request to revoke is no longer waited for and the list is being read: the button says so in words.
  const [looking, setLooking] = useState(false);
  const [shaken, setShaken] = useState(0);
  const ask = revokeAskOf(k);
  const notDone = () => {
    setBusy(false);
    setLooking(false);
    setUnsure(false);
    setFailed(true);
    setShaken((n) => n + 1);
  };
  const look = () => {
    setBusy(true);
    setLooking(true);
    api.keys(REVOKE_WITHIN_MS).then(
      (now) => {
        if (stillListed(now.keys, k.id)) {
          put(now);
          notDone();
        } else onDone(now);
      },
      () => {
        setBusy(false);
        setLooking(false);
        setFailed(false);
        setUnsure(true);
      },
    );
  };
  const revoke = () => {
    if (busy) return;
    setBusy(true);
    api.revokeKey(k.id, REVOKE_WITHIN_MS).then(
      () => onDone(),
      (err) => {
        if (err instanceof ApiError && err.status === 404 && err.stated) onDone();
        // No answer in time, or a 404 that is not the core's (a gateway's page): neither says what the core did
        // with the request, so the list is read.
        else if (err instanceof ApiError && (err.late || err.status === 404)) look();
        else notDone();
      },
    );
  };
  return (
    <Sheet title={t("keys.revoke.title", { name: k.name })} onClose={onClose} testid="key-revoke" shaken={shaken}>
      <p class="key-sheet-words" data-testid="key-revoke-lead">
        {ask.is === "never" ? t("keys.revoke.lead_never") : ask.is === "used" ? t("keys.revoke.lead_plain") : t("keys.revoke.lead", { who: ask.who, when: whenSaid(ask.at) })}
      </p>
      <p class="key-sheet-words">{t("keys.revoke.more")}</p>
      {failed && (
        <p class="key-sheet-words bad" role="alert" data-testid="key-revoke-failed">
          {t("keys.revoke.failed")}
        </p>
      )}
      {unsure && (
        <p class="key-sheet-words" role="status" data-testid="key-revoke-unsure">
          {t("keys.revoke.unsure", { name: k.name })}
        </p>
      )}
      {unsure ? (
        <div class="key-acts ends">
          <button class="btn quiet" type="button" data-testid="key-revoke-close" onClick={onClose}>
            {t("keys.revoke.close")}
          </button>
          <button class={`btn${looking ? " waits-in-words" : ""}`} type="button" disabled={busy} aria-busy={busy} data-testid="key-revoke-look" onClick={() => !busy && look()}>
            {t(looking ? "keys.revoke.checking" : "keys.revoke.look")}
          </button>
        </div>
      ) : (
        <div class="key-acts ends">
          <button class="btn quiet" type="button" onClick={onClose}>
            {t("keys.revoke.keep")}
          </button>
          <button class={`btn danger${looking ? " waits-in-words" : ""}`} type="button" disabled={busy} aria-busy={busy} data-testid="key-revoke-do" onClick={revoke}>
            {t(looking ? "keys.revoke.checking" : "keys.revoke")}
          </button>
        </div>
      )}
    </Sheet>
  );
}

/** The record of one key's use. `onChanged`: a line or all of them went, so what the core lists of the key may have changed. */
function KeyLog({ k, copies, done, onChanged }: { k: Key; copies: number; done: (text: string) => void; onChanged: () => void }) {
  const [lines, setLines] = useState<KeyLine[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const seq = useRef(0);
  const read = () => {
    const mine = ++seq.current;
    setError(null);
    readLines(k.id).then(
      (all) => mine === seq.current && setLines(all),
      () => mine === seq.current && setError(t("keys.log.failed")),
    );
  };
  useEffect(read, [k.id, copies]);
  const clearOne = (line: KeyLine) => {
    const before = lines ?? [];
    setLines(before.filter((l) => l.id !== line.id));
    api.clearKeyLine(k.id, line.id).then(onChanged, (err) => {
      // It is still in the record: it is put back where it was, and why is said.
      setLines((now) => (now && !now.some((l) => l.id === line.id) ? before.filter((l) => l.id === line.id || now.some((n) => n.id === l.id)) : now));
      sayError(err);
    });
  };
  const shown = lines && drawnLines(lines);
  return (
    <div class="key-log" data-testid="key-log" aria-busy={!lines && !error}>
      <h4 class="key-log-head">
        {t("keys.log.title")}
        <small>{t("keys.log.kept", { n: limit("key_activity_days", 30) })}</small>
      </h4>
      {error ? (
        <p class="key-log-none" role="alert" data-testid="key-log-failed">
          {error}{" "}
          <button class="link" type="button" onClick={read}>
            {t("keys.retry")}
          </button>
        </p>
      ) : !shown ? (
        <div class="key-skel" style={{ width: "60%" }} />
      ) : shown.length === 0 ? (
        <p class="key-log-none" data-testid="key-log-none">
          {t(k.last_used_at ? "keys.log.none" : "keys.log.never")}
        </p>
      ) : (
        <>
          <ul class="key-lines">
            {shown.map((line) => (
              <li key={line.id} class="key-line" data-line={line.id} data-action={line.action}>
                <span class="key-line-when">{line.type === "daily" ? daySaid(line.day) : whenSaid(line.at)}</span>
                <LineWords line={line} />
                <button class="key-line-x" type="button" aria-label={t("keys.log.clear_one")} title={t("keys.log.clear_one")} onClick={() => clearOne(line)}>
                  <KeyPicture name="x" />
                </button>
              </li>
            ))}
          </ul>
          <button class="link key-log-clear" type="button" data-testid="key-clear-open" onClick={() => setAsking(true)}>
            {t("keys.log.clear_all")}
          </button>
        </>
      )}
      {asking && (
        <ClearAll
          k={k}
          onClose={() => setAsking(false)}
          onDone={() => {
            setAsking(false);
            setLines([]);
            done(t("keys.cleared_said"));
            onChanged();
          }}
        />
      )}
    </div>
  );
}

function Rename({ k, onSaved, onClose, wrong }: { k: Key; onSaved: (k: Key) => void; onClose: () => void; wrong: (text: string) => void }) {
  const [name, setName] = useState(k.name);
  const [busy, setBusy] = useState(false);
  // The field is where the typing goes as soon as it is there.
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);
  const save = () => {
    const to = name.trim();
    if (busy || !to) return;
    if (to === k.name) return onClose();
    // A name the core would refuse for a character in it is not sent: the same sentence, at once (web#572).
    if (nameUnusable(to)) return wrong(t("keys.rename.unusable_said"));
    setBusy(true);
    api.renameKey(k.id, to).then(onSaved, (err) => {
      setBusy(false);
      // The core refused the name in words of its own: those are said. Anything else is the page's sentence.
      const refused = refusedIn(err);
      if (refused) return wrong(refused);
      wrong(t("keys.rename.failed_said"));
    });
  };
  return (
    <form
      class="key-rename"
      data-testid="key-rename"
      onSubmit={(ev) => {
        ev.preventDefault();
        save();
      }}
    >
      <input type="text" value={name} maxLength={nameMaxOf(k)} aria-label={t("keys.rename")} autocomplete="off" ref={field}
        onInput={(ev) => {
          setName(ev.currentTarget.value);
          // The name is being corrected: what was said of the one that was not saved goes, as on a device's row (web#572).
          unsayError();
        }}
      />
      <button class="btn small" type="submit" disabled={busy || !name.trim()} aria-busy={busy} data-testid="key-rename-save">
        {t("keys.rename.save")}
      </button>
      <button class="btn quiet small" type="button" onClick={onClose}>
        {t("keys.rename.cancel")}
      </button>
    </form>
  );
}

interface Props {
  keys: Key[];
  switches: KeySwitches;
  /** Puts what the core lists now on the page (this list and the block above read the same one). */
  put: (list: KeyList) => void;
  /** Reads the list again, quietly. */
  poll: () => void;
  /** A copy is on its way: no second one is asked. */
  fetching: boolean;
  /** How many copies were made on this page: the open record is read again after one. */
  copies: number;
  onCopy: (k: Key) => void;
  onSwap: (k: Key) => void;
  done: (text: string) => void;
  wrong: (text: string) => void;
}

export function KeysList({ keys, switches, put, poll, fetching, copies, onCopy, onSwap, done, wrong }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [revoking, setRevoking] = useState<Key | null>(null);
  const rows = listedKeys(keys);
  if (!rows.length) return null;
  const from = (k: Key) => (k.source === "shortcut" ? t("keys.from.shortcut") : k.source === "extension" ? t("keys.from.extension") : null);
  const revoked = async (k: Key, read?: KeyList) => {
    setRevoking(null);
    done(t("keys.revoked_said", { name: k.name }));
    // What is listed now is the core's to say: a revoked key stays only while a line of its record is left. `read`:
    // the list was read just now, to learn whether the key was revoked.
    const now = read ?? (await api.keys().catch(() => null));
    if (now) put(now);
    else
      put({
        keys: keys.map((x) => (x.id === k.id ? { ...x, revoked_at: new Date().toISOString(), can_copy: false } : x)),
        switches,
      });
  };
  return (
    <section class="key-list" data-testid="keys-list">
      <h2 class="key-list-title">{t("keys.list.title")}</h2>
      <ul class="card key-rows">
        {rows.map((k) => {
          const standing = standingOf(k);
          const isOpen = open === k.id;
          const old = switches.key_copy && !k.can_copy && k.source !== "key" && standing === "works";
          const once = !k.can_copy && k.source === "key" && standing === "works";
          return (
            <li key={k.id} class="key-row" data-key={k.id} data-standing={standing} data-open={isOpen ? "" : undefined}>
              <button
                class="key-row-head"
                type="button"
                aria-expanded={isOpen}
                onClick={() => {
                  setOpen(isOpen ? null : k.id);
                  setRenaming(false);
                }}
              >
                <span class="key-mark" data-kind={k.kind}>
                  <KeyPicture name={k.kind} size={20} />
                </span>
                <span class="key-row-mid">
                  <span class="key-row-name">
                    <b>{k.name}</b>
                    <span class="key-chip" data-kind={k.kind}>
                      {kindWord(k.kind)}
                    </span>
                    {standing !== "works" && (
                      <span class="key-chip" data-standing={standing}>
                        {t(standing === "revoked" ? "keys.mark.revoked" : "keys.mark.expired")}
                      </span>
                    )}
                  </span>
                  <span class="key-row-last">{lastUseSaid(k)}</span>
                </span>
                <KeyPicture name={isOpen ? "up" : "down"} size={20} />
              </button>
              {isOpen && (
                <div class="key-row-open">
                  {renaming && (
                    <Rename
                      k={k}
                      wrong={wrong}
                      onClose={() => setRenaming(false)}
                      onSaved={(to) => {
                        setRenaming(false);
                        put({
                          keys: keys.map((x) => (x.id === to.id ? to : x)),
                          switches,
                        });
                      }}
                    />
                  )}
                  {standing === "revoked" && (
                    <p class="key-row-say" data-testid="key-row-say">
                      {t("keys.revoked_lead", {
                        n: limit("key_activity_days", 30),
                      })}
                    </p>
                  )}
                  {standing === "expired" && (
                    <p class="key-row-say" data-testid="key-row-say">
                      {t("keys.expired_lead", {
                        n: limit("device_idle_days", 90),
                      })}
                    </p>
                  )}
                  {old && (
                    <p class="key-old" data-testid="key-row-old">
                      <KeyPicture name="info" />
                      <span>{t("keys.old_list")}</span>
                    </p>
                  )}
                  {once && (
                    <p class="key-old" data-testid="key-row-once">
                      <KeyPicture name="info" />
                      <span>{t("keys.once")}</span>
                    </p>
                  )}
                  <p class="key-facts">
                    <span class="key-mask">{k.masked}</span>
                    <span>
                      {t("keys.made", {
                        date: dateSaid(Date.parse(k.created_at)),
                      })}
                    </span>
                    {from(k) && <span>{from(k)}</span>}
                  </p>
                  {standing !== "revoked" && (
                    <div class="key-acts row">
                      {standing === "works" && (
                        <button class="btn quiet small" type="button" data-testid="key-rename-open" onClick={() => setRenaming(true)}>
                          <KeyPicture name="pen" />
                          {t("keys.rename")}
                        </button>
                      )}
                      {standing === "works" && k.can_copy && (
                        <button class="btn quiet small" type="button" data-testid="key-row-copy" disabled={fetching} aria-busy={fetching} onClick={() => onCopy(k)}>
                          <KeyPicture name="key" />
                          {t("keys.copy_key")}
                        </button>
                      )}
                      {old && (
                        <button class="btn quiet small" type="button" data-testid="key-row-swap" onClick={() => onSwap(k)}>
                          <KeyPicture name="swap" />
                          {t("keys.swap")}
                        </button>
                      )}
                      <button class="btn quiet small key-danger" type="button" data-testid="key-revoke-open" onClick={() => setRevoking(k)}>
                        <KeyPicture name="off" />
                        {t("keys.revoke")}
                      </button>
                    </div>
                  )}
                  <KeyLog k={k} copies={copies} done={done} onChanged={poll} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {revoking && <RevokeKey k={revoking} put={put} onClose={() => setRevoking(null)} onDone={(read) => void revoked(revoking, read)} />}
    </section>
  );
}
