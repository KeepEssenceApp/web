// The page at `/save`: what the address carries after `#` is saved at once by the session this browser is signed in
// with, and one sentence comes back. It is a page of its own (`save.html`), not a page of the app: nothing of the app's
// shell or lists is waited for. The only thing this address ever does is save; "Undo" deletes the item just saved and
// nothing else.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { api, ApiError, stillCarriedOut } from "../api";
import { lang, langStore, setLang, shared, t } from "../i18n";
import { saveLinkEn, saveLinkZh } from "../i18n/save-link";
import { noteSavedByPage } from "../install-saved";
import { SignIn } from "../pages/SignIn";
import { looksSecret } from "../secret";
import { dropSession, session } from "../session";
import { useStore } from "../store";
import type { Tier } from "../types";
import { answered, byShortcut, cameEmpty, copiedOf, entryOf, fromClipboard, hostOf, lastSent, leaveByItself, markSent, nameOf, ownPage, readLink, readRecord, recordFor, RECORD_KEY, released, resultOf, savedBack, sentOrHeld, textCut, webAddress, writeRecord, type Keep, type Record, type Result } from "./link";

/** A sentence of this page's own dictionary, in the language the interface is in. */
const w = (key: keyof typeof saveLinkZh) => (lang() === "zh" ? saveLinkZh : saveLinkEn)[key];

/** How long after the core's `conflict` the same save is asked once more. */
const AGAIN_AFTER = 1500;

type View =
  | { at: "nothing" }
  /** What came is a page of this site itself (`ownPage`): it is not saved, and nothing is sent. */
  | { at: "own" }
  | { at: "saving" }
  /** It came too soon after the one before it (`sentOrHeld`): it is named, and saved when "Save this" is pressed. */
  | { at: "held" }
  /** The text looks like a password: saved only when the user says so, as the share page asks. */
  | { at: "ask"; question: string }
  /**
   * Not saved, and "Try again". What was to be saved is still held. `unsure`: it was sent and no answer of the core's
   * came back, so it may be saved; that is said in its own sentence.
   */
  | { at: "failed"; unsure: boolean }
  /** The user chose not to save it. */
  | { at: "declined" }
  | { at: "done"; result: Result };

function keep(): Keep | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** What the address carried goes from it once the core has answered, so that nothing of it stays in the address bar or in the history. */
function clearAddress() {
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
}

export function SaveLinkPage() {
  const s = useStore(session);
  useStore(langStore);
  const record = useRef<Record | null>(null);
  const [view, setView] = useState<View>({ at: "saving" });
  /** Bumped for each try: the address was read, or "Try again" was pressed. */
  const [turn, setTurn] = useState(0);
  const sending = useRef(false);
  /** When a save last went out of this page, kept here too for a tab whose storage keeps nothing. */
  const sentAt = useRef(0);
  /** The user said yes to saving a text that looks like a password. */
  const sure = useRef(false);
  const [tier, setTier] = useState<Tier | null>(s.device?.tier ?? null);
  const [undoing, setUndoing] = useState(false);
  const [undoFailed, setUndoFailed] = useState(false);
  /** "Sign in" was pressed: the sign-in form is up. */
  const [signingIn, setSigningIn] = useState(false);
  /** "Paste and save" was pressed and nothing was saved: the clipboard was read and is `empty`, or it was not read (`unread`). */
  const [pasteSaid, setPasteSaid] = useState<"empty" | "unread" | null>(null);
  const pasting = useRef(false);

  /** A page of this site was asked to be saved: the page says so and holds nothing to save. What the tab keeps stays as it is. */
  const own = () => {
    record.current = null;
    setPasteSaid(null);
    clearAddress();
    setView({ at: "own" });
  };

  /** Reads the address and the tab's record, and says what this opening is: nothing, something saved before, or a save to make. */
  const take = () => {
    const asked = readLink(location.hash);
    // A tab whose storage keeps nothing still has what this page holds, for as long as the page is up.
    setPasteSaid(null);
    if (ownPage(asked, location.host)) return own();
    const kept = readRecord(keep()) ?? record.current;
    // Sent with empty hands (`#u=&t=&x=&s=sc`): what this tab saved before is not this coming's, so it is not shown
    // again; the page says nothing came and offers "Paste and save". The tab keeps its record all the same.
    const made = recordFor(asked, kept, () => crypto.randomUUID(), textCut(location.hash), copiedOf(location.hash), cameEmpty(location.hash));
    // Saved by itself, as the tab's first was, unless the one before it has no answer yet or went out a moment ago.
    const r = made && sentOrHeld(made, kept, Math.max(sentAt.current, lastSent(keep())), Date.now());
    record.current = r;
    sure.current = false;
    setUndoFailed(false);
    if (!r) return setView({ at: "nothing" });
    // The tab keeps the record, so a reload in the middle of a save goes on under the same key and adds nothing twice.
    // The address keeps what it carries until the core has answered: "nothing is lost" holds through a failed try, a
    // sign-in in between and a tab the browser let go of and loads again, whether or not the tab kept the record.
    writeRecord(keep(), r);
    if (r.result) clearAddress();
    if (r.result) return setView({ at: "done", result: r.result });
    if (r.held) return setView({ at: "held" });
    setView({ at: "saving" });
    setTurn((n) => n + 1);
  };

  /** "Save this": the one that was held is saved, as the first one was. */
  const saveHeld = () => {
    const r = record.current;
    if (!r?.held) return;
    record.current = released(r);
    writeRecord(keep(), record.current);
    setTurn((n) => n + 1);
  };

  /**
   * "Paste and save", on the screen that says nothing came and on the one about a page of this site: the clipboard is
   * read only on this press (on an iPhone the system then shows its own "Paste" bubble, and hands the text over once
   * that is pressed). An address in it is saved as a link, other text as text, by the same save as one the address
   * brought: one key, the question about a password, "Undo". Read and empty is one sentence; not read (the bubble was
   * not pressed, refused, or a browser with no clipboard to read) is another. The button stays in both.
   */
  const paste = async () => {
    if (pasting.current) return;
    pasting.current = true;
    setPasteSaid(null);
    try {
      const clip: unknown = await Promise.resolve(navigator.clipboard?.readText?.()).catch(() => undefined);
      // The address brought something meanwhile: the page is about that now.
      if (record.current) return;
      if (typeof clip !== "string") return setPasteSaid("unread");
      const got = fromClipboard(clip, entryOf(new URLSearchParams(location.hash.slice(1)).get("s") ?? ""));
      if (!got) return setPasteSaid("empty");
      if (ownPage(got.body, location.host)) return own();
      const r = recordFor(got.body, null, () => crypto.randomUUID(), got.cut, true)!;
      record.current = r;
      writeRecord(keep(), r);
      setView({ at: "saving" });
      setTurn((n) => n + 1);
    } finally {
      pasting.current = false;
    }
  };

  useEffect(() => {
    take();
    // The same tab is given another address to save while it is open.
    const again = () => location.hash.length > 1 && take();
    addEventListener("hashchange", again);
    return () => removeEventListener("hashchange", again);
  }, []);

  const send = async () => {
    const r = record.current;
    if (!r || !r.body || r.result || r.held || sending.current || !session.get().signedIn) return;
    const body = r.body;
    sending.current = true;
    setView({ at: "saving" });
    // The address was given something else while this save was on its way: the page is about that one now. What comes
    // back for this one is not written over its record, does not empty the address and is not put on the screen.
    const left = () => record.current !== r;
    try {
      if (body.kind === "text" && !sure.current) {
        // The shared rule comes from the core. When it cannot be read, the save is tried all the same.
        const rules = await api.meta().then((m) => m.shared_rules, () => undefined);
        if (left()) return;
        if (rules && looksSecret(body.text ?? "", rules)) return setView({ at: "ask", question: shared(rules.save_messages.secret_like_question) });
      }
      // Read before the request: with no connection at all it does not leave, and "not saved" is then what is known.
      const cut = navigator.onLine === false;
      // From here until the core answers, this save is on its way: one that comes meanwhile waits for a press, and so
      // does one that comes within a moment of this going out. The tab keeps both, so a reload does not forget them.
      const before = !!r.open;
      const save = () => {
        sentAt.current = Date.now();
        markSent(keep(), sentAt.current);
        return api.save(body, r.key);
      };
      r.open = true;
      writeRecord(keep(), r);
      // `conflict`: an earlier try of this same save is still being carried out (a reload in the middle of it). It is
      // asked once more a moment later, by which time the core has usually answered that try.
      const res = await save().catch(async (err: unknown) => {
        if (!stillCarriedOut(err)) throw err;
        await new Promise((go) => setTimeout(go, AGAIN_AFTER));
        if (left()) throw err;
        return save();
      }).catch((err: unknown) => {
        if (left()) return null;
        // A credential the core no longer knows: sign in, and the save goes on from there under the same key.
        if (err instanceof ApiError && err.status === 401) {
          // That is an answer of the core's: nothing of this try is on its way any more.
          if (!before) delete r.open;
          writeRecord(keep(), r);
          dropSession();
        } else {
          // Refused by the core, or never sent (and no earlier try is unanswered): not saved is what is known. Sent with
          // no answer of the core's: it may be saved already, and the sentence says so; trying again is the same
          // request under the same key and adds nothing twice.
          const known = err instanceof ApiError && (err.stated || (err.status === 0 && cut && !before));
          // The core said no, or nothing left: no try is unanswered. Otherwise it stays open.
          if (known) delete r.open;
          writeRecord(keep(), r);
          setView({ at: "failed", unsure: !known });
        }
        return null;
      });
      // The core answered "saved" or "there already" to what the shortcut handed over: this phone has it, and the app
      // says so from now on. Whatever the page is about by now, that much is known.
      if (res && byShortcut(body)) noteSavedByPage();
      if (!res || left()) return;
      const result = resultOf(r, body, res);
      // What this opening saved can be taken back and saved back, so what it was stays; what was there before is let go.
      const done = answered(r, result, res.status === "saved" ? body : undefined);
      record.current = done;
      writeRecord(keep(), done);
      clearAddress();
      setView({ at: "done", result: done.result! });
    } finally {
      sending.current = false;
      // The one that came meanwhile was read while this one was being sent, and nothing was sent for it: it is read again.
      if (left()) take();
    }
  };

  // The save itself: as soon as the address is read, and again right after signing in.
  useEffect(() => {
    if (turn) void send();
  }, [turn, s.signedIn]);

  // Which tier this session has, asked beside the save and never before it: only the manage tier can delete an item,
  // so only it is offered "Undo". The interface follows the account's language, as the app's does.
  useEffect(() => {
    if (!s.signedIn) return setTier(null);
    if (s.device) return setTier(s.device.tier ?? null);
    let live = true;
    api.me().then(
      (me) => {
        if (!live) return;
        setTier(me.device.tier ?? null);
        if (me.user.lang && me.user.lang !== lang()) setLang(me.user.lang);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [s.signedIn, s.device]);

  const undo = async (result: Result) => {
    if (undoing || !result.item_id) return;
    setUndoing(true);
    setUndoFailed(false);
    try {
      await api.deleteItem(result.item_id);
    } catch (err) {
      // Not there any more is what was asked for.
      if (!(err instanceof ApiError && err.status === 404)) {
        setUndoing(false);
        return setUndoFailed(true);
      }
    }
    const r = record.current;
    if (r) {
      const undone = answered(r, { ...result, undone: true }, r.body);
      record.current = undone;
      writeRecord(keep(), undone);
      setView({ at: "done", result: undone.result! });
    }
    setUndoing(false);
  };

  /** "Save it back", after "Undo": the same thing is saved again, as a new save. */
  const saveBack = () => {
    const next = record.current && savedBack(record.current, () => crypto.randomUUID());
    if (!next) return;
    record.current = next;
    writeRecord(keep(), next);
    // A text that looks like a password was asked about before it was saved the first time.
    sure.current = true;
    setTurn((n) => n + 1);
  };

  /**
   * "Go back": the tab is closed where the browser lets a page close itself (one that the shortcut opened);
   * where it does not, this page is replaced by the page that was saved, so that the way back does not lead here.
   */
  const goBack = (url: string) => {
    window.close();
    setTimeout(() => location.replace(url), 300);
  };

  // The screen that says it is saved, or was saved before, leaves by itself when nobody touches it: one try to close
  // the tab, and nothing else. Where the browser does not let a page close itself the screen simply stays; it is never
  // replaced by another page unless "Go back" is pressed. A new save (after "Save it back") starts its own clock.
  const settled = view.at === "done" && !view.result.undone ? `${record.current?.key ?? ""} ${view.result.item_id ?? ""}` : "";
  // Listened for from the moment the screen is in the page, not from after it is drawn: a touch that lands in between
  // is a touch.
  useLayoutEffect(() => {
    if (settled) return leaveByItself(document, () => window.close());
  }, [settled]);

  const decline = () => {
    record.current = null;
    try {
      keep()?.removeItem(RECORD_KEY);
    } catch {
      /* nothing was kept */
    }
    clearAddress();
    setView({ at: "declined" });
  };

  const waiting = !!record.current && !record.current.result && view.at !== "declined";
  // Signed in: the form goes, and a credential that is dropped later asks with the sentence and the button again.
  useEffect(() => {
    if (s.signedIn) setSigningIn(false);
  }, [s.signedIn]);
  // One that is held is not sent yet, so it is not signing in that it waits for: "Save this" comes first.
  const asksSignIn = waiting && !record.current?.held && !s.signedIn;
  if (asksSignIn && signingIn) return <SignIn returning plain line={w("signin")} />;

  const reads = tier === "read" || tier === "manage";
  /** The address that was saved, asked once more to be a web address. Text alone has none. */
  const saved = view.at === "done" ? webAddress(view.result.url ?? "") : "";
  /** The host that address really goes to, shown under the name whatever the title says. */
  const backHost = saved ? hostOf(saved) : "";
  /**
   * Where "Go back" goes, and whether it is offered at all: only for a link that came with a title, which is one
   * shared from a page that was being read. "Go back" closes this page and nothing more, so for anything else (pasted
   * here, or sent with no title) there is no button, and one sentence says the page can be closed.
   */
  const back = view.at === "done" && view.result.titled ? saved : "";
  /** What is being saved, said under a sentence about a save that has not been answered. */
  const held = record.current?.body ? nameOf(record.current.body) : "";
  const name = (text: string) => (
    // Whatever the address carried is shown as plain text, never as markup or as a link.
    <p class="save-link-name" data-testid="save-link-name">
      {text}
    </p>
  );
  const host = (text: string) => (
    // The host the address really goes to, as plain text under the title: the title is anyone's to write.
    <p class="small quiet save-link-host" data-testid="save-link-host">
      {text}
    </p>
  );
  const today = (
    <a class="link save-link-today" href="/" data-testid="save-link-today">
      {t("share.go_today")}
    </a>
  );
  /**
   * Why "Paste and save" saved nothing. Once the button was pressed this is what the screen is about, so it is the
   * first sentence of either screen that has the button, in the size every first sentence has. It already says that
   * nothing was saved, so the sentence the screen opened with (`before`) is not said a second time under it: only the
   * other way stays under the button, small.
   */
  const pasteSaidLine = pasteSaid && (
    <p class="sentence" role="alert" data-testid={`save-link-paste-${pasteSaid}`}>
      {w(pasteSaid === "empty" ? "paste_empty" : "paste_unread")}
    </p>
  );
  /** What a screen with the button says of how it was opened: its first sentence, until a press has its own. */
  const before = (state: "nothing" | "own", words: string) => (
    <p class="sentence" role="status" data-testid="save-link-result" data-state={state}>
      {words}
    </p>
  );
  // The way out for whoever copied something and got here with nothing to save: read only when this is pressed.
  const pasteButton = (
    <button class="btn" type="button" data-testid="save-link-paste" onClick={() => void paste()}>
      {w("paste")}
    </button>
  );
  return (
    <main class="standalone" data-testid="save-link">
      <a class="standalone-logo" href="/" aria-label="KeepEssence">
        <span class="logo" role="img" aria-label="KeepEssence">
          <img class="logo-on-light" src="/icons/mark-black.svg" alt="" width="54" height="48" />
          <img class="logo-on-dark" src="/icons/mark-white.svg" alt="" width="54" height="48" />
        </span>
      </a>
      <div class="card standalone-box stack">
        {asksSignIn ? (
          <>
            <p class="sentence" role="status" data-testid="save-link-result" data-state="signin">
              {w("signin")}
            </p>
            {held && name(held)}
            <div class="save-link-acts">
              <button class="btn" type="button" data-testid="save-link-signin" onClick={() => setSigningIn(true)}>
                {w("signin_go")}
              </button>
            </div>
          </>
        ) : view.at === "nothing" ? (
          <>
            {pasteSaidLine}
            {!pasteSaid && before("nothing", w("unsupported"))}
            {!pasteSaid && <p data-testid="save-link-way">{w("unsupported_way")}</p>}
            <div class="save-link-acts">
              {pasteButton}
              {pasteSaid && (
                <p class="small quiet save-link-or" data-testid="save-link-way">
                  {w("unsupported_also")}
                </p>
              )}
              {/* A session that can only save has no Today to go to. */}
              {(!s.signedIn || reads) && today}
            </div>
          </>
        ) : view.at === "own" ? (
          <>
            {pasteSaidLine}
            {!pasteSaid && before("own", w("own"))}
            {/* The same button as on the screen that says nothing came, the other way under it, Today last. */}
            <div class="save-link-acts">
              {pasteButton}
              <p class="small quiet save-link-or" data-testid="save-link-own-way">
                {w("own_way")}
              </p>
              {(!s.signedIn || reads) && today}
            </div>
          </>
        ) : view.at === "held" ? (
          <>
            {/* Too soon after the one before it: it is named, and saved only when this is pressed. */}
            <p class="save-link-name" role="status" data-testid="save-link-result" data-state="held">
              {held}
            </p>
            {record.current?.body?.url && host(hostOf(record.current.body.url))}
            <div class="save-link-acts">
              <button class="btn" type="button" data-testid="save-link-save-this" onClick={saveHeld}>
                {w("save_this")}
              </button>
            </div>
          </>
        ) : view.at === "ask" ? (
          <div class="stack" role="alertdialog" aria-label={view.question}>
            <p class="sentence">{view.question}</p>
            <div class="row">
              <button class="btn" type="button" onClick={() => ((sure.current = true), setTurn((n) => n + 1))}>
                {t("inbox.save")}
              </button>
              <button class="btn quiet" type="button" onClick={() => decline()}>
                {t("inbox.dont_save")}
              </button>
            </div>
          </div>
        ) : view.at === "declined" ? (
          <p class="sentence" role="status" data-testid="save-link-result" data-state="declined">
            {w("declined")}
          </p>
        ) : view.at === "failed" ? (
          <>
            <p class="sentence" role="status" data-testid="save-link-result" data-state={view.unsure ? "unsure" : "failed"}>
              {w(view.unsure ? "unsure" : "failed")}
            </p>
            {held && name(held)}
            <div class="save-link-acts">
              <button class="btn" type="button" data-testid="save-link-again" onClick={() => setTurn((n) => n + 1)}>
                {w("again")}
              </button>
            </div>
          </>
        ) : view.at === "done" && view.result.undone ? (
          <>
            <p class="sentence" role="status" data-testid="save-link-result" data-state="undone">
              {w("undone")}
            </p>
            {view.result.name && name(view.result.name)}
            <div class="save-link-acts">
              {record.current?.body && (
                <button class="btn" type="button" data-testid="save-link-save-back" onClick={saveBack}>
                  {w("save_back")}
                </button>
              )}
              {reads && today}
            </div>
          </>
        ) : view.at === "done" ? (
          <>
            {view.result.status === "duplicate" ? (
              <p class="sentence" role="status" data-testid="save-link-result" data-state="duplicate">
                {w("duplicate")}
              </p>
            ) : (
              // The one thing the page is opened for: the largest and heaviest line on it, with a tick before it.
              <p class="save-link-done" role="status" data-testid="save-link-result" data-state="saved">
                <svg class="save-link-tick" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                  <path d="M4.5 12.5l5 5L19.5 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
                <span>{w(view.result.kind === "text" ? (view.result.copied ? "saved_text_copied" : "saved_text") : view.result.copied ? "saved_link_copied" : "saved_link")}</span>
              </p>
            )}
            {view.result.name && name(view.result.name)}
            {backHost && host(backHost)}
            {!back && (
              <p class="small quiet" data-testid="save-link-stay">
                {w("stay")}
              </p>
            )}
            {view.result.status === "saved" && view.result.cut && (
              <p class="small quiet" data-testid="save-link-cut">
                {w("cut")}
              </p>
            )}
            {undoFailed && (
              <p class="small" role="alert" data-testid="save-link-undo-failed">
                {w("undo_failed")}
              </p>
            )}
            {/* First the way back to what was being read, then "Undo", then Today. */}
            <div class="save-link-acts">
              {back && (
                <button class="btn" type="button" data-testid="save-link-back" onClick={() => goBack(back)}>
                  {w("back")}
                </button>
              )}
              {/* Only what this opening saved can be taken back: an item that was there before is not this page's to delete. */}
              {view.result.status === "saved" && view.result.item_id && tier === "manage" && (
                <button class="btn quiet" type="button" data-testid="save-link-undo" disabled={undoing} aria-busy={undoing} onClick={() => void undo(view.result)}>
                  {w("undo")}
                </button>
              )}
              {reads && today}
            </div>
          </>
        ) : (
          <p class="sentence quiet" aria-busy="true" data-testid="save-link-saving">
            {w("saving")}
          </p>
        )}
      </div>
    </main>
  );
}
