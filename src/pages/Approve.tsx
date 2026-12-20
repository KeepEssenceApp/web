import { useState } from "preact/hooks";
import { ApiError, api } from "../api";
import { SavedAfterAllow, marked } from "../components/InstallEntry";
import { Loading, Logo } from "../components/ui";
import { t } from "../i18n";
import { SHORTCUTS_APP } from "../install-entry";
import { errText, useLoad } from "../lib";
import { go } from "../router";
import { canManage } from "../session";
import { SIMPLE_TIER, expiredWords, shortcutText, simpleApproval } from "../shortcut-return";
import type { Tier } from "../types";

const ORDER: Tier[] = ["save", "read", "manage"];

/** A manage device allows one of our own clients by its short code. `shortcut`: the name of the iPhone
 * shortcut that opened this page, which its owner runs once more in the Shortcuts app once it is allowed
 * (internal-qa#132); the page says how that card's name begins and runs nothing by it. `build`: the build
 * number that shortcut says in the address, if it says one; it picks a sentence and nothing else. */
export function Approve({ code, shortcut = null, build = null }: { code: string; shortcut?: string | null; build?: number | null }) {
  const [typed, setTyped] = useState(code);
  // "Try again" on the route from the shortcut: the page is drawn anew and asks the core again.
  const [attempt, setAttempt] = useState(0);
  if (!canManage()) return <Standalone><p class="sentence">{t("approve.need_manage")}</p></Standalone>;
  if (!code)
    return (
      <Standalone>
        <h1>{t("approve.title")}</h1>
        <p class="quiet small">{t("devices.approve_hint")}</p>
        <form
          class="stack"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (typed.trim()) go(`/approve?code=${encodeURIComponent(typed.trim().toUpperCase())}`);
          }}
        >
          <input class="code-input" type="text" value={typed} aria-label={t("devices.code")} placeholder={t("devices.code")} autocapitalize="characters" autocomplete="off" autoFocus onInput={(ev) => setTyped(ev.currentTarget.value)} />
          <button class="btn" type="submit" disabled={!typed.trim()}>
            {t("common.continue")}
          </button>
        </form>
      </Standalone>
    );
  return <Decide key={`${code}:${attempt}`} code={code} shortcut={shortcut} build={build} again={() => setAttempt((n) => n + 1)} />;
}

/** The core's answer for a short code that is not there to be answered: never made, answered already, or past its ten minutes. */
const gone = (status: number) => status === 404 || status === 410;

function Decide({ code, shortcut, build, again }: { code: string; shortcut: string | null; build: number | null; again: () => void }) {
  const req = useLoad(() => api.codeRequest(code), [code]);
  const [tier, setTier] = useState<Tier | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const r = req.data;
  // The short page, and the way on to the Shortcuts app after it: only for the save-only request of our own
  // shortcut that opened this page itself. The core's answer decides it, not the address alone. The way on is the
  // address that opens the app and names no shortcut: the card there may be named otherwise than the shortcut says
  // (a second download gets a number), and run from its card the shortcut finishes the save it kept.
  const fromShortcut = shortcut !== null;
  const simple = simpleApproval(fromShortcut, r);
  const back = simple && shortcut ? SHORTCUTS_APP : null;
  const [returning, setReturning] = useState(false);
  // When "Allow" was pressed for the shortcut's own save: what comes in after it is that save.
  const [allowedAt, setAllowedAt] = useState("");
  // The short page's code turned out to be answered already, or too old, when a button was pressed.
  const [lapsed, setLapsed] = useState(false);

  const allow = () =>
    // The short page has no tier to pick and gives save-only, whatever else this page holds.
    api.approveCode(code, simple ? SIMPLE_TIER : tier ?? r!.requested_tier).then((d) => {
      if (!back || !shortcut) return t("approve.allowed", { name: d.name });
      setAllowedAt(new Date().toISOString());
      setReturning(true);
      // The page does not leave by itself: what to tap in the Shortcuts app is read here first, and the button
      // under the sentence opens the app.
      return shortcutText("allowed", { name: shortcut });
    });

  const run = (p: Promise<string>) => {
    setBusy(true);
    setFail(null);
    p.then(setDone, (err) => {
      if (simple && err instanceof ApiError && gone(err.status)) setLapsed(true);
      else setFail(errText(err));
      setBusy(false);
    });
  };

  // "Allow a device" is the full page's title. Someone who came from the shortcut only tapped Share: on that route the
  // question is the heading, and neither what follows "Allow" nor a page that cannot be opened carries the title.
  const title = fromShortcut && (!r || simple) ? null : <h1>{t("approve.title")}</h1>;
  // On the route from the shortcut the reader holds no short code, so nothing here leads to the page that asks for one.
  const expired = fromShortcut && (lapsed || (!r && gone(req.status)));
  // How what is not saved yet gets in differs with the shortcut's build, and the sentence with it.
  const words = expiredWords(build);
  const buttons = (
    <div class="row">
      <button class="btn" type="button" disabled={busy} onClick={() => run(allow())}>
        {t("approve.allow")}
      </button>
      <button class="btn quiet" type="button" disabled={busy} onClick={() => run(api.denyCode(code).then(() => t("approve.refused")))}>
        {t("approve.refuse")}
      </button>
    </div>
  );
  const after = !!(done && returning && back);
  return (
    <Standalone>
      {!after && title}
      {expired ? (
        // A plain sentence, not an error: nothing was done wrong and nothing is lost. The one way on from here is Today.
        <div class="stack" role="status" data-testid="approve-expired" data-words={words}>
          <p class="sentence">{t(words === "queued" ? "approve.shortcut_expired" : "approve.shortcut_expired_before")}</p>
          <a class="btn install-button" href="/" data-testid="approve-expired-see">
            {t("approve.shortcut_today")}
          </a>
        </div>
      ) : done && returning && back ? (
        // Until the item is seen to have come in, what was here; then "saved" in its place, as the page's heading.
        // The button that opens the Shortcuts app is handed over apart: the card that says it is late keeps it.
        <SavedAfterAllow
          since={allowedAt}
          title={title}
          way={
            <a class="btn" href={back} data-testid="shortcut-return">
              {shortcutText("open")}
            </a>
          }
        >
          <p class="sentence" data-testid="approve-result">{marked(done)}</p>
        </SavedAfterAllow>
      ) : done ? (
        <>
          <p class="sentence" data-testid="approve-result">{done}</p>
          <a class="link" href="/assistants/devices">
            {t("set.devices")}
          </a>
        </>
      ) : !r ? (
        <>
          <Loading error={req.error} />
          {req.error &&
            (fromShortcut ? (
              <div class="row">
                <button class="btn" type="button" data-testid="approve-retry" onClick={again}>
                  {t("today.unknown_retry")}
                </button>
              </div>
            ) : (
              <a class="link" href="/approve">
                {t("common.back")}
              </a>
            ))}
        </>
      ) : simple ? (
        // Our own shortcut, opened by a share tapped on this phone a moment ago: the reader never saw a short
        // code, so there is none to compare, and there is one tier, so none to pick. The name the one asking
        // gave itself is not shown before "Allow": it is whatever was typed there.
        <div class="stack" data-testid="approve-simple">
          <h1 data-testid="approve-ask">{t("approve.shortcut_ask")}</h1>
          <div class="stack tight">
            {/* The name is not shown here, so the label names no "it": a key of this route; the full page keeps its own. */}
            <span class="label" data-testid="approve-give">{t("approve.shortcut_give")}</span>
            <p class="row wrap" data-testid="approve-tier">
              <span>{t(`tier.${SIMPLE_TIER}`)}</span>
              <span class="quiet small">{t(`tier.${SIMPLE_TIER}.desc`)}</span>
            </p>
          </div>
          {fail && <p class="bad small" role="alert">{fail}</p>}
          {/* What "Allow" is for, said before it is pressed. The share is saved by the shortcut's next run, which its
              owner starts in the Shortcuts app: the sentence after "Allow" says how. */}
          {back && <p data-testid="approve-note">{t("install.approve_note")}</p>}
          {buttons}
          {/* What is different from then on, in small print under the buttons. */}
          {back && <p class="quiet small" data-testid="approve-after">{t("install.approve_after")}</p>}
        </div>
      ) : (
        <div class="stack">
          <p class="who">{t("approve.wants", { name: r.device_name })}</p>
          <p class="quiet small">{t(`client.${r.client}`)}</p>
          <div class="stack tight">
            <span class="label">{t("approve.check")}</span>
            <code class="short-code" data-testid="short-code">{code}</code>
          </div>
          <fieldset class="options">
            <legend class="label">{t("approve.give")}</legend>
            <p class="quiet small">{t("approve.requested", { tier: t(`tier.${r.requested_tier}`) })}</p>
            {/* The tier may be lowered, never raised above what was asked for. */}
            {ORDER.slice(0, ORDER.indexOf(r.requested_tier) + 1).map((x) => (
              <label class="option" key={x}>
                <input type="radio" name="tier" value={x} checked={(tier ?? r.requested_tier) === x} onChange={() => setTier(x)} />
                {/* The name and the line about it are one block beside the mark (web#535): the line about it stands
                    under the name and begins where the name does, however long it is, so the three read alike. */}
                <span class="option-words">
                  <span>{t(`tier.${x}`)}</span>
                  <span class="quiet small">{t(`tier.${x}.desc`)}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {fail && <p class="bad small" role="alert">{fail}</p>}
          {buttons}
        </div>
      )}
    </Standalone>
  );
}

export function Standalone({ children }: { children: preact.ComponentChildren }) {
  return (
    <main class="standalone">
      <a class="standalone-logo" href="/" aria-label="KeepEssence">
        <Logo size={48} />
      </a>
      <div class="card standalone-box stack">{children}</div>
    </main>
  );
}
