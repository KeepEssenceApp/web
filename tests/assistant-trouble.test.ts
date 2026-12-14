// web#282: a phone has no status bar. Whether the assistants are in trouble, where "take a look" leads, which
// assistant the trouble is about, and which one line (if any) stands under Today's title are decided here, apart from
// the page; the browser cases are in e2e/web-282.spec.ts, which CI does not run.
import { describe, expect, it } from "vitest";
import { assistantTrouble, todayLine, troubleHref, troubledAssistant } from "../src/assistant-trouble";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import type { AssistantState, Status } from "../src/types";
import { read, walk } from "./helpers";

type Reason = Status["no_digest_reason"];
const status = (states: AssistantState[], waiting: number, reason: Reason = "not_yet_time"): Status => ({
  assistants: states.map((state, n) => ({ id: `as_${n}`, name: `A${n}`, state, last_seen_at: state === "never" ? null : "2026-12-13T00:00:00Z" })),
  saved_today: 3,
  waiting,
  oldest_waiting_deleted_on: waiting ? "2027-01-12" : null,
  no_digest_reason: reason,
});

describe("web#282: the assistants are in trouble", () => {
  it("only when items wait and nobody is coming for them", () => {
    expect(assistantTrouble(status(["quiet"], 1))).toBe(true);
    expect(assistantTrouble(status(["quiet", "quiet"], 5))).toBe(true);
    // No assistant connected at all, and something waits.
    expect(assistantTrouble(status([], 1))).toBe(true);
  });

  it("not while nothing waits, whoever has or has not come", () => {
    for (const states of [[], ["quiet"], ["never"], ["quiet", "quiet"]] as AssistantState[][]) expect(assistantTrouble(status(states, 0)), states.join()).toBe(false);
  });

  it("not while one is working or came lately, and not while one just connected is expected on its first visit", () => {
    expect(assistantTrouble(status(["working"], 4))).toBe(false);
    expect(assistantTrouble(status(["quiet", "recent"], 4))).toBe(false);
    expect(assistantTrouble(status(["quiet", "never"], 4))).toBe(false);
  });

  it("is not known before the status has answered", () => {
    expect(assistantTrouble(null)).toBe(false);
    expect(assistantTrouble(undefined)).toBe(false);
  });

  it("leads to the page that connects an assistant when none is connected, and to the list of them otherwise", () => {
    expect(troubleHref(status([], 1))).toBe("/assistants/connect");
    expect(troubleHref(status(["quiet"], 1))).toBe("/assistants");
  });

  it("is about the assistant that holds the analysis role, and about nobody when no one on the list holds it", () => {
    const ids = ["as_0", "as_1"];
    const bad = status(["quiet", "quiet"], 2);
    expect(troubledAssistant(bad, "as_1", ids)).toBe("as_1");
    expect(troubledAssistant(bad, null, ids)).toBeNull();
    expect(troubledAssistant(bad, undefined, ids)).toBeNull();
    expect(troubledAssistant(bad, "as_gone", ids)).toBeNull();
    // No trouble, nobody is marked.
    expect(troubledAssistant(status(["recent", "quiet"], 2), "as_1", ids)).toBeNull();
    expect(troubledAssistant(null, "as_1", ids)).toBeNull();
  });
});

describe("web#282: the one line under Today's title on a phone", () => {
  it("is not there on an ordinary day: before the digest's hour, with nothing unread and no trouble", () => {
    expect(todayLine(status(["recent"], 2, "not_yet_time"), null)).toBeNull();
    expect(todayLine(status(["recent"], 0, null), null)).toBeNull();
    expect(todayLine(null, null)).toBeNull();
    expect(todayLine(undefined, 7)).toBeNull();
  });

  it("says the trouble first, whatever else there is to say", () => {
    expect(todayLine(status(["quiet"], 1, "waiting_for_assistant"), 9)).toEqual({ kind: "trouble", href: "/assistants" });
    expect(todayLine(status([], 1, "no_assistant"), null)).toEqual({ kind: "trouble", href: "/assistants/connect" });
  });

  it("says why today's digest is not there once its hour has passed, also over an older digest that is still unread", () => {
    for (const reason of ["nothing_analysed", "no_assistant", "waiting_for_assistant"] as const) {
      expect(todayLine(status(["recent"], 0, reason), null), reason).toEqual({ kind: "no_digest", reason });
      expect(todayLine(status(["recent"], 0, reason), 12), reason).toEqual({ kind: "no_digest", reason });
    }
  });

  it("says nothing about a digest whose hour has not come: none is missing", () => {
    expect(todayLine(status(["recent"], 0, "not_yet_time"), null)).toBeNull();
  });

  it("says an unread digest is out, with how many items it has, and waits for that number", () => {
    expect(todayLine(status(["recent"], 0, "not_yet_time"), 17)).toEqual({ kind: "digest", n: 17 });
    expect(todayLine(status(["recent"], 0, null), 1)).toEqual({ kind: "digest", n: 1 });
    expect(todayLine(status(["recent"], 0, null), 0)).toEqual({ kind: "digest", n: 0 });
    expect(todayLine(status(["recent"], 0, null), null)).toBeNull();
  });
});

describe("web#282: the words", () => {
  it("are the ticket's, in both languages", () => {
    // The trouble's sentence is two sentences, and ends with a full stop (KE v2 用户体验, web#282 c7679023497). The
    // digest's has none: the words that lead on come straight after it.
    expect(zh["today.line.trouble"]).toBe("现在没有助手在干活。存入的内容都收着，不会丢。");
    expect(zh["today.line.trouble_go"]).toBe("去看看");
    expect(zh["today.line.digest"]).toBe("新的每日摘要出了，共 {n} 条");
    expect(zh["today.line.digest_go"]).toBe("去看");
    expect(zh["nav.trouble"]).toBe("助手出问题了");
    expect(zh["assistant.reconnect"]).toBe("重新接入");
    expect(en["today.line.trouble"]).toBe("No assistant is working right now. Everything you save is kept, nothing is lost.");
    expect(en["today.line.trouble_go"]).toBe("Take a look");
    expect(en["today.line.digest"]).toBe("A new daily digest is out, {n} item{s:n}");
    expect(en["today.line.digest_go"]).toBe("Read it");
  });

  it("why there is no digest today is said in the sentences the status bar has for it, not in new ones", () => {
    const line = read("src/components/TodayLine.tsx");
    expect(line).toContain("export function noDigest(s: Status, writer: Status[\"assistants\"][number] | null)");
    expect(line).toContain("t(`status.no_digest.${s.no_digest_reason}`)");
    expect(line).toContain("{noDigest(s!, writer)}");
  });
});

describe("web#282, web#285: no screen has the status bar", () => {
  const shell = read("src/components/Shell.tsx");
  const css = read("src/styles/app.css");

  it("no page has a status bar at any width, and Today has the one line in its place", () => {
    expect(shell).toContain('{page === "today" && <TodayLine />}');
    for (const file of walk("src", [".ts", ".tsx"])) expect(read(file), file).not.toContain("StatusBar");
    // The shell asks for the status at every width: nothing else on the page does.
    expect(shell).toContain("useStatusWatch(true);");
  });

  it("the bar's styles are gone with it, and the mark with a number and a dot", () => {
    for (const gone of ["status-narrowest", "status-mark", "status-pop", "status-wide", "status-narrow", "status-press", "status-cell"]) expect(css, gone).not.toContain(gone);
  });

  it("the red mark is read out by its name, and is told from the gold dot by more than its colour", () => {
    expect(shell).toContain('role="img" aria-label={t("nav.trouble")}');
    // A character in it, and twice the dot's size.
    expect(shell).toMatch(/<i class=\{`trouble-mark trouble-mark-\$\{place\}`\}[^>]*>\s*!\s*<\/i>/);
    expect(css).toMatch(/\.trouble-mark \{[^}]*width: 16px; height: 16px;[^}]*background: var\(--ke-danger\)/);
    expect(css).toMatch(/\.nav-dot \{[^}]*width: 8px; height: 8px;/);
  });
});
