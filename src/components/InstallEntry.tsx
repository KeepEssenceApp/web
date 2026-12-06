import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { ApiError, api } from "../api";
import { dateTime, t } from "../i18n";
import {
  HELP_SHARE_MENU,
  SHORTCUT_NAME,
  SHORTCUT_FILE,
  TRIAL_URL,
  TRY_OTHER_MS,
  firstSaveWay,
  otherWay,
  type FirstSaveWay,
  endTrial,
  firstSaveUrl,
  isTrial,
  keepTrial,
  noteTried,
  trial,
  tried,
  triedAt,
  waitingSince,
  SHORTCUT_PATH,
  askInstall,
  cardClosed,
  closeCard,
  dayOf,
  icloudLink,
  installPrompt,
  installedNow,
  iphoneEntryOn,
  iphoneSectionOn,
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
  savedScreen,
  pictureLeftOut,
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
 * Looks for the first save after a button was pressed on this device (the press is kept on the
 * device, so a page loaded anew, or another tab, knows it): when the page is loaded, each time it
 * comes back to the front, and every few seconds for a minute while it is in front after any of
 * those or after a press. `found`: an item came in (any tier sees that), or the account's shortcut
 * ran and nothing new came of it (it was already there; manage tier only). It is then kept on the
 * device that this phone has it, and, when the item is the one "save your first one" put there,
 * which item that is. `came`: the owner came (back) to the page with a press waited on, and has not
 * pressed the install button since. `late`: they came back, a minute passed in front, and nothing
 * was seen. It stays so on each later return, until the install button is pressed again: the card
 * does not go back to a large button under someone who is on their way to their first save.
 *
 * `since` gives the moment that counts (null: nothing is waited on). `again`: it looks even on a
 * device that has seen a first save before (the approval page: each approval is followed by a save).
 * `lateMs`: how long in front with nothing seen makes it `late`, where that is sooner than the
 * minute it goes on looking for.
 */
function useFirstSave(on: boolean, since: () => string | null = waitingSince, again = false, lateMs = LOOK_FOR_MS) {
  const [found, setFound] = useState<Found<Item> | null>(null);
  const [late, setLate] = useState(false);
  const [came, setCame] = useState(false);
  const sinceOf = useRef(since);
  sinceOf.current = since;
  useEffect(() => {
    if (!on) return;
    let alive = true;
    let busy = false;
    let done = false;
    let timer = 0;
    // Whether the look that is going on began with the owner coming (back) to the page, not with a press of the install button on it.
    let arrived = true;
    const waits = () => (again || !savedOnce() ? sinceOf.current() : null);
    const look = async () => {
      const at = waits();
      if (busy || done || !at) return;
      busy = true;
      try {
        const items = await api.today();
        let what = foundSince(items, null, at, ownSaves());
        if (!what && canManage()) what = foundSince(items, (await api.devices()).devices, at, ownSaves());
        if (!alive || !what) return;
        done = true;
        window.clearInterval(timer);
        // Put there by "save your first one" on this device: the card asks whether to keep it, until answered.
        if (what.kind === "saved" && isTrial(what.item, triedAt())) keepTrial(what.item.id);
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
    const begin = (back: boolean) => {
      window.clearInterval(timer);
      if (done || !waits()) return;
      arrived = back;
      setCame(back);
      // Only a press of the install button starts over; coming back again leaves what the card says.
      if (!back) setLate(false);
      const began = Date.now();
      void look();
      timer = window.setInterval(() => {
        const passed = Date.now() - began;
        // Said only to someone who went away to install and came back: not while they are still reading the card.
        if (passed > lateMs && alive && !done && arrived) setLate(true);
        if (passed > LOOK_FOR_MS) {
          window.clearInterval(timer);
          return;
        }
        if (document.visibilityState === "visible") void look();
      }, LOOK_EVERY_MS);
    };
    // The owner comes to the page. A press of "save your first one" is the same (they are back from
    // installing); a press of the install button is not. Presses are heard at once, not at the next
    // drawing: the owner may be gone to another app by then.
    begin(true);
    const offPress = pressed.subscribe(() => begin(false));
    const offTry = tried.subscribe(() => begin(true));
    const front = () => {
      if (document.visibilityState === "visible") begin(true);
    };
    document.addEventListener("visibilitychange", front);
    window.addEventListener("pageshow", front);
    return () => {
      alive = false;
      window.clearInterval(timer);
      offPress();
      offTry();
      document.removeEventListener("visibilitychange", front);
      window.removeEventListener("pageshow", front);
    };
  }, [on, again]);
  return { found, late, came, clear: () => setFound(null) };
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

/**
 * The folded part under the button: closed until asked for; `open` opens it (the button was pressed and what comes
 * next is in here). Its line asks "can't install it?", or what it is given (`title`) where that is not the question.
 */
function Help({ open = false, close, title, children }: { open?: boolean; close?: ComponentChildren; title?: string; children: ComponentChildren }) {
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
        <summary class="quiet small">{title ?? t("install.help")}</summary>
        <div class="stack tight">{children}</div>
      </details>
    </div>
  );
}

/** One thing that can go wrong, in the fold: what was seen, as a small heading, and what to do, in a sentence or two. */
function HelpPart({ id, title, children }: { id: string; title: string; children: ComponentChildren }) {
  return (
    <div class="install-help-part" data-testid={`install-help-${id}`}>
      <h3 class="small install-help-title">{title}</h3>
      <p class="small">{children}</p>
    </div>
  );
}

// Four small lines, each set word for word (web#136). None of them is a button.
/**
 * Under the button, until it was pressed, and in the standing part until this phone has seen it work: someone who has
 * it already is not to install it once more (each download is one more copy, with a number to its name).
 */
const HaveIt = () => <p class="small" data-testid="install-have-it">{t("install.have_it")}</p>;
/**
 * In the standing part in Account, on an iPhone that has not seen its first item come in: the first time the phone asks
 * a few times, and which answer to give. Not once this phone has it, not in the card on Today, not on an Android phone.
 */
const Asks = () => <p class="small" data-testid="install-asks">{t("install.first_asks")}</p>;
/** On the late card, where a save may be waited on in vain: running the shortcut once from the Shortcuts app carries on with it. */
const CarryOn = ({ id }: { id: string }) => <p class="small" data-testid={id}>{t("install.carry_on")}</p>;
/** In the same place, after it: several copies in the Shortcuts app are deleted, and one is installed. */
const Several = ({ id }: { id: string }) => <p class="small" data-testid={id}>{t("install.several")}</p>;

/** The published file, as a link that downloads it under its name. */
function Download({ cls, id, label, onPress }: { cls: string; id: string; label: string; onPress?: () => void }) {
  return <a class={cls} href={SHORTCUT_PATH} download={SHORTCUT_FILE} data-testid={id} data-way="download" onClick={onPress}>{label}</a>;
}

/**
 * The iPhone's part. Not installed: one sentence and one large button. Seen to work on this phone
 * (`ready`, in Account): the sentence that says so and no button (web#142): someone who has it is
 * not shown a button that downloads one more copy. The fold there asks "having trouble?" and holds
 * one line, for someone who needs to install it again: delete the old one first; only a press of
 * that line downloads, and then the fold says where the downloaded file is. Its last line, before
 * a press and after it, is the way to tell us, in words that do not ask about installing (the
 * phone has it). The button is
 * Apple's share link when the site has one (`link`); otherwise it downloads the file. Under it
 * there is only the fold: what to do when the button did nothing (with the other way to install
 * where there is one), what an empty Shortcuts list means, and a way to tell us. Pressing a button
 * that downloads leaves the owner on this page, so the fold then opens by itself: where the
 * downloaded file is found is said when it is needed, not before. Nothing in it sends someone who
 * has the shortcut to download it once more: where the button is itself the download there is no
 * second download, and the fold says where the downloaded file is. Under the button, until it was
 * pressed, a small line says that someone who has it need not install it; in the standing part
 * (`asks`), until this phone has seen it work, another says what the phone asks the first time.
 *
 * Once the button was pressed (`waits`), the sentence is what to do next: share something, and this
 * page will say when it is in. `late` (came back, a minute in front, nothing seen): most often it is
 * installed and nothing was shared yet, so the card is that next step alone, with no large button:
 * under it, what to do when something was shared and did not come in, and when the Shortcuts app
 * has several copies; then that someone who has it need not install it. Installing again is inside
 * the fold, said to be for someone whose Shortcuts app does not have it.
 */
function IPhone({ link, ready, waits, late, close, asks }: { link: string | null; ready?: string; waits?: boolean; late?: boolean; close?: ComponentChildren; asks?: boolean }) {
  const label = t("install.button");
  const [downloaded, setDownloaded] = useState(false);
  // When the button was pressed is kept on this device: what comes in after it is the first save.
  const press = () => notePressed();
  const download = () => {
    press();
    setDownloaded(true);
  };
  // For a line inside the fold that installs. A press is heard just after the browser has acted on the tap, not
  // before: what is drawn changes as soon as one is heard (the late card is drawn anew without its line; the fold of
  // a phone that has it gets more lines), so the browser would find the line gone, or another link in its place,
  // when it came to follow the link or begin the download. (Where the link leads away and the page is gone first,
  // the press that brought the card here is still the one kept on the device.)
  const after = (act: () => void) => () => void window.setTimeout(act);
  if (ready) {
    // Its own key, as the late card's line below: it is not made over into another link of the fold.
    const reinstall = { key: "reinstall", class: "link small install-again", "data-testid": "install-reinstall", children: t("install.ready_again") };
    return (
      <>
        <p class="small install-ready" data-testid="install-ready">{ready}</p>
        <Help title={t("install.ready_help")} open={downloaded} close={close}>
          {link ? (
            <a {...reinstall} href={link} data-way="icloud" onClick={after(press)} />
          ) : (
            <a {...reinstall} href={SHORTCUT_PATH} download={SHORTCUT_FILE} data-way="download" onClick={after(download)} />
          )}
          {/* The file was downloaded and the owner is still here: where it is and what an empty Shortcuts list means, as under the button elsewhere. */}
          {downloaded && (
            <>
              <p class="small" data-testid="install-reinstall-file">{t("install.help_tap_only")}</p>
              <HelpPart id="empty" title={t("install.help_empty_title")}>{t("install.help_empty")}</HelpPart>
            </>
          )}
          {/* The fold's last line, before a press and after it: the way to tell us, for a trouble that installing again does not mend. Its own words: this phone has it, so it does not ask "still can't install it?". Its own key, as the line above. */}
          <a key="more" class="link small install-help-more" href="/feedback" data-testid="install-ready-more">{t("install.ready_more")}</a>
        </Help>
      </>
    );
  }
  const main = link ? (
    <a class="btn install-button" href={link} data-testid="install-main" data-way="icloud" onClick={press}>{label}</a>
  ) : (
    <Download cls="btn install-button" id="install-main" label={label} onPress={download} />
  );
  if (late) {
    // Its own key: when the card is drawn anew this line goes, and is not made over into another link of the fold.
    const again = { key: "again", class: "link small install-again", "data-testid": "install-again", children: t("install.again") };
    return (
      <>
        <p class="install-pitch" role="status" data-testid="install-late">{t("install.next")}</p>
        <CarryOn id="install-late-carry-on" />
        <Several id="install-late-several" />
        <HaveIt />
        <Help close={close}>
          {link ? (
            <a {...again} href={link} data-way="icloud" onClick={after(press)} />
          ) : (
            <a {...again} href={SHORTCUT_PATH} download={SHORTCUT_FILE} data-way="download" onClick={after(download)} />
          )}
        </Help>
      </>
    );
  }
  return (
    <>
      {waits ? (
        <p class="install-pitch" data-testid="install-next">{t("install.next")}</p>
      ) : (
        <p class="install-pitch">{t("install.pitch")}</p>
      )}
      <div class="row wrap">{main}</div>
      {!waits && <HaveIt />}
      {asks && <Asks />}
      <Help open={downloaded} close={close}>
        {/* The button did nothing. Where the button is Apple's link, the other way is the file, right under this part; where the button is the file itself, there is no other way to name. */}
        <HelpPart id="tap" title={t("install.help_tap_title", { button: label })}>
          {link ? t("install.help_tap", { button: label, download: t("install.ios_download") }) : t("install.help_tap_only")}
        </HelpPart>
        {link && (
          <div class="row wrap install-alt-row">
            <Download cls="btn quiet small" id="install-alt" label={t("install.ios_download")} onPress={download} />
          </div>
        )}
        <HelpPart id="empty" title={t("install.help_empty_title")}>{t("install.help_empty")}</HelpPart>
        {HELP_SHARE_MENU && (
          <HelpPart id="share" title={t("install.help_share_title", { name: SHORTCUT_NAME })}>{t("install.help_share", { name: SHORTCUT_NAME })}</HelpPart>
        )}
        <a class="link small install-help-more" href="/feedback" data-testid="install-help-more">{t("install.help_more")}</a>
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

/** Puts the card away on this device. To someone who has most likely installed it already (`late`) it is "got it", not "not now": nothing is being put off. */
const Close = ({ late = false }: { late?: boolean }) => (
  <button class="link small install-close" type="button" data-testid="install-close" onClick={closeCard}>{t(late ? "install.late_close" : "install.close")}</button>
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

/**
 * The card's heading: what it is for, in view; to someone who has just pressed the install button
 * and is still here (`waits`), what to do once it is installed; to someone who pressed it, came
 * back and saw a minute pass (`late`), what comes next.
 */
const Title = ({ late = false, waits = false }: { late?: boolean; waits?: boolean }) => (
  <h2 class="install-title">{t(late ? "install.late_title" : waits ? "install.wait_title" : "install.card_title")}</h2>
);

/**
 * The second step, for someone who pressed the install button and came back: one sentence and one
 * large button that saves a first item for them, so that they need not find the Share menu to see
 * it work. Under it, the way back to the first step. The button saves in one of two ways (`way`):
 * it runs the shortcut with the address, or it opens the system's Share sheet with it. Once it was
 * pressed and the page has been in front a few seconds with nothing seen to come in, the card
 * offers the other of the two, under one sentence. After a minute with nothing seen it gives way to
 * the card that says to share something from any app.
 */
function TryFirst({ onBack, way = firstSaveWay() }: { onBack: () => void; way?: FirstSaveWay }) {
  // Which of the two was pressed last: the Share sheet has a line saying what to pick in it.
  const [last, setLast] = useState<FirstSaveWay | null>(null);
  // Bumped when a press has done what it does at once (the sheet is closed, or the shortcut was asked for): the wait for the other way starts there.
  const [waits, setWaits] = useState(0);
  const [other, setOther] = useState(false);
  useEffect(() => {
    if (!waits || other) return;
    // Only time in front counts: the owner may be in Shortcuts, and is told nothing until back and looked for once more.
    let timer = 0;
    const set = () => {
      window.clearTimeout(timer);
      if (document.visibilityState === "visible") timer = window.setTimeout(() => setOther(true), TRY_OTHER_MS);
    };
    set();
    document.addEventListener("visibilitychange", set);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", set);
    };
  }, [waits, other]);
  const run = () => {
    noteTried();
    setLast("run");
    setWaits((n) => n + 1);
  };
  const share = () => {
    noteTried();
    setLast("share");
    const settled = () => setWaits((n) => n + 1);
    // The system's own sheet; closing it without choosing is not a failure. The wait starts when it is closed.
    const sheet = (navigator as Navigator & { share?: (d: { url: string }) => Promise<void> }).share?.({ url: TRIAL_URL });
    if (sheet) void sheet.then(settled, settled);
    else settled();
  };
  const button = (how: FirstSaveWay, main: boolean) => {
    const cls = main ? "btn install-button" : "btn quiet";
    const id = main ? "install-try" : "install-try-other";
    const label = t(main ? "install.try" : how === "share" ? "install.try_other_share_button" : "install.try_other_run_button");
    return how === "run" ? (
      <a class={cls} href={firstSaveUrl()} data-testid={id} data-way="run" onClick={run}>{label}</a>
    ) : (
      <button class={cls} type="button" data-testid={id} data-way="share" onClick={share}>{label}</button>
    );
  };
  return (
    <section class="card install-card stack tight" data-testid="install-card" data-platform="iphone" data-step="try">
      <Title />
      <p class="install-pitch">{t("install.try_pitch")}</p>
      <div class="row wrap">{button(way, true)}</div>
      {other && (
        <div class="stack tight" role="status" data-testid="install-try-other-part">
          <p class="small" data-testid="install-try-other-note">{t(way === "run" ? "install.try_other_share" : "install.try_other_run")}</p>
          <div class="row wrap">{button(otherWay(way), false)}</div>
        </div>
      )}
      {/* What to pick in the sheet; not under a second button that is there because it was not found in it. */}
      {last === "share" && !(way === "share" && other) && <p class="small" data-testid="install-try-hint">{t("install.try_share_hint")}</p>}
      <div class="row">
        <button class="link small quiet" type="button" data-testid="install-try-back" onClick={onBack}>{t("install.try_back")}</button>
      </div>
    </section>
  );
}

/** How the question about the trial item ended: it was deleted, or put away as "not interested". */
type Ended = "deleted" | "away";

/**
 * The item "save your first one" put into Today: said to be a trial, with one press to delete it
 * (no second question: it is not something the owner chose to save) and one to keep it. A device
 * that may not delete has "not interested" in its place. It stays until one of them is pressed,
 * whatever else was closed; if the item is no longer there, it goes.
 */
function Trial({ id, known, onEnd }: { id: string; known?: Item; onEnd: (how: Ended | null) => void }) {
  const [item, setItem] = useState<{ title?: string | null; site?: string | null; url?: string | null } | null>(known ?? null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const manage = canManage();
  const gone = (err: unknown) => err instanceof ApiError && err.status === 404;
  useEffect(() => {
    if (known) return;
    let alive = true;
    api.item(id).then(
      (it) => alive && setItem(it),
      (err) => {
        // Deleted somewhere else: nothing left to ask about. Any other failure says nothing; the next load asks again.
        if (alive && gone(err)) {
          endTrial();
          onEnd(null);
        }
      },
    );
    return () => void (alive = false);
  }, [id]);
  if (!item) return null;
  const end = (how: Ended | null) => {
    endTrial();
    onEnd(how);
  };
  const act = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      if (manage) await api.deleteItem(id);
      else await api.signal(id, "not_interested");
      refresh.set((n) => n + 1);
      end(manage ? "deleted" : "away");
    } catch (err) {
      if (gone(err)) {
        refresh.set((n) => n + 1);
        end(manage ? "deleted" : null);
      } else {
        setFailed(true);
        setBusy(false);
      }
    }
  };
  return (
    <section class="card install-card install-moment stack tight" role="status" data-testid="install-trial">
      <p class="install-saved">
        <span aria-hidden="true">✓ </span>
        {t(manage ? "install.trial_saved" : "install.trial_saved_read")}
      </p>
      <a class="install-item" href={`/item/${id}`} data-testid="install-trial-item">{nameOf(item)}</a>
      {failed && <p class="small" role="alert" data-testid="install-trial-failed">{t("install.trial_delete_failed")}</p>}
      <div class="row install-done">
        <button class="btn quiet" type="button" disabled={busy} data-testid="install-trial-remove" data-way={manage ? "delete" : "signal"} onClick={() => void act()}>
          {failed ? t("install.trial_retry") : manage ? t("install.trial_delete") : t("action.not_interested")}
        </button>
        <button class="btn" type="button" disabled={busy} data-testid="install-trial-keep" onClick={() => end(null)}>{t("install.trial_keep")}</button>
      </div>
    </section>
  );
}

/** Said once after the trial item was deleted or put away. */
function TrialEnded({ how, onOk }: { how: Ended; onOk: () => void }) {
  return (
    <section class="card install-card install-moment stack tight" role="status" data-testid="install-trial-ended" data-how={how}>
      <p class="install-pitch">{t(how === "deleted" ? "install.trial_deleted" : "install.trial_away")}</p>
      <div class="row install-done">
        <button class="btn quiet" type="button" data-testid="install-ok" onClick={onOk}>{t("install.ok")}</button>
      </div>
    </section>
  );
}

/**
 * The entry at the top of Today, on a phone: a card with a heading, one sentence and one button,
 * drawn in full whenever it cannot be told that this phone already has it. It goes once "not now"
 * was pressed on this device, once this device has seen the first item come in after the button
 * was pressed (it says so, once), and on Android when the page already runs as the installed app.
 * What the account has among its devices does not decide whether it shows, nor what it says: that
 * list is the whole account's, not this phone's. Nothing on a computer; and on an iPhone only on a
 * device that was told to have it (`iphoneEntryOn`): the page cannot know whether a phone has the
 * shortcut already, so the card is not put in front of everyone.
 */
export function InstallCard() {
  const closed = useStore(cardClosed);
  const where = platform();
  // Whether it had already been seen to work when this page was loaded: then there is nothing to show at all.
  const [saved] = useState(savedOnce);
  const out = where !== "iphone" || iphoneEntryOn();
  const shows = out && showsCard({ platform: where, dismissed: closed, saved, installed: where === "android" && runsInstalled() });
  const iphone = where === "iphone" && out;
  // The trial item still to be answered about: shown whatever was closed, and whether or not the card itself shows.
  const asked = useStore(trial);
  const [ended, setEnded] = useState<Ended | null>(null);
  const { found, late, came, clear } = useFirstSave(shows && iphone);
  const link = useIcloud(shows && iphone);
  // "Not installed yet?" was pressed: the first step again, until the install button is pressed anew.
  const [first, setFirst] = useState(false);
  useEffect(() => pressed.subscribe(() => setFirst(false)), []);
  // Drawn again at each press: what the card says depends on whether one is waited on.
  useStore(pressed);
  if (iphone && asked) {
    return <Trial key={asked} id={asked} known={found?.kind === "saved" && found.item.id === asked ? found.item : undefined} onEnd={(how) => { clear(); setEnded(how); }} />;
  }
  if (iphone && ended) return <TrialEnded how={ended} onOk={() => setEnded(null)} />;
  if (!shows) return null;
  if (found) return <Done found={found} onOk={clear} />;
  // Said once: after that, this device has nothing more to show here.
  if (savedOnce()) return null;
  // Which button it is waits for the site's answer (not for the account's devices), so that it does not show and then change.
  if (link === undefined) return null;
  // Pressed the install button and came back: the second step.
  if (iphone && came && !late && !first && waitingSince()) return <TryFirst onBack={() => setFirst(true)} />;
  const isLate = iphone && late && !first;
  // Pressed the install button and still here: the sentence is what to do next, and the heading says when.
  const waits = iphone && !!pressedAt() && !first;
  return (
    <section class="card install-card stack tight" data-testid="install-card" data-platform={where} data-step="install">
      <Title late={isLate} waits={waits} />
      {where === "iphone" ? <IPhone link={link} waits={waits} late={isLate} close={<Close late={isLate} />} /> : <Android close={<Close />} />}
    </section>
  );
}

/**
 * The same entry as a standing part of Account: always there, whatever was closed. On an iPhone it
 * is a button, with small lines under it for someone who has it already and about what the phone
 * asks the first time, unless this phone itself has seen an item come in through the Share menu:
 * then it says so and has no button; installing again is a line in its fold. It is there on an iPhone that was told nothing,
 * unlike the card; only a device told off by the address is without it (`iphoneSectionOn`).
 */
export function InstallSection({ heading = "h2" }: { heading?: "h2" | "h3" }) {
  const where = platform();
  const H = heading;
  const out = where !== "iphone" || iphoneSectionOn();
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
        link !== undefined && <IPhone link={link} ready={here ? readyText(devices) : undefined} asks />
      ) : where === "android" ? (
        <Android />
      ) : (
        <p class="small" data-testid="install-desktop">{t("install.desktop", { host: location.host })}</p>
      )}
    </section>
  );
}

/** On the approval page: how long in front after "Allow", with nothing seen to come in, before it says what to do. */
const ALLOWED_LATE_MS = 20000;

/**
 * On the approval page, once "Allow" was pressed for the shortcut's own save (at `since`): the
 * shortcut is run back and saves what was shared, and the owner, coming back to the browser, finds
 * this page in front. What the page had (`title`, and `children`: that it is allowed, and the way
 * back to Shortcuts) stays until the item is seen to have come in; then "saved" is the page's
 * heading, with the item and one large button to Today. It also counts as this phone having seen
 * it work. When nothing has come in after a while in front, the page says so as its heading and
 * offers one large button that runs the shortcut once more, by `back`: the address the page ran it
 * back with, which carries the approval's code. A phone that still holds the save finishes it; a
 * phone with nothing left to finish does nothing, where a run without the code would save
 * whatever is on the screen. Under it, what the button does and where to look, with the way to
 * Today. The page goes on looking, and says "saved" if the item comes after all.
 *
 * These five and nothing else (user experience, 2026-12-06). The two small lines of the late card
 * are not on this page: running the shortcut from the Shortcuts app is the button's own errand
 * done another way, and with nothing left on the phone it saves the screen; deleting several
 * copies and installing once more is another errand than finishing this one save.
 */
export function SavedAfterAllow({ since, title, back, children }: { since: string; title: ComponentChildren; back: string; children: ComponentChildren }) {
  const { found, late } = useFirstSave(true, () => since, true, ALLOWED_LATE_MS);
  if (!found && late) {
    return (
      // The page's own title asks to allow a device, and that is done: this is the heading now.
      <div class="stack" role="status" data-testid="approve-late">
        <h1>{t("install.allowed_late_title")}</h1>
        <a class="btn install-button" href={back} data-testid="approve-late-finish">{t("install.finish")}</a>
        <p class="quiet small" data-testid="approve-late-note">{t("install.finish_note")}</p>
        <p class="sentence" data-testid="approve-late-then">{t("install.allowed_late_then")}</p>
        <a class="link" href="/" data-testid="approve-late-see">{t("install.see")}</a>
      </div>
    );
  }
  if (!found) return <>{title}{children}</>;
  // The picture was left out for want of room: that is not "saved", and the entry's name would only say that nothing
  // could be read. What happened and what to do as the heading and one sentence, and the way to Today. The empty entry
  // the core leaves in Today is not spoken of (user experience, 2026-12-05).
  if (found.kind === "saved" && pictureLeftOut(found.item)) {
    return (
      <div class="stack" role="status" data-testid="approve-no-room">
        <h1>{t("install.no_room_title")}</h1>
        <p class="sentence">{t("install.no_room")}</p>
        <a class="btn install-button" href="/" data-testid="approve-no-room-see">{t("install.no_room_see")}</a>
      </div>
    );
  }
  return (
    <div class="stack" role="status" data-testid="approve-saved" data-kind={found.kind}>
      <h1 class="install-saved">
        <span aria-hidden="true">✓ </span>
        {t(found.kind === "saved" ? "install.saved" : "install.saved_known")}
      </h1>
      {found.kind === "saved" && <p class="install-item" data-testid="approve-saved-item">{nameOf(found.item)}</p>}
      {/* The shortcut was handed no link and saved the screen instead: said by the kind of the item that came in. */}
      {found.kind === "saved" && savedScreen(found.item) && <p class="quiet small" data-testid="approve-saved-screen">{t("install.saved_screen")}</p>}
      {/* Said here once, on the page, and no longer by the shortcut: from now on saving stays in the app it was done in (web#146). */}
      <p class="sentence" data-testid="approve-saved-stay">{t("install.saved_stay")}</p>
      <a class="btn install-button" href="/" data-testid="approve-see">{t("install.see")}</a>
    </div>
  );
}
