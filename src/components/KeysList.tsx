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
import { api, ApiError, CHANGE_WITHIN_MS, coreRefused, isKeyLine, outcomeUnknown } from "../api";
import { lang, t } from "../i18n";
import { aroundWho, daysBack, drawnLines, lineWhoOf, listedKeys, nameMaxOf, nameUnusable, revokeAskOf, standingOf, stillListed } from "../keys";
import { errText, notice, refusedIn, unsayError } from "../lib";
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
  const who = lineWhoOf(line) ?? undefined;
  // Refused, or sent after the key was revoked (web#919): the sentence has its own place for who came.
  if (line.type === "daily" && (line.action === "blocked" || line.action === "tried_after_revoke")) {
    // A revoked key that no one is named for has a sentence of its own: in English it needs a subject.
    const said = aroundWho(t(line.action === "tried_after_revoke" && !who ? "keys.log.tried_after_revoke_unnamed" : `keys.log.${line.action}`, { n: line.count, who: "{who}" }), who);
    return (
      <span class="key-line-what">
        {said.before}
        {said.who && <b>{said.who}</b>}
        {said.after}
        {" · "}
        {t("keys.log.last", { time: timeSaid(Date.parse(line.last_at)) })}
      </span>
    );
  }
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
async function readLines(id: string, withinMs?: number): Promise<KeyLine[]> {
  const all: KeyLine[] = [];
  let cursor: string | null | undefined;
  for (let i = 0; i < 20; i++) {
    const page = await api.keyActivity(id, cursor, withinMs);
    // Read to learn what became of a request (`withinMs`), its lines are held to being lines too (web#585).
    if (!Array.isArray(page?.entries) || (withinMs && !page.entries.every(isKeyLine))) throw new Error("not a record");
    all.push(...page.entries);
    cursor = page.next_cursor;
    if (!cursor) break;
  }
  return all;
}

/**
 * Asks before a key's whole record is cleared. A request that leaves it unknown whether the record was cleared (see
 * `outcomeUnknown`) is followed by one reading of the record (web#574): nothing in it, it was cleared;
 * lines in it, it was not, said in the card; unreadable, it is not known, said so with a button that reads again and
 * sends nothing, and one that closes the card.
 */
function ClearAll({ k, onDone, onLines, onClose }: { k: Key; onDone: () => void; onLines: (lines: KeyLine[]) => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [unsure, setUnsure] = useState(false);
  const [shaken, setShaken] = useState(0);
  const notDone = (words: string) => {
    setBusy(false);
    setUnsure(false);
    setFailed(words);
    setShaken((n) => n + 1);
  };
  const look = () => {
    setBusy(true);
    readLines(k.id, CHANGE_WITHIN_MS).then(
      (lines) => {
        if (lines.length === 0) return onDone();
        onLines(lines);
        notDone(t("keys.clear.left"));
      },
      () => {
        setBusy(false);
        setFailed(null);
        setUnsure(true);
      },
    );
  };
  const clear = () => {
    if (busy) return;
    setBusy(true);
    api.clearKeyActivity(k.id).then(onDone, (err) => (outcomeUnknown(err) ? look() : notDone(errText(err))));
  };
  return (
    <Sheet title={t("keys.clear.title")} onClose={onClose} testid="key-clear" shaken={shaken}>
      <p class="key-sheet-words">{t("keys.clear.lead", { name: k.name })}</p>
      {failed && (
        <p class="key-sheet-words bad" role="alert" data-testid="key-clear-failed">
          {failed}
        </p>
      )}
      {unsure && (
        <p class="key-sheet-words" role="status" data-testid="key-clear-unsure">
          {t("keys.unsure_said")}
        </p>
      )}
      {unsure ? (
        <div class="key-acts ends">
          <button class="btn quiet" type="button" data-testid="key-clear-close" onClick={onClose}>
            {t("keys.revoke.close")}
          </button>
          <button class="btn" type="button" disabled={busy} aria-busy={busy} data-testid="key-clear-look" onClick={() => !busy && look()}>
            {t("keys.revoke.look")}
          </button>
        </div>
      ) : (
        <div class="key-acts ends">
          <button class="btn quiet" type="button" onClick={onClose}>
            {t("keys.clear.keep")}
          </button>
          <button class="btn danger" type="button" disabled={busy} aria-busy={busy} data-testid="key-clear-do" onClick={clear}>
            {t("keys.clear.do")}
          </button>
        </div>
      )}
    </Sheet>
  );
}

/**
 * How long a request to revoke a key may take, and how long the reading of the list that follows one with no answer
 * may take (web#534). It is the time every change on this page is given (`CHANGE_WITHIN_MS`, web#574).
 */
export const REVOKE_WITHIN_MS = CHANGE_WITHIN_MS;

/**
 * Whether an answer to revoking a key says that the key was not revoked: only the core's own refusal does, its JSON
 * 4xx (not signed in, not allowed). Everything else says nothing of what the core did with the request, and the
 * list is read: no answer in time or none at all, an answer that is not the core's (a 2xx among them), any 5xx whoever
 * sent it, and any 404 (web#571, web#574, web#585; for the 404 see internal-qa#228 c8014458021).
 */
/**
 * What this list says in the app's notice is said as the page's other sentences are (web#587): whole, and when it went
 * wrong its "!" is the sentence's own and close before the words; for as long as any notice of the app's `say`.
 */
const say = (text: string, _action?: undefined, bad = false) => void notice({ text, bad, whole: true }, 5000);
const sayError = (err: unknown) => say(errText(err), undefined, true);
const refusedToRevoke = (err: unknown) => coreRefused(err) && (err as ApiError).status !== 404;

/**
 * Asks before a key is revoked. Revoked is what the core's 2xx says, and nothing else. An answer that does not say
 * what the core did with the request (`refusedToRevoke`) is not waited on and nothing is said of the key from it: the
 * list is read once, and by it the key was revoked (the list no longer has it as one that works: `onDone`, with that
 * list) or was not (said in the card, as when the core refuses). Only when the list cannot be read either is it said
 * that it is not known, with a button that reads the list again, which never sends the request to revoke a second
 * time, and one that closes the card. While the list is read the button says that it is being looked at.
 *
 * Once "Revoke" is pressed the request is out and cannot be taken back, so the button beside it no longer says "Keep
 * it": it says "Close" until there is an outcome, and closes the card and nothing else (web#574). The card closed
 * (`shown` false), the press still goes on to its end and its outcome is still told: revoked, as always (`onDone`);
 * not revoked, in the notice (`onNot`); not known, nothing is said (`onNot` with no list).
 */
function RevokeKey({ k, shown, put, onDone, onNot, onClose }: { k: Key; shown: boolean; put: (list: KeyList) => void; onDone: (list?: KeyList) => void; onNot: (known: boolean) => void; onClose: (pending: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [unsure, setUnsure] = useState(false);
  // The request to revoke is no longer waited for and the list is being read: the button says so in words.
  const [looking, setLooking] = useState(false);
  const [shaken, setShaken] = useState(0);
  // Whether the card is on the screen, as of now: read when an answer comes.
  const open = useRef(shown);
  open.current = shown;
  const ask = revokeAskOf(k);
  const notDone = () => {
    if (!open.current) return onNot(true);
    setBusy(false);
    setLooking(false);
    setUnsure(false);
    setFailed(true);
    setShaken((n) => n + 1);
  };
  const look = () => {
    setBusy(true);
    setLooking(true);
    api.keysNow().then((now) => {
      if (!now) {
        if (!open.current) return onNot(false);
        setBusy(false);
        setLooking(false);
        setFailed(false);
        setUnsure(true);
      } else if (stillListed(now.keys, k.id)) {
        put(now);
        notDone();
      } else onDone(now);
    });
  };
  const revoke = () => {
    if (busy) return;
    setBusy(true);
    api.revokeKey(k.id).then(
      () => onDone(),
      (err) => (refusedToRevoke(err) ? notDone() : look()),
    );
  };
  if (!shown) return null;
  return (
    <Sheet title={t("keys.revoke.title", { name: k.name })} onClose={() => onClose(busy)} testid="key-revoke" shaken={shaken}>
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
          <button class="btn quiet" type="button" data-testid="key-revoke-close" onClick={() => onClose(busy)}>
            {t("keys.revoke.close")}
          </button>
          <button class={`btn${looking ? " waits-in-words" : ""}`} type="button" disabled={busy} aria-busy={busy} data-testid="key-revoke-look" onClick={() => !busy && look()}>
            {t(looking ? "keys.revoke.checking" : "keys.revoke.look")}
          </button>
        </div>
      ) : (
        <div class="key-acts ends">
          <button class="btn quiet" type="button" data-testid="key-revoke-keep" onClick={() => onClose(busy)}>
            {t(busy ? "keys.revoke.close" : "keys.revoke.keep")}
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
function KeyLog({ k, copies, done, unsure, quiet, onChanged }: { k: Key; copies: number; done: (text: string) => void; unsure: (look: () => void) => void; quiet: () => void; onChanged: () => void }) {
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
    // It is still in the record, or may be: it is put back where it was.
    const back = () => setLines((now) => (now && !now.some((l) => l.id === line.id) ? before.filter((l) => l.id === line.id || now.some((n) => n.id === l.id)) : now));
    // Whether the line went is not known (web#574): the record is read, once, and says. Unreadable, that is said,
    // with the way to read it again; nothing is sent a second time.
    const look = () => {
      const mine = ++seq.current;
      readLines(k.id, CHANGE_WITHIN_MS).then(
        (all) => {
          if (mine === seq.current) setLines(all);
          if (all.some((l) => l.id === line.id)) return say(t("keys.line.left"), undefined, true);
          quiet();
          onChanged();
        },
        () => {
          back();
          unsure(look);
        },
      );
    };
    api.clearKeyLine(k.id, line.id).then(onChanged, (err) => {
      if (outcomeUnknown(err)) return look();
      back();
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
          onLines={setLines}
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

/**
 * A key's name, changed in place. A request that leaves it unknown whether the name was saved (see
 * `outcomeUnknown`) is followed by one reading of the list (web#574): the key has the new name, it was saved; it has not,
 * it was not, said as that is always said; unreadable, it is not known, said in the notice with the way to read again.
 */
function Rename({ k, onSaved, onRead, onGone, onClose, wrong, unsure, quiet }: { k: Key; onSaved: (k: Key, read?: KeyList) => void; onRead: (list: KeyList) => void; onGone: () => void; onClose: () => void; wrong: (text: string) => void; unsure: (look: () => void) => void; quiet: () => void }) {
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
    const notSaved = (err?: unknown) => {
      setBusy(false);
      // The core's own 409: for a rename that is one thing, the key was revoked, elsewhere, while this page still
      // listed it as one that works (ticket 556). Pressing Save again would be refused again. The page says so, the
      // field goes with the name that was typed, and the list is read at once, so the row is a revoked key's.
      // The row is one from this moment, whatever comes of that read (ticket 965): `onGone`.
      if (err instanceof ApiError && err.stated && err.status === 409) {
        onClose();
        onGone();
        wrong(t("keys.rename.revoked_said"));
        void api.keysNow().then((now) => now && onRead(now));
        return;
      }
      // The core refused the name in words of its own: those are said. Anything else is the page's sentence.
      const refused = err === undefined ? null : refusedIn(err);
      if (refused) return wrong(refused);
      wrong(t("keys.rename.failed_said"));
    };
    const look = () => {
      setBusy(true);
      api.keysNow().then((now) => {
        if (!now) {
          setBusy(false);
          return unsure(look);
        }
        const is = now.keys.find((x) => x.id === k.id);
        if (is && is.name === to) {
          quiet();
          return onSaved(is, now);
        }
        onRead(now);
        notSaved();
      });
    };
    api.renameKey(k.id, to).then((saved) => onSaved(saved), (err) => (outcomeUnknown(err) ? look() : notSaved(err)));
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
  /** It is not known whether a change went through: said in the notice, with `look` behind "Check again". */
  unsure: (look: () => void) => void;
  /** What this list said that stays is taken away: what it was about is over. */
  quiet: () => void;
  /** The keys, as they are listed now, that the core said were revoked when their rename was refused (409): their rows are revoked keys' (ticket 965). The block above keeps them, and takes them from its own keys to pick from (ticket 968). */
  gone: readonly Key[];
  onGone: (k: Key) => void;
}

export function KeysList({ keys, switches, put, poll, fetching, copies, onCopy, onSwap, done, wrong, unsure, quiet, gone, onGone }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  // A card for each press of "Revoke" that has not come to its end. One is on the screen at most; one that was
  // closed while its request was out stays here, not drawn, until its outcome is told (web#574).
  const [cards, setCards] = useState<{ n: number; k: Key; shown: boolean }[]>([]);
  const made = useRef(0);
  // `gone`: the keys the core said were revoked when their rename was refused (409, ticket 965). Such a row is a
  // revoked key's at once: nothing in it renames, copies or revokes. When it was revoked is not known and not
  // written, and the row stays where it is. A list that is read brings its own keys, which are not these: the row
  // is then what was read. A list that could not be read leaves these, and the row stays so.
  const dropCard = (n: number) => setCards((all) => all.filter((c) => c.n !== n));
  const rows = listedKeys(keys);
  if (!rows.length) return null;
  const from = (k: Key) => (k.source === "shortcut" ? t("keys.from.shortcut") : k.source === "extension" ? t("keys.from.extension") : null);
  const revoked = async (k: Key, read?: KeyList) => {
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
          const standing = gone.includes(k) ? "revoked" : standingOf(k);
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
                      unsure={unsure}
                      quiet={quiet}
                      onRead={put}
                      onGone={() => onGone(k)}
                      onClose={() => setRenaming(false)}
                      onSaved={(to, read) => {
                        setRenaming(false);
                        put(
                          read ?? {
                            keys: keys.map((x) => (x.id === to.id ? to : x)),
                            switches,
                          },
                        );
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
                      <span>{t("keys.cannot_now")}</span>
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
                      <button class="btn quiet small key-danger" type="button" data-testid="key-revoke-open" onClick={() => setCards((all) => [...all.filter((c) => !c.shown), { n: ++made.current, k, shown: true }])}>
                        <KeyPicture name="off" />
                        {t("keys.revoke")}
                      </button>
                    </div>
                  )}
                  <KeyLog k={k} copies={copies} done={done} unsure={unsure} quiet={quiet} onChanged={poll} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {cards.map((c) => (
        <RevokeKey
          key={c.n}
          k={c.k}
          shown={c.shown}
          put={put}
          // Closed while the request is out: the card goes from the screen and the press goes on to its end.
          onClose={(pending) => (pending ? setCards((all) => all.map((x) => (x.n === c.n ? { ...x, shown: false } : x))) : dropCard(c.n))}
          onDone={(read) => {
            dropCard(c.n);
            void revoked(c.k, read);
          }}
          // The card was closed and the key was not revoked: said in the notice, in the words the card has for it.
          // Not known: nothing is said; the list says how the key stands when it is next read.
          onNot={(known) => {
            dropCard(c.n);
            if (known) wrong(t("keys.revoke.failed"));
          }}
        />
      ))}
    </section>
  );
}
