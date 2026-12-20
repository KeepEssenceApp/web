import { useEffect, useRef, useState } from "preact/hooks";
import { api, ApiError } from "../api";
import { InstallSection } from "../components/InstallEntry";
import { KeysBlock } from "../components/KeysBlock";
import { ConnectButton, NotOnYet, offSentences, settingsSentence, useTurnOn } from "../components/NotifyStrip";
import { PageFoot, PageHead, TroubleMark } from "../components/Shell";
import { Split, opens } from "../components/Split";
import { StorageUsed } from "../components/StorageUsed";
import { Loading, Select, State, Switch } from "../components/ui";
import { ago, lang, setLang, t, type Key } from "../i18n";
import { exportFileName, localDate, notesFileName, notesMarkdown } from "../export";
import { copyText, downloadText, errText, say, sayError, unsayError, useBusy, useLoad } from "../lib";
import { go } from "../router";
import { troubledAssistant } from "../assistant-trouble";
import { accountDeleted, accountEmail, dropSession, refresh, session, statusSeen } from "../session";
import type { Assistant, AssistantUsage, Device, ExportDoc, Lang, Role, Settings, Step, Tier } from "../types";
import { isIpad, platformOf, runsInstalled } from "../install-entry";
import { iphoneTooOld, tabBrowserOf } from "../notify-iphone";
import { backSaidInSettings, broken, browserSays, endsWithSettings, pressed, presses, receivesHere, saidAt, settleOnLoad, turnedOn, type Pressed } from "../push";
import { useStore } from "../store";
import { isLoopback } from "../loopback";
import { KEY_NAME_MAX } from "../keys";

export type Section = "assistants" | "connect" | "rules" | "devices" | "calendar" | "notify" | "account";
const TABS: { id: Section; label: Key }[] = [
  { id: "assistants", label: "set.assistants" },
  { id: "rules", label: "set.rules" },
  { id: "devices", label: "set.devices" },
  { id: "calendar", label: "set.calendar" },
  { id: "notify", label: "set.notify" },
  { id: "account", label: "set.account" },
];
const STEPS: Step[] = ["analysis", "digest", "deep_read", "deep_dive"];
const ROLES: Role[] = ["analysis", "digest", "deep_read", "deep_dive"];
const TIERS: Tier[] = ["save", "read", "manage"];

/** `wide`: the sections are a list on the left and the chosen section's content is in the panel. */
export function AssistantsPage({ section, wide = false }: { section: Section; wide?: boolean }) {
  const tab = section === "connect" ? "assistants" : section;
  const head = (
    <>
      <PageHead title={t("nav.assistants")} />
      <nav class="tabs" aria-label={t("nav.assistants")}>
        {TABS.map((x) => {
          const href = x.id === "assistants" ? "/assistants" : `/assistants/${x.id}`;
          return (
            <a key={x.id} href={href} data-label={t(x.label)} {...opens(wide ? href : null, false)} aria-current={x.id === tab ? "page" : undefined}>
              {t(x.label)}
            </a>
          );
        })}
      </nav>
    </>
  );
  // On a wide screen (web#285) the sections are not the tab bar: they are rows of one card (`.set-list`), "Connect an assistant" among them, and under it
  // the account's: its email, which opens Account, then how to start and where to say what is wrong. No "›".
  const email = useStore(accountEmail);
  const row = (id: Section, href: string, words: string) => (
    <a key={id} href={href} data-section={id} {...opens(href, false)} aria-current={id === section ? "page" : undefined}>
      {words}
    </a>
  );
  const list = (
    <>
      <PageHead title={t("nav.assistants")} />
      <nav class="set-list" aria-label={t("nav.assistants")}>
        {row("assistants", "/assistants", t("set.assistants"))}
        {row("connect", "/assistants/connect", t("assistant.connect"))}
        {TABS.filter((x) => x.id !== "assistants" && x.id !== "account").map((x) => row(x.id, `/assistants/${x.id}`, t(x.label)))}
      </nav>
      <section class="stack tight">
        <h2 class="label">{t("set.account")}</h2>
        <nav class="set-list" aria-label={t("set.account")} data-testid="set-account-rows">
          {row("account", "/assistants/account", email || t("set.account"))}
          <a href="/start">{t("start.link")}</a>
          <a href="/feedback">{t("feedback.title")}</a>
        </nav>
      </section>
    </>
  );
  const content = (
    <>
      {section === "assistants" && <AssistantList />}
      {section === "connect" && <Connect />}
      {section === "rules" && <Rules />}
      {section === "devices" && <Devices />}
      {section === "calendar" && <MyCalendar />}
      {section === "notify" && <Notify />}
      {section === "account" && <Account />}
    </>
  );
  if (wide)
    return (
      <Split
        label={t(TABS.find((x) => x.id === tab)!.label)}
        at={section}
        list={<div class="page assistants">{list}</div>}
        panel={<div class="page assistants-section" data-section={section}>{content}</div>}
      />
    );
  return (
    <div class="page assistants">
      {head}
      {content}
      {/* A phone has no rail: the account's line and the two quiet links are at the foot of the settings (web#283). */}
      <PageFoot place="settings" />
    </div>
  );
}

// ---------------------------------------------------------------- inline rename
/** `onEdit`: the name is being typed, so whatever was refused before is being corrected (QA #33). */
/** `refused`: what to say of a save the core refused, where this place has a sentence of its own for it; otherwise what the app says of any failure. */
function Rename({ name, max, onSave, onEdit, refused }: { name: string; max: number; onSave: (next: string) => Promise<unknown>; onEdit?: () => void; refused?: (err: unknown, next: string) => string | null }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [busy, run] = useBusy();
  if (!editing)
    return (
      <button
        class="link"
        type="button"
        onClick={() => {
          setValue(name);
          setEditing(true);
        }}
      >
        {t("assistant.rename")}
      </button>
    );
  return (
    <form
      class="row rename"
      onSubmit={(ev) => {
        ev.preventDefault();
        const next = value.trim();
        if (!next || next === name) return setEditing(false);
        void run("save", async () => {
          try {
            await onSave(next);
          } catch (err) {
            const sentence = refused?.(err, next);
            if (!sentence) throw err;
            // The field stays open with what was typed, to be shortened.
            say(sentence, undefined, true);
            return;
          }
          setEditing(false);
          say(t("common.saved"));
        });
      }}
    >
      <input type="text" value={value} maxLength={max} aria-label={t("assistant.name")}
        autoFocus
        onInput={(ev) => {
          setValue(ev.currentTarget.value);
          unsayError();
          onEdit?.();
        }}
      />
      <button class="btn small" type="submit" disabled={busy !== null} aria-busy={busy !== null}>
        {t("common.save")}
      </button>
      <button class="btn quiet small" type="button" onClick={() => setEditing(false)}>
        {t("common.cancel")}
      </button>
    </form>
  );
}

function Revoke({ question, onRevoke }: { question: string; onRevoke: () => Promise<unknown> }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!asking)
    return (
      <button class="link danger" type="button" onClick={() => setAsking(true)}>
        {t("assistant.revoke")}
      </button>
    );
  return (
    <div class="confirm" role="alertdialog" aria-label={t("assistant.revoke")}>
      <p class="bad">{question}</p>
      <div class="row">
        <button
          class="btn danger small"
          type="button"
          disabled={busy}
          aria-busy={busy}
          onClick={() => {
            setBusy(true);
            const done = () => (setBusy(false), setAsking(false));
            onRevoke().then(done, (err) => (done(), sayError(err)));
          }}
        >
          {t("assistant.revoke")}
        </button>
        <button class="btn quiet small" type="button" onClick={() => setAsking(false)}>
          {t("common.cancel")}
        </button>
      </div>
    </div>
  );
}

const kindName = (a: { kind: Assistant["kind"]; built_in?: boolean }) =>
  a.built_in ? t("assistant.built_in") : t(a.kind === "chat" ? "assistant.chat" : "assistant.scheduled");
const seen = (iso?: string | null) => (iso ? t("status.came", { when: ago(iso) }) : t("status.never"));
const recent = (iso?: string | null) => !!iso && Date.now() - new Date(iso).getTime() < 86400000;

/** How many days of usage an assistant's row shows. */
const USAGE_DAYS = 30;
const count = (n: number) => new Intl.NumberFormat(lang() === "zh" ? "zh-CN" : "en-GB").format(n);

/**
 * Where an assistant's content is sent, as the row and what it opens to say it. A program on the person's own machine
 * (web#523, `isLoopback`) is said in a sentence of its own, without its address and port; the list may be read on a
 * phone or on another computer, so it says "your computer", not "this" one. Every other host is shown as it was.
 */
const sentTo = (runsAt: string) => (isLoopback(runsAt) ? t("assistant.runs_at.loopback") : t("assistant.runs_at", { where: runsAt }));

/**
 * The same place as the value beside "Where content is sent" in what the row opens to (web#529). The label has said
 * "content is sent" already, so the value is the place alone and does not say it twice: "your computer" for a program
 * on the person's own machine, the address as it is for every other host. The row's own line keeps its whole sentence.
 */
const sentWhere = (runsAt: string) => (isLoopback(runsAt) ? t("assistant.sent.loopback") : runsAt);

/**
 * What an assistant's row opens to (QA #30): what it does, whose it is, when it last came,
 * where content is sent, and what it used. Only what the core says: nothing is made up.
 */
function AssistantAbout({ a, usage }: { a: Assistant; usage: { rows?: AssistantUsage[]; error: string | null } }) {
  const u = usage.rows?.find((x) => x.assistant_id === a.id);
  return (
    <div class="stack about" data-testid="assistant-about">
      <dl class="fields">
        <div data-about="steps">
          <dt>{t("assistant.steps")}</dt>
          <dd>{a.steps.length ? a.steps.map((s) => t(`step.${s}`)).join(" · ") : t("common.none")}</dd>
        </div>
        <div data-about="origin">
          <dt>{t("assistant.origin")}</dt>
          <dd>
            {a.built_in
              ? t("assistant.origin.built_in")
              : a.connected_at
                ? t("assistant.origin.connected", { when: ago(a.connected_at) })
                : t("assistant.origin.connected_plain")}
          </dd>
        </div>
        <div data-about="came">
          <dt>{t("assistant.last_came")}</dt>
          <dd>{seen(a.last_seen_at)}</dd>
        </div>
        <div data-about="sent">
          <dt>{t("assistant.sent")}</dt>
          <dd>{a.runs_at ? sentWhere(a.runs_at) : a.built_in ? t("assistant.sent.built_in") : t("assistant.sent.unknown")}</dd>
        </div>
        <div data-about="usage">
          <dt>{t("assistant.usage", { days: USAGE_DAYS })}</dt>
          <dd class="stack tight">
            {!usage.rows ? (
              <Loading error={usage.error} />
            ) : !u || (u.calls === 0 && u.items === 0 && u.input_tokens === 0 && u.output_tokens === 0) ? (
              <span>{t("assistant.usage.none", { days: USAGE_DAYS })}</span>
            ) : (
              <>
                <span>{t("assistant.usage.line", { calls: count(u.calls), items: count(u.items), input: count(u.input_tokens), output: count(u.output_tokens) })}</span>
                {u.self_reported && <span class="quiet small" data-testid="usage-self">{t("assistant.usage.self")}</span>}
              </>
            )}
          </dd>
        </div>
      </dl>
      {a.built_in && (
        <p class="quiet small" data-testid="built-in-fixed">{t("assistant.built_in_fixed")}</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- assistants and who does which step
function AssistantList() {
  const list = useLoad(api.assistants, []);
  const used = useLoad(() => api.usage(USAGE_DAYS), []);
  const settings = useLoad(api.settings, []);
  const [busy, run] = useBusy();
  // The status as it was last read: by the status bar beside this page's title, or by the shell on a phone.
  const status = useStore(statusSeen);
  if (!list.data || !settings.data) return <Loading error={list.error ?? settings.error} />;
  const roles = settings.data.roles;
  // The assistants are in trouble (items wait and nobody comes for them): the one that holds the analysis role is the
  // one it is about. Its card is the first of the list, carries the red "!" the settings' entry carries, and a way to
  // connect again, which for now is the page that connects an assistant (web#282). Nothing else on the card changes.
  const troubled = troubledAssistant(status, roles.analysis, list.data.assistants.map((a) => a.id));
  const assistants = troubled ? [...list.data.assistants].sort((a, b) => Number(b.id === troubled) - Number(a.id === troubled)) : list.data.assistants;

  const able = (role: Role) => assistants.filter((a) => a.steps.includes(role) && (a.kind !== "chat" || role === "deep_dive"));
  const setRole = (role: Role, id: string) =>
    run(`role:${role}`, async () => {
      settings.set(await api.updateSettings({ roles: { [role]: id || null } }));
      refresh.set((n) => n + 1);
      say(t("common.saved"));
    });
  const toggleStep = (a: Assistant, step: Step, on: boolean) =>
    run(`step:${a.id}:${step}`, async () => {
      await api.updateAssistant(a.id, { steps: on ? [...a.steps, step] : a.steps.filter((s) => s !== step) });
      list.reload();
      settings.reload();
      say(t("common.saved"));
    });

  return (
    <div class="stack loose">
      <section class="stack">
        <div class="row spread">
          <h2>{t("set.assistants")}</h2>
          <a class="btn quiet small" href="/assistants/connect">
            {t("assistant.connect")}
          </a>
        </div>
        <p class="quiet small" data-testid="connect-intro">{t("assistant.connect_intro")}</p>
        <ul class="rows">
          {assistants.map((a) => (
            <li key={a.id} class="stack tight" data-assistant={a.id} data-troubled={a.id === troubled ? "" : undefined}>
              {/* The row opens in place: every assistant, the built-in one too, says what it is (QA #30). */}
              <details class="about-row">
                <summary>
                  <span class="stack tight">
                    <span class="row spread wrap">
                      <span class="row wrap">
                        {a.id === troubled && <TroubleMark place="card" />}
                        <b>{a.name}</b>
                        {kindName(a) !== a.name && <span class="quiet small">{kindName(a)}</span>}
                      </span>
                      <State dot={recent(a.last_seen_at) ? "solid" : "ring"}>
                        <span class="small">{seen(a.last_seen_at)}</span>
                      </State>
                    </span>
                    <span class="quiet small">
                      {[a.steps.map((s) => t(`step.${s}`)).join(" · "), a.runs_at ? sentTo(a.runs_at) : null].filter(Boolean).join(" — ")}
                    </span>
                  </span>
                </summary>
                <AssistantAbout a={a} usage={{ rows: used.data?.assistants, error: used.error }} />
              </details>
              {/* The built-in assistant is the service's own and cannot be connected again: its card says what the
                  page it leads to is called. */}
              {a.id === troubled && (
                <div class="row wrap">
                  <a class="btn" href="/assistants/connect" data-testid="reconnect">
                    {t(a.built_in ? "assistant.connect" : "assistant.reconnect")}
                  </a>
                </div>
              )}
              {!a.built_in && (
                <>
                  {a.kind === "scheduled" && (
                    <fieldset class="row wrap steps">
                      <legend class="quiet small">{t("assistant.steps")}</legend>
                      {STEPS.map((s) => (
                        <label key={s} class="check">
                          <input type="checkbox" checked={a.steps.includes(s)} disabled={busy !== null} aria-busy={busy === `step:${a.id}:${s}`} onChange={(ev) => toggleStep(a, s, ev.currentTarget.checked)} />
                          {t(`step.${s}`)}
                        </label>
                      ))}
                    </fieldset>
                  )}
                  <div class="row wrap">
                    <Rename name={a.name} max={40} onSave={(name) => api.updateAssistant(a.id, { name }).then(list.reload)} />
                    <Revoke question={t("assistant.revoke_confirm", { name: a.name })} onRevoke={() => api.revokeAssistant(a.id).then(() => (list.reload(), settings.reload()))} />
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section class="stack">
        <h2>{t("assistant.roles")}</h2>
        <div class="rows">
          {ROLES.map((role) => (
            <label key={role} class="row spread wrap role">
              <span>{t(`role.${role}`)}</span>
              <Select value={roles[role] ?? ""} data-role={role} disabled={busy !== null} aria-busy={busy === `role:${role}`} onChange={(ev) => setRole(role, ev.currentTarget.value)}>
                <option value="">{t("common.none")}</option>
                {able(role).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </label>
          ))}
        </div>
        <p class="quiet small">{t("assistant.roles_hint")}</p>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- connect an assistant
type Product = "claude" | "chatgpt" | "gemini" | "self";
// Only products whose steps were read in the vendor's own guide get a tab (rule D13: no made-up
// steps). A tab is not a claim that it was connected with a real account: product/connect.md keeps
// that status, and the page never says "verified" (internal-qa #118). `notes` counts connect.<id>.note.<n>.
const PRODUCTS: { id: Product; name: string | null; kind: "chat" | "scheduled"; steps: number; notes: number }[] = [
  { id: "claude", name: "Claude", kind: "chat", steps: 5, notes: 2 },
  { id: "chatgpt", name: "ChatGPT", kind: "chat", steps: 4, notes: 1 },
  { id: "gemini", name: "Gemini", kind: "chat", steps: 4, notes: 1 },
  { id: "self", name: null, kind: "scheduled", steps: 3, notes: 0 },
];
// Products not checked yet are named in one line under the tabs, and nothing more.
const NOT_VERIFIED = ["Muse"];

/** The page of "Connect an assistant": the product first, then the address with what it needs, the steps, and how to tell it worked. */
function Connect() {
  const list = useLoad(api.assistants, []);
  const [product, setProduct] = useState<Product>("claude");
  const p = PRODUCTS.find((x) => x.id === product)!;
  const k = (suffix: string) => `connect.${product}.${suffix}` as Key;
  const name = p.name ?? t("connect.self.at");
  // The sentences about the allow page and the list quote the labels the interface really shows.
  const labels = { list: t("set.assistants"), roles: t("assistant.roles"), role: t("role.deep_dive"), never: t("status.never") };
  return (
    <div class="stack loose connect">
      <a class="link back" href="/assistants">
        ‹ {t("set.assistants")}
      </a>
      <h2>{t("assistant.connect")}</h2>
      <section class="stack tight" data-testid="connect-built-in">
        <p>{t("assistant.connect_intro")}</p>
        <div class="row wrap">
          <a class="btn quiet small" href="/">
            {t("connect.keep_built_in")}
          </a>
        </div>
      </section>
      <section class="stack">
        <h3 class="label">{t("connect.pick")}</h3>
        <div class="segments" role="tablist">
          {PRODUCTS.map((x) => (
            <button key={x.id} type="button" role="tab" aria-selected={x.id === product} onClick={() => setProduct(x.id)}>
              {x.name ?? t("connect.self")}
            </button>
          ))}
        </div>
        {NOT_VERIFIED.length > 0 && (
          <p class="quiet small" data-testid="not-verified">
            {t("connect.not_verified", { names: NOT_VERIFIED.join(", ") })}
          </p>
        )}
        <div class="stack guide" role="tabpanel" data-product={product}>
          <p class="quiet small">
            {[t(p.kind === "chat" ? "assistant.chat" : "assistant.scheduled"), ...(p.kind === "chat" ? (["deep_dive"] as Step[]) : STEPS).map((s) => t(`step.${s}`))].join(" · ")}
          </p>
          {product === "claude" && <p data-testid="connect-first">{t("connect.first")}</p>}
          <div class="stack tight" data-testid="connect-address-block">
            <h3 class="label">{t("connect.address")}</h3>
            {list.data ? (
              <div class="row wrap">
                <code class="address" data-testid="connect-address">{list.data.connect_url}</code>
                <button class="btn small" type="button" onClick={() => copyText(list.data!.connect_url)}>
                  {t("common.copy")}
                </button>
              </div>
            ) : (
              <Loading error={list.error} />
            )}
            <dl class="fields facts" data-testid="connect-needs">
              {(["for", "starts", "field"] as const).map((f) => (
                <div key={f} data-need={f}>
                  <dt>{t(`connect.${f}` as Key)}</dt>
                  <dd>{t(k(f))}</dd>
                </div>
              ))}
            </dl>
            <p class="quiet small">{t("connect.address_hint")}</p>
          </div>
          <div class="stack tight">
            <h3 class="label">{t("connect.steps")}</h3>
            <ol class="guide-steps">
              {Array.from({ length: p.steps }, (_, i) => (
                <li key={i}>{t(k(String(i + 1)))}</li>
              ))}
            </ol>
            {Array.from({ length: p.notes }, (_, i) => (
              <p key={i} class="quiet small">{t(k(`note.${i + 1}`))}</p>
            ))}
          </div>
          <div class="stack tight" data-testid="connect-after">
            <h3 class="label">{t("connect.after.title")}</h3>
            <dl class="fields facts">
              <div data-after="product">
                <dt>{t("connect.after.at", { name })}</dt>
                <dd>
                  {t(k("done"))}
                  {p.kind === "chat" && (
                    <>
                      <br />
                      {t("connect.done.result")}
                    </>
                  )}
                </dd>
              </div>
              <div data-after="list">
                <dt>{t("connect.after.in_list", labels)}</dt>
                <dd>{t("connect.after.in_list.text", { kind: t(p.kind === "chat" ? "assistant.chat" : "assistant.scheduled"), never: labels.never })}</dd>
              </div>
              <div data-after="next">
                <dt>{t("connect.after.next")}</dt>
                <dd>{t(p.kind === "chat" ? "connect.after.next.chat" : "connect.after.next.scheduled", labels)}</dd>
              </div>
            </dl>
          </div>
          <div class="stack tight" data-testid="connect-failed">
            <h3 class="label">{t("connect.fail.title")}</h3>
            <ul class="points">
              <li>{t("connect.fail.gone")}</li>
              <li>{t("connect.fail.refused", { refuse: t("approve.refuse"), name })}</li>
              <li>{t("connect.fail.tier", { quote: t("authorize.need_manage") })}</li>
            </ul>
            <p>{t("connect.fail.restart", { name, retry: t(k("retry")) })}</p>
          </div>
          <div class="row wrap">
            <a class="btn quiet small" href="/assistants" data-testid="connect-back">
              {t("connect.back_list")}
            </a>
            <a class="btn quiet small" href="/" data-testid="connect-keep">
              {t("connect.keep_built_in")}
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- rules and expiry options
function Rules() {
  const settings = useLoad(api.settings, []);
  if (!settings.data) return <Loading error={settings.error} />;
  return <RulesForm settings={settings.data} onSaved={settings.set} />;
}
/** The expiry options as typed: 1 to 6 whole numbers of days, each 1 to 365. Null when they are not that. */
function expiryOptions(text: string): number[] | null {
  const options = text.split(/[,，\s]+/).filter(Boolean).map(Number);
  return !options.length || options.length > 6 || options.some((n) => !Number.isInteger(n) || n < 1 || n > 365) ? null : options;
}
function RulesForm({ settings, onSaved }: { settings: Settings; onSaved: (s: Settings) => void }) {
  const [rules, setRules] = useState(settings.rules);
  const [expiry, setExpiry] = useState(settings.expiry_options.join(", "));
  const [bad, setBad] = useState(false);
  // What the last press came to. It stays beside the button until something is edited, so the
  // answer is still there for someone who looks a little later than the passing sentence (QA #53).
  const [outcome, setOutcome] = useState<string | null>(null);
  const [busy, run] = useBusy();
  // Nothing differs from what is saved: there is nothing to save, and the button says so by being
  // off (QA #82). Days that cannot be read count as a change, so that pressing Save says what is wrong.
  const typed = expiryOptions(expiry);
  const same = (xs: number[]) => [...new Set(xs)].sort((x, y) => x - y).join(",");
  // Days that cannot be used are said while they are typed, not only when Save is pressed (QA #88).
  const invalid = bad || !typed;
  const dirty = rules !== settings.rules || !typed || same(typed) !== same(settings.expiry_options);
  const save = (ev: Event) => {
    ev.preventDefault();
    setOutcome(null);
    const options = expiryOptions(expiry);
    if (!options) return setBad(true);
    setBad(false);
    const wanted = [...new Set(options)].sort((x, y) => x - y);
    // Nothing differs from what is saved: say so, so the press is not met with silence (QA #47).
    if (rules === settings.rules && wanted.join(",") === [...settings.expiry_options].sort((x, y) => x - y).join(",")) {
      setExpiry(settings.expiry_options.join(", "));
      setOutcome(t("rules.unchanged"));
      return say(t("rules.unchanged"));
    }
    void run("save", async () => {
      const s = await api.updateSettings({ rules, expiry_options: [...new Set(options)].sort((a, b) => a - b) });
      onSaved(s);
      setExpiry(s.expiry_options.join(", "));
      setOutcome(t("common.saved"));
      say(t("common.saved"));
    });
  };
  return (
    <form class="stack loose" onSubmit={save}>
      <section class="stack tight">
        <h2>{t("set.rules")}</h2>
        <p class="quiet small">{t("rules.hint")}</p>
        <textarea rows={8} maxLength={4000} value={rules} aria-label={t("set.rules")} placeholder={t("rules.placeholder")}
          onInput={(ev) => {
            setRules(ev.currentTarget.value);
            setOutcome(null);
            unsayError();
          }}
        />
        <p class="quiet small">{t("rules.fallback")}</p>
      </section>
      <section class="stack tight">
        <label>
          <span class="label">{t("rules.expiry")}</span>
          <input
            type="text"
            inputMode="numeric"
            value={expiry}
            aria-invalid={invalid}
            onInput={(ev) => {
              const value = ev.currentTarget.value;
              setExpiry(value);
              setOutcome(null);
              // The error goes as soon as the value is right, not at the next save (QA #33); a
              // value that is still wrong keeps it.
              if (bad && expiryOptions(value)) setBad(false);
              unsayError();
            }}
          />
        </label>
        <p class={invalid ? "bad small" : "quiet small"} role={invalid ? "alert" : undefined} data-testid="expiry-note">
          {invalid ? t("rules.expiry_invalid") : t("rules.expiry_hint")}
        </p>
      </section>
      <div class="row">
        <button class="btn" type="submit" disabled={busy !== null || !dirty} aria-busy={busy !== null}>
          {t("common.save")}
        </button>
        <span class="quiet small" role="status" data-testid="rules-outcome">{busy !== null ? null : outcome ?? (dirty ? null : t("rules.nothing_to_save"))}</span>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- devices
/** First the block that connects an assistant with a key (web#434), then the devices one by one, as they were. */
function Devices() {
  // A key the user made is also an entry among the devices, and a device or an assistant revoked there may be a key:
  // each part tells the other when it changed something, and the other reads its list again.
  const [keysChanged, setKeysChanged] = useState(0);
  const [devicesChanged, setDevicesChanged] = useState(0);
  return (
    <div class="stack loose">
      <KeysBlock devicesChanged={devicesChanged} onChanged={() => setKeysChanged((n) => n + 1)} />
      <DeviceList keysChanged={keysChanged} onChanged={() => setDevicesChanged((n) => n + 1)} />
    </div>
  );
}

/**
 * A name the core refused for its length: an entry that is a key takes 40 characters where a device takes 60, and
 * which entry is which is the core's to say, so the field of a row is not shortened here by a guess. A name of more
 * than a key's 40 that came back refused is said to be too long; any other refusal is said as everywhere.
 */
const nameTooLong = (err: unknown, next: string) => (err instanceof ApiError && err.status === 400 && [...next].length > KEY_NAME_MAX ? t("devices.name_too_long", { n: KEY_NAME_MAX }) : null);

function DeviceList({ keysChanged, onChanged }: { keysChanged: number; onChanged: () => void }) {
  const list = useLoad(api.devices, []);
  useEffect(() => {
    if (keysChanged) list.poll();
  }, [keysChanged]);
  const [code, setCode] = useState("");
  const [fail, setFail] = useState<{ id: string; text: string } | null>(null);
  const [waiting, setWaiting] = useState<string | null>(null);
  if (!list.data) return <Loading error={list.error} />;
  // The core says why when the last device with the manage tier would be lowered or revoked.
  const guard = (id: string, p: Promise<unknown>) => {
    setWaiting(id);
    setFail(null);
    return p.then(
      () => {
        setWaiting(null);
        setFail(null);
        list.reload();
        onChanged();
        say(t("common.saved"));
      },
      (err) => {
        setWaiting(null);
        setFail({ id, text: errText(err) });
        list.reload();
      },
    );
  };

  return (
    <>
      <section class="stack">
        <h2>{t("set.devices")}</h2>
        <p class="quiet small">{t("devices.hint")}</p>
        {/* What each permission lets a device do, so the choice below is not a guess (QA #98). */}
        <ul class="tier-legend quiet small" data-testid="tier-legend" aria-label={t("devices.tier")}>
          {TIERS.map((x) => (
            <li key={x} data-tier={x}>
              <b>{t(`tier.${x}`)}</b> · {t(`tier.${x}.desc`)}
            </li>
          ))}
        </ul>
        <p class="quiet small" data-testid="tier-hint">{t("devices.tier_hint")}</p>
        <ul class="rows">
          {list.data.devices.map((d: Device) => (
            <li key={d.id} class="stack tight" data-device={d.id}>
              <div class="row spread wrap">
                <span class="row wrap">
                  <b>{d.name}</b>
                  <span class="quiet small">
                    {d.category === "assistant" ? t("set.assistants") : d.client ? t(`client.${d.client}`) : t("devices.client")}
                    {d.this_device ? ` · ${t("devices.this")}` : ""}
                  </span>
                </span>
                <span class="quiet small">{d.last_used_at ? t("devices.used", { when: ago(d.last_used_at) }) : t("devices.never")}</span>
              </div>
              {d.category === "assistant" ? (
                <p class="quiet small">{(d.steps ?? []).map((s) => t(`step.${s}`)).join(" · ")}</p>
              ) : (
                <label class="row wrap">
                  <span class="quiet small">{t("devices.tier")}</span>
                  <Select value={d.tier} aria-label={`${t("devices.tier")}: ${d.name}`} disabled={waiting !== null} aria-busy={waiting === d.id} onChange={(ev) => guard(d.id, api.updateDevice(d.id, { tier: ev.currentTarget.value as Tier }))}>
                    {TIERS.map((x) => (
                      <option key={x} value={x}>
                        {t(`tier.${x}`)}
                      </option>
                    ))}
                  </Select>
                </label>
              )}
              <div class="row wrap">
                <Rename name={d.name} max={d.category === "assistant" && d.key_id ? KEY_NAME_MAX : 60} onSave={(name) => api.updateDevice(d.id, { name }).then(() => (list.reload(), onChanged()))} refused={nameTooLong} onEdit={() => fail?.id === d.id && setFail(null)} />
                <Revoke
                  question={t("devices.revoke_confirm", { name: d.name })}
                  onRevoke={() =>
                    guard(
                      d.id,
                      api.revokeDevice(d.id).then(() => {
                        if (d.this_device) dropSession();
                      }),
                    )
                  }
                />
              </div>
              {fail?.id === d.id && <p class="bad small" role="alert">{fail.text}</p>}
            </li>
          ))}
        </ul>
      </section>

      <section class="stack tight">
        <h2>{t("devices.approve")}</h2>
        <p class="quiet small">{t("devices.approve_hint")}</p>
        <form
          class="row wrap"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (code.trim()) go(`/approve?code=${encodeURIComponent(code.trim().toUpperCase())}`);
          }}
        >
          <input class="code-input" type="text" value={code} aria-label={t("devices.code")} placeholder={t("devices.code")} autocapitalize="characters" autocomplete="off" onInput={(ev) => setCode(ev.currentTarget.value)} />
          <button class="btn" type="submit" disabled={!code.trim()}>
            {t("common.continue")}
          </button>
        </form>
      </section>
    </>
  );
}

// ---------------------------------------------------------------- my calendar
function MyCalendar() {
  const settings = useLoad(api.settings, []);
  const [theme, setTheme] = useState<"light" | "dark" | "clear">("light");
  const [range, setRange] = useState<"month" | "year">("month");
  const [counts, setCounts] = useState(true);
  const s = settings.data;
  if (!s) return <Loading error={settings.error} />;
  const image = s.calendar_image;
  const address = image.enabled && image.url ? `${image.url}${image.url.includes("?") ? "&" : "?"}theme=${theme}&range=${range}&counts=${counts ? 1 : 0}` : null;
  const [busy, run] = useBusy();
  const turn = (on: boolean) =>
    run("switch", async () => {
      settings.set(await api.updateSettings({ calendar_image_enabled: on }));
      say(t("common.saved"));
    });
  return (
    <div class="stack loose">
      <section class="stack tight">
        <h2>{t("set.calendar")}</h2>
        <p class="quiet small">{t("mycal.hint")}</p>
        <div class="row spread">
          <span>{t("mycal.switch")}</span>
          <Switch on={image.enabled} label={t("mycal.switch")} onChange={turn} />
        </div>
      </section>
      {address && (
        <>
          <section class="stack tight">
            <h3 class="label">{t("mycal.look")}</h3>
            <div class="segments">
              {(["light", "dark", "clear"] as const).map((x) => (
                <button key={x} type="button" aria-pressed={theme === x} onClick={() => setTheme(x)}>
                  {t(`mycal.${x}`)}
                </button>
              ))}
            </div>
            <div class="segments">
              {(["month", "year"] as const).map((x) => (
                <button key={x} type="button" aria-pressed={range === x} onClick={() => setRange(x)}>
                  {t(`mycal.${x}`)}
                </button>
              ))}
            </div>
            <label class="check">
              <input type="checkbox" checked={counts} onChange={(ev) => setCounts(ev.currentTarget.checked)} />
              {t("mycal.counts")}
            </label>
            <img class={`mycal-preview theme-${theme}`} src={address} alt={t("mycal.preview")} />
          </section>
          <section class="stack tight">
            <h3 class="label">{t("mycal.address")}</h3>
            <div class="row wrap">
              <code class="address" data-testid="calendar-address">{address}</code>
              <button class="btn small" type="button" onClick={() => copyText(address)}>
                {t("common.copy")}
              </button>
            </div>
            <div class="row wrap">
              <button
                class="btn quiet small"
                type="button"
                disabled={busy !== null}
                aria-busy={busy === "rotate"}
                onClick={() =>
                  run("rotate", async () => {
                    settings.set(await api.rotateCalendarImage());
                    say(t("common.saved"));
                  })
                }
              >
                {t("mycal.rotate")}
              </button>
              <span class="quiet small">{t("mycal.rotate_hint")}</span>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- notifications
function Notify() {
  const settings = useLoad(api.settings, []);
  // This device as the core has it, and whether the subscription this browser holds is the one the core was given
  // for it (`receivesHere`). Read once what a load of the page puts right by itself is over, so the sentence is
  // about how things were left. A key that cannot be read is a read that failed, like any other here.
  const here = useLoad(async () => {
    const known = session.get().device;
    if (known) await settleOnLoad(known);
    const { device } = await api.me();
    return { device, receives: await receivesHere(device) };
  }, []);
  // Whether notifications that were on stopped reaching this device, as a load of the page left it or a press
  // changed it; and what a press came to. A press on the shell's strip (on another page) counts here too: the device
  // is read again.
  const stopped = useStore(broken);
  const said = useStore(pressed);
  const on = useStore(turnedOn);
  // What the browser said at the last look (the load, a press once it was answered, the page back at the front): the
  // same reading the shell's strip is drawn from, so the two never differ, and this column is drawn anew when a look
  // finds the browser saying something else.
  const support = useStore(browserSays);
  const pressedTimes = useStore(presses);
  const read = useRef(pressedTimes);
  useEffect(() => {
    if (pressedTimes === read.current) return;
    read.current = pressedTimes;
    here.reload();
  }, [pressedTimes]);
  const [busy, turnOn] = useTurnOn(here.data?.device ?? null, "settings");
  // "Back on" is said once, in one place. Drawn here, it is this page's own (`backSaidInSettings`, below) and is over
  // when this page is left, whatever is left of its few seconds: it does not go on to the strip of the page gone to
  // next, and is not said again on coming back. The sentence that the user told the browser no, from a press on this
  // page, is this page's own too: not closed, it ends when the page is left, and coming back the page says how the
  // device is (`endsWithSettings`). Nothing else is touched by leaving, and nothing at all by entering.
  const saidBack = useRef<Pressed | null>(null);
  useEffect(
    () => () => {
      if (endsWithSettings(pressed.get(), saidBack.current)) pressed.set(null);
    },
    [],
  );
  const s = settings.data;
  if (!s || !here.data) return <Loading error={settings.error ?? here.error} />;
  // A press that has just put notifications on is taken at its word until the device has been read again.
  const registered = (here.data.receives || on) && support === "granted";
  // What a press came to is said here wherever the button was, and so is "back on" after the load that connected by
  // itself: the shell's strip is not drawn on this page, so nothing else would say it.
  const mine = saidAt("settings", said);
  const back = mine === "back" && registered;
  if (back && said) saidBack.current = backSaidInSettings(said);
  // An iPhone whose system is older than 16.4 has no notifications at all, in a browser tab or opened from the main
  // screen: one sentence says to update it, and one more where what is ready can be read meanwhile, in place of the
  // sentences about a browser that does not support them.
  const tooOld = support === "unsupported" && iphoneTooOld(navigator.userAgent);
  // Any other iPhone, and an iPad, in a browser tab has none until the app is on its main screen: one sentence says
  // that, naming the device, in place of the same sentences. Opened from the main screen, and every other browser
  // (a Mac is not an iPad), are told what they were told before. Which device this is, is told in one way
  // everywhere: `platformOf`.
  const apple = platformOf(navigator.userAgent, navigator.maxTouchPoints) === "iphone";
  const addFirst = support === "unsupported" && apple && !tooOld && !runsInstalled();
  // Which browser that tab is (`tabBrowserOf`). Safari: that notifications arrive only in the app opened from its
  // icon on the main screen, the three steps to get there, which are Safari's own, and where what is ready can be
  // read meanwhile. A page opened inside another app: to open the app in Safari first, and the same last line. Any
  // other browser: the one sentence from before, and nothing under it.
  const tab = addFirst ? tabBrowserOf(navigator.userAgent) : null;
  const ipad = isIpad(navigator.userAgent, navigator.maxTouchPoints);
  // What is said about this device, and which button goes with it:
  // - it had notifications on and they stopped: the sentence and the button of the shell's strip; when the browser
  //   does not allow them, where they are turned on and that they then connect by themselves, with no button, also
  //   after "Got it" on the strip;
  // - the user told the browser no at a press, here or on the strip of the page they came from: one sentence,
  //   until it is closed, for a device that never had them on too (one pressed here also ends when this page is
  //   left);
  // - that sentence was still there when the user came back from the browser's settings, having allowed them: "one
  //   more step" takes the place of "not turned on yet" (of "notifications stopped", for a device that had them on),
  //   and "Connect notifications" the place of the button; nothing else is added (web#187);
  // - they were never on here, or the user said "No thanks" on the strip (`stopped` is null for both): not turned
  //   on yet, with "Notify me"; when the browser does not allow them, that they are not on (not that they were
  //   "turned off": they never were on) and where they are turned on, and then to press "Notify me" (nothing puts
  //   them on by itself for such a device);
  // - otherwise as before: can receive.
  const off = support === "denied";
  const staysOff = mine === "stays_off" && off;
  const again = !!stopped && !off && !registered && support !== "unsupported";
  const oneMore = mine === "one_more" && !off && !registered && support !== "unsupported";
  const sentence = tooOld
    ? t("notify.too_old")
    : tab === "in-app"
      ? t("notify.in_app")
      : tab === "safari"
        ? t(ipad ? "notify.from_icon_ipad" : "notify.from_icon")
        : addFirst
          ? t(ipad ? "notify.add_first_ipad" : "notify.add_first")
          : support === "unsupported"
            ? t("notify.unsupported")
            : registered
              ? t("notify.can")
              : staysOff
                ? settingsSentence("notify.stays_off")
                : off
                  ? settingsSentence(stopped ? "notify.off_here" : "notify.off_here_never")
                  : oneMore
                    ? t("notify.one_more")
                    : again
                      ? t("notify.stopped")
                      : t("notify.not_yet");
  const steps = tab === "safari" ? [t("notify.add_step1"), t("notify.add_step2"), t("notify.add_step3")] : [];
  const more =
    tooOld || tab === "safari" || tab === "in-app" ? [t("notify.too_old_today")] : off && !staysOff && !registered ? offSentences(stopped ? "reconnects" : "press").slice(1) : [];
  return (
    <div class="stack loose">
      <div class="stack tight">
        <h2>{t("set.notify")}</h2>
        <p class="quiet small">{t("notify.hint")}</p>
      </div>
      <div class="cols">
      <section class="stack tight">
        {/* The row is the switch's name and the switch, and nothing else: whatever the switch says, the row is as high
            and the switch is where it was (the sentence about the account used to follow the name here while the switch
            was on, and in English on a phone it took a second line: turning the switch off moved the switch itself up
            by 13 px under the finger; user experience, 2026-12-07). */}
        <div class="row spread">
          <span>{t("notify.switch")}</span>
          <Switch
            on={s.notify}
            label={t("notify.switch")}
            onChange={(on) => {
              // The sentence under the switch follows the switch at once, and goes back if the
              // core refuses (QA #48).
              const before = s;
              settings.set({ ...s, notify: on });
              return api.updateSettings({ notify: on }).then(
                (next) => {
                  settings.set(next);
                  say(t(on ? "notify.turned_on" : "notify.turned_off"));
                },
                (err) => {
                  settings.set(before);
                  sayError(err);
                },
              );
            }}
          />
        </div>
        {/* The switch is the account's and stays as the user set it; what this browser allows, or can do, is this
            device's own, and is said once: under "This device", which comes next, below the switch (on a phone, and
            on a computer too: the column settings are drawn in is too narrow for the two parts side by side). The
            line that said it here as well, for a browser that does not allow notifications and for one that has
            none, is gone (QA #111; cto and user experience, 2026-12-07). */}
        {/* One line under the row says what the account's switch does, on or off, in one place: on, whose switch it
            is; off, that it is off for the account. The line is as high as the taller of the two sentences at this
            width, whichever is shown (the other one is laid under it unseen, from `data-other`, by the style sheet: it
            is not in the page's text and a screen reader does not get it), so turning the switch moves nothing under
            it either: "This device" stays where it is. */}
        <p class="quiet small notify-account" data-other={t(s.notify ? "notify.off" : "notify.all")}>
          {s.notify ? <span data-testid="notify-scope">{t("notify.all")}</span> : <span>{t("notify.off")}</span>}
        </p>
      </section>
      <section class="stack tight">
        <h3 class="label">{t("devices.this")}</h3>
        <State dot={registered ? "solid" : "ring"}>
          <span data-testid="notify-state">{sentence}</span>
        </State>
        {/* The steps are numbered by the list itself: the words carry no number, and a screen reader counts them. */}
        {steps.length > 0 && (
          <ol class="notify-steps quiet small" data-testid="notify-steps">
            {steps.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ol>
        )}
        {more.map((text) => (
          <p key={text} class="quiet small" data-testid="notify-more">
            {text}
          </p>
        ))}
        {/* Said after a press that put notifications back on, or after the load that connected them by itself (the
            browser said "not allowed" the time before), and gone after a few seconds. */}
        {back && (
          <p class="quiet small" data-testid="notify-back" aria-live="polite">
            {t("notify.back_on")}
          </p>
        )}
        {staysOff && (
          <div class="row">
            <button class="link" type="button" onClick={() => pressed.set(null)}>
              {t("notify.got_it")}
            </button>
          </div>
        )}
        {/* The browser's question comes only from this press, never from the page itself. */}
        {!registered && (support === "default" || support === "granted") && (
          <div class="row">
            {oneMore ? (
              <ConnectButton busy={busy} press={turnOn} />
            ) : (
              <button class="btn" type="button" disabled={busy} aria-busy={busy} onClick={turnOn}>
                {t(again ? "notify.reopen" : "notify.me")}
              </button>
            )}
          </div>
        )}
        <NotOnYet />
      </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- account
// Changing the language remounts the whole app (the new language is drawn from the start), so
// the page that asked cannot keep the confirmation itself: it leaves it here for the next mount.
let languageJustChanged = 0;
const takeLanguageChanged = () => {
  const fresh = Date.now() - languageJustChanged < 5000;
  languageJustChanged = 0;
  return fresh;
};

function Account() {
  const settings = useLoad(api.settings, []);
  useStore(session);
  const [fail, setFail] = useState<string | null>(null);
  const [busy, run] = useBusy();
  const [asked, setAsked] = useState<Lang | null>(null);
  // One neutral sentence after the language was changed. What is written in it later is said by the
  // switch below it (QA #18, option 2): by default the item's own language, or this one when it is on.
  const [changed, setChanged] = useState(takeLanguageChanged);
  const s = settings.data;
  if (!s) return <Loading error={settings.error} />;
  let zones: string[] = [];
  try {
    zones = (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf("timeZone");
  } catch {
    /* older browsers */
  }
  if (!zones.includes(s.timezone)) zones = [s.timezone, ...zones];
  // The language belongs to the account: it is the interface's, and the one new analyses and daily
  // digests are written in when "Always use my language" is on (or the item's own cannot be told). It is
  // sent to the core first; the interface follows only once the core has it (QA #18).
  // While the core is asked, the control keeps the choice and one sentence says it is on its way
  // (QA #51): the page never looks finished in the old language.
  const changeLang = (next: Lang) => {
    setAsked(next);
    setChanged(false);
    return run("lang", async () => {
      const saved = await api.updateSettings({ lang: next });
      settings.set(saved);
      const now = session.get();
      if (now.user) session.set({ ...now, user: { ...now.user, lang: saved.lang } });
      languageJustChanged = Date.now();
      setLang(saved.lang);
      setChanged(true);
    }).finally(() => setAsked(null));
  };
  const signOut = () => {
    setFail(null);
    return run("out", () => api.signOut().then(dropSession, (err) => setFail(errText(err))));
  };
  // Short sections sit side by side where the panel has room for two columns (QA #24).
  return (
    <div class="stack loose account" data-testid="account">
      <h2>{t("set.account")}</h2>
      <div class="cols">
        <section class="stack" data-part="prefs">
          <div class="stack tight">
            <label class="stack tight">
              <span class="label">{t("account.language")}</span>
              <Select value={asked ?? s.lang ?? lang()} data-testid="language" disabled={busy !== null} aria-busy={busy === "lang"} onChange={(ev) => changeLang(ev.currentTarget.value as Lang)}>
                <option value="zh">{t("account.lang_zh")}</option>
                <option value="en">{t("account.lang_en")}</option>
              </Select>
            </label>
            {changed && !asked && (
              <p class="small" data-testid="language-changed" role="status">
                {t("account.language_changed")}
              </p>
            )}
            <p class="quiet small" data-testid="language-hint" role="status">{asked ? t("account.language_changing") : t("account.language_hint")}</p>
          </div>
          <div class="stack tight" data-part="always-mine">
            <div class="row spread">
              <span>{t("account.always_mine")}</span>
              <Switch
                on={s.always_my_language}
                label={t("account.always_mine")}
                disabled={busy !== null}
                onChange={(on) => {
                  // The sentence under the switch follows it at once, and goes back if the core refuses.
                  const before = s;
                  settings.set({ ...s, always_my_language: on });
                  return api.updateSettings({ always_my_language: on }).then(
                    (next) => {
                      settings.set(next);
                      say(t(on ? "account.always_mine_turned_on" : "account.always_mine_turned_off"));
                    },
                    (err) => {
                      settings.set(before);
                      sayError(err);
                    },
                  );
                }}
              />
            </div>
            <p class="quiet small" data-testid="always-mine-hint">{s.always_my_language ? t("account.always_mine_on") : t("account.always_mine_off")}</p>
          </div>
          <label class="stack tight">
            <span class="label">{t("account.timezone")}</span>
            <Select
              value={s.timezone}
              data-testid="timezone"
              disabled={busy !== null}
              aria-busy={busy === "zone"}
              onChange={(ev) => {
                const timezone = ev.currentTarget.value;
                void run("zone", async () => {
                  const next = await api.updateSettings({ timezone });
                  settings.set(next);
                  // The rest of the app shows days and times in this zone from now on.
                  const now = session.get();
                  if (now.user) session.set({ ...now, user: { ...now.user, timezone: next.timezone } });
                  refresh.set((n) => n + 1);
                  say(t("common.saved"));
                });
              }}
            >
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </Select>
          </label>
        </section>
        <div class="stack loose">
          {/* A device with the manage tier has its Account here, so the standing way to install is here too. */}
          <InstallSection heading="h3" />
          <section class="stack tight" data-part="session">
            <h3 class="label">{t("account.session")}</h3>
            <div class="row">
              <button class="btn quiet" type="button" disabled={busy !== null} aria-busy={busy === "out"} onClick={signOut}>
                {t("account.sign_out")}
              </button>
            </div>
            <p class="quiet small">{t("account.sign_out_hint")}</p>
            {fail && <p class="bad small" role="alert">{fail}</p>}
          </section>
          <YourData timeZone={s.timezone} storage={s.storage} />
        </div>
      </div>
      <DeleteAccount email={s.email} />
    </div>
  );
}

/** The account's data as files: everything as JSON, and all notes as one Markdown file (QA #25). */
function YourData({ timeZone, storage }: { timeZone: string; storage: Settings["storage"] }) {
  const [busy, run] = useBusy();
  const [done, setDone] = useState<string | null>(null);
  const saved = (name: string) => {
    setDone(name);
    say(t("account.downloaded", { name }));
  };
  const data = () =>
    run("data", async () => {
      const name = exportFileName(localDate(timeZone));
      downloadText(name, await api.exportData(), "application/json");
      saved(name);
    });
  // The notes file is made here, in the browser, from the same export.
  const notes = () =>
    run("notes", async () => {
      const doc = JSON.parse(await api.exportData()) as ExportDoc;
      if (!doc.notes?.length) return say(t("account.no_notes"));
      const name = notesFileName(localDate(timeZone));
      const labels = {
        heading: t("nav.notes"),
        date: t("export.date"),
        assistant: t("export.assistant"),
        byUser: t("notes.by_user"),
        from: t("export.from"),
        sources: t("notes.sources"),
        digestOf: (day: string) => t("notes.from_digest", { day }),
      };
      downloadText(name, notesMarkdown(doc, labels, timeZone), "text/markdown");
      saved(name);
    });
  return (
    <section class="stack tight" data-part="data" data-testid="your-data">
      <h3 class="label">{t("account.data")}</h3>
      <StorageUsed storage={storage} apart />
      <p class="small" data-testid="data-in">{t("account.data_in")}</p>
      <p class="quiet small" data-testid="data-out">{t("account.data_out")}</p>
      <div class="row wrap">
        <button class="btn quiet" type="button" data-testid="download-data" disabled={busy !== null} aria-busy={busy === "data"} onClick={data}>
          {t("account.download_data")}
        </button>
        <button class="btn quiet" type="button" data-testid="download-notes" disabled={busy !== null} aria-busy={busy === "notes"} onClick={notes}>
          {t("account.download_notes")}
        </button>
      </div>
      <p class="quiet small">{t("account.notes_hint")}</p>
      {done && (
        <p class="small" role="status" data-testid="downloaded">
          {t("account.downloaded", { name: done })}
        </p>
      )}
    </section>
  );
}

const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Deleting the account: red, because it loses data. The button works only once the account's
 * email is typed. A core that does not say the email (an older one) is asked to compare instead.
 */
function DeleteAccount({ email }: { email?: string }) {
  const [typed, setTyped] = useState("");
  const [busy, run] = useBusy();
  const [fail, setFail] = useState<string | null>(null);
  const matches = email ? sameEmail(typed, email) : /^\S+@\S+\.\S+$/.test(typed.trim());
  const remove = (ev: Event) => {
    ev.preventDefault();
    if (!matches) return;
    setFail(null);
    void run("delete", async () => {
      try {
        await api.deleteAccount(typed.trim());
      } catch (err) {
        setFail(errText(err));
        return;
      }
      // Nothing of the session stays in this browser; the sign-in page says what happened.
      accountDeleted.set(true);
      dropSession();
      go("/", true);
    });
  };
  return (
    <form class="stack danger-zone" data-part="delete" data-testid="delete-account" onSubmit={remove}>
      <div class="stack tight">
        <h3 class="bad">{t("account.delete")}</h3>
        <p class="bad" data-testid="delete-what">{t("account.delete_what")}</p>
        <p class="small">{t("account.delete_first")}</p>
      </div>
      <label class="stack tight">
        <span class="label">{t("account.delete_email")}</span>
        {/* A plain text field on purpose: the browser must not fill the address in for the user. */}
        <input type="text" inputMode="email" name="confirm_email" autocomplete="off" autocapitalize="off" spellcheck={false} value={typed}
          onInput={(ev) => {
            setTyped(ev.currentTarget.value);
            // What the core refused was about the address as it was typed then (QA #33).
            setFail(null);
          }}
        />
      </label>
      {typed.trim() !== "" && !matches && <p class="quiet small" data-testid="delete-mismatch">{t("account.delete_mismatch")}</p>}
      {fail && <p class="bad small" role="alert">{fail}</p>}
      <div class="row">
        <button class="btn danger" type="submit" data-testid="delete-confirm" disabled={!matches || busy !== null} aria-busy={busy === "delete"}>
          {t("account.delete")}
        </button>
      </div>
    </form>
  );
}
