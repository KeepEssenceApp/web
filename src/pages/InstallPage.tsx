import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { api } from "../api";
import { PageHead } from "../components/Shell";
import { State } from "../components/ui";
import { ago, lang, shortDate, t } from "../i18n";
import { SHORTCUT_DEBUG_NAME, SHORTCUT_NAME } from "../i18n/shortcut";
import {
  askInstall,
  inAppBrowser,
  installPrompt,
  installedNow,
  latestOf,
  platformOf,
  readJson,
  runsInstalled,
  shortcutState,
  webVersionOf,
  type Latest,
  type Phone,
} from "../install";
import { copyText, useLoad, useWatch } from "../lib";
import { canManage } from "../session";
import { useStore } from "../store";

/** Where a signed shortcut file is served from. The address is fixed: the page works without `/ios/latest.json`. */
const fileHref = (name: string) => `/ios/${encodeURI(name)}.shortcut`;
const fileName = (name: string) => `${name}.shortcut`;

/** One of the small files beside the app, read once when the page opens; null until it is there and well formed. */
function useFile<T>(url: string, check: (value: unknown) => T | null): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    let alive = true;
    readJson(url).then((v) => alive && setValue(check(v)));
    return () => void (alive = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  return value;
}

function Steps({ children }: { children: ComponentChildren }) {
  return <ol class="start-steps install-steps">{children}</ol>;
}
function Step({ n, children }: { n: number; children: ComponentChildren }) {
  return (
    <li data-step={n}>
      <span class="start-n" aria-hidden="true">{n}</span>
      <div class="stack tight">{children}</div>
    </li>
  );
}

/** The newest revision, its day and what changed in it. Not drawn at all when the file cannot be read. */
function LatestCard({ latest }: { latest: Latest }) {
  const notes = latest.notes[lang()];
  return (
    <div class="card stack tight" data-testid="install-latest">
      <p>
        <b>{t("install.ios_latest", { revision: latest.revision })}</b>{" "}
        <span class="quiet">{shortDate(`${latest.released}T00:00:00Z`, "UTC")}</span>
      </p>
      {notes.length > 0 && (
        <>
          <p class="label">{t("install.ios_changes")}</p>
          <ul class="install-notes">
            {notes.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/**
 * Whether a shortcut is connected to this account, from the list of devices. It asks again when the
 * page comes back to the front (and every 15 seconds while it is shown), so someone who follows the
 * steps sees it turn to "connected" here. Only the manage tier may read the list.
 */
function ShortcutStatus() {
  const manages = canManage();
  const devices = useLoad(() => (manages ? api.devices() : Promise.resolve(null)), [manages]);
  useWatch(manages, () => devices.poll());
  let body;
  if (!manages) body = <State dot="ring">{t("install.status_unknown")}</State>;
  else if (!devices.data) body = <State dot="ring">{devices.error ?? t("common.loading")}</State>;
  else {
    const s = shortcutState(devices.data.devices);
    if (!s.connected) body = <State dot="ring">{t("install.status_none")}</State>;
    else body = <State dot="solid">{s.lastUsedAt ? t("install.status_connected", { when: ago(s.lastUsedAt) }) : t("install.status_unused")}</State>;
  }
  return (
    <p class="install-status" data-testid="install-status" role="status">
      {body}
    </p>
  );
}

function IPhone() {
  const latest = useFile("/ios/latest.json", latestOf);
  return (
    <section class="stack loose" data-testid="install-iphone" aria-label={t("install.iphone")}>
      <div class="stack">
        {latest && <LatestCard latest={latest} />}
        {/* `download` is needed: a server that does not know the type would otherwise have Safari show the file as a page of text. */}
        <a class="btn install-main" href={fileHref(SHORTCUT_NAME)} download={fileName(SHORTCUT_NAME)} data-testid="install-ios-file">
          {t("install.ios_button")}
        </a>
        <ShortcutStatus />
      </div>
      <Steps>
        <Step n={1}><p>{t("install.ios_step1")}</p></Step>
        <Step n={2}><p>{t("install.ios_step2", { name: SHORTCUT_NAME })}</p></Step>
        <Step n={3}><p>{t("install.ios_step3")}</p></Step>
        <Step n={4}><p>{t("install.ios_step4", { name: SHORTCUT_NAME })}</p></Step>
        <Step n={5}>
          <p>
            {t("install.ios_step5")} <a class="link" href="/">{t("nav.today")}</a>
          </p>
        </Step>
      </Steps>
      <section class="stack" data-testid="install-upgrade">
        <h2 class="label">{t("install.upgrade")}</h2>
        <ul class="install-notes">
          <li>{t("install.ios_upgrade1")}</li>
          <li>{t("install.ios_upgrade2")}</li>
          <li>{t("install.ios_upgrade3")}</li>
        </ul>
      </section>
      <details class="install-trouble" data-testid="install-trouble">
        <summary>{t("install.trouble")}</summary>
        <div class="stack">
          <p class="quiet">{t("install.trouble_debug", { name: SHORTCUT_DEBUG_NAME })}</p>
          <a class="btn quiet small" href={fileHref(SHORTCUT_DEBUG_NAME)} download={fileName(SHORTCUT_DEBUG_NAME)} data-testid="install-ios-debug">
            {t("install.trouble_debug_button")}
          </a>
          <p class="quiet">
            {t("start.stuck")} <a class="link" href="/feedback">{t("feedback.title")}</a>
          </p>
        </div>
      </details>
    </section>
  );
}

function Android() {
  const prompt = useStore(installPrompt);
  const justInstalled = useStore(installedNow);
  const version = useFile("/version.json", webVersionOf);
  const installed = justInstalled || runsInstalled();
  return (
    <section class="stack loose" data-testid="install-android" aria-label={t("install.android")}>
      <p class="quiet">{t("install.android_lead")}</p>
      <Steps>
        <Step n={1}><p>{t("install.android_step1", { host: location.host })}</p></Step>
        <Step n={2}>
          {installed ? (
            <p data-testid="install-android-done">{t("install.android_installed")}</p>
          ) : prompt ? (
            <>
              <p>{t("install.android_step2_button")}</p>
              <button class="btn install-main" type="button" data-testid="install-android-button" onClick={() => void askInstall()}>
                {t("install.android_button")}
              </button>
            </>
          ) : (
            <p data-testid="install-android-menu">{t("install.android_step2_menu")}</p>
          )}
        </Step>
        <Step n={3}><p>{t("install.android_step3")}</p></Step>
      </Steps>
      <section class="stack" data-testid="install-upgrade">
        <h2 class="label">{t("install.upgrade")}</h2>
        <p>{t("install.android_upgrade")}</p>
        {version && <p class="quiet" data-testid="install-web-version">{t("install.android_version", { version })}</p>}
      </section>
      <section class="stack">
        <h2 class="label">{t("install.limits")}</h2>
        <ul class="install-notes">
          <li>{t("install.android_limit1")}</li>
          <li>{t("install.android_limit2")}</li>
        </ul>
      </section>
    </section>
  );
}

/**
 * One page for putting KeepEssence's way in on a phone, and for upgrading it: the shortcut on an
 * iPhone, the installed web app on Android. It picks the guide by the device and lets the reader
 * switch. `userAgent` and `touchPoints` are given only by tests.
 */
export function InstallPage({ userAgent = navigator.userAgent, touchPoints = navigator.maxTouchPoints }: { userAgent?: string; touchPoints?: number }) {
  const platform = platformOf(userAgent, touchPoints);
  const [phone, setPhone] = useState<Phone>(platform === "android" ? "android" : "iphone");
  const address = `${location.origin}/install`;
  const copy = (
    <button class="btn quiet small" type="button" data-testid="install-copy" onClick={() => void copyText(address)}>
      {t("install.copy_address")}
    </button>
  );
  return (
    <div class="page install-page" data-testid="install" data-platform={platform}>
      <PageHead title={t("install.title")} />
      {inAppBrowser(userAgent) && (
        <div class="card stack install-notice" role="note" data-testid="install-inapp">
          <p><b>{t("install.inapp")}</b></p>
          {copy}
        </div>
      )}
      {platform === "desktop" && (
        <div class="card stack install-notice" role="note" data-testid="install-desktop">
          <p><b>{t("install.desktop")}</b></p>
          <p class="install-address" data-testid="install-address">{address}</p>
          {copy}
        </div>
      )}
      <p class="quiet">{t("install.lead")}</p>
      <div class="segments" role="tablist" aria-label={t("install.pick")}>
        {(["iphone", "android"] as const).map((p) => (
          <button key={p} type="button" role="tab" aria-selected={phone === p} data-phone={p} onClick={() => setPhone(p)}>
            {t(`install.${p}`)}
          </button>
        ))}
      </div>
      {phone === "iphone" ? <IPhone /> : <Android />}
    </div>
  );
}
