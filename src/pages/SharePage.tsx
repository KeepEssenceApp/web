import { useEffect, useRef, useState } from "preact/hooks";
import { Inbox } from "../components/Inbox";
import { OldShortcutNote } from "../components/OldShortcut";
import { Loading } from "../components/ui";
import { shared, t } from "../i18n";
import { looksSecret } from "../lib";
import { combine, imageLongEdge, lostFile, saveFile, saveText, type Outcome } from "../save";
import { canRead, meta } from "../session";
import { takeSharedFiles } from "../share-files";
import { comesBack, saidBefore, withSaid, type Said } from "../share-said";
import { Standalone } from "./Approve";

/** One thing a share brought that the page has in hand: its text or address with the title, or a file. */
type Part = { body: string; title?: string } | File;
const savePart = (part: Part) => (part instanceof File ? saveFile(part, "share") : saveText(part.body, "share", part.title));

/**
 * What the page says is written on the entry it is at (`share-said.ts`), for a coming back. Not when the page was left
 * while the save was on its way: the entry is then another page's.
 */
const keepSaid = (said: Said) => {
  if (location.pathname === "/share") history.replaceState(withSaid(history.state, said), "");
};
// How the page is told a coming back from its being loaded (`comesBack`): where the app was loaded, by what kind of
// navigation, and whether this page was on the screen before since then.
const loadedHere = location.pathname === "/share";
const loadedBy = () => (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
let shownBefore = false;

/** Where a share from another app lands: it is saved at once and one sentence comes back. */
export function SharePage({ search }: { search: string }) {
  // Come back to, through the browser's history, after a share was taken here: what was said then. Read once, as the
  // page is put on the screen.
  const [before] = useState(() => {
    const back = comesBack(shownBefore, loadedHere, loadedBy());
    shownBefore = true;
    return saidBefore(search, history.state, back);
  });
  const [result, setResult] = useState<Outcome | null>(before && { ok: before.ok, sentence: before.sentence });
  const [ask, setAsk] = useState<null | (() => void)>(null);
  const [images, setImages] = useState(!!before?.images);
  /** Something the page has in hand is not confirmed by the core: it can be tried again here. */
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);
  // What the share brought and what became of each part, kept for as long as the page is open. By the time a save has
  // answered, the address is cleared and the files are out of the cache, so this page is the only place a part can be
  // sent again from, and the only one where it goes out under the key it already has (web#49).
  const parts = useRef<Part[]>([]);
  const outcomes = useRef<Outcome[]>([]);
  /** A file that came with the share and did not reach the page (QA #120). It is not in hand, so it cannot be tried again. */
  const missing = useRef(false);

  /** What the page says of the share, kept with its entry for a coming back. */
  const say = (said: Outcome) => {
    setResult(said);
    keepSaid({ ok: said.ok, sentence: said.sentence, images: parts.current.some((p) => p instanceof File && p.type.startsWith("image/")) });
  };
  /** One sentence for everything the share brought. */
  const show = () => {
    const all = [...outcomes.current, ...(missing.current ? [lostFile()] : [])];
    say(all.length ? combine(all) : { ok: false, sentence: t("share.nothing") });
    setUnconfirmed(outcomes.current.some((o) => !o.ok));
  };
  /** Saves one more part of the share and keeps what became of it. */
  const take = async (part: Part) => {
    parts.current.push(part);
    outcomes.current.push(await savePart(part));
  };
  /** Sends again only the parts the core has not confirmed. A confirmed part is not sent, and is still said to be saved. */
  const tryAgain = async () => {
    if (busy) return;
    setBusy(true);
    for (let i = 0; i < parts.current.length; i++) if (!outcomes.current[i].ok) outcomes.current[i] = await savePart(parts.current[i]);
    setBusy(false);
    show();
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // Come back to: there is nothing to take, and what the share came to is already said. Nothing is saved again.
    if (before) return;
    const q = new URLSearchParams(search);
    const title = q.get("title")?.trim() ?? "";
    const text = q.get("text")?.trim() ?? "";
    const url = q.get("url")?.trim() ?? "";
    // How many files the service worker kept for the page, and how many it could not keep.
    const kept = Number(q.get("files")) || 0;
    const lost = Number(q.get("lost")) || 0;
    history.replaceState(null, "", "/share");

    // Many apps put the address inside the text. A short text around one address is a link.
    const found = text.match(/https?:\/\/\S+/g) ?? [];
    const link = url || (found.length === 1 && text.length - found[0].length < 200 ? found[0] : "");
    const rest = link && !url ? text.replace(link, "").trim() : "";
    const body = link || [title, text].filter(Boolean).join("\n");

    const run = async () => {
      if (body) await take({ body, title: link ? title || rest || undefined : undefined });
      // Files the service worker took from the share and left for the page to save. A cache that refuses to be read
      // does not stop here: it is looked into again, and what still cannot be taken is counted below.
      const files = kept ? await takeSharedFiles("caches" in window ? caches : undefined) : [];
      setImages(files.some((f) => f.type.startsWith("image/")));
      for (const f of files) await take(f);
      // A file that came with the share and is not here was not saved: the sentence says so.
      missing.current = lost > 0 || files.length < kept;
      show();
    };
    if (body && !link && looksSecret(body, meta.get()?.shared_rules)) setAsk(() => run);
    else void run();
  }, []);

  const question = shared(meta.get()?.shared_rules.save_messages.secret_like_question);
  return (
    <Standalone>
      {ask ? (
        <div class="stack" role="alertdialog" aria-label={question}>
          <p class="sentence">{question}</p>
          <div class="row">
            <button class="btn" type="button" onClick={() => (ask(), setAsk(null))}>
              {t("inbox.save")}
            </button>
            <button class="btn quiet" type="button" onClick={() => (setAsk(null), say({ ok: true, sentence: shared(meta.get()?.shared_rules.save_messages.declined) }))}>
              {t("inbox.dont_save")}
            </button>
          </div>
        </div>
      ) : result ? (
        <>
          <p class={`sentence${result.ok ? "" : " bad"}`} role="status" data-testid="share-result">
            {result.sentence}
          </p>
          {images && (
            <p class="quiet small" data-testid="share-image-note">
              {t("inbox.image_note", { px: imageLongEdge() })}
            </p>
          )}
          {unconfirmed && (
            <div class="row">
              <button class="btn" type="button" data-testid="share-again" disabled={busy} aria-busy={busy} onClick={() => void tryAgain()}>
                {t("today.unknown_retry")}
              </button>
            </div>
          )}
          {/* Saved by the shortcut of November: said here, with the way to the new one. */}
          <OldShortcutNote search={search} />
          {canRead() && (
            <a class="link" href="/">
              {t("share.go_today")}
            </a>
          )}
        </>
      ) : (
        <p class="sentence quiet" aria-busy="true">{t("inbox.saving")}</p>
      )}
    </Standalone>
  );
}

/** A device with the save-only tier has no reading interface: only the inbox and its sentence. */
export function SaveOnly({ onSignOut }: { onSignOut: () => void }) {
  if (!meta.get()) return <Loading />;
  return (
    <Standalone>
      <p class="quiet small">{t("save_only.hint")}</p>
      <Inbox />
      <button class="link" type="button" onClick={onSignOut}>
        {t("account.sign_out")}
      </button>
    </Standalone>
  );
}
