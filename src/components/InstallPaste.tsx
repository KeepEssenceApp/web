// The iPhone's part of the install entry where the published shortcut is given a save code: when it is added
// (`"way": "paste"` in /ios/latest.json), or by its own first run (`"way": "connect"`); internal-qa#196. The rest of the
// entry is `InstallEntry.tsx`.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { ApiError } from "../api";
import { t } from "../i18n";
import { HELP_SHARE_MENU, SHORTCUTS_APP, SHORTCUT_FILE, SHORTCUT_NAME, SHORTCUT_PATH, notePressed, otherIosBrowser, safariAddress } from "../install-entry";
import { errText } from "../lib";
import { copyNow, copyWhenHere, heldSaveCode, saveCode } from "../save-code";
import { canManage } from "../session";
import { Asks, CarryOn, Download, Help, HelpPart, Several, marked } from "./InstallEntry";

/**
 * In the place of "no need to install it again": where the shortcut is given a save code, the one someone has from
 * before is the old one, and adding this one beside it leaves two (no "Replace" is offered). So: delete the old, then add.
 */
const HaveIt = () => <p class="small" data-testid="install-have-it">{t("install.code_have_it")}</p>;

/**
 * What a failed asking for the code says. The core's own sentence where it gave one (too many, say). With none (no
 * answer, a 5xx), "try later" names nothing to press: the way on is the same button, at once, and the line (`none`)
 * says so, naming the button that was pressed.
 */
function failedText(err: unknown, none: "install.code_failed" | "install.connect_failed" | "install.connect_run_failed" = "install.code_failed"): string {
  const said = err instanceof ApiError && err.status > 0 && err.status < 500 ? errText(err) : "";
  return said && said !== t("common.failed") ? said : t(none);
}

/** Whether this browser is an iPhone's other than Safari. */
const elsewhere = () => otherIosBrowser(navigator.userAgent, navigator.maxTouchPoints);

/**
 * The save code on its way to the clipboard, which is the one place it goes: the code this page holds, written at
 * this press; else a new one, asked for now and written when it arrives (`asking` is told so first). True: it is on
 * the clipboard. False: the browser would not take it without a press of its own; the page then holds the code, and
 * one more press writes it. Fails as the asking fails.
 */
async function codeToClipboard(asking?: () => void): Promise<boolean> {
  const have = heldSaveCode();
  if (have) return await copyNow(have);
  asking?.();
  return copyWhenHere(saveCode(t("install.code_device")));
}

/**
 * In the place of the two steps, in an iPhone's browser other than Safari (cto, internal-qa#196 c7671444399; the words
 * are user experience's, web#289 c7671488453): one sentence and one button that opens this page, at this step, in
 * Safari. The address carries no code and nothing is copied before the jump: Safari holds no code of this page's, so a
 * code copied here would be a device made for nothing. Whether the jump works is not known to the page, so the way out
 * stands under it from the start: one sentence, the address drawn so it can be held and copied, and a button that
 * copies it.
 */
function ToSafari({ small = false }: { small?: boolean }) {
  const [copied, setCopied] = useState(false);
  const at = safariAddress(location);
  return (
    <div class="stack tight" data-testid="install-safari">
      <p class={small ? "small" : "install-pitch"} data-testid="install-safari-pitch">{t("install.safari_pitch")}</p>
      <div class="row wrap">
        <a class={small ? "btn quiet small" : "btn install-button"} href={at.open} data-testid="install-safari-open">{t("install.safari_open")}</a>
      </div>
      <p class="small" data-testid="install-safari-stuck">{t("install.safari_stuck")}</p>
      <p class="small install-address" data-testid="install-safari-address">{at.plain}</p>
      <div class="row">
        <button class="link small" type="button" data-testid="install-safari-copy" onClick={() => void copyNow(at.plain).then(setCopied)}>{t("install.safari_copy")}</button>
      </div>
      {copied && <p class="small" role="status" data-testid="install-safari-copied">{t("install.safari_copied")}</p>}
    </div>
  );
}

/** Where the steps stand: nothing pressed; the code asked for; the code here, and one more press needed to copy it; the code on the clipboard. */
type Phase = "idle" | "busy" | "held" | "copied";
interface StepsProps { link: string | null; small?: boolean; added?: boolean; begun?: boolean; onAdd: () => void }

/**
 * Installing where the published shortcut is given a save code when it is added (`way` "paste", internal-qa#196): two
 * steps on this page, in this browser. First one button, "copy the save code": the page makes a device of the account
 * that may only save and puts its credential on the clipboard (`save-code.ts`); it is never drawn. Only then the button
 * that adds the shortcut, with one sentence on where to paste. The code is asked for at the press and copied when it
 * arrives; a browser that will not take it that late is given it at one more press of the same button. A device that
 * does not manage the account cannot hand one out, and says so in place of the button.
 *
 * `small`: inside a fold (installing again), where the buttons are not the card's large ones.
 *
 * `added`: the button that adds it was pressed. Where that button downloads the file (the site names no share link),
 * the press leaves the owner on this page with a file somewhere: the page then says, above the line about pasting,
 * where the file is and what to tap, and where it is when there is no download arrow (the Files app). Not before the
 * press, and not where the button opens Apple's share link: that one goes to Shortcuts by itself.
 *
 * `begun`: these steps are drawn for the first time on a card whose button that adds was pressed a moment ago, in its
 * fold (at that press the late card gives way to the card with its steps in view). They are the steps of that press:
 * the code is on the clipboard and the file on its way, so they begin where pressed ones stand, and say where the file
 * is. Looked at only when they are first drawn.
 */
function PasteSteps({ link, small = false, added = false, begun = false, onAdd }: StepsProps) {
  const [phase, setPhase] = useState<Phase>(begun ? "copied" : "idle");
  const [failed, setFailed] = useState<string | null>(null);
  // Before the first step, and before a device that cannot hand out a code is told so: Safari may be signed in as another.
  if (elsewhere()) return <ToSafari small={small} />;
  if (!canManage()) return <p class="small" data-testid="install-code-no-manage">{t("install.code_no_manage")}</p>;
  const copy = async () => {
    if (phase === "busy") return;
    setFailed(null);
    try {
      setPhase((await codeToClipboard(() => setPhase("busy"))) ? "copied" : "held");
    } catch (err) {
      setFailed(failedText(err));
      setPhase("idle");
    }
  };
  const btn = small ? "btn quiet small" : "btn install-button";
  if (phase === "copied") {
    return (
      <div class="stack tight" data-testid="install-code" data-phase="copied">
        <p class="small" role="status" data-testid="install-code-copied">{t("install.code_copied")}</p>
        <div class="row wrap">
          {link ? (
            <a class={btn} href={link} data-testid="install-main" data-way="icloud" onClick={onAdd}>{t("install.code_add")}</a>
          ) : (
            <Download cls={btn} id="install-main" label={t("install.code_add")} onPress={onAdd} />
          )}
        </div>
        {added && !link && (
          <>
            <p class="small" role="status" data-testid="install-code-file">{t("install.help_tap_only")}</p>
            <p class="small" data-testid="install-code-files-app">{t("install.code_files_app", { name: SHORTCUT_NAME })}</p>
          </>
        )}
        <p class="small" data-testid="install-code-paste">{t("install.code_paste_hint")}</p>
        <div class="row">
          <button class="link small" type="button" data-testid="install-code-again" onClick={() => void copy()}>{t("install.code_again")}</button>
        </div>
      </div>
    );
  }
  return (
    <div class="stack tight" data-testid="install-code" data-phase={phase}>
      {failed && <p class="small" role="alert" data-testid="install-code-failed">{failed}</p>}
      {phase === "held" && <p class="small" role="status" data-testid="install-code-held">{t("install.code_retap")}</p>}
      <div class="row wrap">
        <button class={btn} type="button" disabled={phase === "busy"} data-testid="install-code-copy" onClick={() => void copy()}>
          {t(phase === "busy" ? "install.code_busy" : "install.code_copy")}
        </button>
      </div>
    </div>
  );
}

/**
 * The download of the published file, or Apple's share link, begun by the page and not by a press on a link: after the
 * press that asked for the save code, once the code is on the clipboard. Where a browser does not begin it so, the
 * button that is drawn then is a link that does it at a press.
 */
function begin(link: string | null) {
  if (link) {
    location.assign(link);
    return;
  }
  const a = document.createElement("a");
  a.href = SHORTCUT_PATH;
  a.download = SHORTCUT_FILE;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * The way to hand the shortcut its save code once more, where it takes the code by itself (`way` "connect"): one
 * sentence and one button, "Connect". A press puts the save code on the clipboard (the one this page holds, else a new
 * one) and opens the Shortcuts app; there the owner runs the shortcut from its card, as at the first connecting, and
 * the shortcut reads the clipboard, keeps the code and says that it is connected. The page does not run it by its
 * name: on many phones the card is named otherwise than the file was published (`SHORTCUTS_APP`), and Shortcuts
 * then finds nothing (internal-qa#196, the seventh window). What to tap once the app is open is said between the
 * sentence and the button, where it is read before the press takes the owner away from this page: the card is told
 * by how its name begins. Safari asks before it opens the Shortcuts app: after a press the line under the button
 * says to press again and choose "Open". The button is a link to the address that opens the app: with the code
 * held by this page the browser follows it at the press itself; with none, the press waits for the code first.
 *
 * `lead`: the sentence over the button, which says when to press it, by what the shortcut said or did not say: it
 * said nothing of being connected (`connect_stuck`, once the button that adds it was pressed), or a save was told that
 * it is not connected, or no longer (`connect_broken`: before any press, and on a phone that has it). No sentence
 * asks whether someone "added it already": the line beside it is for someone who installed an older one, and tells
 * them the opposite (user experience, internal-qa#196 c7691112777). Nothing is drawn on a device that cannot hand out
 * a code: the steps say so in their own place.
 */
function Reconnect({ lead, id = "install-connect" }: { lead: "install.connect_stuck" | "install.connect_broken"; id?: string }) {
  type State = "idle" | "busy" | "held" | "sent";
  const [state, setState] = useState<State>("idle");
  const [failed, setFailed] = useState<string | null>(null);
  if (!canManage()) return null;
  const run = (ev: Event) => {
    if (state === "busy") {
      ev.preventDefault();
      return;
    }
    setFailed(null);
    // With the code held by this page, the write begins at this press and the browser follows the link at once: the
    // code is on the clipboard before the owner has answered Safari. With none, the press waits for the code, and
    // the page opens the address itself once the code is there.
    let waited = false;
    const done = codeToClipboard(() => {
      waited = true;
      ev.preventDefault();
      setState("busy");
    });
    done.then(
      (ok) => {
        setState(ok || !waited ? "sent" : "held");
        if (ok && waited) location.assign(SHORTCUTS_APP);
      },
      (err) => {
        setFailed(failedText(err, "install.connect_run_failed"));
        setState("idle");
      },
    );
  };
  return (
    <div class="stack tight" data-testid={id} data-state={state}>
      <p class="small" data-testid={`${id}-lead`}>{t(lead)}</p>
      <p class="small" data-testid={`${id}-then`}>{marked(t("install.connect_run_then", { name: SHORTCUT_NAME }))}</p>
      <div class="row">
        <a class="btn quiet small" href={SHORTCUTS_APP} aria-disabled={state === "busy"} data-testid={`${id}-run`} onClick={run}>
          {t(state === "busy" ? "install.connect_busy" : "install.connect_run")}
        </a>
      </div>
      {failed && <p class="small" role="alert" data-testid={`${id}-failed`}>{failed}</p>}
      {state === "held" && <p class="small" role="status" data-testid={`${id}-held`}>{t("install.connect_run_retap")}</p>}
      {state === "sent" && <p class="small" role="status" data-testid={`${id}-sent`}>{t("install.connect_run_sent")}</p>}
    </div>
  );
}

/**
 * What the phone asks, where the shortcut takes its save code by itself: it asks at the run that connects it as well
 * as at the first save, and an answer of "Don't Allow" there leaves it unconnected. So it is said on the card on Today
 * too, where most people install, and not in Account alone as the other ways' line is.
 */
const ConnectAsks = () => <p class="small" data-testid="install-asks" data-way="connect">{t("install.connect_asks")}</p>;

/**
 * For someone who tapped the shortcut's card and is looking at its hundreds of steps: on iOS 27.0 a tap on the card
 * opens it, and what runs it is the button in the card's corner. Nothing there is to be changed; the way back, and
 * what to tap this time. Small, as the other lines for what did not go as told (user experience, internal-qa#196
 * c7718267798).
 */
const ConnectOpened = ({ id = "install-connect-opened" }: { id?: string }) => <p class="small" data-testid={id}>{marked(t("install.connect_opened"))}</p>;

/**
 * Installing where the published shortcut takes the save code by itself (`way` "connect", internal-qa#196): one button
 * on this page, "add the shortcut". Nobody pastes anything. The press asks for the save code and puts it on the
 * clipboard (as the first step of `PasteSteps` does; it is never drawn), and only when it is there does the download
 * begin, by the page: nobody goes on to the Shortcuts app without the code on the clipboard. A browser that will not
 * take the code that late is given it at one more press of the same button. From then on the button is the link that
 * downloads the file (pressed again, it downloads again). Under it, first what to do, in the order it is done: where
 * the file is and what to choose there, what to tap once the shortcut is added (it takes the code and says that it is
 * connected), and what the phone asks on the way. Only then what to do when something did not happen: the download did
 * not begin, there is no download arrow. The last of those, the shortcut did not say that it is connected, is the way
 * to hand it the code again (`Reconnect`), drawn once by the part these steps are in, right under them.
 *
 * `small`, `added`, `begun`: as for `PasteSteps`.
 */
function ConnectSteps({ link, small = false, added = false, begun = false, onAdd }: StepsProps) {
  const [phase, setPhase] = useState<Phase>(begun ? "copied" : "idle");
  const [failed, setFailed] = useState<string | null>(null);
  if (elsewhere()) return <ToSafari small={small} />;
  if (!canManage()) return <p class="small" data-testid="install-code-no-manage">{t("install.connect_no_manage")}</p>;
  const go = () => {
    setPhase("copied");
    begin(link);
    onAdd();
  };
  const add = async () => {
    if (phase === "busy") return;
    setFailed(null);
    try {
      if (await codeToClipboard(() => setPhase("busy"))) go();
      else setPhase("held");
    } catch (err) {
      setFailed(failedText(err, "install.connect_failed"));
      setPhase("idle");
    }
  };
  const btn = small ? "btn quiet small" : "btn install-button";
  if (phase === "copied") {
    return (
      <div class="stack tight" data-testid="install-code" data-way="connect" data-phase="copied">
        <div class="row wrap">
          {link ? (
            <a class={btn} href={link} data-testid="install-main" data-way="icloud" onClick={onAdd}>{t("install.code_add")}</a>
          ) : (
            <Download cls={btn} id="install-main" label={t("install.code_add")} onPress={onAdd} />
          )}
        </div>
        {added && !link && <p class="small" role="status" data-testid="install-code-file">{t("install.connect_file")}</p>}
        <p class="small" data-testid="install-connect-next">{marked(t("install.connect_next", { name: SHORTCUT_NAME }))}</p>
        {added && <ConnectAsks />}
        <p class="small" data-testid="install-connect-again">{t("install.connect_again")}</p>
        {added && !link && <p class="small" data-testid="install-code-files-app">{t("install.code_files_app", { name: SHORTCUT_NAME })}</p>}
        <ConnectOpened />
      </div>
    );
  }
  return (
    <div class="stack tight" data-testid="install-code" data-way="connect" data-phase={phase}>
      {failed && <p class="small" role="alert" data-testid="install-code-failed">{failed}</p>}
      {phase === "held" && <p class="small" role="status" data-testid="install-code-held">{t("install.connect_retap")}</p>}
      <div class="row wrap">
        <button class={btn} type="button" disabled={phase === "busy"} data-testid="install-connect-add" onClick={() => void add()}>
          {t(phase === "busy" ? "install.connect_busy" : "install.code_add")}
        </button>
      </div>
    </div>
  );
}

/**
 * The iPhone's part where the shortcut is given a save code when it is added (`way` "paste"). As `IPhone` below in what
 * it says and when; what differs is that nothing on it adds the shortcut before the save code was copied on this page.
 *
 * `connect`: the shortcut takes the code by itself (`way` "connect"). The steps are `ConnectSteps`, the sentences say
 * what to tap after it was added and nothing of pasting; where the other says that running the shortcut carries on
 * with a save, this one has the way to hand it the code again; a phone that has it finds that way first in its fold
 * (the shortcut sends its owner to this page when the code no longer works); and the fold names the one thing that
 * stops it on a phone, iCloud Drive being off. That way is on the part in every state of it, once: the shortcut sends
 * its owner to Account in Settings, to connect, long after it was added, perhaps, and on a page loaded anew, so it is
 * there before any press too, under the button that adds, and the fold of a phone that has it is named by what brought
 * them ("can't save any more?"). What the phone asks is said by this part on the card as in Account (`ConnectAsks`),
 * whatever `asks` is: under the line for someone with an older one until the button that adds was pressed on this
 * page, then among the steps; not on the late card, nor on a phone that has it. A device that cannot hand out a code
 * is not told to press a button that is not there. The late card says once, not twice, to delete what there is too
 * much of.
 */
export function IPhonePaste({ link, connect = false, ready, waits, late, back, close, asks }: { link: string | null; connect?: boolean; ready?: string; waits?: boolean; late?: boolean; back?: boolean; close?: ComponentChildren; asks?: boolean }) {
  const Steps = connect ? ConnectSteps : PasteSteps;
  const next = connect ? marked(t("install.connect_waits")) : t("install.next");
  // Whether the button that adds it was pressed on this page: then the steps say where the file is. And whether it was
  // pressed in the fold of a phone that has it: then the fold stays open, with that line in it. A press made before that
  // was seen of this phone (the part in Account sees it for itself) does not open the fold, and the fold, opened later,
  // does not say where a file is that was pressed for before.
  const [added, setAdded] = useState(false);
  const [again, setAgain] = useState(false);
  const has = !!ready;
  // Heard just after the browser has acted on the tap, as for the lines of the fold in `IPhone`: the card is drawn anew at a press.
  // That it was pressed is set before the press is told: the late card gives way at once, and the steps that come into
  // view then are to find it set (`begun`).
  const add = () => void window.setTimeout(() => { setAdded(true); setAgain(has); notePressed(); });
  if (ready) {
    return (
      <>
        <p class="small install-ready" data-testid="install-ready">{ready}</p>
        <Help title={t(connect ? "install.connect_ready_help" : "install.ready_help")} open={again} close={close}>
          {connect && <Reconnect lead="install.connect_broken" id="install-reconnect" />}
          <p class="small" data-testid="install-reinstall">{t("install.ready_again", { name: SHORTCUT_NAME })}</p>
          <Steps link={link} small added={again} onAdd={add} />
          <a key="more" class="link small install-help-more" href="/feedback" data-testid="install-ready-more">{t("install.ready_more")}</a>
        </Help>
      </>
    );
  }
  if (late) {
    return (
      <>
        <p class="install-pitch" role="status" data-testid="install-late">{next}</p>
        {connect && <ConnectOpened id="install-late-opened" />}
        {connect ? <Reconnect lead="install.connect_stuck" id="install-late-connect" /> : <CarryOn id="install-late-carry-on" />}
        <Several id="install-late-several" />
        {/* Both say to delete the copies there are too many of: where the shortcut takes its code by itself, the one before is enough. */}
        {!connect && <HaveIt />}
        <Help key="late" close={close}>
          <p class="small" data-testid="install-again">{t("install.again")}</p>
          {/* Not `begun`, whatever was pressed before this card: a minute or more went by, and a press here is to put the code on the clipboard again. */}
          <Steps link={link} small added={added} onAdd={add} />
        </Help>
      </>
    );
  }
  // Another browser than Safari: the way to Safari alone, with none of the lines about the two steps.
  if (elsewhere()) return <ToSafari />;
  return (
    <>
      {waits ? (
        <p class="install-pitch" data-testid="install-next">{next}</p>
      ) : connect ? (
        // It says to press the button below: not where there is none.
        canManage() && <p class="install-pitch" data-testid="install-code-pitch">{t("install.connect_pitch")}</p>
      ) : (
        <p class="install-pitch" data-testid="install-code-pitch">{t("install.code_pitch")}</p>
      )}
      {/* Pressed in the late card's fold, which this card is drawn in the place of: these steps are that press's (`begun`). */}
      <Steps link={link} added={added} begun={added} onAdd={add} />
      {connect && <Reconnect lead={added || waits ? "install.connect_stuck" : "install.connect_broken"} />}
      {!waits && <HaveIt />}
      {/* Once the button that adds was pressed here, the steps say it, among what is done next. */}
      {connect ? !added && <ConnectAsks /> : asks && <Asks />}
      <Help open={back} still={back} close={close}>
        {connect && <HelpPart id="drive" title={t("install.connect_drive_title")}>{t("install.connect_drive")}</HelpPart>}
        <HelpPart id="empty" title={t("install.help_empty_title")}>{t("install.help_empty", { name: SHORTCUT_NAME })}</HelpPart>
        {HELP_SHARE_MENU && (
          <HelpPart id="share" title={t("install.help_share_title", { name: SHORTCUT_NAME })}>{t("install.help_share", { name: SHORTCUT_NAME })}</HelpPart>
        )}
        <a class="link small install-help-more" href="/feedback" data-testid="install-help-more">{t("install.help_more")}</a>
      </Help>
    </>
  );
}
