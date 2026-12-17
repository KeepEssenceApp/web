import { useEffect, useState } from "preact/hooks";
import { t } from "../i18n";
import { INSTALL_PART, SHORTCUT_FILE, SHORTCUT_PATH, closeOldNote, fromOldShortcut, iphoneEntryOn, noteOldShown, notePressed, oldNoteDue, oldNoteFor, platformOf } from "../install-entry";
import { canManage } from "../session";
import { usePublished } from "./InstallEntry";
import { accountHref } from "./Shell";

/**
 * Under the result of such a share: one sentence that there is a quicker way to save now, and one
 * button. Where the published shortcut saves by itself once it was allowed, the button installs it,
 * as the card on Today does (Apple's share link when the site published one, else the file), and the
 * press is kept the same way. Where it is given a save code (`way` "connect" or "paste") the button
 * installs nothing and keeps no press: it leads to the part in Account, which hands over the code
 * (web#438). It goes by the same switch as the iPhone's entry: nothing where that is not out. It is
 * not said every time: "not now" ends it on this device, and without that press it is shown a few
 * times and then no more. Nothing either where the published shortcut itself saves by opening a page
 * of this site (`way` "web"): it is then not a way that does without a web page, and the sentence
 * would not be true.
 */
export function OldShortcutNote({ search }: { search: string }) {
  // Read once: the page clears its address as soon as it has taken the share.
  const [old] = useState(() => fromOldShortcut(search, platformOf(navigator.userAgent, navigator.maxTouchPoints)) && iphoneEntryOn() && oldNoteDue());
  // Asked as the card on Today asks. Once read it is kept, and the site is asked again each time the page comes back to
  // the front (web#444): a re-read that fails leaves what was read. Not read at all, it is asked again at a coming back
  // as well (web#428). So `site` can change during a visit, and the note with it.
  const { site } = usePublished(old);
  // The file was pressed for here. The line about it belongs to the button that installs: it is not said under the one
  // that leads to Account, which the note can turn into at a coming back when the site has published another shortcut.
  const [downloaded, setDownloaded] = useState(false);
  const [closed, setClosed] = useState(false);
  // Which button it is waits for the site's answer, so that it does not show and then change.
  const link = site?.icloud;
  // Whether the note is drawn, and what its button does, is one judgment (`oldNoteFor`). Not drawn where what the site
  // published could not be read (web#429): which shortcut is out is not known; read at a coming back, it is drawn then.
  const kind = old ? oldNoteFor(site, canManage()) : "none";
  const shown = kind !== "none";
  // Counted when it is really on the page, once per share.
  useEffect(() => {
    if (shown) noteOldShown();
  }, [shown]);
  if (!shown || closed) return null;
  return (
    <div class="stack tight old-shortcut" data-testid="old-shortcut">
      <p class="small">{t("install.old_shortcut")}</p>
      <div class="row wrap">
        {kind === "leads" ? (
          // Nothing is installed by this one, so no press is kept and nothing is said about a file: the part in Account does both.
          <a class="btn" href={`${accountHref()}#${INSTALL_PART}`} data-testid="old-shortcut-go" data-way="account">{t("install.old_shortcut_go")}</a>
        ) : link ? (
          <a class="btn" href={link} data-testid="old-shortcut-install" data-way="icloud" onClick={() => notePressed()}>{t("install.button")}</a>
        ) : (
          <a class="btn" href={SHORTCUT_PATH} download={SHORTCUT_FILE} data-testid="old-shortcut-install" data-way="download" onClick={() => (notePressed(), setDownloaded(true))}>{t("install.button")}</a>
        )}
        <button class="link small old-shortcut-close" type="button" data-testid="old-shortcut-close" onClick={() => (closeOldNote(), setClosed(true))}>{t("install.close")}</button>
      </div>
      {downloaded && kind === "installs" && <p class="small" role="status" data-testid="old-shortcut-hint">{t("install.ios_download_hint")}</p>}
    </div>
  );
}
