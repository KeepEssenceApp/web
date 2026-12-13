// The iPhone's part of the install entry where the published shortcut is given a save code when it is added
// (`"way": "paste"` in /ios/latest.json, internal-qa#196). The rest of the entry is `InstallEntry.tsx`.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { ApiError } from "../api";
import { t } from "../i18n";
import { HELP_SHARE_MENU, SHORTCUT_NAME, notePressed, otherIosBrowser, safariAddress } from "../install-entry";
import { errText } from "../lib";
import { copyNow, copyWhenHere, heldSaveCode, saveCode } from "../save-code";
import { canManage } from "../session";
import { Asks, CarryOn, Download, Help, HelpPart, Several } from "./InstallEntry";

/**
 * In the place of "no need to install it again": where the shortcut is given a save code, the one someone has from
 * before is the old one, and adding this one beside it leaves two (no "Replace" is offered). So: delete the old, then add.
 */
const HaveIt = () => <p class="small" data-testid="install-have-it">{t("install.code_have_it")}</p>;

/**
 * What a failed asking for the code says. The core's own sentence where it gave one (too many, say). With none (no
 * answer, a 5xx), "try later" names nothing to press: the way on is the same button, at once, and the line says so.
 */
function failedText(err: unknown): string {
  const said = err instanceof ApiError && err.status > 0 && err.status < 500 ? errText(err) : "";
  return said && said !== t("common.failed") ? said : t("install.code_failed");
}

/** Whether this browser is an iPhone's other than Safari. */
const elsewhere = () => otherIosBrowser(navigator.userAgent, navigator.maxTouchPoints);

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
 */
function PasteSteps({ link, small = false, added = false, onAdd }: { link: string | null; small?: boolean; added?: boolean; onAdd: () => void }) {
  type Phase = "idle" | "busy" | "held" | "copied";
  const [phase, setPhase] = useState<Phase>("idle");
  const [failed, setFailed] = useState<string | null>(null);
  // Before the first step, and before a device that cannot hand out a code is told so: Safari may be signed in as another.
  if (elsewhere()) return <ToSafari small={small} />;
  if (!canManage()) return <p class="small" data-testid="install-code-no-manage">{t("install.code_no_manage")}</p>;
  const copy = async () => {
    if (phase === "busy") return;
    setFailed(null);
    const have = heldSaveCode();
    if (have) {
      setPhase((await copyNow(have)) ? "copied" : "held");
      return;
    }
    setPhase("busy");
    try {
      setPhase((await copyWhenHere(saveCode(t("install.code_device")))) ? "copied" : "held");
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
 * The iPhone's part where the shortcut is given a save code when it is added (`way` "paste"). As `IPhone` below in what
 * it says and when; what differs is that nothing on it adds the shortcut before the save code was copied on this page.
 */
export function IPhonePaste({ link, ready, waits, late, back, close, asks }: { link: string | null; ready?: string; waits?: boolean; late?: boolean; back?: boolean; close?: ComponentChildren; asks?: boolean }) {
  // Whether the button that adds it was pressed on this page: then the steps say where the file is. And whether it was
  // pressed in the fold of a phone that has it: then the fold stays open, with that line in it. A press made before that
  // was seen of this phone (the part in Account sees it for itself) does not open the fold, and the fold, opened later,
  // does not say where a file is that was pressed for before.
  const [added, setAdded] = useState(false);
  const [again, setAgain] = useState(false);
  const has = !!ready;
  // Heard just after the browser has acted on the tap, as for the lines of the fold in `IPhone`: the card is drawn anew at a press.
  const add = () => void window.setTimeout(() => { notePressed(); setAdded(true); setAgain(has); });
  if (ready) {
    return (
      <>
        <p class="small install-ready" data-testid="install-ready">{ready}</p>
        <Help title={t("install.ready_help")} open={again} close={close}>
          <p class="small" data-testid="install-reinstall">{t("install.ready_again", { name: SHORTCUT_NAME })}</p>
          <PasteSteps link={link} small added={again} onAdd={add} />
          <a key="more" class="link small install-help-more" href="/feedback" data-testid="install-ready-more">{t("install.ready_more")}</a>
        </Help>
      </>
    );
  }
  if (late) {
    return (
      <>
        <p class="install-pitch" role="status" data-testid="install-late">{t("install.next")}</p>
        <CarryOn id="install-late-carry-on" />
        <Several id="install-late-several" />
        <HaveIt />
        <Help key="late" close={close}>
          <p class="small" data-testid="install-again">{t("install.again")}</p>
          <PasteSteps link={link} small added={added} onAdd={add} />
        </Help>
      </>
    );
  }
  // Another browser than Safari: the way to Safari alone, with none of the lines about the two steps.
  if (elsewhere()) return <ToSafari />;
  return (
    <>
      {waits ? (
        <p class="install-pitch" data-testid="install-next">{t("install.next")}</p>
      ) : (
        <p class="install-pitch" data-testid="install-code-pitch">{t("install.code_pitch")}</p>
      )}
      <PasteSteps link={link} added={added} onAdd={add} />
      {!waits && <HaveIt />}
      {asks && <Asks />}
      <Help open={back} still={back} close={close}>
        <HelpPart id="empty" title={t("install.help_empty_title")}>{t("install.help_empty", { name: SHORTCUT_NAME })}</HelpPart>
        {HELP_SHARE_MENU && (
          <HelpPart id="share" title={t("install.help_share_title", { name: SHORTCUT_NAME })}>{t("install.help_share", { name: SHORTCUT_NAME })}</HelpPart>
        )}
        <a class="link small install-help-more" href="/feedback" data-testid="install-help-more">{t("install.help_more")}</a>
      </Help>
    </>
  );
}
