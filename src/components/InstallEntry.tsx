import { useEffect, useState } from "preact/hooks";
import { api } from "../api";
import { t } from "../i18n";
import {
  PRIMARY_WAY,
  SHORTCUT_FILE,
  SHORTCUT_PATH,
  askInstall,
  cardClosed,
  closeCard,
  hasShortcut,
  importHref,
  installPrompt,
  installedNow,
  otherWay,
  platformOf,
  runsInstalled,
  showsCard,
  type Way,
} from "../install-entry";
import { canManage } from "../session";
import { useStore } from "../store";

const platform = () => platformOf(navigator.userAgent, navigator.maxTouchPoints);

/** One of the two ways onto an iPhone, as the main button or as the small link under it. */
function WayLink({ way, main }: { way: Way; main: boolean }) {
  const label = main ? t("install.ios_button") : t(way === "download" ? "install.ios_alt_download" : "install.ios_alt_import");
  const cls = main ? "btn" : "link small";
  const id = main ? "install-main" : "install-alt";
  return way === "import" ? (
    <a class={cls} href={importHref(location.origin)} data-testid={id} data-way="import">{label}</a>
  ) : (
    <a class={cls} href={SHORTCUT_PATH} download={SHORTCUT_FILE} data-testid={id} data-way="download">{label}</a>
  );
}

/** The iPhone's part: the button, the other way under it, and what to expect. */
function IPhone() {
  const alt = otherWay(PRIMARY_WAY);
  return (
    <>
      <div class="row wrap">
        <WayLink way={PRIMARY_WAY} main />
      </div>
      <p class="quiet small">
        <WayLink way={alt} main={false} />
        {/* What to do with the downloaded file is said beside whichever of the two downloads. */}
        {alt === "download" && <> {t("install.ios_download_hint")}</>}
      </p>
      {PRIMARY_WAY === "download" && <p class="quiet small">{t("install.ios_download_hint")}</p>}
      <ul class="install-notes quiet small">
        <li>{t("install.ios_replace")}</li>
        <li>{t("install.ios_first_use")}</li>
      </ul>
    </>
  );
}

/** The Android phone's part: the browser's own install, by its button when the browser offers one. */
function Android() {
  const prompt = useStore(installPrompt);
  const done = useStore(installedNow);
  if (done) return <p class="small" role="status" data-testid="install-done">{t("install.android_done")}</p>;
  return (
    <>
      <p class="small">{t("install.android_body")}</p>
      {prompt && (
        <div class="row wrap">
          <button class="btn" type="button" data-testid="install-android" onClick={() => void askInstall()}>
            {t("install.android_button")}
          </button>
        </div>
      )}
    </>
  );
}

/**
 * The card at the top of Today: on a phone, the way to put saving into the phone's Share menu, one
 * press away. It goes once it was closed on this device, once the account has a shortcut (iPhone),
 * or when the page already runs as the installed app (Android). Nothing on a computer.
 */
export function InstallCard() {
  const closed = useStore(cardClosed);
  const where = platform();
  // Only a device with the manage tier is shown the account's devices; others cannot know, and see the card.
  const asks = where === "iphone" && !closed && canManage();
  const [shortcut, setShortcut] = useState<boolean | null>(asks ? null : false);
  useEffect(() => {
    if (!asks) return;
    let alive = true;
    api.devices().then(
      (v) => alive && setShortcut(hasShortcut(v.devices)),
      () => alive && setShortcut(false),
    );
    return () => void (alive = false);
  }, [asks]);
  if (!showsCard({ platform: where, dismissed: closed, shortcut, installed: where === "android" && runsInstalled() })) return null;
  return (
    <section class="card install-card stack tight" data-testid="install-card" data-platform={where} aria-label={t("install.title")}>
      <div class="row spread">
        <h2 class="install-title">{t(where === "iphone" ? "install.ios_title" : "install.android_title")}</h2>
        <button class="link small" type="button" data-testid="install-close" onClick={closeCard}>
          {t("install.close")}
        </button>
      </div>
      {where === "iphone" && <p class="small">{t("install.ios_body")}</p>}
      {where === "iphone" ? <IPhone /> : <Android />}
    </section>
  );
}

/** The same entry as a standing part of Account: always there, whatever was closed or connected. */
export function InstallSection({ heading = "h2" }: { heading?: "h2" | "h3" }) {
  const where = platform();
  const H = heading;
  return (
    <section class="stack tight install-section" data-part="install" data-testid="install-section" data-platform={where}>
      <H class="label">{t("install.title")}</H>
      {where === "iphone" && <p class="small">{t("install.ios_body")}</p>}
      {where === "iphone" ? <IPhone /> : where === "android" ? <Android /> : (
        <p class="small" data-testid="install-desktop">{t("install.desktop", { host: location.host })}</p>
      )}
    </section>
  );
}
