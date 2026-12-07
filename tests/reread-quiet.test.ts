// web#215: in settings, a column that is on the page reads again quietly, so a read that fails takes nothing away.
//
// Notifications read this device again after every press and after every look at the front that found the browser
// saying something else, with the read that keeps nothing when it fails (`reload`): with no network the whole column
// turned into the error sentence. That read is the quiet one now (`poll`): it says nothing when it fails and what is
// shown stays. Devices did the same after a change that failed, and the reason said in the device's row went with the
// list. `useLoad` itself is as it was: a page that is entered and cannot be read keeps nothing from before.
// `e2e/web-215.spec.ts` has it on a page, with the network gone; the browser cases do not run in CI, these do. They
// read the source: what they hold is which read each place calls, not what the page then looks like.
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { read, walk } from "./helpers";

/** The file without its comments, and without the lines that held nothing else. */
const code = (file: string) =>
  read(file)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/\n(?:[ \t]*\n)+/g, "\n");
/** One component of the settings page, from its `function` line to the next line that starts a part of the file. */
const part = (name: string) => {
  const src = code("src/pages/AssistantsPage.tsx");
  const from = src.indexOf(`\nfunction ${name}(`);
  expect(from).toBeGreaterThan(-1);
  const to = src.slice(from + 1).search(/\n(?:export )?(?:function|const|let) /);
  return to < 0 ? src.slice(from) : src.slice(from, from + 1 + to);
};
const count = (text: string, what: string) => text.split(what).length - 1;

describe("Notifications in settings: this device is read again quietly", () => {
  const src = part("Notify");

  it("after a press and after a look at the front that found something else: the quiet ask, not the read that keeps nothing", () => {
    expect(src).toContain("useEffect(() => {\n    if (pressedTimes === read.current) return;\n    read.current = pressedTimes;\n    here.poll();\n  }, [pressedTimes]);");
    expect(src).not.toContain("here.reload");
    expect(src).not.toContain("settings.reload");
  });

  it("back at the front: asked again only for what the last read did not get", () => {
    expect(src).toContain("useFront(true, () => {\n    if (!settings.data) settings.poll();\n    if (missed.current) here.poll();\n  });");
    // Nowhere else is either of the two asked for quietly: a column that missed nothing asks nothing at the front.
    expect(count(src, "here.poll(")).toBe(2);
    expect(count(src, "settings.poll(")).toBe(1);
    // Only the read started last says whether something was missed.
    expect(count(src, "if (mine === reads.current) missed.current = false;")).toBe(1);
    expect(count(src, "if (mine === reads.current) missed.current = true;")).toBe(1);
  });

  it("entered and not read: one sentence and one button under it, which reads the column's two reads again and says that it is trying while it does", () => {
    expect(src).toContain("Promise.all([api.settings(), readHere()]).then(");
    expect(src).toContain(
      '<button class="btn waits-in-words" type="button" data-testid="notify-read-again" disabled={retry.busy} aria-busy={retry.busy} onClick={readAgain}>\n            {t(retry.busy ? "notify.reading_again" : "notify.read_again")}',
    );
    // Its words say that it waits, so the style sheet's "…" for a waiting button is left off, as on "Connecting…".
    expect(read("src/styles/app.css")).toContain('button.waits-in-words[aria-busy="true"]::after { content: none; }');
  });

  it("no answer at all: this place's own sentence, in the quiet colour and not as an error; an answer that failed: the page-wide sentence, as it is", () => {
    expect(src).toContain('const noAnswer = error === t("common.offline");');
    expect(src).toContain(
      '{noAnswer ? (\n          <p class="sentence quiet" role="status" data-testid="notify-unread-sentence">\n            {t("notify.unread")}\n          </p>\n        ) : (\n          <Loading error={error} />\n        )}',
    );
    // What `errText` says for a request that got no answer is that sentence, so the comparison holds.
    expect(read("src/lib.ts")).toContain('    if (err.status === 0) return t("common.offline");');
    expect(code("src/components/ui.tsx")).toContain(
      'export function Loading({ error }: { error?: string | null }) {\n  return error ? <p class="sentence bad" role="alert">{error}</p> : <p class="sentence quiet" aria-busy="true">{t("common.loading")}</p>;\n}',
    );
  });

  it("the words are user experience's (web#215, comment 7493014909), letter for letter, and are used nowhere else", () => {
    expect([zh["notify.unread"], zh["notify.read_again"], zh["notify.reading_again"]]).toEqual(["暂时没连上。你存的东西都还在。", "再试一次", "正在重试…"]);
    expect([en["notify.unread"], en["notify.read_again"], en["notify.reading_again"]]).toEqual(["Couldn't connect just now. Everything you saved is still here.", "Try again", "Trying again…"]);
    // Not the words of an error: none of the three names a network error, a failed request, a server or a code.
    for (const key of ["notify.unread", "notify.read_again", "notify.reading_again"] as const) {
      expect(zh[key]).not.toMatch(/错误|失败|服务器|[A-Za-z0-9_]/);
      expect(en[key]).not.toMatch(/error|fail|server|\d/i);
    }
    // In this one place: a column that has been read keeps what it shows, and has neither the sentence nor the button.
    const all = walk("src", [".ts", ".tsx"]).filter((f) => !f.startsWith("src/i18n/"));
    for (const key of ["notify.unread", "notify.read_again", "notify.reading_again"]) {
      const uses = all.flatMap((f) => (read(f).includes(`"${key}"`) ? [f] : []));
      expect(uses, key).toEqual(["src/pages/AssistantsPage.tsx"]);
      expect(count(code("src/pages/AssistantsPage.tsx"), `"${key}"`), key).toBe(1);
    }
  });
});

describe("Devices in settings: after a change that failed, the list is read again quietly", () => {
  const src = part("Devices");

  it("the reason is said in the device's row, and then the quiet ask: a read that fails too takes neither the list nor the reason away", () => {
    expect(src).toContain("      (err) => {\n        setWaiting(null);\n        setFail({ id, text: errText(err) });\n        list.poll();\n      },");
    expect(count(src, "list.poll(")).toBe(1);
  });

  it("after a change that went through the list is read as before (not part of web#215)", () => {
    expect(src).toContain("        setFail(null);\n        list.reload();\n        say(t(\"common.saved\"));");
    expect(count(src, "list.reload()")).toBe(1);
    expect(count(src, ".then(list.reload)")).toBe(1);
  });
});

describe("the read every page is entered with is as it was", () => {
  it("a read that failed keeps nothing from before; a quiet ask that fails says nothing unless the page asked it to", () => {
    const lib = read("src/lib.ts");
    expect(lib).toContain("  const fail = useCallback((err: unknown) => {\n    shown.current = undefined;\n    settled.current = true;\n    setState({ error: errText(err), status: err instanceof ApiError ? err.status : 0 });\n  }, []);");
    expect(lib).toContain("        if (!options?.showFailure || !latest()) return;");
  });
});
