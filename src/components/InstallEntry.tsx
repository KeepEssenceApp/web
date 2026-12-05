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
  foundSince,
  nameOf,
  notePressed,
  ownSaves,
  pressed,
  noteSaved,
  platformOf,
  pressedAt,
  runsInstalled,
  savedOnce,
  showsCard,
  type Found,
} from "../install-entry";
import { canManage, refresh, session } from "../session";
import { useStore } from "../store";
import type { Device, Item } from "../types";

const platform = () => platformOf(navigator.userAgent, navigator.maxTouchPoints);

// ---------------------------------------------------------------- what came in since the button was pressed
/** While the page is in front, how often it looks for the first save, and for how long. */
const LOOK_EVERY_MS = 2500;
const LOOK_FOR_MS = 60000;

/**
 * Looks for the first save after the button was pressed on this device (the press is kept on the
 * device, so a page loaded anew, or another tab, knows it): when the page is loaded, each time it
 * comes back to the front, and every few seconds for a minute while it is in front after any of
 * those or after a press. `found`: an item came in (any tier sees that), or the account's shortcut
 * ran and nothing new came of it (it was already there; manage tier only). It is then kept on the
 * device that this phone has it. `late`: the owner came back, a minute passed in front, and nothing
 * was seen. It stays so on each later return, until the button is pressed again: the card does not go
 * back to the large button under someone who is on their way to their first save.
 */
function useFirstSave(on: boolean) {
  const [found, setFound] = useState<Found<Item> | null>(null);
  const [late, setLate] = useState(false);
  const presses = useStore(pressed);
  // Whether the look that is going on began with the owner coming (back) to the page, not with a press on it.
  const came = useRef(true);
  const counted = useRef(presses);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    let busy = false;
    let done = false;
    let timer = 0;
    const look = async () => {
      const at = pressedAt();
      if (busy || done || !at || savedOnce()) return;
      busy = true;
      try {
        const items = await api.today();
        let what = foundSince(items, null, at, ownSaves());
        if (!what && canManage()) what = foundSince(items, (await api.devices()).devices, at, ownSaves());
        if (!alive || !what) return;
        done = true;
        window.clearInterval(timer);
        noteSaved();
        setLate(false);
        setFound(what);
        // The lists on the page are asked again, so the new item is in them too.
        if (what.kind === "saved") refresh.set((n) => n + 1);
      } catch {
        /* a reading that failed says nothing; the next one may */
      } finally {
        busy = false;
      }
    };
    const begin = (arrived: boolean) => {
      window.clearInterval(timer);
      if (done || !pressedAt() || savedOnce()) return;
      came.current = arrived;
      // Only a press starts over; coming back again leaves what the card says.
      if (!arrived) setLate(false);
      const began = Date.now();
      void look();
      timer = window.setInterval(() => {
        if (Date.now() - began > LOOK_FOR_MS) {
          window.clearInterval(timer);
          // Said only to someone who went away to install and came back: not while they are still reading the card.
          if (alive && !done && came.current) setLate(true);
          return;
        }
        if (document.visibilityState === "visible") void look();
      }, LOOK_EVERY_MS);
    };
    // The first run is the owner coming to the page; a later one is a press on it.
    begin(counted.current === presses);
    counted.current = presses;
    const front = () => {
      if (document.visibilityState === "visible") begin(true);
    };
    document.addEventListener("visibilitychange", front);
    window.addEventListener("pageshow", front);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", front);
      window.removeEventListener("pageshow", front);
    };
  }, [on, presses]);
  return { found, late, clear: () => setFound(null) };
}

// ---------------------------------------------------------------- what is known of the account's shortcuts
/**
 * The account's devices, read when asked for and again each time the page comes back to the front:
 * null while the first reading is on its way, false when it cannot be had.
 */
function useDevices(asks: boolean) {
  const [devices, setDevices] = useState<Device[] | null | false>(asks ? null : false);
  useEffect(() => {
    if (!asks) return;
    let alive = true;
    let known = false;
    const read = async () => {
      try {
        const next = (await api.devices()).devices;
        if (!alive) return;
        known = true;
        setDevices(next);
      } catch {
        // A reading that fails later leaves what was known; the first one failing means it is not known.
        if (alive && !known) setDevices(false);
      }
    };
    void read();
    const front = () => {
      if (document.visibilityState === "visible") void read();
    };
    document.addEventListener("visibilitychange", front);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", front);
    };
  }, [asks]);
  return devices;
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
 *
 * Once the button was pressed (`waits`), the sentence is what to do next: share something, and this
 * page will say when it is in. `late` (came back, a minute in front, nothing seen): most often it is
 * installed and nothing was shared yet, so the card is that next step alone, with no large button;
 * installing again is one small line.
 */
function IPhone({ link, ready, waits, late, close }: { link: string | null; ready?: string; waits?: boolean; late?: boolean; close?: ComponentChildren }) {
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
  if (late && !ready) {
    const again = { class: "link small install-again", "data-testid": "install-again", children: t("install.again") };
    return (
      <>
        <p class="install-pitch" role="status" data-testid="install-late">{t("install.next")}</p>
        <div class="row install-late-foot">
          {link ? (
            <a {...again} href={link} data-way="icloud" onClick={press} />
          ) : (
            <a {...again} href={SHORTCUT_PATH} download={SHORTCUT_FILE} data-way="download" onClick={download} />
          )}
          {close}
        </div>
      </>
    );
  }
  return (
    <>
      {ready ? (
        <p class="small install-ready" data-testid="install-ready">{ready}</p>
      ) : waits ? (
        <p class="install-pitch" data-testid="install-next">{t("install.next")}</p>
      ) : (
        <p class="install-pitch">{t("install.pitch")}</p>
      )}
      <div class="row wrap">{main}</div>
      <Help open={downloaded} close={close}>
        {link && (
          <div class="row wrap">
            <Download cls="btn quiet small" id="install-alt" label={t("install.ios_download")} onPress={download} />
          </div>
        )}
        <p class="small" data-testid="install-hint">{t("install.ios_download_hint")}</p>
        {/* What the Shortcuts app shows of its own the first time it is opened, and what to do if nothing follows. */}
        <p class="small" data-testid="install-first-open">{t("install.ios_first_open")}</p>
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

/** What the page found since the button was pressed: "saved", with the item and the way to it; or that it was already there. */
function Done({ found, onOk }: { found: Found<Item>; onOk: () => void }) {
  return (
    <section class="card install-card install-moment stack tight" role="status" data-testid="install-moment" data-kind={found.kind}>
      <p class="install-saved">
        <span aria-hidden="true">✓ </span>
        {t(found.kind === "saved" ? "install.saved" : "install.saved_known")}
      </p>
      {found.kind === "saved" && <p class="install-item" data-testid="install-moment-item">{nameOf(found.item)}</p>}
      <p class="quiet small">{t("install.saved_more")}</p>
      <div class="row install-done">
        {found.kind === "saved" && (
          <a class="btn" href={`/item/${found.item.id}`} data-testid="install-see" onClick={onOk}>{t("install.see")}</a>
        )}
        <button class="link small" type="button" data-testid="install-ok" onClick={onOk}>{t("install.ok")}</button>
      </div>
    </section>
  );
}

/** The card's heading: what it is for, in view; or, to someone who pressed the button and came back, what comes next. */
const Title = ({ late }: { late: boolean }) => <h2 class="install-title">{t(late ? "install.late_title" : "install.card_title")}</h2>;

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
  const { found, late, clear } = useFirstSave(shows && where === "iphone");
  const link = useIcloud(shows && where === "iphone");
  if (!shows) return null;
  if (found) return <Done found={found} onOk={clear} />;
  // Said once: after that, this device has nothing more to show here.
  if (savedOnce()) return null;
  // Which button it is waits for the site's answer (not for the account's devices), so that it does not show and then change.
  if (link === undefined) return null;
  return (
    <section class="card install-card stack tight" data-testid="install-card" data-platform={where}>
      <Title late={where === "iphone" && late} />
      {where === "iphone" ? <IPhone link={link} waits={!!pressedAt()} late={late} close={<Close />} /> : <Android close={<Close />} />}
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
  const devices = useDevices(here && canManage());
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
