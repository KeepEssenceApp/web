// The fallback way to connect (core#43, rules B8 and D9): an agent the user runs themselves that
// cannot start OAuth and can only be given a fixed request header gets a connect credential.
//
// This file is the only place in the app that holds a connect credential, and it holds it in the
// state of the component below and nowhere else: not in browser storage, not in a cache, not in the
// address, not in a module variable, and it is never logged. Leaving the page, reloading it or
// coming back to it drops it; the core cannot give it again. tests/credential.test.ts reads this
// file to keep that true.
import { useState } from "preact/hooks";
import { api } from "../api";
import { t, type Key } from "../i18n";
import { copyText, errText } from "../lib";
import type { AssistantKind, Step } from "../types";

const ALL: Step[] = ["analysis", "digest", "deep_read", "deep_dive"];

/** What was made: the assistant's name and, this once, its connect credential. */
interface Made {
  name: string;
  secret: string;
}

/**
 * `address`: the connect address, the same for everyone. `onDefault`: the user's agent can start the
 * connection itself, so they go back to the default way. `onMade`: the list of assistants has one more.
 */
export function ConnectCredential({ address, onDefault, onMade }: { address: string | null; onDefault: () => void; onMade: () => void }) {
  const [made, setMade] = useState<Made | null>(null);
  return (
    <div class="stack guide" role="tabpanel" data-product="header">
      {made ? <Shown made={made} address={address} /> : <Form onDefault={onDefault} onMade={(m) => (setMade(m), onMade())} />}
    </div>
  );
}

function Form({ onDefault, onMade }: { onDefault: () => void; onMade: (made: Made) => void }) {
  const [name, setName] = useState("");
  // The least to begin with: a chat assistant, which can only deep dive.
  const [kind, setKind] = useState<AssistantKind>("chat");
  const [steps, setSteps] = useState<Step[]>(["deep_dive"]);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<string | null>(null);
  const offered: Step[] = kind === "chat" ? ["deep_dive"] : ALL;
  // In the order the steps are always listed in, whatever order they were ticked in.
  const chosen = offered.filter((s) => steps.includes(s));

  async function create() {
    setBusy(true);
    setFail(null);
    try {
      const answer = await api.createConnectCredential({ name: name.trim(), kind, steps: chosen });
      onMade({ name: answer.assistant.name, secret: answer.credential });
    } catch (err) {
      setFail(errText(err));
      setBusy(false);
    }
  }

  return (
    <>
      <div class="stack tight" data-testid="header-ask">
        <p>{t("connect.header.ask", { self: t("connect.self") })}</p>
        <div class="row wrap">
          <button class="btn quiet small" type="button" onClick={onDefault}>
            {t("connect.self")}
          </button>
        </div>
      </div>
      <dl class="fields facts" data-testid="connect-needs">
        {(["for", "starts", "field"] as const).map((f) => (
          <div key={f} data-need={f}>
            <dt>{t(`connect.${f}` as Key)}</dt>
            <dd>{t(`connect.header.${f}` as Key)}</dd>
          </div>
        ))}
      </dl>
      <form
        class="stack"
        data-testid="header-form"
        onSubmit={(ev) => {
          ev.preventDefault();
          void create();
        }}
      >
        <label>
          <span class="label">{t("authorize.name")}</span>
          <input type="text" name="assistant-name" value={name} maxLength={40} required autoComplete="off" onInput={(ev) => setName(ev.currentTarget.value)} />
        </label>
        <fieldset class="options">
          <legend class="label">{t("authorize.kind")}</legend>
          {(["chat", "scheduled"] as const).map((k) => (
            <label class="option" key={k}>
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />
              <span>{t(`authorize.${k}`)}</span>
            </label>
          ))}
        </fieldset>
        <fieldset class="options">
          <legend class="label">{t("authorize.steps")}</legend>
          {offered.map((s) => (
            <label class="option can" key={s}>
              <input
                type="checkbox"
                value={s}
                checked={chosen.includes(s)}
                onChange={(ev) => setSteps(ev.currentTarget.checked ? [...steps, s] : steps.filter((x) => x !== s))}
              />
              <span class="stack tight">
                <span>{t(`step.${s}`)}</span>
                <span class="quiet small" data-can={s}>{t(`connect.header.can.${s}` as Key)}</span>
              </span>
            </label>
          ))}
          <p class="quiet small">{t("connect.header.can.all")}</p>
        </fieldset>
        <p data-testid="header-sent">{t("connect.header.sent")}</p>
        {fail && <p class="bad small" role="alert">{fail}</p>}
        <div class="row">
          <button class="btn" type="submit" disabled={busy || !name.trim() || !chosen.length} aria-busy={busy}>
            {t("connect.header.create")}
          </button>
        </div>
      </form>
    </>
  );
}

/** After it was made: the credential, the address and the header line to paste, each with Copy. Shown this once. */
function Shown({ made, address }: { made: Made; address: string | null }) {
  const line = `Authorization: Bearer ${made.secret}`;
  const labels = { list: t("set.assistants"), mark: t("connect.fixed"), never: t("status.never"), name: made.name };
  return (
    <div class="stack" data-testid="header-made">
      <div class="stack tight">
        <h3 class="label">{t("connect.fixed")}</h3>
        <div class="row wrap">
          <code class="address" data-testid="header-secret">{made.secret}</code>
          <button class="btn small" type="button" data-copy="secret" onClick={() => copyText(made.secret)}>
            {t("common.copy")}
          </button>
        </div>
        <p class="bad" role="status" data-testid="header-once">{t("connect.header.once")}</p>
      </div>
      {address && (
        <div class="stack tight">
          <h3 class="label">{t("connect.address")}</h3>
          <div class="row wrap">
            <code class="address" data-testid="header-address">{address}</code>
            <button class="btn small" type="button" data-copy="address" onClick={() => copyText(address)}>
              {t("common.copy")}
            </button>
          </div>
          <p class="quiet small">{t("connect.address_hint")}</p>
        </div>
      )}
      <div class="stack tight">
        <h3 class="label">{t("connect.header.line")}</h3>
        <div class="row wrap">
          <code class="address" data-testid="header-line">{line}</code>
          <button class="btn small" type="button" data-copy="line" onClick={() => copyText(line)}>
            {t("common.copy")}
          </button>
        </div>
      </div>
      <ul class="points" data-testid="header-after">
        <li>{t("connect.header.in_list", labels)}</li>
        <li>{t("connect.header.check", { step: t("step.deep_dive") })}</li>
        <li>{t("connect.header.no_expiry")}</li>
        <li>{t("connect.header.lost")}</li>
      </ul>
      <div class="row wrap">
        <a class="btn quiet small" href="/assistants" data-testid="connect-back">
          {t("connect.back_list")}
        </a>
      </div>
    </div>
  );
}
