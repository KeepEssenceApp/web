import { useState } from "preact/hooks";
import { api } from "../api";
import { SavedAfterAllow } from "../components/InstallEntry";
import { Loading, Logo } from "../components/ui";
import { t } from "../i18n";
import { errText, useLoad } from "../lib";
import { go } from "../router";
import { canManage } from "../session";
import { SIMPLE_TIER, shortcutReturnUrl, shortcutText, simpleApproval } from "../shortcut-return";
import type { Tier } from "../types";

const ORDER: Tier[] = ["save", "read", "manage"];

/** A manage device allows one of our own clients by its short code. `shortcut`: the iPhone shortcut
 * that opened this page and is to be run back once it is allowed (internal-qa#132). */
export function Approve({ code, shortcut = null }: { code: string; shortcut?: string | null }) {
  const [typed, setTyped] = useState(code);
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
  return <Decide key={code} code={code} shortcut={shortcut} />;
}

function Decide({ code, shortcut }: { code: string; shortcut: string | null }) {
  const req = useLoad(() => api.codeRequest(code), [code]);
  const [tier, setTier] = useState<Tier | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const r = req.data;
  // The short page, and the way back to Shortcuts after it: only for the save-only request of our own
  // shortcut that opened this page itself. The core's answer decides it, not the address alone.
  const simple = simpleApproval(shortcut !== null, r);
  const back = simple && shortcut ? shortcutReturnUrl(shortcut, code) : null;
  const [returning, setReturning] = useState(false);
  // When "Allow" was pressed for the shortcut's own save: what comes in after it is that save.
  const [allowedAt, setAllowedAt] = useState("");

  const allow = () =>
    // The short page has no tier to pick and gives save-only, whatever else this page holds.
    api.approveCode(code, simple ? SIMPLE_TIER : tier ?? r!.requested_tier).then((d) => {
      if (!back || !shortcut) return t("approve.allowed", { name: d.name });
      setAllowedAt(new Date().toISOString());
      setReturning(true);
      try {
        window.location.assign(back);
      } catch {
        // The button below does the same when the browser wants a tap first.
      }
      return shortcutText("allowed", { name: shortcut });
    });

  const run = (p: Promise<string>) => {
    setBusy(true);
    setFail(null);
    p.then(setDone, (err) => {
      setFail(errText(err));
      setBusy(false);
    });
  };

  const title = <h1>{t("approve.title")}</h1>;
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
      {done && returning && back ? (
        // Until the item is seen to have come in, what was here; then "saved" in its place, as the page's heading.
        <SavedAfterAllow since={allowedAt} title={title}>
          <p class="sentence" data-testid="approve-result">{done}</p>
          <a class="btn" href={back} data-testid="shortcut-return">
            {shortcutText("back")}
          </a>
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
          {req.error && (
            <a class="link" href="/approve">
              {t("common.back")}
            </a>
          )}
        </>
      ) : simple ? (
        // Our own shortcut, opened by a share tapped on this phone a moment ago: the reader never saw a short
        // code, so there is none to compare, and there is one tier, so none to pick. The name the one asking
        // gave itself is not shown before "Allow": it is whatever was typed there.
        <div class="stack" data-testid="approve-simple">
          <p class="who" data-testid="approve-ask">{t("approve.shortcut_ask")}</p>
          <div class="stack tight">
            <span class="label">{t("approve.give")}</span>
            <p class="row wrap" data-testid="approve-tier">
              <span>{t(`tier.${SIMPLE_TIER}`)}</span>
              <span class="quiet small">{t(`tier.${SIMPLE_TIER}.desc`)}</span>
            </p>
          </div>
          {fail && <p class="bad small" role="alert">{fail}</p>}
          {/* What "Allow" does, said before it is pressed: the share is saved because the page then runs the shortcut back. */}
          {back && <p data-testid="approve-note">{t("install.approve_note")}</p>}
          {buttons}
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
                <span>{t(`tier.${x}`)}</span>
                <span class="quiet small">{t(`tier.${x}.desc`)}</span>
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
