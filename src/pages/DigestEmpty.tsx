// A day of the daily digest's page that has no digest to show (ticket 904): one sentence in large type, one that
// says why, and something to press. Four kinds: a day that has none, today whose digest is not written yet, an
// account that has none at all, and a day that could not be read. The rules a digest is made by are not repeated
// here (they are folded into every digest, `digest.scope_body`), nor is the name of a time zone.
import { api } from "../api";
import { useDigestWriter } from "../components/TodayLine";
import { Icon } from "../components/ui";
import { ago, dayAndWeekdayShort, dayName, lang, t } from "../i18n";
import { assistantName } from "../assistant-name";
import { useLoad } from "../lib";
import { canManage, refresh } from "../session";
import { useStore } from "../store";
import type { Status } from "../types";

/** The hour after which the day's digest is written, in the user's time zone (the product's rule). */
export const DIGEST_TIME = "21:00";

/** `day`: that day has no digest; `today`: today's is not written; `all`: there is no digest at all; `failed`: the day could not be read. */
export type EmptyKind = "day" | "today" | "all" | "failed";

/** Which kind a day without a digest is. `asked`: the day in the address ("latest": none named). */
export const emptyKindOf = (asked: string, today: string): Exclude<EmptyKind, "failed"> => (asked === "latest" ? "all" : asked === today ? "today" : "day");

/** The sentence in large type, which is also all the list's column says where the rest is beside it. */
export function emptySentence(kind: EmptyKind, status: Status | undefined): string {
  if (kind === "failed") return t("digest.load_failed");
  if (kind === "all") return t("digest.none");
  if (kind === "day") return t("digest.none_day");
  return t(status?.no_digest_reason === "nothing_analysed" ? "digest.today_off" : "digest.today_none");
}

/** A desk under the sun: no digest for a day, and none at all. */
const DESK = ["M10 78h112M24 78V52h84v26M40 52V30h34v22M80 52l6-14h14l4 14", "M48 38h18M48 44h12", "M97 22a7 7 0 1 0 14 0a7 7 0 1 0-14 0", "M104 9v-4M117 22h4M113 13l3-3"];
/** A moon over a line: today's is not written yet. */
const NIGHT = ["M92 46A26 26 0 0 1 60 16 26 26 0 1 0 92 46z", "M100 18l1.6 4.4L106 24l-4.4 1.6L100 30l-1.6-4.4L94 24l4.4-1.6zM22 30v6M19 33h6M112 60v6M109 63h6", "M14 84h104"];

function Art({ of }: { of: string[] }) {
  return (
    <svg class="digest-art" viewBox="0 0 132 96" width="132" height="96" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
      {of.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/**
 * `asked`: the day in the address ("latest": none named). `day`: the calendar's day it stands for. `retry`: reads the
 * day again, for the kind that could not be read.
 */
/**
 * `phone`: drawn on a phone's page, under the row that turns the days. The day in the button that leads to the
 * latest digest is then written as that row writes it, in English with the month short, "Tue 15 Dec" (ticket 985,
 * user experience ticket 970 c8281928623). In Chinese the button's words are as they were.
 */
export function DigestEmpty({ kind, status, retry, phone = false }: { kind: EmptyKind; status: Status | undefined; retry?: () => void; phone?: boolean }) {
  // Why today's is not written. With no digest at all one reason is said as well: that no assistant is set to write
  // one, since then none ever comes (ticket 904, c8238773691).
  const reason = kind === "today" ? (status?.no_digest_reason ?? null) : kind === "all" && status?.no_digest_reason === "no_assistant" ? "no_assistant" : null;
  // Who writes it, by name, while it is due: never "no assistant has come" (QA #29).
  const writer = useDigestWriter(kind === "today" ? status : undefined);
  const tick = useStore(refresh);
  // Today's analyses: what tonight's digest would be made from.
  const analysed = useLoad(async () => (kind === "today" ? (await api.today()).filter((i) => i.analysis).length : 0), [tick, kind]);
  const earlier = useLoad(() => (kind === "all" || kind === "failed" ? Promise.resolve(null) : api.digests(1)), [tick, kind]);
  const latest = earlier.data?.digests[0]?.day;
  const n = analysed.data;
  const time = DIGEST_TIME;

  let why: string | null = null;
  if (kind === "failed") why = t("digest.load_failed_more");
  else if (kind === "all") why = reason === "no_assistant" ? t("digest.today.no_assistant") : t("digest.none_body", { time });
  else if (kind === "day") why = t("digest.none_day_why");
  else if (reason === "nothing_analysed") why = t("digest.today.nothing_analysed");
  else if (reason === "no_assistant") why = t("digest.today.no_assistant");
  else if (n === undefined) why = null;
  else if (reason === "not_yet_time") why = n > 0 ? t("digest.today.not_yet_time", { time, n }) : t("digest.today.not_yet_time_0", { time });
  else if (reason === "waiting_for_assistant") why = writer ? t("digest.today.waiting_for", { time, n, name: assistantName(writer.name) }) : t("digest.today.waiting", { time, n });

  // What can be pressed, the first one the main one.
  const ways: { key: string; href?: string; press?: () => void; icon?: "retry" | "stack" | "moon" | "left"; words: string }[] = [];
  if (kind === "failed") ways.push({ key: "retry", press: retry, icon: "retry", words: t("notes.retry") });
  if (kind === "all") {
    if (reason === "no_assistant" && canManage()) ways.push({ key: "settings", href: "/assistants", words: t("status.open") });
    ways.push({ key: "today", href: "/", icon: "stack", words: t("digest.none_go") });
  }
  if (kind === "today") {
    if (reason === "no_assistant" && canManage()) ways.push({ key: "settings", href: "/assistants", words: t("status.open") });
    ways.push({ key: "today", href: "/", icon: "stack", words: n !== undefined && n > 0 ? t("digest.meanwhile_n", { n }) : t("digest.meanwhile") });
  }
  if ((kind === "day" || kind === "today") && latest) ways.push({ key: "latest", href: `/digest/${latest}`, icon: kind === "day" ? "moon" : "left", words: t("digest.latest", { day: phone && lang() === "en" ? dayAndWeekdayShort(latest) : dayName(latest) }) });
  if (kind === "day" && earlier.data && !latest) ways.push({ key: "today", href: "/", icon: "stack", words: t("digest.none_go") });

  return (
    <div class="digest-empty" data-testid="digest-empty" data-kind={kind} data-reason={reason ?? undefined}>
      {kind !== "failed" && <Art of={kind === "today" ? NIGHT : DESK} />}
      <p class="digest-empty-big" data-testid="digest-none">{emptySentence(kind, status)}</p>
      {why && <p class="digest-empty-why" data-testid="digest-why">{why}</p>}
      {reason === "waiting_for_assistant" && writer && (writer.state === "working" || writer.last_seen_at) && (
        <p class="quiet small" data-testid="digest-writer">
          {writer.state === "working" ? t("digest.writer_working", { name: assistantName(writer.name) }) : t("digest.writer_came", { name: assistantName(writer.name), when: ago(writer.last_seen_at) })}
        </p>
      )}
      <div class="digest-empty-ways">
        {ways.map((w, i) =>
          w.href ? (
            <a class={`btn${i ? " quiet" : ""}`} key={w.key} href={w.href} data-way={w.key}>
              {w.icon && <Icon name={w.icon} />}
              {w.words}
            </a>
          ) : (
            <button class={`btn${i ? " quiet" : ""}`} key={w.key} type="button" data-way={w.key} onClick={w.press}>
              {w.icon && <Icon name={w.icon} />}
              {w.words}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
