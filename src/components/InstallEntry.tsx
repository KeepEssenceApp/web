import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { ApiError, api } from "../api";
import { dateTime, t } from "../i18n";
import {
  FIRST_SAVE_WAY,
  HELP_SHARE_MENU,
  SHORTCUT_NAME,
  SHORTCUT_FILE,
  TRIAL_URL,
  UNREAD,
  canShare,
  lateFor,
  showsTry,
  endTrial,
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
  comesToInstall,
  dayOf,
  givenCode,
  hasPublished,
  noteSavedWithCode,
  onPublished,
  published,
  publishedAgain,
  publishedNow,
  codeDevices,
  codeShortcutUsed,
  type Published,
  type SavesBy,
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
  stillToSay,
  savedScreen,
  pictureLeftOut,
  showsCard,
  type Found,
} from "../install-entry";
import { OVER_MS } from "../enter";
import { useFront } from "../lib";
import { canManage, refresh, session } from "../session";
import { IPhonePaste } from "./InstallPaste";
import { useStore } from "../store";
import type { Device, Item } from "../types";

const platform = () => platformOf(navigator.userAgent, navigator.maxTouchPoints);

// ---------------------------------------------------------------- what came in since the button was pressed
/** While the page is in front, how often it looks for the first save, and for how long. */
const LOOK_EVERY_MS = 2500;
const LOOK_FOR_MS = 60000;
// Whether this phone has what is published: where that is the shortcut given a save code, having seen an older one
// work is not having it, and the first save by the new one is still looked for.
const hasIt = () => {
  const site = publishedNow();
  return site ? hasPublished(site.way) : savedOnce();
};
/** The moment of the press that is waited on (`since`), or null where none is: this phone has it and there is nothing left to say. */
const waitedOn = (since: () => string | null, again: boolean) => (again || !hasIt() || stillToSay() ? since() : null);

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
  // At the first drawing already what the look that begins with it finds (`begin(true)` below): someone who pressed
  // the install button and is back is drawn their card as it stands, not for a frame the one they pressed (web#471).
  const [came, setCame] = useState(() => on && !!waitedOn(since, again));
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
    const waits = () => waitedOn(sinceOf.current, again);
    const look = async () => {
      const at = waits();
      if (busy || done || !at) return;
      busy = true;
      try {
        const items = await api.today();
        let devices: Device[] | null = null;
        let what = foundSince(items, null, at, ownSaves());
        if (!what && canManage()) what = foundSince(items, (devices = (await api.devices()).devices), at, ownSaves());
        if (!alive || !what) return;
        // Where the published shortcut is given a save code: whether a shortcut of the account did this. One that
        // saves through the web page is no device, so an item that came in by an older one is not taken for the new.
        let withCode = false;
        if (givenCode((await published()).way) && canManage()) {
          withCode = codeShortcutUsed(devices ?? (await api.devices()).devices, codeDevices(session.get().user?.id ?? ""), at);
          if (!alive) return;
        }
        done = true;
        window.clearInterval(timer);
        // Put there by "save your first one" on this device: the card asks whether to keep it, until answered.
        if (what.kind === "saved" && isTrial(what.item, triedAt())) keepTrial(what.item.id);
        noteSaved(withCode);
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
 *
 * A part can begin to ask after its first drawing (what the site published came later than the part did): the first
 * reading is on its way from that drawing on as well, null and not false, until it has ended, read or not (web#460).
 */
function useDevices(asks: boolean) {
  const [devices, setDevices] = useState<Device[] | null | false>(asks ? null : false);
  const [ended, setEnded] = useState(false);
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
      if (alive) setEnded(true);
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
  return asks && !ended ? null : devices;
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

/**
 * One sentence: this phone has it, and when the account's shortcut last saved, where that is known. Not the time when
 * the published shortcut saves through the web page (`web`): it is no device of the account, so the newest time among
 * the account's shortcuts is that of an older one, not of the last save.
 */
const readyText = (devices: Device[] | null | false, web = false) => {
  const last = devices && !web ? lastUsed(devices) : null;
  return last ? t("install.ready_here_last", { when: when(last) }) : t("install.ready_here");
};

// ---------------------------------------------------------------- the pieces
/**
 * What a part that draws by it knows of what the site published (Apple's share link for the shortcut, or none: then
 * the file is downloaded instead; and how the shortcut saves). Both come at once, so nothing shows and then changes.
 *
 * `site`: undefined while the asking the part began with is on its way; then what the last asking came to, whichever
 * part asked (`onPublished`): the parts on a page all draw by the one reading. A visit that has read the file already
 * knows it at the first drawing: a part come to again is there at once.
 * `busy`: the site is being asked once more where nothing read is drawn (the button of `Unread` is greyed by it). Not
 * while a file that was read is asked for again: what is drawn by it stays as it is until the answer is in.
 * `again`: asks it once more (the button of `Unread`).
 * `late`: what `lateIf` said at the moment the answer to the first asking came, where it said anything: the part
 * decides by it whether what it would now put on the page is put there (web#429). It is over at the next coming back.
 *
 * The site is asked when the part comes onto the page and nothing is kept, and once more each time the page comes back
 * to the front, whether or not a file was read before (web#444; a page left open across a change of what is published
 * drew by the old file until then). Read, what is drawn follows the answer; the same answer again leaves every part as
 * it is, with whatever was opened or pressed in it. Not read: a reading that is kept stays (someone comes back to the
 * page in the middle of installing, at every step), and with none kept the part is `Unread` (web#428, web#429). That
 * is the one moment: nothing asks while the page stays in front.
 */
export function usePublished<L extends string = never>(on: boolean, lateIf?: () => L | false) {
  const [known, setKnown] = useState<Published | undefined>(() => (on ? publishedNow() ?? undefined : UNREAD));
  const [busy, setBusy] = useState(false);
  const [late, setLate] = useState<L | null>(null);
  // Whether the asking the part began with is still on its way: `lateIf` is asked about its answer, and no other.
  const first = useRef(false);
  const lateNow = useRef(lateIf);
  lateNow.current = lateIf;
  useEffect(() => {
    if (!on) return;
    const now = publishedNow();
    setKnown(now ?? undefined);
    first.current = !now;
    if (!now) void published();
    return onPublished((v) => {
      if (first.current) setLate(lateNow.current?.() || null);
      first.current = false;
      setBusy(false);
      setKnown(v);
    });
  }, [on]);
  const again = () => {
    if (!publishedNow()) setBusy(true);
    void publishedAgain();
  };
  useFront(on, () => {
    setLate(null);
    again();
  });
  return { site: known, busy, late, again, settle: () => setLate(null) };
}

/**
 * The folded part under the button. Whether it is open is decided by what the card is at that moment, not by what an
 * earlier card left on the page: closed until asked for; `open` opens it (the button was pressed and what comes next is
 * in here; or the owner came back from the second step saying the Shortcuts app does not have it). A card that is to
 * have it closed gives it a `key` of its own, so that it is a new fold and not the one the card before it had open
 * (web#168). Opened so, it is brought into view, but for `still`: the owner pressed a line of the card to get here,
 * and the card stays where it is under their finger (web#236). Its line asks "can't install it?", or what it is given
 * (`title`) where that is not the question.
 */
function Help({ open = false, still = false, close, title, children }: { open?: boolean; still?: boolean; close?: ComponentChildren; title?: string; children: ComponentChildren }) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!open || !box.current) return;
    box.current.open = true;
    if (!still) box.current.scrollIntoView?.({ block: "nearest" });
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
/**
 * In its place where the published shortcut saves through the web page: the phone's questions are not what happens
 * there. What does: each save opens the page, and the page may ask to sign in.
 */
const AsksWeb = () => <p class="small" data-testid="install-asks" data-saves="web">{t("install.first_asks_web")}</p>;
/**
 * The mark the sentences name the button by that runs a shortcut from its card in the Shortcuts app: U+25B6, and
 * U+FE0E after it, which asks for the plain sign and not the picture of it (an iPhone draws the picture, a blue
 * square, where it is left out; the button on the card is a plain one).
 */
const PLAY = "\u25B6\uFE0E";
/**
 * A sentence that has that mark in it, as it is drawn: the mark is a sign of its own, which a screen reader reads by
 * the button's name ("Play", which is what the button answers to on iOS 27.0), and which is told once more to stay a
 * plain sign. What is read on the page is the sentence, character for character (user experience, internal-qa#196
 * c7718267798).
 */
const marked = (text: string): ComponentChildren =>
  text.split(PLAY).flatMap((piece, i) => (i ? [<span class="play-mark" role="img" aria-label={t("install.play_mark")}>{PLAY}</span>, piece] : [piece]));
/**
 * Where a save may be waited on in vain: running the shortcut once from the Shortcuts app carries on with it. Not said
 * on the card where the published shortcut saves through the web page: that one keeps nothing to carry on with.
 */
const CarryOn = ({ id }: { id: string }) => <p class="small" data-testid={id}>{marked(t("install.carry_on"))}</p>;
/** In the same two places, after it: several copies in the Shortcuts app are deleted, and one is installed. */
const Several = ({ id }: { id: string }) => <p class="small" data-testid={id}>{t("install.several")}</p>;

/**
 * In the place of everything that installs, where what the site published could not be read (web#429): which shortcut
 * is out is not known, and one that takes a save code, installed by a plain download, is a shortcut that can only say
 * it is not connected. So nothing here puts a shortcut on the phone: one sentence, which names no cause (two of the
 * three ways of not being read are not the owner's network), and one button that asks the site again. While it is
 * asked the button is greyed and says the same; read, the part is drawn anew as what was published asks for; not
 * read, the two stay as they are, with nothing red and no notice. `small`: inside a fold, as the fold's other lines.
 * The words are user experience's (web#429, 2026-12-17).
 */
function Unread({ busy, again, small = false }: { busy: boolean; again: () => void; small?: boolean }) {
  return (
    <div class="stack tight" data-testid="install-unread">
      <p class={small ? "small" : "install-pitch"} data-testid="install-unread-say">{t("install.unread")}</p>
      <div class="row wrap">
        <button class={small ? "btn quiet small" : "btn install-button"} type="button" disabled={busy} data-testid="install-unread-retry" onClick={again}>{t("install.unread_retry")}</button>
      </div>
    </div>
  );
}

/** The published file, as a link that downloads it under its name. */
function Download({ cls, id, label, onPress }: { cls: string; id: string; label: string; onPress?: () => void }) {
  return <a class={cls} href={SHORTCUT_PATH} download={SHORTCUT_FILE} data-testid={id} data-way="download" onClick={onPress}>{label}</a>;
}

/**
 * The iPhone's part. Not installed: one sentence and one large button. Seen to work on this phone
 * (`ready`, in Account): the sentence that says so and no button (web#142): someone who has it is
 * not shown a button that downloads one more copy. The fold there asks "having trouble?" and holds
 * one line, for someone who needs to install it again: first delete every one whose name begins
 * with the shortcut's (a second download gets a number to its name); only a press of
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
 * Two of these lines say what only a shortcut that saves by itself does: where the published one
 * saves through the web page (`way` "web"), the phone's questions the first time have another
 * sentence in their place, and running it from the Shortcuts app to carry on with a save is not said.
 *
 * Once the button was pressed (`waits`), the sentence is what to do next: share something, and this
 * page will say when it is in. `late` (came back, a minute in front, nothing seen): most often it is
 * installed and nothing was shared yet, so the card is that next step alone, with no large button:
 * under it, what to do when something was shared and did not come in, and when the Shortcuts app
 * has several copies; then that someone who has it need not install it. Installing again is inside
 * the fold, said to be for someone whose Shortcuts app does not have it, and the fold is closed until asked for.
 *
 * `back`: the owner is at the first step again from the second, by "not installed yet?": what to do when it cannot be
 * installed is what they asked for, so the fold is open from the first drawing, and it is not brought into view (the
 * card stays where it is under their finger) until a download on this card opens it the usual way.
 */
function IPhone({ link, way, ready, waits, late, back, close, asks }: { link: string | null; way: SavesBy; ready?: string; waits?: boolean; late?: boolean; back?: boolean; close?: ComponentChildren; asks?: boolean }) {
  const label = t("install.button");
  const [downloaded, setDownloaded] = useState(false);
  // Given a save code when it is added: its own part, above. (After the hooks: `way` arrives with the site's answer.)
  if (givenCode(way)) return <IPhonePaste link={link} connect={way === "connect"} ready={ready} waits={waits} late={late} back={back} close={close} asks={asks} />;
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
    const reinstall = { key: "reinstall", class: "link small install-again", "data-testid": "install-reinstall", children: t("install.ready_again", { name: SHORTCUT_NAME }) };
    return (
      <>
        <p class="small install-ready" data-testid="install-ready">{ready}</p>
        <Help title={t("install.ready_help")} open={downloaded} close={close}>
          {link ? (
            <a {...reinstall} href={link} data-way="icloud" onClick={after(press)} />
          ) : (
            <a {...reinstall} href={SHORTCUT_PATH} download={SHORTCUT_FILE} data-way="download" onClick={after(download)} />
          )}
          {/* The file was downloaded and the owner is still here: where it is, and what to do when Shortcuts opened and did not ask to add anything, as under the button elsewhere. */}
          {downloaded && (
            <>
              <p class="small" data-testid="install-reinstall-file">{t("install.help_tap_only")}</p>
              <HelpPart id="empty" title={t("install.help_empty_title")}>{t("install.help_empty", { name: SHORTCUT_NAME })}</HelpPart>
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
    // The fold has a key of its own: the card before this one may have had its fold open (the button was pressed and
    // the owner stayed on the page), and this one's is a new fold, closed until asked for (web#168).
    // The line has its own key too: when the card is drawn anew this line goes, and is not made over into another link of the fold.
    const again = { key: "again", class: "link small install-again", "data-testid": "install-again", children: t("install.again") };
    return (
      <>
        <p class="install-pitch" role="status" data-testid="install-late">{t("install.next")}</p>
        {way !== "web" && <CarryOn id="install-late-carry-on" />}
        <Several id="install-late-several" />
        <HaveIt />
        <Help key="late" close={close}>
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
      {asks && (way === "web" ? <AsksWeb /> : <Asks />)}
      <Help open={downloaded || back} still={back && !downloaded} close={close}>
        {/* The button did nothing. Where the button is Apple's link, the other way is the file, right under this part; where the button is the file itself, there is no other way to name. */}
        <HelpPart id="tap" title={t("install.help_tap_title", { button: label })}>
          {link ? t("install.help_tap", { button: label, download: t("install.ios_download") }) : t("install.help_tap_only")}
        </HelpPart>
        {link && (
          <div class="row wrap install-alt-row">
            <Download cls="btn quiet small" id="install-alt" label={t("install.ios_download")} onPress={download} />
          </div>
        )}
        <HelpPart id="empty" title={t("install.help_empty_title")}>{t("install.help_empty", { name: SHORTCUT_NAME })}</HelpPart>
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
 * back and saw a minute pass (`late`), what comes next. `connect`: where the shortcut takes its save
 * code by its own first run, what comes next is that run, before any save, and the late heading says
 * so, as the sentence under it does.
 */
const Title = ({ late = false, waits = false, connect = false }: { late?: boolean; waits?: boolean; connect?: boolean }) => (
  <h2 class="install-title">{t(late ? (connect ? "install.connect_late_title" : "install.late_title") : waits ? "install.wait_title" : "install.card_title")}</h2>
);

/**
 * The second step, for someone who pressed the install button and came back: one sentence and one
 * large button that saves a first item for them, so that they need not find the Share menu to see
 * it work: the button opens the system's Share sheet with the address already in it, and the owner
 * picks the shortcut there, under whatever name it has on this phone (no address runs it by a name).
 * Under it, the way back to the first step. After a minute with nothing seen it gives way to the
 * card that says to share something from any app. Not drawn where the published shortcut saves
 * through the web page (`way` "web"): the card there stays at its first step. Nor where it takes
 * its save code by its own first run (`way` "connect"): until that run the shortcut saves nothing,
 * the page cannot see whether it was made, and a save begun from here would only be told that it is
 * not connected; the card there stays at what to tap next, with the way to connect. Nor where
 * what the site published could not be read (web#418): the shortcut that is out may be either of
 * those, so the card there says to share from any app. Nor in a
 * browser that cannot open the Share sheet (`canShare`): the card there says to share from any app.
 */
function TryFirst({ card, onBack }: { card: CardBox; onBack: () => void }) {
  const [shared, setShared] = useState(false);
  const share = () => {
    noteTried();
    setShared(true);
    // The system's own sheet. Closing it without choosing is not a failure, and nothing is said of it. Where the
    // sheet could not be opened at all, the line about its menu goes again: there is no menu to look in.
    void (navigator as Navigator & { share?: (d: { url: string }) => Promise<void> }).share?.({ url: TRIAL_URL })?.catch((err: unknown) => {
      if ((err as { name?: string } | null)?.name !== "AbortError") setShared(false);
    });
  };
  return (
    <section {...card} data-platform="iphone" data-step="try">
      <Title />
      <p class="install-pitch">{t("install.try_pitch")}</p>
      <div class="row wrap">
        <button class="btn install-button" type="button" data-testid="install-try" data-way={FIRST_SAVE_WAY} onClick={share}>{t("install.try")}</button>
      </div>
      {shared && <p class="small" data-testid="install-try-hint">{t("install.try_share_hint", { name: SHORTCUT_NAME })}</p>}
      <div class="row">
        <button class="link small quiet" type="button" data-testid="install-try-back" onClick={onBack}>{t("install.try_back")}</button>
      </div>
    </section>
  );
}

/**
 * For a press that makes the card taller under the finger: a browser that keeps what is below in place while something
 * above it grows (scroll anchoring) would move the card up by as much. It is told not to, for the two frames in which
 * the card is drawn anew; the page is then as it was set before.
 */
function keepInPlace() {
  const root = document.documentElement;
  const was = root.style.overflowAnchor;
  root.style.overflowAnchor = "none";
  requestAnimationFrame(() => requestAnimationFrame(() => void (root.style.overflowAnchor = was)));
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

/** What every drawing of the card on Today has on its outer box: the card's classes, and the mark of one that comes in late. */
type CardBox = { class: string; style: string | undefined; "data-testid": string };

/**
 * The entry at the top of Today, on a phone: a card with a heading, one sentence and one button,
 * drawn in full whenever it cannot be told that this phone already has it. It goes once "not now"
 * was pressed on this device, once this device has seen the first item come in after the button
 * was pressed (it says so, once), and on Android when the page already runs as the installed app.
 * What the account has among its devices does not decide whether it shows, nor what it says: that
 * list is the whole account's, not this phone's. Nothing on a computer; and on an iPhone only on a
 * device that was told to have it (`iphoneEntryOn`): the page cannot know whether a phone has the
 * shortcut already, so the card is not put in front of everyone. Where the page the shortcut opens
 * saw the first item in, the card is gone as well, but for someone it is still waiting with after a
 * press: it said it would tell them, and does, once (`stillToSay`).
 */
export function InstallCard({ listed = false }: { listed?: boolean }) {
  const closed = useStore(cardClosed);
  const where = platform();
  // Whether it had already been seen to work when this page was loaded: then there is nothing to show at all.
  const [saved] = useState(() => savedOnce() && !stillToSay());
  const out = where !== "iphone" || iphoneEntryOn();
  const shows = out && showsCard({ platform: where, dismissed: closed, saved, installed: where === "android" && runsInstalled() });
  const iphone = where === "iphone" && out;
  // The trial item still to be answered about: shown whatever was closed, and whether or not the card itself shows.
  const asked = useStore(trial);
  const [ended, setEnded] = useState<Ended | null>(null);
  const { found, late, came, clear } = useFirstSave(shows && iphone);
  // Whether Today's list is on the page (`listed`), as it is when the site's answer comes: an answer that comes after
  // the list is `lateFor` what it would put on the page.
  const onPage = useRef(listed);
  onPage.current = listed;
  const { site, late: answer, settle } = usePublished(shows && iphone, () => onPage.current && lateFor(!!waitingSince()));
  // The card that came in late is marked as coming in for as long as that takes, and no card after it is.
  useEffect(() => {
    if (answer !== "fades") return;
    const over = window.setTimeout(settle, OVER_MS);
    return () => window.clearTimeout(over);
  }, [answer]);
  // Whether there is a second step for what the site published. Not where the shortcut saves through the web page: the
  // card there stays at its first. Not where it takes its save code by its own first run: connecting comes first. And
  // not where what the site published could not be read: which of them is out is not known then (web#418).
  const second = !!site && showsTry(site);
  // Where it takes its save code by its own first run, the late heading says that the run comes first.
  const connect = site?.way === "connect";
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
  if (savedOnce() && !stillToSay()) return null;
  // Which card it is waits for the site's answer (not for the account's devices), so that it does not show and then
  // change. Until it is read nothing is drawn and no room is kept (web#429): the card asks someone to install, it is
  // not something they came for. And the card that asks is not put in once the list is on the page (`lateFor`).
  if (iphone && (!site || answer === "holds")) return null;
  const isLate = iphone && late && !first;
  // Pressed the install button and still here: the sentence is what to do next, and the heading says when.
  const waits = iphone && !!pressedAt() && !first;
  // A card that comes after the list, to someone who pressed the install button, comes in as the rows of a list do.
  const card = { class: `card install-card stack tight${answer === "fades" ? " enters" : ""}`, style: answer === "fades" ? "--i: 0" : undefined, "data-testid": "install-card" };
  if (iphone && site!.unread) {
    // What the site published could not be read (web#429). Never pressed: Today says nothing; whoever wants to
    // install goes to Account, which has the sentence and "try again". Pressed, and back: the card is drawn, with its
    // heading, what to do next and the way to put it away, and nothing that installs: no button, no fold, no line
    // that installs again, no second step. After a minute in front the same three under the late heading.
    if (!pressedAt()) return null;
    return (
      <section {...card} data-platform="iphone" data-step="install" data-published="unread">
        <Title late={isLate} waits />
        {isLate ? (
          <p class="install-pitch" role="status" data-testid="install-late">{t("install.next")}</p>
        ) : (
          <p class="install-pitch" data-testid="install-next">{t("install.next")}</p>
        )}
        <div class="row install-foot"><Close late={isLate} /></div>
      </section>
    );
  }
  // Pressed the install button and came back: the second step, where this browser can open the Share sheet its button
  // needs. Back from it by "not installed yet?", the card is where it was (web#236).
  if (iphone && came && !late && !first && second && canShare() && waitingSince()) return <TryFirst card={card} onBack={() => { keepInPlace(); setFirst(true); }} />;
  return (
    <section {...card} data-platform={where} data-step="install">
      <Title late={isLate} waits={waits} connect={connect} />
      {where === "iphone" ? <IPhone link={site!.icloud} way={site!.way} waits={waits} late={isLate} back={iphone && first} close={<Close late={isLate} />} /> : <Android close={<Close />} />}
    </section>
  );
}

/**
 * The same entry as a standing part of Account: always there, whatever was closed. On an iPhone it
 * is a button, with small lines under it for someone who has it already and about what the phone
 * asks the first time, unless this phone itself has seen an item come in through the Share menu
 * (on Today, or on the page the shortcut opens, web#170):
 * then it says so and has no button; installing again is a line in its fold. It is there on an iPhone that was told nothing,
 * unlike the card; only a device told off by the address is without it (`iphoneSectionOn`).
 *
 * Come to by its own address (`INSTALL_PART`; the note under an old shortcut's share leads here, web#438), the part is
 * brought to the top of the screen, with the room the style sheet keeps above it, and its heading is given the focus,
 * so that a screen reader says where this is. That is done once, and only when what the part holds is decided (the
 * site's answer is in, and the list of devices where the part looks at one): it does not land somewhere and then move
 * as the part grows. The place is set at once, before the browser draws: nothing is moved across the screen, with
 * less motion asked for or not (user experience, 2026-12-17). By any other address nothing of this happens.
 */
export function InstallSection({ heading = "h2" }: { heading?: "h2" | "h3" }) {
  const where = platform();
  const H = heading;
  const out = where !== "iphone" || iphoneSectionOn();
  const { site, busy, again } = usePublished(where === "iphone" && out);
  const part = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  // Whether this phone has seen it work. Where the published shortcut is given a save code, only that one counts: a
  // phone that saved with an older one is shown the two steps, not "installed" (internal-qa#196).
  const here = where === "iphone" && out && (site ? hasPublished(site.way) : savedOnce());
  // The time of the last save is the account's shortcut's; it is only said on a phone that has seen it work.
  const web = site?.way === "web";
  // Where the published shortcut is given a save code and this phone is not known to have it: once this browser was
  // handed a save code, this part looks itself whether the device that code belongs to was used, each time the page
  // comes to the front, however long ago the code was handed out (web#297). Today's card looks too, but it is not on
  // every iPhone and looks for half an hour at most, and without this the part would show the two steps for good to
  // someone who has it (internal-qa#196). Where this browser keeps no such device, the press of the button that adds
  // the shortcut is gone by, as before. Drawn anew at a press.
  useStore(pressed);
  const user = useStore(session).user?.id ?? "";
  const looks = where === "iphone" && out && !!site && givenCode(site.way) && !here;
  const mine = looks ? codeDevices(user) : [];
  const press = looks ? pressedAt() : null;
  const asks = mine.length > 0 || !!press;
  // Not asked for while it is not known how the published shortcut saves, nor when it saves through the web page: the time is not said then.
  const devices = useDevices((here || asks) && canManage() && !!site && !web);
  const [, drawAgain] = useState(0);
  const has = asks && !!devices && codeShortcutUsed(devices, mine, press);
  useEffect(() => {
    if (!has) return;
    noteSavedWithCode();
    drawAgain((n) => n + 1);
  }, [has]);
  // Come to by its own address: put in its place once, when what it holds is decided. `devices` is null only while the list is asked for.
  const settled = where !== "iphone" || (!!site && devices !== null);
  const came = useRef(false);
  useLayoutEffect(() => {
    if (came.current || !settled || !comesToInstall(location.hash)) return;
    came.current = true;
    part.current?.scrollIntoView({ block: "start" });
    title.current?.focus({ preventScroll: true });
  }, [settled]);
  if (!out) return null;
  return (
    // It has no `id` of the address's name: the browser would then bring it into view by itself, at a moment of its own.
    <section class="stack tight install-section" ref={part} data-part="install" data-testid="install-section" data-platform={where}>
      {/* Never in the order of the Tab key: it takes the focus only when the part is come to by its own address. */}
      <H class="label" ref={title} tabIndex={-1}>{t("install.title")}</H>
      {where === "iphone" ? (
        !site ? (
          // While the site is being asked: the heading alone, and the room of one button under it, kept empty, so that
          // what is under this part does not jump by a button when the answer comes. No sentence and no greyed button.
          <div class="install-room" data-testid="install-reading" aria-hidden="true" />
        ) : site.unread ? (
          // Not read (web#429): nothing here installs. A phone that has it is told so as ever, and its fold has the
          // sentence and "try again" where the line that installs again was; any other has the two in the button's place.
          here ? (
            <>
              <p class="small install-ready" data-testid="install-ready">{readyText(devices)}</p>
              <Help title={t("install.ready_help")}>
                <Unread small busy={busy} again={again} />
                <a class="link small install-help-more" href="/feedback" data-testid="install-ready-more">{t("install.ready_more")}</a>
              </Help>
            </>
          ) : (
            <Unread busy={busy} again={again} />
          )
        ) : (
          <IPhone link={site.icloud} way={site.way} ready={here ? readyText(devices, web) : undefined} asks />
        )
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
 * On the approval page, once "Allow" was pressed for the shortcut's own save (at `since`): its
 * owner runs the shortcut once more in the Shortcuts app, it saves what was shared, and the owner,
 * coming back to the browser, finds this page in front. What the page had (`title`; `children`:
 * that it is allowed and what to tap; and `way`: the button that opens the Shortcuts app) stays until the item is seen to have come in; then "saved" is the page's
 * heading, with the item and one large button to Today. It also counts as this phone having seen
 * it work. When nothing has come in after a while in front, the page says that it is allowed and
 * that sharing once more does it; under that, small, that running the shortcut from the Shortcuts
 * app carries on with the save, and what to do when that app has several copies; then the same button
 * to the Shortcuts app (`way`: the sentence above it is read first now, so a slow reader meets this card
 * with the tap still to do; web#417 c7792358247), and the way to Today. It goes on looking, and says
 * "saved" if the item comes after all.
 */
export function SavedAfterAllow({ since, title, way, children }: { since: string; title: ComponentChildren; way: ComponentChildren; children: ComponentChildren }) {
  const { found, late } = useFirstSave(true, () => since, true, ALLOWED_LATE_MS);
  if (!found && late) {
    return (
      // Without the page's title: it asks to allow a device, and that is done.
      <div class="stack" role="status" data-testid="approve-late">
        <p class="sentence">{t("install.allowed_late")}</p>
        <CarryOn id="approve-late-carry-on" />
        <Several id="approve-late-several" />
        {way}
        <a class="btn install-button" href="/" data-testid="approve-late-see">{t("install.see")}</a>
      </div>
    );
  }
  if (!found) return <>{title}{children}{way}</>;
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

// For the part that installs with a save code (`InstallPaste.tsx`), which says the same small lines and has the same fold.
export { Asks, CarryOn, Download, HaveIt, Help, HelpPart, Several, marked };
