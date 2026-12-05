import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { api } from "../api";
import { dateTime, t } from "../i18n";
import {
  SHORTCUT_FILE,
  SHORTCUT_PATH,
  askInstall,
  cardClosed,
  closeCard,
  dayOf,
  icloudLink,
  installPrompt,
  installedNow,
  iphoneEntryOn,
  lastUsed,
  newestSince,
  notePressed,
  noteSaved,
  platformOf,
  pressedAt,
  runsInstalled,
  savedOnce,
  shortcutSince,
  showsCard,
} from "../install-entry";
import { canManage, refresh, session } from "../session";
import { useStore } from "../store";
import type { Device, Item } from "../types";

const platform = () => platformOf(navigator.userAgent, navigator.maxTouchPoints);

// ---------------------------------------------------------------- what is known of the account's shortcuts
/** What the page has found since the button was pressed: an item came in, or the shortcut is there and nothing came in yet. */
type Moment = { kind: "saved"; item: Item } | { kind: "fresh" };
/** How far the page's clock and the core's may differ when something is taken for "since the button was pressed". */
const CLOCK_SLACK_MS = 5000;

/**
 * The account's devices, read when the entry is drawn and again each time the page comes back to
 * the front. `devices` is null while the first reading is on its way and false when it cannot be
 * had (this device is not shown the list, or the reading failed).
 *
 * With `watch`, each reading is also held against the moment the button was pressed on this device
 * (kept on the device, so a page loaded anew still knows it): a shortcut used since then, and an
 * item that came in since then, is the first save, and the page says so (`moment`) and keeps on
 * the device that it has. A shortcut that is there and has not saved yet is said too.
 */
function useShortcut(asks: boolean, watch = false) {
  const [devices, setDevices] = useState<Device[] | null | false>(asks ? null : false);
  const [moment, setMoment] = useState<Moment | null>(null);
  useEffect(() => {
    if (!asks) return;
    let alive = true;
    let known = false;
    const read = async () => {
      let next: Device[];
      try {
        next = (await api.devices()).devices;
      } catch {
        // A reading that fails later leaves what was known; the first one failing means it is not known.
        if (alive && !known) setDevices(false);
        return;
      }
      if (!alive) return;
      known = true;
      setDevices(next);
      const pressed = pressedAt();
      if (!watch || !pressed || savedOnce()) return;
      const since = new Date(new Date(pressed).getTime() - CLOCK_SLACK_MS).toISOString();
      const what = shortcutSince(next, since);
      if (!what) return;
      let item: Item | null = null;
      if (what === "used") {
        try {
          item = newestSince(await api.today(), since);
        } catch {
          /* the list could not be read: the shortcut being there is still said */
        }
        if (!alive) return;
      }
      if (item) {
        noteSaved();
        setMoment({ kind: "saved", item });
        // The lists on the page are asked again, so the new item is in them too.
        refresh.set((n) => n + 1);
      } else setMoment((was) => was ?? { kind: "fresh" });
    };
    void read();
    const front = () => {
      if (document.visibilityState === "visible") void read();
    };
    document.addEventListener("visibilitychange", front);
    window.addEventListener("pageshow", front);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", front);
      window.removeEventListener("pageshow", front);
    };
  }, [asks, watch]);
  return { devices, moment, clear: () => setMoment(null) };
}

/** "今天 10:32", "昨天 10:32", or the day and the time, in the account's time zone. */
function when(iso: string): string {
  const timeZone = session.get().user?.timezone;
  const day = dayOf(iso, new Date(), timeZone);
  if (day === "earlier") return dateTime(iso, timeZone);
  const clock = (zone?: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone }).format(new Date(iso));
  let time: string;
  try {
    time = clock(timeZone);
  } catch {
    time = clock();
  }
  return t(day === "today" ? "install.today_at" : "install.yesterday_at", { time });
}

/** One sentence: this phone has it, and when the account's shortcut last saved, where that is known. */
const readyText = (devices: Device[] | null | false) => {
  const last = devices ? lastUsed(devices) : null;
  return last ? t("install.ready_here_last", { when: when(last) }) : t("install.ready_here");
};

// ---------------------------------------------------------------- the pieces
/**
 * Apple's share link for the shortcut: undefined while the site is being asked, null when it has
 * none (then the file is downloaded instead).
 */
function useIcloud(on: boolean): string | null | undefined {
  const [link, setLink] = useState<string | null | undefined>(on ? undefined : null);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    void icloudLink().then((v) => alive && setLink(v));
    return () => void (alive = false);
  }, [on]);
  return link;
}

/** The folded part under the button: closed until asked for; `open` opens it (the button was pressed and what comes next is in here). */
function Help({ open = false, close, children }: { open?: boolean; close?: ComponentChildren; children: ComponentChildren }) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!open || !box.current) return;
    box.current.open = true;
    box.current.scrollIntoView?.({ block: "nearest" });
  }, [open]);
  return (
    <div class="install-more">
      {/* "Not now" sits on the fold's own line, at its other end. */}
      {close}
      <details class="install-help" ref={box} data-testid="install-help">
        <summary class="quiet small">{t("install.help")}</summary>
        <div class="stack tight">{children}</div>
      </details>
    </div>
  );
}

/** The published file, as a link that downloads it under its name. */
function Download({ cls, id, label, onPress }: { cls: string; id: string; label: string; onPress?: () => void }) {
  return <a class={cls} href={SHORTCUT_PATH} download={SHORTCUT_FILE} data-testid={id} data-way="download" onClick={onPress}>{label}</a>;
}

/**
 * The iPhone's part. Not installed: one sentence and one large button. Seen to work on this phone
 * (`ready`, in Account): the sentence that says so, and the way to install again. The button is
 * Apple's share link when the site has one (`link`); otherwise it downloads the file. Under it
 * there is only the fold: the other way to install where there is one, what to do with a
 * downloaded file, and that the first use asks for one "Allow". Pressing a button that downloads
 * leaves the owner on this page, so the fold then opens by itself: the line about the file is said
 * when it is needed, not before.
 */
function IPhone({ link, ready, close }: { link: string | null; ready?: string; close?: ComponentChildren }) {
  const label = ready ? t("install.update") : t("install.button");
  const cls = ready ? "btn quiet small" : "btn install-button";
  const [downloaded, setDownloaded] = useState(false);
  // When the button was pressed is kept on this device: what comes in after it is the first save.
  const press = () => notePressed();
  const download = () => {
    press();
    setDownloaded(true);
  };
  const main = link ? (
    <a class={cls} href={link} data-testid="install-main" data-way="icloud" onClick={press}>{label}</a>
  ) : (
    <Download cls={cls} id="install-main" label={label} onPress={download} />
  );
  return (
    <>
      {ready ? <p class="small install-ready" data-testid="install-ready">{ready}</p> : <p class="install-pitch">{t("install.pitch")}</p>}
      <div class="row wrap">{main}</div>
      <Help open={downloaded} close={close}>
        {link && (
          <div class="row wrap">
            <Download cls="btn quiet small" id="install-alt" label={t("install.ios_download")} onPress={download} />
          </div>
        )}
        <p class="small" data-testid="install-hint">{t("install.ios_download_hint")}</p>
        <p class="quiet small" data-testid="install-allow-note">{t("install.ios_allow_note")}</p>
      </Help>
    </>
  );
}

/** The Android phone's part: the browser's own install, by one button; where it is in the menu is in the fold. */
function Android({ close }: { close?: ComponentChildren }) {
  const prompt = useStore(installPrompt);
  const done = useStore(installedNow);
  // Pressed with nothing to show: the fold opens with the other way.
  const [stuck, setStuck] = useState(false);
  if (done) {
    return (
      <>
        <p class="small" role="status" data-testid="install-done">{t("install.android_done")}</p>
        {close}
      </>
    );
  }
  return (
    <>
      <p class="install-pitch">{t("install.pitch")}</p>
      {/* A browser that has not offered its own prompt cannot be made to: the button then opens the other way. */}
      <button class="btn install-button" type="button" data-testid="install-android" data-prompt={prompt ? "offered" : "none"} onClick={() => (prompt ? void askInstall() : setStuck(true))}>
        {t("install.button_android")}
      </button>
      <Help open={stuck} close={close}>
        {stuck && <p class="small" role="status" data-testid="install-stuck">{t("install.android_stuck")}</p>}
        <ol class="install-steps quiet small">
          <li>{t("install.android_step1")}</li>
          <li>{t("install.android_step2")}</li>
        </ol>
      </Help>
    </>
  );
}

const Close = () => (
  <button class="link small install-close" type="button" data-testid="install-close" onClick={closeCard}>{t("install.close")}</button>
);

/** What the page found since the button was pressed: the item that was just saved, or that the shortcut is there. */
function Done({ moment, onOk }: { moment: Moment; onOk: () => void }) {
  return (
    <section class="card install-card install-moment stack tight" role="status" data-testid="install-moment" data-kind={moment.kind}>
      {moment.kind === "saved" ? (
        <>
          <p class="install-saved">
            <span aria-hidden="true">✓ </span>
            {t("install.saved")}
          </p>
          <a class="install-item" href={`/item/${moment.item.id}`} data-testid="install-moment-item">{moment.item.title}</a>
          <p class="quiet small">{t("install.saved_more")}</p>
          <div class="row">
            <button class="link small" type="button" data-testid="install-ok" onClick={onOk}>{t("install.ok")}</button>
          </div>
        </>
      ) : (
        <>
          <p class="install-pitch">{t("install.fresh")}</p>
          <div class="row install-foot">
            <Close />
          </div>
        </>
      )}
    </section>
  );
}

/** The card's heading: what it is for, in view. */
const Title = () => <h2 class="install-title">{t("install.card_title")}</h2>;

/**
 * The entry at the top of Today, on a phone: a card with a heading, one sentence and one button,
 * drawn in full whenever it cannot be told that this phone already has it. It goes once "not now"
 * was pressed on this device, once this device has seen the first item come in after the button
 * was pressed (it says so, once), and on Android when the page already runs as the installed app.
 * What the account has among its devices does not decide whether it shows, nor what it says: that
 * list is the whole account's, not this phone's. Nothing on a computer; nothing on an iPhone while
 * the iPhone's entry is not out (`iphoneEntryOn`).
 */
export function InstallCard() {
  const closed = useStore(cardClosed);
  const where = platform();
  // Whether it had already been seen to work when this page was loaded: then there is nothing to show at all.
  const [saved] = useState(savedOnce);
  const out = where !== "iphone" || iphoneEntryOn();
  const shows = out && showsCard({ platform: where, dismissed: closed, saved, installed: where === "android" && runsInstalled() });
  // Only a device with the manage tier is shown the account's devices; another one cannot be told that it worked.
  const { moment, clear } = useShortcut(shows && where === "iphone" && canManage(), true);
  const link = useIcloud(shows && where === "iphone");
  if (!shows) return null;
  if (moment) return <Done moment={moment} onOk={clear} />;
  // Said once: after that, this device has nothing more to show here.
  if (savedOnce()) return null;
  // Which button it is waits for the site's answer (not for the account's devices), so that it does not show and then change.
  if (link === undefined) return null;
  return (
    <section class="card install-card stack tight" data-testid="install-card" data-platform={where}>
      <Title />
      {where === "iphone" ? <IPhone link={link} close={<Close />} /> : <Android close={<Close />} />}
    </section>
  );
}

/**
 * The same entry as a standing part of Account: always there, whatever was closed. On an iPhone it
 * is a button, unless this phone itself has seen an item come in through the Share menu: then it
 * says so, with the way to install again. Not there on an iPhone while the iPhone's entry is not out.
 */
export function InstallSection({ heading = "h2" }: { heading?: "h2" | "h3" }) {
  const where = platform();
  const H = heading;
  const out = where !== "iphone" || iphoneEntryOn();
  const here = where === "iphone" && out && savedOnce();
  // The time of the last save is the account's shortcut's; it is only said on a phone that has seen it work.
  const { devices } = useShortcut(here && canManage());
  const link = useIcloud(where === "iphone" && out);
  if (!out) return null;
  return (
    <section class="stack tight install-section" data-part="install" data-testid="install-section" data-platform={where}>
      <H class="label">{t("install.title")}</H>
      {where === "iphone" ? (
        // While the link is on its way nothing is drawn, so the button does not show and then change.
        link !== undefined && <IPhone link={link} ready={here ? readyText(devices) : undefined} />
      ) : where === "android" ? (
        <Android />
      ) : (
        <p class="small" data-testid="install-desktop">{t("install.desktop", { host: location.host })}</p>
      )}
    </section>
  );
}
