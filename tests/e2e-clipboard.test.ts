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
 * What in a file's text reaches for the clipboard: the permission, the browser's own clipboard, or a press on
 * "Copy", "Share", the big "Save from clipboard" button or the "+" of a phone's bottom row, the last two also when
 * they are found by their name (it is one name for both). A press through a name the locator was given first
 * (`const big = (page) => page.getByTestId("inbox-paste")` ... `big(page).click()`) counts too.
 */
function reaches(text: string): string[] {
  const why: string[] = [];
  if (/["'`]clipboard-(?:read|write)["'`]/i.test(text)) why.push("asks for the clipboard permission");
  if (/navigator\s*\.\s*clipboard\b/.test(text)) why.push("uses navigator.clipboard");
  const LOCATORS: [string, string][] = [
    ["a button named Copy or Share", String.raw`getByRole\(\s*["'\`]button["'\`]\s*,\s*\{[^{}]*\bname\s*:\s*["'\`/][^"'\`\n]*(?:复制|分享|Copy|Share)[^{}]*\}\s*\)`],
    ["the Save-from-clipboard button", String.raw`getByTestId\(\s*["'\`]inbox-paste["'\`]\s*\)`],
    // The same button, and a phone's "+", found by the name they share (found in review, web#318).
    ["a button named Save from clipboard", String.raw`getByRole\(\s*["'\`]button["'\`]\s*,\s*\{[^{}]*\bname\s*:\s*["'\`/][^"'\`\n]*(?:从剪贴板存入|Save from clipboard)[^{}]*\}\s*\)`],
    // A phone's bottom row (web#283): its round "+" reads the clipboard the moment it is pressed.
    ["the bottom row's +", String.raw`getByTestId\(\s*["'\`]dock-plus["'\`]\s*\)`],
    // The same button found by its attribute, and through the helper that finds "what saves" at either width: on a
    // phone that is the "+", so a press on it is a press on the "+" whichever project runs the case.
    ["the bottom row's + (by its attribute)", String.raw`locator\(\s*(?:'[^'\n]*dock-plus[^'\n]*'|"[^"\n]*dock-plus[^"\n]*"|\`[^\`\n]*dock-plus[^\`\n]*\`)\s*\)`],
    ["what saves, which on a phone is the +", String.raw`saveControl\(\s*\w*\s*\)`],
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
    ['await page.getByRole("button", { name: "从剪贴板存入" }).click();', true],
    ['await page.getByRole("button", { name: /Save from clipboard/ }).tap();', true],
    ['const big = (page: Page) => page.getByRole("button", { name: "Save from clipboard" });\nawait big(page).click();', true],
    ['await expect(plus(page)).toHaveAccessibleName("从剪贴板存入");', false],
    ['await expect(page.getByRole("button", { name: "从剪贴板存入" })).toBeVisible();', false],
    ['await page.getByTestId("dock-plus").click();', true],
    ['const plus = (page: Page) => page.getByTestId("dock-plus");\nawait plus(page).tap();', true],
    ['await expect(page.getByTestId("dock-plus")).toBeVisible();', false],
    [`await page.locator('[data-testid="dock-plus"]').click();`, true],
    [`await page.locator('[data-testid="inbox-open"], [data-testid="dock-plus"]').first().click();`, true],
    ["await saveControl(page).click();", true],
    ["const opener = saveControl(page);\nawait opener.click();", true],
    ["await expect(saveControl(page)).toBeVisible();", false],
    ["expect(nav.x + nav.width).toBeLessThanOrEqual((await saveControl(page).boundingBox())!.x);", false],
    ['const big = (page: Page) => page.getByTestId("inbox-paste");\nawait big(page).click();', true],
    ['const copy = page.getByRole("button", { name: "复制" });\nawait copy.click();', true],
    // Looked at, not pressed; and words that only have "share" in them.
    ['await expect(list(page).getByTestId("inbox-paste")).toBeVisible();', false],
    ['for (const id of ["inbox-paste", "inbox-open"]) expect((await page.getByTestId(id).boundingBox())!.height).toBeGreaterThanOrEqual(44);', false],
    ['await expect(page.getByRole("button", { name: "复制" })).toBeVisible();', false],
    ['await expect(page.getByTestId("share-result")).toHaveText("已存入。");', false],
    ['const PITCH = "装到分享菜单里，以后看到想留的，点一下就好。";\nawait page.getByRole("button", { name: "好" }).click();', false],
    ['await page.getByRole("button", { name: "开始深挖" }).click();', false],
  ];
  for (const [text, yes] of CASES) it(`${yes ? "found" : "not found"}: ${text.split("\n").join(" / ")}`, () => expect(reaches(text).length > 0).toBe(yes));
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

  /**
   * The one place in the shared files that presses something which reads the clipboard: `openInbox` in helpers.ts
   * (web#283). On a phone the only way to the box is the bottom row's "+", and that reads the clipboard first; the
   * cases that only want the box open are in many files, and leaving them all out on a Mac would leave the phone's
   * box untested there. So the helper puts a stand-in with nothing on it in the clipboard's place, checks that it is
   * there, presses, and checks that it is there still.
   *
   * What is let through is those four lines, word for word and one after the other, not the function they are in:
   * nothing can be put between them (the stand-in taken away again, the page loaded anew), and every other line of
   * the function is held to the rule like any other shared text. Found in review (web#318): with the whole function
   * let through, a second press of the "+" written another way, a press on another thing that reads the clipboard,
   * and the stand-in taken away before the press all went unnoticed.
   */
  const OPEN_INBOX = "export async function openInbox(page: Page) {";
  const openInbox = (helpers: string) => helpers.slice(helpers.indexOf(OPEN_INBOX), helpers.indexOf("\n}\n", helpers.indexOf(OPEN_INBOX)) + 3);
  const SEEN = "    expect(await page.evaluate(() => (navigator.clipboard as unknown as { standIn?: boolean }).standIn)).toBe(true);";
  const PUT = '    await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { standIn: true, read: async () => [], readText: async () => "" } }));';
  const PRESS = "    await plus.click();";
  const LET_THROUGH = [PUT, SEEN, PRESS, SEEN].join("\n");
  /** The name those lines press, as the function has to have given it: the bottom row's "+", once. */
  const PLUS = '  const plus = page.getByTestId("dock-plus");';

  /** What is wrong with the text of helpers.ts, if anything. */
  function helpersProblems(helpers: string): string[] {
    const problems: string[] = [];
    const fn = openInbox(helpers);
    if (!fn.startsWith(OPEN_INBOX)) problems.push("openInbox is not there");
    if (helpers.split(LET_THROUGH).length !== 2) problems.push("the four lines let through are not there exactly once, word for word and one after the other");
    else if (!fn.includes(LET_THROUGH)) problems.push("the four lines let through are not in openInbox");
    if (fn.split(/\b(?:const|let|var)\s+plus\b/).length !== 2 || !fn.includes(PLUS) || fn.indexOf(PLUS) > fn.indexOf(LET_THROUGH)) problems.push("the name the lines press is not given once, before them, to the bottom row's +");
    const rest = helpers.replace(LET_THROUGH, "");
    // Nothing of the machine's is asked for in what is left of the function, and nothing in the file reaches for the clipboard.
    if (/clipboard-(?:read|write)|grantPermissions|\.(?:readText|writeText|read|write)\(/.test(openInbox(rest))) problems.push("openInbox asks for the clipboard itself");
    return [...problems, ...reaches(rest)];
  }

  it("what the cases share (the files in e2e/ that are not case files) does not reach for the clipboard, but for four lines of openInbox", () => {
    // A press hidden in a helper would be in none of the files the rule looks at.
    const shared = readdirSync(E2E, { recursive: true, encoding: "utf8" }).filter((file) => /\.[cm]?[jt]sx?$/.test(file) && !caseFiles(E2E).includes(file.split("\\").join("/")));
    expect(shared.length).toBeGreaterThan(0);
    expect(shared).toContain("helpers.ts");
    const problems = (file: string) => (file === "helpers.ts" ? helpersProblems(read(file)) : reaches(read(file)));
    const reaching = shared.filter((file) => file !== "clipboard-files.ts").map((file) => `${file}: ${problems(file).join("; ")}`).filter((line) => !line.endsWith(": "));
    expect(reaching).toEqual([]);
  });

  describe("openInbox broken in a way that could reach the machine's clipboard is found (the check itself)", () => {
    const real = read("helpers.ts");
    const before = (line: string) => (text: string) => text.replace(LET_THROUGH, `${line}\n${LET_THROUGH}`);
    const between = (line: string) => (text: string) => text.replace(LET_THROUGH, [PUT, SEEN, line, PRESS, SEEN].join("\n"));
    const BROKEN: [string, (text: string) => string][] = [
      ["the + pressed once more before the stand-in is there, found by its test id", before('    await page.getByTestId("dock-plus").click();')],
      ["the same, through the name it was given", before("    await plus.tap();")],
      ["the same, through the helper that finds what saves", before("    await saveControl(page).click();")],
      ["the big Save-from-clipboard button pressed in the function", before('    await page.getByTestId("inbox-paste").click();')],
      ["Copy pressed in the function", before('    await page.getByRole("button", { name: "复制" }).click();')],
      ["the stand-in taken away between the look and the press", between("    await page.evaluate(() => delete (navigator as unknown as { clipboard?: unknown }).clipboard);")],
      ["the page loaded anew between the look and the press", between("    await page.reload();")],
      ["the look before the press left out", (text) => text.replace(LET_THROUGH, [PUT, PRESS, SEEN].join("\n"))],
      ["the look after the press left out", (text) => text.replace(LET_THROUGH, [PUT, SEEN, PRESS].join("\n"))],
      ["a stand-in that hands on what the machine has", (text) => text.replace("read: async () => [], readText: async () => \"\" } }));", "read: () => real.read(), readText: () => real.readText() } }));")],
      ["the + pressed a second time after the four lines", (text) => text.replace(LET_THROUGH, `${LET_THROUGH}\n${PRESS}`)],
      ["the name given to something else first", (text) => text.replace(PLUS, `  const plus = page.getByTestId("inbox-paste");`)],
      ["the four lines a second time, in another function", (text) => `${text}\nexport async function other(page: Page) {\n  const plus = page.getByTestId("dock-plus");\n${LET_THROUGH}\n}\n`],
      ["the four lines moved out of openInbox", (text) => `${text.replace(LET_THROUGH, "")}\nexport async function other(page: Page) {\n  const plus = page.getByTestId("dock-plus");\n${LET_THROUGH}\n}\n`],
      ["another shared function that presses the button by its name", (text) => `${text}\nexport const pasteIn = (page: Page) => page.getByRole("button", { name: "从剪贴板存入" }).click();\n`],
      ["another shared function that asks for the permission", (text) => `${text}\nexport const allow = (context: BrowserContext) => context.grantPermissions(["clipboard-read"]);\n`],
    ];
    it("as it is, nothing is wrong with it", () => expect(helpersProblems(real)).toEqual([]));
    for (const [name, broken] of BROKEN) {
      it(name, () => {
        const text = broken(real);
        // The change was made: a table entry that changed nothing would pass for the wrong reason.
        expect(text).not.toBe(real);
        expect(helpersProblems(text).length).toBeGreaterThan(0);
      });
    }
  });

  it("the configuration carries the guard: it works the files out, leaves them out with testIgnore, and reads KE_E2E_CLIPBOARD", () => {
    const config = readFileSync(fileURLToPath(new URL("../playwright.config.ts", import.meta.url)), "utf8");
    expect(config).toMatch(/clipboardGuard\(.*, process\.platform, process\.env\.KE_E2E_CLIPBOARD\)/);
    expect(config).toMatch(/testIgnore: clipboard\.ignore/);
  });
});
