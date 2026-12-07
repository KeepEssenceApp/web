// web#197: the browser-case files that name the clipboard are left out on a Mac unless KE_E2E_CLIPBOARD=1.
// What is held here: which files a run takes on each kind of machine with each value of the variable, and that
// every case file which really reaches for the clipboard is among the files the rule finds - so a case that
// presses "Copy" in a file without the word turns this red instead of running on somebody's Mac.

import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { caseFiles, clipboardFiles, clipboardGuard, namesClipboard, takesClipboardFiles } from "../e2e/clipboard-files";

const E2E = fileURLToPath(new URL("../e2e", import.meta.url));

/** The files a run takes: Playwright leaves out a file when a `testIgnore` pattern matches its whole path. */
const taken = (dir: string, all: string[], ignore: RegExp[]) => all.filter((file) => !ignore.some((pattern) => pattern.test(join(dir, file))));

describe("which files a run takes", () => {
  let root: string;
  let dir: string;
  const NAMED = ["Paste.spec.ts", "copy.spec.ts", "deep/also.spec.ts"];
  const PLAIN = ["copy-not.spec.ts", "deep/plain.test.ts", "plain.spec.ts"];

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "ke-e2e-clipboard-"));
    dir = join(root, "e2e");
    mkdirSync(join(dir, "deep"), { recursive: true });
    writeFileSync(join(dir, "copy.spec.ts"), 'test("copies", async ({ page }) => { await page.evaluate(() => navigator.clipboard.writeText("x")); });\n');
    writeFileSync(join(dir, "Paste.spec.ts"), "// speaks of the Clipboard and touches nothing\n");
    writeFileSync(join(dir, "deep", "also.spec.ts"), 'await context.grantPermissions(["CLIPBOARD-read"]);\n');
    writeFileSync(join(dir, "copy-not.spec.ts"), 'test("plain", async () => {});\n');
    writeFileSync(join(dir, "plain.spec.ts"), 'test("plain", async () => {});\n');
    writeFileSync(join(dir, "deep", "plain.test.ts"), 'test("plain", async () => {});\n');
    // Not a case file: Playwright does not run it, so it is neither counted nor left out.
    writeFileSync(join(dir, "helpers.ts"), "export const clipboard = 1;\n");
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("finds the case files, and among them the ones whose text has the word, in any case", () => {
    expect(caseFiles(dir)).toEqual([...NAMED, ...PLAIN].sort());
    expect(clipboardFiles(dir)).toEqual(NAMED);
    expect(namesClipboard("navigator.clipboard")).toBe(true);
    expect(namesClipboard("new ClipboardEvent")).toBe(true);
    expect(namesClipboard("CLIPBOARD")).toBe(true);
    expect(namesClipboard("a clip on a board")).toBe(false);
  });

  // Two kinds of machine, three values of the variable.
  const CELLS: [platform: string, value: string | undefined, takes: boolean, says: RegExp][] = [
    ["darwin", undefined, false, /^e2e: 3 of 6 case files are taken; 3 name the clipboard and are left out \(this is a Mac.*KE_E2E_CLIPBOARD=1 takes them\): Paste\.spec\.ts, copy\.spec\.ts, deep\/also\.spec\.ts$/],
    ["darwin", "1", true, /^e2e: all 6 case files are taken, the 3 name the clipboard too \(KE_E2E_CLIPBOARD=1\)$/],
    ["darwin", "0", false, /^e2e: 3 of 6 case files are taken; 3 name the clipboard and are left out \(KE_E2E_CLIPBOARD=0\): /],
    ["linux", undefined, true, /^e2e: all 6 case files are taken, the 3 name the clipboard too \(this is not a Mac\)$/],
    ["linux", "1", true, /^e2e: all 6 case files are taken, the 3 name the clipboard too \(KE_E2E_CLIPBOARD=1\)$/],
    ["linux", "0", false, /^e2e: 3 of 6 case files are taken; 3 name the clipboard and are left out \(KE_E2E_CLIPBOARD=0\): /],
  ];
  for (const [platform, value, takes, says] of CELLS) {
    it(`${platform}, KE_E2E_CLIPBOARD ${value === undefined ? "not set" : `= ${value}`}: the files that name the clipboard are ${takes ? "taken" : "left out"}`, () => {
      const guard = clipboardGuard(dir, platform, value);
      expect(guard.taken).toBe(takes);
      expect(takesClipboardFiles(platform, value)).toBe(takes);
      expect(guard.all).toEqual([...NAMED, ...PLAIN].sort());
      expect(guard.named).toEqual(NAMED);
      expect(taken(dir, guard.all, guard.ignore)).toEqual(takes ? [...NAMED, ...PLAIN].sort() : PLAIN);
      expect(guard.ignore).toHaveLength(takes ? 0 : NAMED.length);
      expect(guard.line).toMatch(says);
    });
  }

  it("a pattern leaves out its own file only: not a file whose name ends the same, not the same name in another folder", () => {
    const { ignore } = clipboardGuard(dir, "darwin", undefined);
    const out = (path: string) => ignore.some((pattern) => pattern.test(path));
    expect(out(join(dir, "copy.spec.ts"))).toBe(true);
    expect(out(join(dir, "not-copy.spec.ts"))).toBe(false);
    expect(out(join(dir, "copy.spec.tsx"))).toBe(false);
    expect(out(join(dir, "copyXspec.ts"))).toBe(false);
    expect(out(join(root, "other", "copy.spec.ts"))).toBe(false);
    expect(out(join(dir, "deep", "also.spec.ts"))).toBe(true);
    expect(out(join(dir, "also.spec.ts"))).toBe(false);
  });

  it("only 1 and 0 are answers; anything else goes by the machine", () => {
    for (const value of ["", "true", "yes", "2", " 1"]) {
      expect(takesClipboardFiles("darwin", value)).toBe(false);
      expect(takesClipboardFiles("linux", value)).toBe(true);
      expect(takesClipboardFiles("win32", value)).toBe(true);
    }
  });

  it("a folder where no file names the clipboard takes everything and says so", () => {
    const guard = clipboardGuard(join(dir, "deep"), "darwin", undefined);
    // deep/also.spec.ts names it; without that file nothing would: look at a folder of its own.
    const bare = join(root, "bare");
    mkdirSync(bare);
    writeFileSync(join(bare, "one.spec.ts"), 'test("plain", async () => {});\n');
    expect(clipboardGuard(bare, "darwin", undefined)).toMatchObject({ all: ["one.spec.ts"], named: [], ignore: [], line: "bare: 1 case files, none names the clipboard" });
    expect(guard.named).toEqual(["also.spec.ts"]);
    expect(guard.line).toMatch(/^deep: 1 of 2 case files are taken; 1 names the clipboard and is left out /);
  });
});

/**
 * What in a file's text reaches for the clipboard: the permission, the browser's own clipboard, the keys that copy,
 * cut and paste, `execCommand`, or a press on "Copy", "Share", the big "Save from clipboard" button or /save's
 * "Paste and save". A press through a name the locator was given first
 * (`const big = (page) => page.getByTestId("inbox-paste")` ... `big(page).click()`) counts too.
 * Not followed: a button found by the words on it (see the last case of the check itself).
 */
function reaches(text: string): string[] {
  const why: string[] = [];
  if (/["'`]clipboard-(?:read|write)["'`]/i.test(text)) why.push("asks for the clipboard permission");
  if (/navigator\s*\.\s*clipboard\b/.test(text)) why.push("uses navigator.clipboard");
  // The keys that copy, cut and paste (web#207): Control, Meta or Playwright's ControlOrMeta with C, X or V, as a
  // chord written in a string, wherever it is pressed: "Control+C", "Meta+v", "ControlOrMeta+KeyX", "Control+Shift+V".
  if (/["'`](?:(?:Shift|Alt)\+)*(?:ControlOrMeta|Control|Meta)\+(?:(?:Shift|Alt)\+)*(?:Key)?[cxv]["'`]/i.test(text)) why.push("presses the keys that copy, cut or paste");
  // document.execCommand (web#207): "copy", "cut" and "paste" reach the clipboard. A command that cannot be read
  // here (a name, a template) counts as one of them; another command written out ("insertText") does not.
  for (const call of text.matchAll(/\bexecCommand\s*\(\s*([^,)]*)/g)) {
    const written = /^(["'`])([^"'`$]*)\1$/.exec(call[1].trim());
    if (written && !/^(?:copy|cut|paste)$/i.test(written[2])) continue;
    why.push(written ? `calls execCommand("${written[2].toLowerCase()}")` : "calls execCommand with a command that is not written out");
    break;
  }
  const LOCATORS: [string, string][] = [
    ["a button named Copy or Share", String.raw`getByRole\(\s*["'\`]button["'\`]\s*,\s*\{[^{}]*\bname\s*:\s*["'\`/][^"'\`\n]*(?:复制|分享|Copy|Share)[^{}]*\}\s*\)`],
    ["the Save-from-clipboard button", String.raw`getByTestId\(\s*["'\`]inbox-paste["'\`]\s*\)`],
    // /save's "Paste and save": it reads the clipboard itself (src/save-link/Page.tsx).
    ["the Paste-and-save button", String.raw`getByTestId\(\s*["'\`]save-link-paste["'\`]\s*\)`],
  ];
  const PRESS = String.raw`(?:\s*\.\s*(?:first|last|nth|filter|locator)\([^()]*\))*\s*\.\s*(?:click|tap|press|dblclick|dispatchEvent)\s*\(`;
  for (const [what, locator] of LOCATORS) {
    if (new RegExp(locator + PRESS).test(text)) why.push(`presses ${what}`);
    for (const bound of text.matchAll(new RegExp(String.raw`(?:const|let|var)\s+(\w+)\s*=[^;\n]*` + locator, "g"))) {
      if (new RegExp(String.raw`\b${bound[1]}\b(?:\([^()]*\))?` + PRESS).test(text)) why.push(`presses ${what} (through ${bound[1]})`);
    }
  }
  return why;
}

describe("what reaches for the clipboard is found (the check itself)", () => {
  const CASES: [string, boolean][] = [
    ['await context.grantPermissions(["clipboard-read", "clipboard-write"]);', true],
    ["await page.evaluate(() => navigator.clipboard.readText());", true],
    ['await page.getByRole("button", { name: "复制" }).click();', true],
    ['await page.locator(".connect").getByRole("button", { name: "复制" }).first().click();', true],
    ['await sheet.getByRole("button", { name: "Copy", exact: true }).click();', true],
    ['await page.getByRole("button", { name: /分享/ }).tap();', true],
    ['await page.getByRole("button", { name: "Share" }).click();', true],
    ['await page.getByTestId("inbox-paste").click();', true],
    ['const big = (page: Page) => page.getByTestId("inbox-paste");\nawait big(page).click();', true],
    ['const copy = page.getByRole("button", { name: "复制" });\nawait copy.click();', true],
    // web#207: "Paste and save", the keys, execCommand.
    ['await page.getByTestId("save-link-paste").click();', true],
    ['const paste = (page: Page) => page.getByTestId("save-link-paste");\nawait paste(page).click();', true],
    ['await page.keyboard.press("Control+C");', true],
    ['await page.keyboard.press("Meta+v");', true],
    ['await box.press("ControlOrMeta+KeyX");', true],
    ['await page.keyboard.press("Control+Shift+V");', true],
    ["const PASTE = 'Meta+V';\nawait page.keyboard.press(PASTE);", true],
    ['await page.evaluate(() => document.execCommand("copy"));', true],
    ["await page.evaluate(() => document.execCommand('Paste'));", true],
    ['await page.evaluate((what) => document.execCommand(what), "cut");', true],
    ['await expect(page.getByTestId("save-link-paste")).toBeEnabled();', false],
    ['await box.press("ControlOrMeta+Enter");', false],
    ['await page.keyboard.press("Control+A");', false],
    ['await page.keyboard.press("Shift+V");', false],
    ['await page.evaluate(() => document.execCommand("insertText", false, "x"));', false],
    // Looked at, not pressed; and words that only have "share" in them.
    ['await expect(list(page).getByTestId("inbox-paste")).toBeVisible();', false],
    ['for (const id of ["inbox-paste", "inbox-open"]) expect((await page.getByTestId(id).boundingBox())!.height).toBeGreaterThanOrEqual(44);', false],
    ['await expect(page.getByRole("button", { name: "复制" })).toBeVisible();', false],
    ['await expect(page.getByTestId("share-result")).toHaveText("已存入。");', false],
    ['const PITCH = "装到分享菜单里，以后看到想留的，点一下就好。";\nawait page.getByRole("button", { name: "好" }).click();', false],
    ['await page.getByRole("button", { name: "开始深挖" }).click();', false],
  ];
  for (const [text, yes] of CASES) it(`${yes ? "found" : "not found"}: ${text.split("\n").join(" / ")}`, () => expect(reaches(text).length > 0).toBe(yes));

  // KE v2 cto, web#207: a button found by the words on it is NOT followed here. Following it would also count the
  // cases that only look whether a button is there. This check is the second line; the first is the word in the
  // file: a case that touches the clipboard says "clipboard" in its file, in a comment if nowhere else.
  it("known and left so: a button found by its words and then pressed is not found by this check", () => {
    expect(reaches('await page.getByText("复制").click();')).toEqual([]);
    expect(reaches('await page.locator("button", { hasText: "复制" }).click();')).toEqual([]);
  });
});

describe("the cases in e2e/", () => {
  const named = clipboardFiles(E2E);
  const read = (file: string) => readFileSync(join(E2E, file), "utf8");

  it("some files name the clipboard, each of them has the word, and no other case file has it", () => {
    expect(named.length).toBeGreaterThan(0);
    for (const file of caseFiles(E2E)) expect(/clipboard/i.test(read(file)), file).toBe(named.includes(file));
  });

  it("on a Mac exactly those are left out, and with KE_E2E_CLIPBOARD=1 none is", () => {
    const mac = clipboardGuard(E2E, "darwin", undefined);
    expect(taken(E2E, mac.all, mac.ignore)).toEqual(mac.all.filter((file) => !named.includes(file)));
    expect(mac.all.length - taken(E2E, mac.all, mac.ignore).length).toBe(named.length);
    expect(taken(E2E, mac.all, clipboardGuard(E2E, "darwin", "1").ignore)).toEqual(mac.all);
    expect(taken(E2E, mac.all, clipboardGuard(E2E, "linux", undefined).ignore)).toEqual(mac.all);
  });

  it("every case file that reaches for the clipboard is one of them", () => {
    const reaching = caseFiles(E2E).map((file) => ({ file, why: reaches(read(file)) })).filter(({ why }) => why.length);
    // The check is not empty-handed: cases that copy and paste are there today.
    expect(reaching.length).toBeGreaterThan(0);
    const missed = reaching.filter(({ file }) => !named.includes(file)).map(({ file, why }) => `${file}: ${why.join("; ")}`);
    // A file here would run on a Mac and reach for its clipboard. Say "clipboard" in the file (a comment will do).
    expect(missed).toEqual([]);
  });

  it("what the cases share (the files in e2e/ that are not case files) does not reach for the clipboard", () => {
    // A press hidden in a helper would be in none of the files the rule looks at.
    const shared = readdirSync(E2E, { recursive: true, encoding: "utf8" }).filter((file) => /\.[cm]?[jt]sx?$/.test(file) && !caseFiles(E2E).includes(file.split("\\").join("/")));
    expect(shared.length).toBeGreaterThan(0);
    const reaching = shared.filter((file) => file !== "clipboard-files.ts").map((file) => `${file}: ${reaches(read(file)).join("; ")}`).filter((line) => !line.endsWith(": "));
    expect(reaching).toEqual([]);
  });

  it("the configuration carries the guard: it works the files out, leaves them out with testIgnore, and reads KE_E2E_CLIPBOARD", () => {
    const config = readFileSync(fileURLToPath(new URL("../playwright.config.ts", import.meta.url)), "utf8");
    expect(config).toMatch(/clipboardGuard\(.*, process\.platform, process\.env\.KE_E2E_CLIPBOARD\)/);
    expect(config).toMatch(/testIgnore: clipboard\.ignore/);
  });

  // web#207: with another folder here the guard finds none of these files, nothing is left out on a Mac, and every
  // other case in this file stays green - they read e2e/ themselves.
  it("the configuration reads the folder the cases are in: the guard is given e2e beside the configuration, once, and e2e is the only folder Playwright runs", () => {
    const config = readFileSync(fileURLToPath(new URL("../playwright.config.ts", import.meta.url)), "utf8");
    expect(config.match(/\bclipboardGuard\(/g)).toHaveLength(1);
    const given = /\bclipboardGuard\(\s*fileURLToPath\(\s*new URL\(\s*(["'`])([^"'`]*)\1\s*,\s*import\.meta\.url\s*\)\s*\)\s*,/.exec(config);
    expect(given?.[2]).toBe("e2e");
    // A project with a folder of its own would run files the guard never read.
    const run = [...config.matchAll(/\btestDir\s*:\s*([^,\n}]*)/g)].map((found) => found[1].trim());
    expect(run).toEqual(['"e2e"']);
    // And it is the folder the cases above read: the name is taken from where the configuration is.
    expect(fileURLToPath(new URL(given![2], new URL("../playwright.config.ts", import.meta.url)))).toBe(E2E);
  });
});
