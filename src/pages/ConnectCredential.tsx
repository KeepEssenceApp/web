// The fallback way to connect (core#43, rules B8 and D9): an agent the user runs themselves that
// cannot start OAuth and can only be given a fixed request header gets a connect credential.
//
// This file is the only place in the app that holds a connect credential, and it holds it in the
// state of the component below and nowhere else: not in browser storage, not in a cache, not in the
// address, not in a module variable, and it is never logged. Leaving the page, reloading it or
// coming back to it drops it; the core cannot give it again. tests/credential.test.ts reads this
// file to keep that true.
//
// "Leaving" is also the document being put away by the browser and brought back whole (its
// back-forward cache): what is on the screen then is not rebuilt, so the credential is taken off
// the page the moment the document is left, and again when it is shown from that cache. An answer
// that arrives after such a leave is not shown either.
import { useEffect, useRef, useState } from "preact/hooks";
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
 * `address`: the connect address as the page knows it now, the same for everyone; null while it is being read or when
 * the last read failed. `onDefault`: the user's agent can start the connection itself, so they go back to the default
 * way. `onMade`: the list of assistants has one more.
 */
export function ConnectCredential({ address, onDefault, onMade }: { address: string | null; onDefault: () => void; onMade: () => void }) {
  const [made, setMade] = useState<Made | null>(null);
  // The address once known stays known: a later read of the list that fails does not take it off the page.
  const known = useRef<string | null>(null);
  if (address) known.current = address;
  const [recovered, setRecovered] = useState<string | null>(null);
  // Counts the times the document was left. A request started before a leave shows nothing when it answers.
  const leaves = useRef(0);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const drop = () => {
      leaves.current++;
      // Off the page at once, before the browser keeps a picture of the document; the state follows.
      root.current?.querySelectorAll("[data-once]").forEach((el) => (el.textContent = ""));
      setMade(null);
    };
    const shown = (ev: PageTransitionEvent) => {
      if (ev.persisted) drop();
    };
    window.addEventListener("pagehide", drop);
    window.addEventListener("pageshow", shown);
    return () => {
      window.removeEventListener("pagehide", drop);
      window.removeEventListener("pageshow", shown);
    };
  }, []);
  return (
    <div class="stack guide" role="tabpanel" data-product="header" ref={root}>
      {made ? (
        <Shown made={made} address={known.current ?? recovered} onAddress={setRecovered} />
      ) : (
        <Form onDefault={onDefault} leaves={leaves} onMade={(m) => (setMade(m), onMade())} />
      )}
      {/* The end of every choice of the connect page: back to Assistants, or go on with the built-in assistant. */}
      <div class="row wrap">
        <a class="btn quiet small" href="/assistants" data-testid="connect-back">
          {t("connect.back_list")}
        </a>
        <a class="btn quiet small" href="/" data-testid="connect-keep">
          {t("connect.keep_built_in")}
        </a>
      </div>
    </div>
  );
}

function Form({ onDefault, onMade, leaves }: { onDefault: () => void; onMade: (made: Made) => void; leaves: { current: number } }) {
  const [name, setName] = useState("");
  // The least to begin with: a chat assistant, which can only deep dive.
  const [kind, setKind] = useState<AssistantKind>("chat");
  const [steps, setSteps] = useState<Step[]>(["deep_dive"]);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<string | null>(null);
  const here = useRef(true);
  useEffect(() => () => void (here.current = false), []);
  const offered: Step[] = kind === "chat" ? ["deep_dive"] : ALL;
  // In the order the steps are always listed in, whatever order they were ticked in.
  const chosen = offered.filter((s) => steps.includes(s));

  async function create() {
    setBusy(true);
    setFail(null);
    const asked = leaves.current;
    try {
      const answer = await api.createConnectCredential({ name: name.trim(), kind, steps: chosen });
      // The page was left for another one of the app while the core answered: nothing is shown anywhere.
      if (!here.current) return;
      // The document was left and brought back meanwhile: what the core made exists, and is not shown. The sentence
      // names it by the name the core gave back, the one it has in the list; nothing else of the answer is used here.
      if (asked !== leaves.current) {
        setFail(t("connect.header.left", { list: t("set.assistants"), name: answer.assistant.name }));
        setBusy(false);
        return;
      }
      onMade({ name: answer.assistant.name, secret: answer.credential });
    } catch (err) {
      if (!here.current) return;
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
          if (!busy) void create();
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

type Copied = "secret" | "address" | "line";

/**
 * After it was made: the credential, the address and the header line to paste, each with Copy. Shown this once.
 * `address` is null when the page never got to read it; it is then read here, on its own, and nothing is created again.
 */
function Shown({ made, address, onAddress }: { made: Made; address: string | null; onAddress: (address: string) => void }) {
  const line = `Authorization: Bearer ${made.secret}`;
  const labels = { list: t("set.assistants"), mark: t("connect.fixed"), never: t("status.never"), name: made.name };
  // Which Copy did not get the text onto the clipboard: said beside it, and it stays said until a Copy works.
  const [missed, setMissed] = useState<Copied | null>(null);
  const copy = async (what: Copied, text: string) => setMissed((await copyText(text)) ? null : what);
  const notCopied = (what: Copied) =>
    missed === what && (
      <p class="bad small" role="alert" data-testid="header-copy-failed">
        {t("common.copy_failed")}
      </p>
    );
  const [reading, setReading] = useState(false);
  const [unread, setUnread] = useState<string | null>(null);
  const here = useRef(true);
  useEffect(() => () => void (here.current = false), []);
  // Only the read of the list: the address is the same for everyone, and asking for it creates nothing.
  async function readAddress() {
    setReading(true);
    setUnread(null);
    try {
      const answer = await api.assistants();
      if (here.current) onAddress(answer.connect_url);
    } catch (err) {
      if (here.current) setUnread(errText(err));
    } finally {
      if (here.current) setReading(false);
    }
  }
  return (
    <div class="stack" data-testid="header-made">
      <div class="stack tight">
        <h3 class="label">{t("connect.fixed")}</h3>
        <div class="row wrap">
          <code class="address whole" data-once data-testid="header-secret">{made.secret}</code>
          <button class="btn small" type="button" data-copy="secret" onClick={() => copy("secret", made.secret)}>
            {t("common.copy")}
          </button>
        </div>
        {notCopied("secret")}
        <p class="bad" role="status" data-testid="header-once">{t("connect.header.once")}</p>
      </div>
      <div class="stack tight" data-testid="header-address-block">
        <h3 class="label">{t("connect.address")}</h3>
        {address ? (
          <>
            <div class="row wrap">
              <code class="address whole" data-testid="header-address">{address}</code>
              <button class="btn small" type="button" data-copy="address" onClick={() => copy("address", address)}>
                {t("common.copy")}
              </button>
            </div>
            {notCopied("address")}
            <p class="quiet small">{t("connect.address_hint")}</p>
          </>
        ) : (
          <>
            <p class="quiet small" data-testid="header-address-unread">{unread ?? t("connect.header.address_unread")}</p>
            <div class="row wrap">
              <button class="btn small" type="button" data-testid="header-address-read" disabled={reading} aria-busy={reading} onClick={readAddress}>
                {t("today.unknown_retry")}
              </button>
            </div>
          </>
        )}
      </div>
      <div class="stack tight">
        <h3 class="label">{t("connect.header.line")}</h3>
        <div class="row wrap">
          <code class="address whole" data-once data-testid="header-line">{line}</code>
          <button class="btn small" type="button" data-copy="line" onClick={() => copy("line", line)}>
            {t("common.copy")}
          </button>
        </div>
        {notCopied("line")}
      </div>
      <ul class="points" data-testid="header-after">
        <li>{t("connect.header.in_list", labels)}</li>
        <li>{t("connect.header.check", { step: t("step.deep_dive") })}</li>
        <li>{t("connect.header.no_expiry")}</li>
        <li>{t("connect.header.lost")}</li>
      </ul>
    </div>
  );
}
