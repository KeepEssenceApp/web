import { useEffect, useState } from "preact/hooks";
import { t } from "../i18n";
import { SHORTCUT_FILE, SHORTCUT_PATH, closeOldNote, fromOldShortcut, iphoneEntryOn, noteOldShown, notePressed, oldNoteDue, platformOf, published, type Published } from "../install-entry";

/**
 * Under the result of such a share: one sentence that there is a quicker way to save now, and one
 * button that installs it. The button does what the card on Today does (Apple's share link when the
 * site published one, else the file), and the press is kept the same way. It goes by the same
 * switch as the iPhone's entry: nothing where that is not out. It is not said every time: "not now"
 * ends it on this device, and without that press it is shown a few times and then no more.
 * Nothing either where the published shortcut itself saves by opening a page of this site (`way`
 * "web"): it is then not a way that does without a web page, and the sentence would not be true.
 */
export function OldShortcutNote({ search }: { search: string }) {
  // Read once: the page clears its address as soon as it has taken the share.
  const [old] = useState(() => fromOldShortcut(search, platformOf(navigator.userAgent, navigator.maxTouchPoints)) && iphoneEntryOn() && oldNoteDue());
  const [site, setSite] = useState<Published | undefined>(undefined);
  const [downloaded, setDownloaded] = useState(false);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    if (!old) return;
    let alive = true;
    void published().then((v) => alive && setSite(v));
    return () => void (alive = false);
  }, [old]);
  // Which button it is waits for the site's answer, so that it does not show and then change.
  const link = site?.icloud;
  const shown = old && !!site && site.way !== "web";
  // Counted when it is really on the page, once per share.
  useEffect(() => {
    if (shown) noteOldShown();
  }, [shown]);
  if (!shown || closed) return null;
  return (
    <div class="stack tight old-shortcut" data-testid="old-shortcut">
      <p class="small">{t("install.old_shortcut")}</p>
      <div class="row wrap">
        {link ? (
          <a class="btn" href={link} data-testid="old-shortcut-install" data-way="icloud" onClick={() => notePressed()}>{t("install.button")}</a>
        ) : (
          <a class="btn" href={SHORTCUT_PATH} download={SHORTCUT_FILE} data-testid="old-shortcut-install" data-way="download" onClick={() => (notePressed(), setDownloaded(true))}>{t("install.button")}</a>
        )}
        <button class="link small old-shortcut-close" type="button" data-testid="old-shortcut-close" onClick={() => (closeOldNote(), setClosed(true))}>{t("install.close")}</button>
      </div>
      {downloaded && <p class="small" role="status" data-testid="old-shortcut-hint">{t("install.ios_download_hint")}</p>}
    </div>
  );
}
