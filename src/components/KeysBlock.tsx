// "Settings › Devices": the block that connects an assistant with a key (web#434, design `static-key-1217`).
//
// A key is picked, the note for the assistant that goes with its kind stands under it, and two buttons copy the note
// and the key. The text of a key is never on the screen and there is no "show": it goes from the core's answer to the
// clipboard (src/key-copy.ts) and is kept nowhere. What stands in its place is what the core gives as `masked`.
//
// What is said after an action is the app's one notice (`notice`); what goes wrong is said there too, as the app says
// what goes wrong everywhere, and stays until it is dealt with. While a card is open, what goes wrong in it is said in
// the card.
//
// Where the deployment keeps no copy of a key (`key_copy` off) a key is copied once, as it is made. One that could not
// be copied then can never be had by anyone, so it is revoked for the user at once.
import { h } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { api, ApiError, outcomeUnknown } from "../api";
import { lang, t } from "../i18n";
import { copyOnItsWay, copyWords } from "../key-copy";
import { defaultKey, KEY_NAME_MAX, lastUseOf, madeSince, nameTaken, noteKindOf, noteOf, workingKeys } from "../keys";
import { endSaid, errText, notice, renotice, said, sayUnsure, useLoad } from "../lib";
import { session } from "../session";
import { createStore, useStore } from "../store";
import { whenOf } from "../today-list";
import type { Key, KeyKind, KeyList, KeyMade, KeySwitches } from "../types";
import { KeysList } from "./KeysList";
import { Select, Sheet } from "./ui";

/** How long "Copied" stands on a button: as long as the notice that says what was copied. */
const COPIED_MS = 8000;
/**
 * How long a key may be on its way. While it is, no other key can be picked, so the wait has an end: past it the copy
 * is given up, said as a key that could not be had, and the block is free again. Ten seconds, as long as the app
 * waits elsewhere for an answer that is usually there within one (`WAIT_MS`, src/push.ts).
 */
export const COPY_WITHIN_MS = 10_000;

// The design's line pictures, 24 to the box, drawn 16 (20 in a round mark).
const PICTURES = {
  key: "M12 15.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0zM10.8 12.2 20 3M16 7l3 3M13.5 9.5l2 2",
  plus: "M12 5v14M5 12h14",
  copy: "M11.5 9h6a2.5 2.5 0 0 1 2.5 2.5v6a2.5 2.5 0 0 1-2.5 2.5h-6A2.5 2.5 0 0 1 9 17.5v-6A2.5 2.5 0 0 1 11.5 9zM5.5 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v.5",
  check: "M4.5 12.5 10 18 19.5 6.5",
  swap: "M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4",
  info: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 11v5.5M12 7.6v.3",
  writer: "M12 3.5v9M8 9l4 4 4-4M4 14.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3.5",
  pen: "M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4",
  off: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM6 6l12 12",
  x: "M6 6l12 12M18 6 6 18",
  down: "M6 9l6 6 6-6",
  up: "M6 15l6-6 6 6",
  // A device of any kind: the design's laptop with its phone standing in front of it. What a row is signed in on is not
  // known (the core does not say, and the name is not read for it), so every row has this one.
  device: "M16.5 8.5V7A1.5 1.5 0 0 0 15 5.5H5A1.5 1.5 0 0 0 3.5 7v6.5A1.5 1.5 0 0 0 5 15h9M2 18.5h12M15.5 8.5h4A1.5 1.5 0 0 1 21 10v9a1.5 1.5 0 0 1-1.5 1.5h-4A1.5 1.5 0 0 1 14 19v-9a1.5 1.5 0 0 1 1.5-1.5zM17 17.5h1",
  clock: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2",
  bot: "M12 3.5v3M7 6.5h10A2.5 2.5 0 0 1 19.5 9v7a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 16V9A2.5 2.5 0 0 1 7 6.5zM9 11.5v2M15 11.5v2",
  analyzer: "M12 3.5 13.8 9a2 2 0 0 0 1.2 1.2l5.5 1.8-5.5 1.8a2 2 0 0 0-1.2 1.2L12 20.5 10.2 15A2 2 0 0 0 9 13.8L3.5 12 9 10.2A2 2 0 0 0 10.2 9L12 3.5z",
} as const;
export function KeyPicture({ name, size = 16 }: { name: keyof typeof PICTURES; size?: number }) {
  return (
    <svg class="icon" data-icon={name} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
      <path d={PICTURES[name]} />
    </svg>
  );
}

export const kindWord = (kind: KeyKind) => t(kind === "writer" ? "keys.kind.writer" : "keys.kind.analyzer");

/** "just now", "12 min ago", "Today 14:02", "Yesterday 21:40", then the date: the days are the account's, as on Today. */
export function whenSaid(iso: string, now = Date.now()): string {
  const when = whenOf(iso, now, session.get().user?.timezone, lang() === "zh" ? "zh-CN" : "en-GB");
  return when.is === "just_now" ? t("common.just_now") : when.is === "minutes" ? t("today.when.minutes", { n: when.n }) : when.is === "date" ? when.date : t(`today.when.${when.is}`, { time: when.time });
}

/** "Last used: Claude Code · Edited an item · Today 14:02", or "Not used yet". */
export function lastUseSaid(k: Key): string {
  const last = lastUseOf(k);
  if (!last) return t("keys.never");
  return t("keys.last", { what: [last.by, last.did && t(`keys.did.${last.did}`), whenSaid(last.at)].filter(Boolean).join(" · ") });
}

/** A key's name cut to what a key made here may be called (an old device's may be longer). */
const nameForNew = (name: string) => [...name.trim()].slice(0, KEY_NAME_MAX).join("");

/**
 * What is said of a key that was refused for a reason pressing again does not change (web#577): any 4xx. The core's
 * own sentence where it gave one a reader can use (as many keys as there can be, too many made today, a name it does
 * not take, a device that may not), the interface's general sentence where it gave none. A 401 is not said here: the
 * device is signed out by it. Only the core's own JSON 4xx comes this far (web#585): a 5xx, and an answer that is
 * not the core's, leave it unknown whether the key was made (`outcomeUnknown`), the list is read, and nothing asks
 * for the button to be pressed again. Null is left for what is not the core's to say; see `saidRefused` for
 * what a card does with it. That a 5xx is no refusal is said in one place, `coreRefused`, and not again here
 * (web#627): what comes here has been through it.
 */
const refusal = (err: unknown) => (err instanceof ApiError && err.status >= 400 && err.status !== 401 ? errText(err) : null);

/**
 * What a card says of a key that was not made: the core's sentence, and only where the core itself refused and that
 * is its to say (`refusal`). `null` for everything else, whatever it is: an outcome that is not known (`outcomeUnknown`),
 * and a failure that is no answer of the core's at all. Nothing then says that the key was not made, and nothing asks
 * for the button again, which could make a second key of the same name: the list is read, once, and says (web#596).
 */
const saidRefused = (err: unknown) => (outcomeUnknown(err) ? null : refusal(err));

/**
 * What came of making a key: the key, and for a deployment that keeps no copy, whether its text reached the clipboard.
 * `revoked`: it did not, and whether the key, of no use to anyone, could be revoked for the user.
 */
interface Made { key: Key; copied: "copied" | "refused" | null; revoked?: boolean }

/**
 * Makes a key. Where the core keeps no copy (`key_copy` off) the answer holds the text this once: it goes to the
 * clipboard within the same press and is dropped; nothing of it is returned or kept.
 *
 * Whether the core keeps a copy is what its answer says, not what the page read earlier: an answer that holds the
 * text, where the page had read that copies are kept, is the answer of a core that keeps none any more. It is
 * handled the same way, the text copied once it is here.
 *
 * An answer that is a key and holds no text says itself whether that is in order: it is where the core keeps a copy
 * of this key (`can_copy`), which can then be copied whenever it is asked for. Without that word the text can be had
 * from nowhere, and the answer does not say that the key was made as it was asked for: it fails as `NoText` (web#596),
 * the list is read, and the card says what the list shows, as for any outcome that is not known.
 */
class NoText extends Error {}
const madeWithoutText = (key: Key): Made => {
  if (key.can_copy !== true) throw new NoText();
  return { key, copied: null };
};
async function makeKey(kind: KeyKind, name: string, keepsCopy: boolean): Promise<Made> {
  const strip = (made: KeyMade): Key => {
    const { key: _text, ...key } = made;
    return key;
  };
  let made: Key | null = null;
  let failed: unknown = null;
  let hadText = false;
  const once = async (): Promise<Made> => {
    const id = (made as unknown as Key).id;
    const revoked = await api.revokeKey(id).then(
      () => true,
      () => false,
    );
    return { key: made as unknown as Key, copied: "refused", revoked };
  };
  if (keepsCopy) {
    const answer = await api.createKey({ kind, name });
    made = strip(answer);
    if (typeof answer.key !== "string" || !answer.key) return madeWithoutText(made);
    const text = answer.key;
    return (await copyOnItsWay(() => Promise.resolve(text))) === "copied" ? { key: made, copied: "copied" } : once();
  }
  const copied = await copyOnItsWay(async () => {
    let answer: KeyMade;
    try {
      answer = await api.createKey({ kind, name });
    } catch (err) {
      failed = err;
      throw err;
    }
    made = strip(answer);
    if (typeof answer.key !== "string" || !answer.key) throw new Error("no text");
    hadText = true;
    return answer.key;
  });
  if (!made) throw failed ?? new Error("not made");
  if (!hadText) return madeWithoutText(made);
  if (copied === "copied") return { key: made, copied: "copied" };
  return once();
}

/**
 * What the list says of a request to make a key that left it unknown whether the key was made (see
 * `outcomeUnknown`; web#574): the list is read once. It has the new key: that key, and the list. Anything else, the list
 * unreadable too, is "not known", and only that: a key not there yet may still come, and pressing again could make a
 * second key of the same name, so nothing asks for that. Where the core keeps no copy of a key, a key the list has is
 * `lost`: it was made, and its text was in the answer that never came, so it can never be copied.
 */
async function madeAfterAll(before: Key[], kind: KeyKind, name: string, keepsCopy: boolean): Promise<{ key: Key; list: KeyList; lost: boolean } | null> {
  const list = await api.keysNow();
  const key = list ? madeSince(before, list.keys, kind, name) : null;
  return list && key ? { key, list, lost: !keepsCopy || list.switches?.key_copy === false } : null;
}

function NewKey({ keys, switches, onMade, onClose }: { keys: Key[]; switches: KeySwitches; onMade: (made: Made, read?: KeyList) => void; onClose: (unsure: boolean) => void }) {
  const [kind, setKind] = useState<KeyKind | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  // It is not known whether the key was made: nothing is left to press but "Close".
  const [unsure, setUnsure] = useState(false);
  // The key was made and its text never came, where no copy is kept: its name. Nothing is left to press but "Close".
  const [lost, setLost] = useState<string | null>(null);
  const [shaken, setShaken] = useState(0);
  const ready = !!kind && name.trim() !== "";
  const create = () => {
    if (!kind || !ready || busy || unsure) return;
    setBusy(true);
    makeKey(kind, name.trim(), switches.key_copy).then(onMade, async (err) => {
      const refused = saidRefused(err);
      if (refused === null) {
        const after = await madeAfterAll(keys, kind, name.trim(), switches.key_copy);
        if (after && !after.lost) return onMade({ key: after.key, copied: null }, after.list);
        setBusy(false);
        setFailed(null);
        if (after) {
          setLost(after.key.name);
          setShaken((n) => n + 1);
        }
        return setUnsure(true);
      }
      setBusy(false);
      setFailed(refused);
      setShaken((n) => n + 1);
    });
  };
  const kinds: { kind: KeyKind; words: string }[] = [
    { kind: "writer", words: t("keys.new.writer") },
    { kind: "analyzer", words: t(switches.analyzer_key_delete ? "keys.new.analyzer" : "keys.new.analyzer_no_delete") },
  ];
  return (
    <Sheet title={t("keys.new.title")} onClose={() => onClose(unsure)} typing testid="key-new" shaken={shaken}>
      <form
        class="key-form"
        onSubmit={(ev) => {
          ev.preventDefault();
          create();
        }}
      >
        <fieldset class="key-kinds" disabled={unsure}>
          <legend class="key-ask">{t("keys.new.kind")}</legend>
          {kinds.map((x) => (
            <label key={x.kind} class="key-kind" data-kind={x.kind} data-on={kind === x.kind ? "" : undefined}>
              <span class="key-mark" data-kind={x.kind}>
                <KeyPicture name={x.kind} size={20} />
              </span>
              <span class="key-kind-words">
                <b>{kindWord(x.kind)}</b>
                <span>{x.words}</span>
              </span>
              <input type="radio" name="key-kind" value={x.kind} checked={kind === x.kind} onChange={() => setKind(x.kind)} />
            </label>
          ))}
        </fieldset>
        <label class="key-name">
          <span class="key-ask">{t("keys.new.name")}</span>
          <input
            type="text"
            value={name}
            maxLength={KEY_NAME_MAX}
            placeholder={t("keys.new.name_eg")}
            autocomplete="off"
            data-testid="key-new-name"
            disabled={unsure}
            onInput={(ev) => {
              setName(ev.currentTarget.value);
              setFailed(null);
            }}
          />
        </label>
        {/* One sentence under the name: what went wrong, else that the name is in use already (told, not refused), else what a name is for. */}
        {lost !== null ? (
          <p class="key-hint bad" role="alert" data-testid="key-new-lost">{t("keys.new.lost", { name: lost })}</p>
        ) : unsure ? (
          <p class="key-hint" role="status" data-testid="key-new-unsure">{t("keys.new.unsure", { name: name.trim() })}</p>
        ) : failed ? (
          <p class="key-hint bad" role="alert" data-testid="key-new-failed">{failed}</p>
        ) : nameTaken(keys, name) ? (
          <p class="key-hint same" data-testid="key-new-same">{t("keys.new.same_name")}</p>
        ) : (
          <p class="key-hint" data-testid="key-new-hint">{t("keys.new.name_hint")}</p>
        )}
        {/* A key that was made and never reached this page is past being copied once: the line is not said of it (web#587). */}
        {!switches.key_copy && lost === null && (
          <p class="key-never" data-testid="key-new-once">
            <KeyPicture name="info" />
            <span>{t("keys.new.once")}</span>
          </p>
        )}
        {unsure ? (
          <div class="key-acts ends">
            <button class="btn quiet" type="button" data-testid="key-new-close" onClick={() => onClose(true)}>
              {t("keys.revoke.close")}
            </button>
          </div>
        ) : (
          <div class="key-acts ends">
            <button class="btn quiet" type="button" onClick={() => onClose(false)}>
              {t("keys.new.not_now")}
            </button>
            <button class="btn" type="submit" disabled={!ready || busy} aria-busy={busy} data-testid="key-new-create">
              <KeyPicture name="check" />
              {t("keys.new.create")}
            </button>
          </div>
        )}
      </form>
    </Sheet>
  );
}

/** "Get a new one" for a device connected earlier, whose credential cannot be copied: a new Save key under its name. The old one stays. */
function SwapKey({ old, keys, onMade, onClose }: { old: Key; keys: Key[]; onMade: (made: Made, read?: KeyList) => void; onClose: (unsure: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  // It is not known whether the new key was made: nothing is left to press but "Close".
  const [unsure, setUnsure] = useState(false);
  // The new key was made and its text never came, where no copy is kept: its name. Only "Close" is left then too.
  const [lost, setLost] = useState<string | null>(null);
  const [shaken, setShaken] = useState(0);
  const swap = () => {
    if (busy || unsure) return;
    setBusy(true);
    makeKey("writer", nameForNew(old.name), true).then(onMade, async (err) => {
      const refused = saidRefused(err);
      if (refused === null) {
        const after = await madeAfterAll(keys, "writer", nameForNew(old.name), true);
        if (after && !after.lost) return onMade({ key: after.key, copied: null }, after.list);
        setBusy(false);
        setFailed(null);
        if (after) {
          setLost(after.key.name);
          setShaken((n) => n + 1);
        }
        return setUnsure(true);
      }
      setBusy(false);
      setFailed(refused);
      setShaken((n) => n + 1);
    });
  };
  return (
    <Sheet title={t("keys.swap.title", { name: old.name })} onClose={() => onClose(unsure)} testid="key-swap" shaken={shaken}>
      <p class="key-sheet-words">{t("keys.swap.lead")}</p>
      {failed && <p class="key-sheet-words bad" role="alert" data-testid="key-swap-failed">{failed}</p>}
      {lost !== null && <p class="key-sheet-words bad" role="alert" data-testid="key-swap-lost">{t("keys.new.lost", { name: lost })}</p>}
      {unsure && lost === null && <p class="key-sheet-words" role="status" data-testid="key-swap-unsure">{t("keys.swap.unsure")}</p>}
      {unsure ? (
        <div class="key-acts ends">
          <button class="btn quiet" type="button" data-testid="key-swap-close" onClick={() => onClose(true)}>
            {t("keys.revoke.close")}
          </button>
        </div>
      ) : (
        <div class="key-acts ends">
          <button class="btn quiet" type="button" onClick={() => onClose(false)}>
            {t("keys.swap.not_now")}
          </button>
          <button class="btn" type="button" disabled={busy} aria-busy={busy} data-testid="key-swap-do" onClick={swap}>
            <KeyPicture name="swap" />
            {t("keys.swap")}
          </button>
        </div>
      )}
    </Sheet>
  );
}

/**
 * A key is on its way to the clipboard. Kept for the page, not for the block that was pressed (ticket 965): the
 * person may leave "Devices" and be back before it ends, and the block they come back to is another one. It shows
 * the copy on its way as the first did, and no second one is asked meanwhile.
 */
const onItsWay = createStore(false);
/** What a copy that ends needs of the block that is on the page then. */
interface OnPage {
  wrong: (text: string, again?: () => void) => void;
  /** The key could not be had: said, and it stays, with "Try again" in it, which does `again` when the list of keys is on the page and reads the list when it could not be read (ticket 984). */
  noKey: (again: () => void) => void;
  /** What "Try again" in that sentence does, as the block is when it is pressed. */
  tryAgain: (again: () => void) => void;
  done: (text: string) => void;
  mark: (what: "note" | "key" | null) => void;
  unstay: () => void;
  /** A copy was made: the open record is read again. */
  counted: () => void;
  /** Reads the list again, quietly. */
  poll: () => void;
  now: () => { keys: Key[]; key: Key | null; copy: (k: Key, row?: boolean) => void };
}
/**
 * The block that is on the page now, or none: the person is not on "Devices". Where the person is when a copy ends
 * is what decides how it is said, not the block that was pressed (ticket 965, user experience c8248700131).
 */
let onPage: OnPage | null = null;
/**
 * The presses of "Copy this note", counted (ticket 984). A press within the ten seconds of the one before takes its
 * place: what the earlier write comes to is not said, and only the later one's ten seconds count. Kept for the page,
 * as `onItsWay` is: what is said may be said away from "Devices".
 */
let notePress = 0;

export function KeysBlock() {
  const list = useLoad(api.keys, []);
  const [picked, setPicked] = useState<string | null>(null);
  const [copied, setCopied] = useState<"note" | "key" | null>(null);
  const fetching = useStore(onItsWay);
  /** Counts the copies made here: a copy is a line of the key's record, which is read again when one was made. */
  const [copies, setCopies] = useState(0);
  /** The keys and the key picked now and the way to copy one, as of the last time the block was drawn: for what is pressed later, in a notice. */
  const now = useRef<{ keys: Key[]; key: Key | null; copy: (k: Key, row?: boolean) => void }>({ keys: [], key: null, copy: () => {} });
  const [sheet, setSheet] = useState<{ is: "new" } | { is: "swap"; old: Key } | null>(null);
  /** The notice this block put up that does not go by itself: taken down when what it was about is over, or with the block. */
  const stays = useRef<number | null>(null);
  const copiedTimer = useRef(0);
  const unstay = () => {
    if (stays.current !== null) endSaid(stays.current);
    stays.current = null;
  };
  /** This block, for a copy that ends while it is on the page: `onPage` from when it is there until it goes (what is still on its way is then said elsewhere, web#545). */
  const me = useRef<OnPage | null>(null);
  useEffect(() => {
    onPage = me.current;
    return () => {
      if (onPage === me.current) onPage = null;
      unstay();
      clearTimeout(copiedTimer.current);
    };
  }, []);
  const mark = (what: "note" | "key" | null) => {
    clearTimeout(copiedTimer.current);
    setCopied(what);
    if (what) copiedTimer.current = window.setTimeout(() => setCopied(null), COPIED_MS);
  };
  /** Something went wrong: said in the notice, as the app says it everywhere, and it stays. With `again`, the way to try once more is in it. */
  const wrong = (text: string, again?: () => void) => {
    mark(null);
    stays.current = notice({ text, bad: true, whole: true, tap: !again, actions: again ? [{ id: "retry", label: t("keys.retry"), run: again }] : undefined }, null);
  };
  const done = (text: string) => {
    stays.current = null;
    notice({ text, whole: true });
  };
  // A key could not be had (ticket 984, user experience ticket 972 c8282523913): the sentence stays whatever comes
  // of the list of keys, read or not, until the person presses what is in it, presses "Copy key" again, or leaves.
  // What is in it is "Try again", and what that does goes with the list as it is when it is pressed: the list on the
  // page, the key is asked for again; the list not read, the list is read. While the list is still on its way
  // (the person came back to "Devices" just now) there is nothing to press, since pressed then it did nothing
  // (ticket 968); it is put into the same notice when the list is there, or could not be read.
  const keySaid = useRef<{ id: number; press: () => void } | null>(null);
  /** The key's sentence is the notice that stands. */
  const keyStands = () => keySaid.current !== null && stays.current === keySaid.current.id && said.get()?.id === keySaid.current.id;
  const retry = (press: () => void) => [{ id: "retry", label: t("keys.retry"), run: press }];
  const failedRead = !list.data && !!list.error;
  const listed = !!list.data;
  /** "Try again" of the key's sentence, pressed: as the list is now. */
  const tryAgain = (again: () => void) => {
    keySaid.current = null;
    if (failedRead) list.reload();
    else again();
  };
  const noKey = (again: () => void) => {
    const press = () => me.current!.tryAgain(again);
    wrong(t("keys.no_key_said"), listed || failedRead ? press : undefined);
    keySaid.current = { id: stays.current!, press };
  };
  useEffect(() => {
    if ((listed || failedRead) && keyStands()) renotice(keySaid.current!.id, { tap: false, actions: retry(keySaid.current!.press) });
  }, [listed, failedRead]);
  // The keys the core said were revoked when their rename was refused (409), as they are listed now: gone from the
  // rows' buttons (ticket 965) and from the keys to pick from here (ticket 968), until the list is read.
  const [gone, setGone] = useState<Key[]>([]);
  /** It is not known whether a change went through (web#574): words that explain, with "Check again", which only reads. */
  const unsure = (look: () => void) => {
    stays.current = sayUnsure(t("keys.unsure_said"), t("keys.revoke.look"), look);
  };
  // The same thing from the first drawing to the last, with what it does as of the last one.
  me.current = Object.assign(me.current ?? ({} as OnPage), { wrong, noKey, tryAgain, done, mark, unstay, counted: () => setCopies((n) => n + 1), poll: () => list.poll(), now: () => now.current });

  // The page could not be read: said once for each failed read, with the way to read again. A read that fails
  // again is said again (`list.fails`): "Try again" takes its notice away when pressed, and the block that still
  // stands unread would have nothing left to press (ticket 972). Not said over the key's sentence, which stays and
  // has that way in it; and when the list is read, only this sentence is taken down, not the key's (ticket 984).
  useEffect(() => {
    if (!failedRead || keyStands()) return;
    wrong(t("keys.unread_said"), () => list.reload());
    const mine = stays.current;
    return () => {
      if (stays.current === mine) unstay();
    };
  }, [failedRead, list.fails]);

  if (!list.data)
    return (
      <section class="card key-block" data-testid="keys-block" data-state={failedRead ? "unread" : "reading"} aria-busy={!failedRead}>
        <h2 class="key-title">{t("keys.title")}</h2>
        <div class="key-skel" style={{ width: "70%" }} />
        <div class="key-skel field" />
        <div class="key-skel" style={{ width: "45%" }} />
      </section>
    );

  const { keys, switches } = list.data;
  // A key refused as revoked is not one to pick or to copy: where it was the key picked, another is, as after a
  // key is revoked (ticket 968).
  const standing = keys.filter((k) => !gone.includes(k));
  const usable = workingKeys(standing);
  const key = usable.find((k) => k.id === picked) ?? defaultKey(standing);
  /** `read`: the list as it was read just now, to learn whether the key was made (web#574). */
  const made = (m: Made, read?: KeyList) => {
    setSheet(null);
    mark(null);
    const { keys, switches } = read ?? list.data!;
    // Made where no copy is kept, and the browser did not take it: no one can ever have it. It was revoked for the
    // user; where even that failed it is listed as it is, for the user to revoke.
    if (m.copied === "refused") {
      if (!m.revoked) list.set({ keys: [m.key, ...keys.filter((k) => k.id !== m.key.id)], switches });
      list.poll();
      return wrong(t(m.revoked ? "keys.once_revoked_said" : "keys.once_left_said"));
    }
    setPicked(m.key.id);
    list.set({ keys: [m.key, ...keys.filter((k) => k.id !== m.key.id)], switches });
    list.poll();
    done(t(m.copied === "copied" ? "keys.made_once_said" : "keys.made_said", { name: m.key.name }));
  };
  /** A card closed. `unsure`: it said that it is not known whether a key was made, so the list is read again (web#574). */
  const shut = (unsure: boolean) => {
    setSheet(null);
    if (unsure) list.poll();
  };
  const sheets = (
    <>
      {sheet?.is === "new" && <NewKey keys={keys} switches={switches} onMade={made} onClose={shut} />}
      {sheet?.is === "swap" && <SwapKey old={sheet.old} keys={keys} onMade={made} onClose={shut} />}
    </>
  );
  const open = () => {
    unstay();
    setSheet({ is: "new" });
  };
  /** `row`: asked for in a row of the list under the block, not with the block's own button. */
  const copyKey = async (k: Key, row = false) => {
    if (onItsWay.get()) return;
    unstay();
    onItsWay.set(true);
    const came = await copyOnItsWay(() => api.copyKey(k.id, COPY_WITHIN_MS).then((a) => a.key));
    onItsWay.set(false);
    // Where the person is now: on "Devices" (this block, or the one they came back to), or not (ticket 965).
    const at = onPage;
    if (came !== "no_text") at?.counted();
    if (came === "copied") {
      // "Key copied" stands on the block's button when it is the key picked there that was copied.
      at?.mark(k.id === at.now().key?.id ? "key" : null);
      if (at) at.done(t("keys.key_copied_said"));
      else notice({ text: t("keys.key_copied_said"), whole: true });
    } else if (!at) {
      // The person left "Devices" while the key was on its way, most likely to paste it: they are told, where they
      // are now, that nothing was copied, and where to copy it again. "Try again" is not offered: there is no key
      // picked on this page for it to be about (web#545). It goes by itself, as a notice of something gone wrong does.
      // A browser that did not let the page copy has its own sentence there: the one for "Devices" speaks of the note, which is not on this page (ticket 965).
      notice({ text: t(came === "refused" ? "keys.no_clipboard_left_said" : "keys.no_key_left_said"), bad: true, whole: true });
    } else if (came === "refused") at.wrong(t("keys.no_clipboard_said"));
    else {
      // "Try again" is about the key that is picked when it is pressed; from a row, about that row's key as it is listed then.
      const again = () => {
        const { keys: listed, key: picked, copy } = at.now();
        const it = row ? listed.find((x) => x.id === k.id) : picked;
        if (it?.can_copy) copy(it, row);
        else at.unstay();
      };
      // Where the list could not be read and the block stands so, its sentence, with the way to read the list
      // again, is taken down by this one, and this one has that way in it: a block that stands unread always has
      // something to press that reads it (ticket 972).
      at.noKey(again);
      // The core may no longer keep a copy of it (the copy was switched off): what is listed is read again.
      at.poll();
    }
  };
  now.current = { keys: standing, key: key ?? null, copy: (k, row) => void copyKey(k, row) };
  /** The list "Your keys" under the block: it reads the same list, and copies and swaps as the block does. */
  const rows = (
    <KeysList keys={keys} switches={switches} gone={gone} onGone={(k) => setGone((all) => [...all.filter((x) => keys.includes(x)), k])} put={list.set} poll={list.poll} fetching={fetching} copies={copies} onCopy={(k) => void copyKey(k, true)} onSwap={(old) => (unstay(), setSheet({ is: "swap", old }))} done={done} wrong={(text) => wrong(text)} unsure={unsure} quiet={unstay} />
  );

  if (!key)
    return (
      <>
        <section class="card key-block" data-testid="keys-block" data-state="empty">
        <div class="key-empty">
          <span class="key-empty-mark">
            <KeyPicture name="key" size={26} />
          </span>
          <h2 class="key-title">{t("keys.empty")}</h2>
          <p>{t("keys.empty_lead")}</p>
          <button class="btn" type="button" data-testid="key-new-open" onClick={open}>
            <KeyPicture name="plus" />
            {t("keys.new")}
          </button>
        </div>
        {sheets}
        </section>
        {rows}
      </>
    );

  const note = noteOf(noteKindOf(key.kind, switches), lang(), location.origin);
  /** A device connected earlier: the core has only a hash of its credential. Said, and replaced, only where a new key could be copied. */
  const old = switches.key_copy && !key.can_copy && key.source !== "key";
  /** A key made here that cannot be copied. Whether it was copied as it was made the core does not say (copies may have been kept then), so only what is true now is said. A new key is the way, not a swap. */
  const once = !key.can_copy && key.source === "key";
  const copyNote = async () => {
    const press = ++notePress;
    unstay();
    const copied = await copyWords(note);
    // Pressed again since: that press is the one that counts, and what this one came to is not said (ticket 984).
    if (press !== notePress) return;
    // Where the person is now, as for a key (ticket 965). Away from "Devices" and not copied: a sentence of its own,
    // with nothing to press, that goes by itself; the one for "Devices" speaks of selecting the note, which is not
    // on that page (ticket 968).
    const at = onPage;
    if (copied) {
      at?.mark("note");
      if (at) at.done(t("keys.note_copied_said"));
      else notice({ text: t("keys.note_copied_said"), whole: true });
    } else if (at) at.wrong(t("keys.no_clipboard_said"));
    else notice({ text: t("keys.no_note_left_said"), bad: true, whole: true });
  };

  return (
    <>
      <section class="card key-block" data-testid="keys-block" data-state="has" data-key={key.id} data-kind={key.kind}>
      <h2 class="key-title">{t("keys.title")}</h2>
      <p class="key-lead">{t("keys.lead")}</p>
      <div class="key-pick">
        <Select
          value={key.id}
          aria-label={t("keys.pick")}
          data-testid="key-pick"
          // While a copy is on its way the key picked does not change: what reaches the clipboard is the key that is shown.
          disabled={fetching}
          onChange={(ev) => {
            // What was said of the key picked before (it could not be had, with the way to try again) is not about this one.
            unstay();
            setPicked(ev.currentTarget.value);
            mark(null);
          }}
        >
          {/* Where the select draws its own list, the key picked is written here, on one line that ends in "…" (app.css). */}
          <button type="button">{h("selectedcontent", null)}</button>
          {usable.map((k) => (
            <option key={k.id} value={k.id}>
              {t(switches.key_copy && !k.can_copy ? "keys.option_no_copy" : "keys.option", { name: k.name, kind: kindWord(k.kind) })}
            </option>
          ))}
        </Select>
        <button class="btn quiet" type="button" data-testid="key-new-open" disabled={fetching} onClick={open}>
          <KeyPicture name="plus" />
          {t("keys.new")}
        </button>
      </div>
      <p class="key-meta">
        <span class="key-mask" data-testid="key-mask">{key.masked}</span>
        {" · "}
        <span data-testid="key-last">{lastUseSaid(key)}</span>
      </p>
      <h3 class="key-note-label" data-testid="key-note-label">{t(`keys.note_label.${key.kind}`)}</h3>
      <pre class="key-note" data-testid="key-note" tabIndex={0}>{note}</pre>
      {old && (
        <p class="key-old" data-testid="key-old">
          <KeyPicture name="info" />
          <span>{t("keys.old")}</span>
        </p>
      )}
      {once && (
        <p class="key-old" data-testid="key-once">
          <KeyPicture name="info" />
          <span>{t("keys.cannot_now")}</span>
        </p>
      )}
      <div class="key-acts main">
        <button class={`btn${copied === "note" ? " ok" : ""}`} type="button" data-testid="key-copy-note" onClick={() => void copyNote()}>
          <KeyPicture name={copied === "note" ? "check" : "copy"} />
          {t(copied === "note" ? "keys.note_copied" : "keys.copy_note")}
        </button>
        {key.can_copy ? (
          <button class={`btn quiet${copied === "key" ? " ok" : ""}`} type="button" data-testid="key-copy-key" disabled={fetching} aria-busy={fetching} onClick={() => void copyKey(key)}>
            <KeyPicture name={copied === "key" ? "check" : "key"} />
            {t(copied === "key" ? "keys.key_copied" : "keys.copy_key")}
          </button>
        ) : old ? (
          <button class="btn quiet" type="button" data-testid="key-swap-open" onClick={() => (unstay(), setSheet({ is: "swap", old: key }))}>
            <KeyPicture name="swap" />
            {t("keys.swap")}
          </button>
        ) : null}
      </div>
      {(key.can_copy || !switches.key_copy) && (
        <p class="key-never" data-testid="key-never-shown">
          <KeyPicture name="info" />
          <span>{t(switches.key_copy ? "keys.never_shown" : "keys.never_shown_once")}</span>
        </p>
      )}
      {sheets}
      </section>
      {rows}
    </>
  );
}
