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
import { read } from "./helpers";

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

  it("entered and not read: the error sentence with one button under it, which reads the column's two reads again and waits while it does", () => {
    expect(src).toContain("Promise.all([api.settings(), readHere()]).then(");
    expect(src).toContain('<button class="btn" type="button" data-testid="notify-read-again" disabled={retry.busy} aria-busy={retry.busy} onClick={readAgain}>');
    // The page-wide sentence for a read that failed is the one used, as it is.
    expect(src).toContain("<Loading error={error} />");
    expect(code("src/components/ui.tsx")).toContain(
      'export function Loading({ error }: { error?: string | null }) {\n  return error ? <p class="sentence bad" role="alert">{error}</p> : <p class="sentence quiet" aria-busy="true">{t("common.loading")}</p>;\n}',
    );
  });

  it("the button's words are a placeholder: the ones already in use for \"try again\", and no key was added for it", () => {
    expect(src).toContain('{t("today.unknown_retry")}');
    expect(zh["today.unknown_retry"]).toBe("再试一次");
    expect(en["today.unknown_retry"]).toBe("Try again");
    for (const words of [zh, en]) expect(Object.keys(words).filter((k) => /^notify\..*(again|retry)/.test(k))).toEqual([]);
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
