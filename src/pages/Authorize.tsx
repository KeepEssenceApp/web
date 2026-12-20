import { useState } from "preact/hooks";
import { ApiError, api } from "../api";
import { Loading } from "../components/ui";
import { t } from "../i18n";
import { lastClause } from "../last-clause";
import { errText, useLoad } from "../lib";
import { isLoopback } from "../loopback";
import { canManage } from "../session";
import type { AssistantKind, AuthorizationRequest, Step } from "../types";
import { Standalone } from "./Approve";

const ALL: Step[] = ["analysis", "digest", "deep_read", "deep_dive"];

/**
 * A sentence with its last clause kept whole (web#529). Where a line is too short for the sentence, the break is
 * after the first clause's mark and the last clause goes down together, instead of its last character or two. The
 * characters are the dictionary's own, none added and none left out: the paragraph reads as the sentence does.
 */
function LastClauseWhole({ sentence }: { sentence: string }) {
  const [first, last] = lastClause(sentence);
  return (
    <>
      {first}
      {last ? <span class="last-clause">{last}</span> : null}
    </>
  );
}

/** The allow page an assistant opens: who, where the content goes, which steps. */
export function Authorize({ request }: { request: string }) {
  const req = useLoad(() => api.authRequest(request), [request]);
  if (!canManage()) return <Standalone><p class="sentence">{t("authorize.need_manage")}</p></Standalone>;
  return (
    <Standalone>
      <h1>{t("authorize.title")}</h1>
      {req.data ? (
        <Form request={request} r={req.data} />
      ) : (
        <>
          <Loading error={req.error} />
          {req.status === 410 && <GoneNext />}
        </>
      )}
    </Standalone>
  );
}

/**
 * The request is gone: it lapsed, was refused or was used already. The core says so in one sentence; this says where
 * to start again. Not a link: which product the person is connecting is not known here, and Today is not a way back.
 */
function GoneNext() {
  return <p class="sentence" data-testid="authorize-gone-next">{t("authorize.gone_next")}</p>;
}

function Form({ request, r }: { request: string; r: AuthorizationRequest }) {
  const asked = r.steps_requested.length ? ALL.filter((s) => r.steps_requested.includes(s)) : ALL;
  const [name, setName] = useState(r.client_name.slice(0, 40));
  const [kind, setKind] = useState<AssistantKind>(asked.length === 1 && asked[0] === "deep_dive" ? "chat" : "scheduled");
  const [steps, setSteps] = useState<Step[]>(asked);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [going, setGoing] = useState(false);
  // A chat assistant can only deep dive.
  const offered: Step[] = kind === "chat" ? ["deep_dive"] : asked;
  const chosen = steps.filter((s) => offered.includes(s));

  async function decide(allow: boolean) {
    setBusy(true);
    setFail(null);
    setGone(false);
    try {
      const res = await api.decide(request, allow ? { allow, name: name.trim(), kind, steps: chosen } : { allow });
      setGoing(true);
      location.assign(res.redirect_to);
    } catch (err) {
      setFail(errText(err));
      setGone(err instanceof ApiError && err.status === 410);
      setBusy(false);
    }
  }
  if (going) return <p class="sentence">{t("authorize.going")}</p>;

  return (
    <form
      class="stack"
      onSubmit={(ev) => {
        ev.preventDefault();
        void decide(true);
      }}
    >
      <p class="who">{t("authorize.wants", { name: r.client_name })}</p>
      {/* A program on this machine (web#523): its address and port mean nothing to the person, a sentence says where.
          On a narrow page that sentence breaks between its two clauses (web#529). */}
      <p class="sent-to" data-testid="sent-to">
        {isLoopback(r.redirect_host) ? <LastClauseWhole sentence={t("authorize.sent_to.loopback")} /> : t("authorize.sent_to", { host: r.redirect_host })}
      </p>
      <label>
        <span class="label">{t("authorize.name")}</span>
        <input type="text" value={name} maxLength={40} required onInput={(ev) => setName(ev.currentTarget.value)} />
      </label>
      <fieldset class="options">
        <legend class="label">{t("authorize.kind")}</legend>
        {(["scheduled", "chat"] as const).map((k) => (
          <label class="option" key={k}>
            <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />
            <span>{t(`authorize.${k}`)}</span>
          </label>
        ))}
      </fieldset>
      <fieldset class="options">
        <legend class="label">{t("authorize.steps")}</legend>
        {offered.map((s) => (
          <label class="option" key={s}>
            <input
              type="checkbox"
              value={s}
              checked={chosen.includes(s)}
              onChange={(ev) => setSteps(ev.currentTarget.checked ? [...steps, s] : steps.filter((x) => x !== s))}
            />
            <span>{t(`step.${s}`)}</span>
          </label>
        ))}
      </fieldset>
      {fail && <p class="bad small" role="alert">{fail}</p>}
      {fail && gone && <GoneNext />}
      <div class="row">
        <button class="btn" type="submit" disabled={busy || !name.trim() || !chosen.length}>
          {t("approve.allow")}
        </button>
        <button class="btn quiet" type="button" disabled={busy} onClick={() => decide(false)}>
          {t("approve.refuse")}
        </button>
      </div>
    </form>
  );
}
