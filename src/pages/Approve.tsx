import { useEffect, useRef, useState } from "preact/hooks";
import { ApiError, api } from "../api";
import { DROPPED_READ_MS, browserShared, newerAddress, noteOpened, takesNoPress, takesPressAt, tooLateToHear } from "../approve-latest";
import { SavedAfterAllow } from "../components/InstallEntry";
import { Loading, Logo } from "../components/ui";
import { t } from "../i18n";
import { errText, useFront, useLoad } from "../lib";
import { go, useRoute } from "../router";
import { canManage } from "../session";
import { SIMPLE_TIER, afterDrop, choiceNotes, expiredWords, refusedWords, shortcutReturnUrl, shortcutText, simpleApproval, updatedWords, type DroppedRead, type RefusedWords, type UpdatedWords } from "../shortcut-return";
import type { Tier } from "../types";

const ORDER: Tier[] = ["save", "read", "manage"];

/** The sentence of the short page once "Refuse" was pressed, by what the shortcut that asked does with a refusal. */
const REFUSED = { before: "approve.shortcut_refused_before", all: "approve.shortcut_refused", some: "approve.shortcut_refused_keep" } as const satisfies Record<RefusedWords, string>;

/** The sentence for a press that was not carried out because the page took a newer address at that moment, by what there is to read under the buttons after it. */
const UPDATED = { plain: "approve.shortcut_updated", refuse: "approve.shortcut_updated_refuse", both: "approve.shortcut_updated_both" } as const satisfies Record<UpdatedWords, string>;
/** The two that are a "Refuse"'s own, short of "everything waiting is still here": for when the core has not said that the code still waits. */
const UPDATED_UNSURE = { refuse: "approve.shortcut_updated_refuse_unsure", both: "approve.shortcut_updated_both_unsure" } as const satisfies Record<Exclude<UpdatedWords, "plain">, string>;

/** How far below the top of the page's frame what is in it starts: the frame's own margin, and half of what the screen has left over when the page is shorter than it. */
const startOf = (frame: HTMLElement | null): number | null => {
  const first = frame?.firstElementChild;
  return frame && first ? first.getBoundingClientRect().top - frame.getBoundingClientRect().top : null;
};

/** A manage device allows one of our own clients by its short code. `shortcut`: the iPhone shortcut
 * that opened this page and is to be run back once it is allowed (internal-qa#132). `build`: the build
 * number that shortcut says in the address, if it says one; it picks words and nothing else.
 * `keep`: that shortcut says in the address that the phone also holds things this page does not decide
 * (web#148); it picks the words on the refusing side of the short page and nothing else. */
export function Approve({ code, shortcut = null, build = null, keep = false }: { code: string; shortcut?: string | null; build?: number | null; keep?: boolean }) {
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
  return <Decide key={`${code}:${attempt}`} code={code} shortcut={shortcut} build={build} keep={keep} again={() => setAttempt((n) => n + 1)} />;
}

/** The core's answer for a short code that is not there to be answered: never made, answered already, or past its ten minutes. */
const gone = (status: number) => status === 404 || status === 410;

function Decide({ code, shortcut, build, keep, again }: { code: string; shortcut: string | null; build: number | null; keep: boolean; again: () => void }) {
  const req = useLoad(() => api.codeRequest(code), [code]);
  const [tier, setTier] = useState<Tier | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const r = req.data;
  // The short page, and the way back to Shortcuts after it: only for the save-only request of our own
  // shortcut that opened this page itself. The core's answer decides it, not the address alone.
  const fromShortcut = shortcut !== null;
  const simple = simpleApproval(fromShortcut, r);
  const back = simple && shortcut ? shortcutReturnUrl(shortcut, code) : null;
  const [returning, setReturning] = useState(false);
  // When "Allow" was pressed for the shortcut's own save: what comes in after it is that save.
  const [allowedAt, setAllowedAt] = useState("");
  // The short page's code turned out to be answered already, or too old, when a button was pressed.
  const [lapsed, setLapsed] = useState(false);
  // "Refuse" was pressed on the short page and the core took it.
  const [refused, setRefused] = useState(false);
  // The last press was not carried out, because the page took a newer address at that moment: which button it was, and
  // which words of a refusal the page had then. A "Refuse" whose words changed with the address has a sentence of its
  // own; every other such press is asked for once more in one sentence. `read`: what the core has said since of
  // whether the code is still there to be answered. While it is being asked, the page says only the plain sentence: the
  // one of its own says that what was waiting is still there, which is not true of a code that was refused on another
  // page (user experience, 2026-12-06: what is shown before the answer is back must be true whatever the answer is).
  const [updated, setUpdated] = useState<{ button: "allow" | "refuse"; refusal: RefusedWords; read: DroppedRead } | null>(null);
  // How many presses were dropped: an answer of the core is for the press it was asked at.
  const drops = useRef(0);
  // When that press was, by the page's own clock, and when the page put the sentence that is the press's own in the
  // plain one's place: after each of the two neither button takes a press for a moment.
  const dropped = useRef<number | null>(null);
  const swapped = useRef<number | null>(null);
  // How many presses have been carried out: what the core says of the code after a dropped press is listened to only
  // if none was carried out in the meantime.
  const carried = useRef(0);
  // The end of the time the page waits for what the core says after a dropped press; not kept past the page.
  const waiting = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(waiting.current), []);
  // The same end, for when the page has been behind something else: there its clock may not ring in time.
  const overdue = useRef<(() => void) | null>(null);
  // Drawn again when the time is up after which the buttons take a press, and when the page is back in front.
  const [looked, look] = useState(0);
  // The page's frame, and where what is in it started when a press was dropped. From then on, until the page is
  // answered, it starts there: what the page says about that press makes the box longer downwards only, and the two
  // buttons stay under the finger that pressed.
  const frame = useRef<HTMLElement>(null);
  const [held, setHeld] = useState<number | null>(null);
  // What a refusal does differs with the shortcut's build and with what the phone says it holds, and the words with it.
  const refusal = refusedWords(build, keep);

  // The same code can be open in more than one tab, each with what the shortcut said when it opened that one. Until it
  // is answered, this page takes the address the page was last opened with in this browser, so that the words under
  // the buttons are the newest ones: when it is opened, when it comes back to the front, and when a button is pressed.
  const route = useRoute();
  const here = route.path + route.search;
  // Not while an answer is on its way either: what the page then says is of the words that were under the button.
  const undecided = fromShortcut && !done && !lapsed && !busy;
  /** Goes to the address the page was last opened with, when that is another one. Says whether it did. */
  const turned = () => {
    const shared = undecided ? browserShared() : null;
    const newer = shared && newerAddress(code, here, shared);
    // The reader went nowhere: the page stays scrolled where it is.
    if (newer) go(newer, true, true);
    return !!newer;
  };
  useEffect(() => {
    const shared = fromShortcut ? browserShared() : null;
    if (shared) noteOpened(code, here, shared);
    turned();
  }, [code, here]);
  useFront(undecided, turned);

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
    carried.current += 1;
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
  // From r7.6 on the short page says under each button what pressing it does to what waits on the phone.
  const lines = simple ? choiceNotes(refusal) : null;
  const notes = lines !== null;
  // A page that has just taken a newer address does not carry the press out: the words under the buttons may have
  // changed with it, and the press was for the old ones. To the one who pressed it looks as if nothing happened, so the
  // page says, right at the buttons, that it has changed and asks for the press once more. The next press takes that
  // sentence away again; a page that is answered does not draw it.
  // A tap that follows the dropped one at once is of the same touch, not an answer to the new words: for a moment
  // neither button takes a press, and nothing on the page moves.
  // What the page does about the dropped press now: which sentence, and whether the buttons are held for longer than
  // that moment. They are while the core is being asked about a "Refuse" whose effect has changed: the plain sentence,
  // which is all the page may say until then, asks for the press once more, and a "Refuse" given on it would be carried
  // out the changed way before the reader was told that it changed (user experience, 2026-12-06).
  const own = updated ? updatedWords(updated.button, updated.refusal, refusal, simple) : "plain";
  const drop = updated && afterDrop(own, updated.read);
  // When the two buttons take a press again, by the page's own clock (null: not before the core's word is in), and
  // whether they take none as the page is drawn now. A press goes by what is drawn: while they take none both are
  // fainter, where and as large as they were and with the same words, and they are as before the moment they take one
  // (user experience, 2026-12-06). Four seconds at the longest: three for the core, one after the sentence changed.
  const free = updated && dropped.current !== null ? takesPressAt(dropped.current, own !== "plain", drop?.holds ? null : swapped.current ?? dropped.current) : 0;
  const quiet = takesNoPress(performance.now(), free);
  useEffect(() => {
    if (!quiet || free === null) return;
    const ring = window.setTimeout(() => look((n) => n + 1), Math.max(0, free - performance.now()));
    return () => window.clearTimeout(ring);
  }, [quiet, free, looked]);
  // A page that was behind something else may not have heard its clocks in time. Back in front it makes up for both,
  // by the clock that kept going (cto, web#155 c7452641698 pt 2): it stops waiting for the core if that is over, and
  // is drawn again, which lets the buttons go if their time is up.
  useFront(updated !== null && !done, () => {
    overdue.current?.();
    look((n) => n + 1);
  });
  const press = (button: "allow" | "refuse", act: () => Promise<string>) => {
    // Not taken at all: nothing is done, the core is not asked again, the sentence stays, and it is no dropped press.
    if (quiet) return;
    // Measured before the page changes: where it starts now is where it is to stay.
    const start = held ?? startOf(frame.current);
    const newer = turned();
    dropped.current = newer ? performance.now() : null;
    swapped.current = null;
    overdue.current = null;
    setUpdated(newer ? { button, refusal, read: "asking" } : null);
    if (!newer) return run(act());
    setHeld(start);
    // The page whose address this one has just taken may be where the code was answered. The core is asked once.
    // - The code is not there to be answered any more: this is the page that says so, at once, instead of one that
    //   asks for a press which can only fail.
    // - It still waits: from now on the page says the sentence that is this press's own, whole.
    // - Anything else (too many asks, no connection), and no answer in the time the page waits: the sentence that is
    //   this press's own, short of "what was waiting is still there", which the page does not know.
    // The first of the two to come settles it, the core's answer or the end of that time; what comes after is not
    // listened to, a late "it still waits" no more than anything else. Nor is an answer that comes after a press was
    // carried out or after another press was dropped.
    // Asked only here, never when the page comes back to the front: reading, allowing and refusing share one
    // allowance of asks per account.
    const [then, mine, asked] = [carried.current, ++drops.current, performance.now()];
    let settled = false;
    const settle = (answer: "waits" | "unknown" | "gone") => {
      if (settled) return;
      settled = true;
      if (carried.current !== then || drops.current !== mine) return;
      overdue.current = null;
      if (answer === "gone") return setLapsed(true);
      swapped.current = performance.now();
      setUpdated((was) => was && { ...was, read: answer });
    };
    const inTime = () => !tooLateToHear(performance.now(), asked);
    api.codeRequest(code).then(
      () => settle(inTime() ? "waits" : "unknown"),
      (err) => settle(inTime() && err instanceof ApiError && gone(err.status) ? "gone" : "unknown"),
    );
    window.clearTimeout(waiting.current);
    waiting.current = window.setTimeout(() => settle("unknown"), DROPPED_READ_MS);
    overdue.current = () => {
      if (!inTime()) settle("unknown");
    };
  };
  // Which sentence: when "Refuse" was pressed and what a refusal does is no longer what the page said then, the
  // sentence says so and sends the reader to the small print that changed; otherwise it only asks for the press again.
  const saidKey = !drop || drop.words === "plain" ? UPDATED.plain : drop.still ? UPDATED[drop.words] : UPDATED_UNSURE[drop.words];
  const said = updated && drop && !done && (
    <p class="approve-updated" role="status" data-testid="approve-updated" data-words={drop.words} data-read={updated.read}>
      {t(saidKey)}
    </p>
  );
  // On the short page the two buttons are two equal columns, each as wide as its half, whatever the build; the full
  // page keeps its row of two buttons at their own width.
  const buttons = (
    <>
      <div class={simple ? "approve-choices" : "row"}>
        <button class="btn" type="button" disabled={busy} aria-disabled={quiet || undefined} aria-describedby={notes ? "approve-allow-note" : undefined} onClick={() => press("allow", allow)}>
          {t("approve.allow")}
        </button>
        <button
          class="btn quiet"
          type="button"
          disabled={busy}
          aria-disabled={quiet || undefined}
          aria-describedby={notes ? "approve-refuse-note" : undefined}
          onClick={() =>
            press("refuse", () =>
              api.denyCode(code).then(() => {
                setRefused(simple);
                return t("approve.refused");
              }),
            )
          }
        >
          {t("approve.refuse")}
        </button>
        {/* Right under the two buttons and across both columns, above what is under them. */}
        {simple && said}
        {lines && <span class="quiet small" id="approve-allow-note" data-testid="approve-allow-note">{t(lines.allow)}</span>}
        {lines && <span class="quiet small" id="approve-refuse-note" data-testid="approve-refuse-note">{t(lines.refuse)}</span>}
      </div>
      {!simple && said}
    </>
  );
  const after = !!(done && returning && back);
  return (
    // The route from the shortcut is read on a phone: on the narrowest ones every page of it keeps the same, smaller margin.
    // Held where it started once a press was dropped, while the two buttons are there; a page that is answered is in
    // the middle of the screen again.
    <Standalone snug={fromShortcut} frame={frame} start={done || expired ? null : held}>
      {!after && title}
      {expired ? (
        // A plain sentence, not an error: nothing was done wrong. It promises nothing about what is not saved: what is
        // saved is in Today or in a daily digest, what is in neither is saved again. Two ways on, to those two places.
        <div class="stack" role="status" data-testid="approve-expired" data-words={words}>
          <p class="sentence">{t(words === "queued" ? "approve.shortcut_expired" : "approve.shortcut_expired_before")}</p>
          <a class="btn install-button" href="/" data-testid="approve-expired-see">
            {t("approve.shortcut_today")}
          </a>
          {/* Today lists only what no daily digest has taken yet, and this page may have stood open for days: the
              lighter button leads to the newest daily digest, from which each earlier one is reached. */}
          <a class="btn quiet install-button" href="/digest" data-testid="approve-expired-digest">
            {t("today.open_digest")}
          </a>
        </div>
      ) : done && returning && back ? (
        // Until the item is seen to have come in, what was here; then "saved" in its place, as the page's heading.
        <SavedAfterAllow since={allowedAt} title={title}>
          <p class="sentence" data-testid="approve-result">{done}</p>
          <a class="btn" href={back} data-testid="shortcut-return">
            {shortcutText("back")}
          </a>
        </SavedAfterAllow>
      ) : done && refused ? (
        // Refused on the short page. A plain sentence, not an error: what became of what was waiting, and how to save
        // it after all. The reader came from a share and holds no list of devices to look at: the way on is Today.
        <div class="stack" role="status" data-testid="approve-refused" data-words={refusal}>
          {/* Two paragraphs: what became of what was waiting, then how to save it after all. The words are one sentence
              block in the dictionary; the line break in it is where the second paragraph starts. */}
          <div class="sentence parts">
            {t(REFUSED[refusal]).split("\n").map((part) => (
              <p key={part}>{part}</p>
            ))}
          </div>
          <a class="btn install-button" href="/" data-testid="approve-refused-see">
            {t("approve.shortcut_today")}
          </a>
        </div>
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
          {/* What "Allow" does, said before it is pressed: the share is saved because the page then runs the shortcut back. */}
          {back && <p data-testid="approve-note">{t("install.approve_note")}</p>}
          {buttons}
          {/* What is different from then on, in small print under the buttons. Where each button has its own small line,
              this one stands apart from them: it is of neither button. */}
          {back && <p class={notes ? "quiet small approve-apart" : "quiet small"} data-testid="approve-after">{t("install.approve_after")}</p>}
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

/**
 * A page outside the shell: the logo and one box, in the middle of the screen when they are shorter than it.
 * `start`: what is in the frame starts this far below its top instead, so that it only grows downwards.
 */
export function Standalone({ children, snug = false, frame, start = null }: { children: preact.ComponentChildren; snug?: boolean; frame?: preact.RefObject<HTMLElement>; start?: number | null }) {
  return (
    <main class={snug ? "standalone snug" : "standalone"} ref={frame} style={start === null ? undefined : { justifyContent: "flex-start", paddingTop: `${start}px` }}>
      <a class="standalone-logo" href="/" aria-label="KeepEssence">
        <Logo size={48} />
      </a>
      <div class="card standalone-box stack">{children}</div>
    </main>
  );
}
