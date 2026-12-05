import { useEffect, useState } from "preact/hooks";
import { t } from "../i18n";
import { SHORTCUT_FILE, SHORTCUT_PATH, fromOldShortcut, icloudLink, iphoneEntryOn, notePressed, platformOf } from "../install-entry";

/**
 * Under the result of such a share: one sentence that the shortcut used is the old one, and one
 * button that installs the new one. The button does what the card on Today does (Apple's share
 * link when the site published one, else the file), and the press is kept the same way. It goes by
 * the same switch as the iPhone's entry: nothing where that is not out.
 */
export function OldShortcutNote({ search }: { search: string }) {
  // Read once: the page clears its address as soon as it has taken the share.
  const [old] = useState(() => fromOldShortcut(search, platformOf(navigator.userAgent, navigator.maxTouchPoints)) && iphoneEntryOn());
  const [link, setLink] = useState<string | null | undefined>(undefined);
  const [downloaded, setDownloaded] = useState(false);
  useEffect(() => {
    if (!old) return;
    let alive = true;
    void icloudLink().then((v) => alive && setLink(v));
    return () => void (alive = false);
  }, [old]);
  // Which button it is waits for the site's answer, so that it does not show and then change.
  if (!old || link === undefined) return null;
  return (
    <div class="stack tight old-shortcut" data-testid="old-shortcut">
      <p class="small">{t("install.old_shortcut")}</p>
      <div class="row wrap">
        {link ? (
          <a class="btn" href={link} data-testid="old-shortcut-install" data-way="icloud" onClick={() => notePressed()}>{t("install.button")}</a>
        ) : (
          <a class="btn" href={SHORTCUT_PATH} download={SHORTCUT_FILE} data-testid="old-shortcut-install" data-way="download" onClick={() => (notePressed(), setDownloaded(true))}>{t("install.button")}</a>
        )}
      </div>
      {downloaded && <p class="small" role="status" data-testid="old-shortcut-hint">{t("install.ios_download_hint")}</p>}
    </div>
  );
}
