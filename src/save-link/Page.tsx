// The page at `/save`: what the address carries after `#` is saved at once by the session this browser is signed in
// with, and one sentence comes back. It is a page of its own (`save.html`), not a page of the app: nothing of the app's
// shell or lists is waited for. The only thing this address ever does is save; "Undo" deletes the item just saved and
// nothing else.
import { useEffect, useRef, useState } from "preact/hooks";
import { api, ApiError } from "../api";
import { lang, langStore, setLang, shared, t } from "../i18n";
import { saveLinkEn, saveLinkZh } from "../i18n/save-link";
import { SignIn } from "../pages/SignIn";
import { looksSecret } from "../secret";
import { dropSession, session } from "../session";
import { useStore } from "../store";
import type { Tier } from "../types";
import { answered, nameOf, readLink, readRecord, recordFor, RECORD_KEY, textCut, writeRecord, type Keep, type Record, type Result } from "./link";

/** A sentence of this page's own dictionary, in the language the interface is in. */
const w = (key: keyof typeof saveLinkZh) => (lang() === "zh" ? saveLinkZh : saveLinkEn)[key];

type View =
  | { at: "nothing" }
  | { at: "saving" }
  /** The text looks like a password: saved only when the user says so, as the share page asks. */
  | { at: "ask"; question: string }
  /** Not saved, or not known to be: one sentence, and "Try again". What was to be saved is still held. */
  | { at: "failed" }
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
  /** The user said yes to saving a text that looks like a password. */
  const sure = useRef(false);
  const [tier, setTier] = useState<Tier | null>(s.device?.tier ?? null);
  const [undoing, setUndoing] = useState(false);
  const [undoFailed, setUndoFailed] = useState(false);
  /** "Sign in" was pressed: the sign-in form is up. */
  const [signingIn, setSigningIn] = useState(false);

  /** Reads the address and the tab's record, and says what this opening is: nothing, something saved before, or a save to make. */
  const take = () => {
    const asked = readLink(location.hash);
    const r = recordFor(asked, readRecord(keep()), () => crypto.randomUUID(), textCut(location.hash));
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
    setView({ at: "saving" });
    setTurn((n) => n + 1);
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
    if (!r || !r.body || r.result || sending.current || !session.get().signedIn) return;
    const body = r.body;
    sending.current = true;
    setView({ at: "saving" });
    try {
      if (body.kind === "text" && !sure.current) {
        // The shared rule comes from the core. When it cannot be read, the save is tried all the same.
        const rules = await api.meta().then((m) => m.shared_rules, () => undefined);
        if (rules && looksSecret(body.text ?? "", rules)) return setView({ at: "ask", question: shared(rules.save_messages.secret_like_question) });
      }
      // Read before the request: with no connection at all it does not leave, and "not saved" is then what is known.
      const cut = navigator.onLine === false;
      const res = await api.save(body, r.key).catch((err: unknown) => {
        // A credential the core no longer knows: sign in, and the save goes on from there under the same key.
        if (err instanceof ApiError && err.status === 401) dropSession();
        else {
          // Refused by the core, never sent, or sent with no answer of the core's: one sentence for all three. In the
          // last case it may be saved already; trying again is the same request under the same key and adds nothing twice.
          if (!(err instanceof ApiError && (err.stated || (err.status === 0 && cut)))) {
            r.open = true;
            writeRecord(keep(), r);
          }
          setView({ at: "failed" });
        }
        return null;
      });
      if (!res) return;
      const done = answered(r, { status: res.status, kind: body.kind, ...(r.cut ? { cut: true } : {}), item_id: res.item_id, message: res.message, name: nameOf(body) });
      record.current = done;
      writeRecord(keep(), done);
      clearAddress();
      setView({ at: "done", result: done.result! });
    } finally {
      sending.current = false;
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
      const undone = answered(r, { ...result, undone: true });
      record.current = undone;
      writeRecord(keep(), undone);
      setView({ at: "done", result: undone.result! });
    }
    setUndoing(false);
  };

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
  const asksSignIn = waiting && !s.signedIn;
  if (asksSignIn && signingIn) return <SignIn returning line={w("signin")} />;

  const reads = tier === "read" || tier === "manage";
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
            <div class="row">
              <button class="btn" type="button" data-testid="save-link-signin" onClick={() => setSigningIn(true)}>
                {w("signin_go")}
              </button>
            </div>
          </>
        ) : view.at === "nothing" ? (
          <p class="sentence" role="status" data-testid="save-link-result" data-state="nothing">
            {w("unsupported")}
          </p>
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
            <p class="sentence bad" role="status" data-testid="save-link-result" data-state="failed">
              {w("failed")}
            </p>
            <div class="row">
              <button class="btn" type="button" data-testid="save-link-again" onClick={() => setTurn((n) => n + 1)}>
                {w("again")}
              </button>
            </div>
          </>
        ) : view.at === "done" ? (
          <>
            <p class="sentence" role="status" data-testid="save-link-result" data-state={view.result.undone ? "undone" : view.result.status}>
              {view.result.undone ? w("undone") : view.result.status === "duplicate" ? w("duplicate") : w(view.result.kind === "text" ? "saved_text" : "saved_link")}
            </p>
            {/* Whatever the address carried is shown as plain text, never as markup or as a link. */}
            {view.result.name && (
              <p class={`save-link-name${view.result.undone ? " quiet" : ""}`} data-testid="save-link-name">
                {view.result.name}
              </p>
            )}
            {view.result.status === "saved" && !view.result.undone && view.result.cut && (
              <p class="small quiet" data-testid="save-link-cut">
                {w("cut")}
              </p>
            )}
            {undoFailed && (
              <p class="bad small" role="alert" data-testid="save-link-undo-failed">
                {w("undo_failed")}
              </p>
            )}
            {/* Only what this opening saved can be taken back: an item that was there before is not this page's to delete. */}
            {view.result.status === "saved" && !view.result.undone && view.result.item_id && tier === "manage" && (
              <div class="row">
                <button class="btn quiet" type="button" data-testid="save-link-undo" disabled={undoing} aria-busy={undoing} onClick={() => void undo(view.result)}>
                  {w("undo")}
                </button>
              </div>
            )}
            {reads && (
              <a class="link" href="/" data-testid="save-link-today">
                {t("share.go_today")}
              </a>
            )}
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
