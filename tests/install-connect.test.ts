// internal-qa#196: where the published shortcut takes its save code by itself (`"way": "connect"`), the install page and
// the shortcut speak of each other. The page tells its owner what the shortcut will say ("connected"), and which of the
// shortcut's sentences mean "press Connect"; the shortcut sends its owner to the install page and names no button on
// it. The shortcut is built by `ios/build_public.py`, whose sentences are read here as they are written there, so that
// a change on one side that the other does not follow is seen without a phone.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { ROOT } from "./helpers";

const builder = fs.readFileSync(path.join(ROOT, "ios", "build_public.py"), "utf8");
/** A text of `ios/build_public.py` written as `NAME = "value"` at the start of a line, or as `"key": "value",` in its table of sentences. */
const said = (name: string) => {
  const found = new RegExp(`^(?:${name} = |    "${name}": )"([^"]+)",?$`, "m").exec(builder);
  if (!found) throw new Error(`ios/build_public.py has no sentence ${name}`);
  return found[1];
};
const page = fs.readFileSync(path.join(ROOT, "src", "components", "InstallPaste.tsx"), "utf8");
const dicts = [zh, en] as Record<string, string>[];
const CONNECT = Object.keys(zh).filter((k) => k.startsWith("install.connect_"));

describe("the install page and the shortcut that takes its save code by itself", () => {
  it("what the page says the shortcut will say is how the shortcut's sentence begins, in both languages (the shortcut speaks Chinese only)", () => {
    const connected = said("CONNECTED");
    expect(connected.startsWith("接上了。")).toBe(true);
    for (const d of dicts) {
      for (const k of ["install.connect_next", "install.connect_waits", "install.connect_stuck"]) expect(d[k], k).toContain("接上了");
    }
    expect(zh["install.connect_next"]).toContain("「接上了」");
    expect(en["install.connect_next"]).toContain("“接上了”");
  });

  it("the two sentences of the shortcut that send its owner back are the two the page quotes over \"Connect\", by their first words", () => {
    const none = said("NOT_CONNECTED");
    const broken = said("unauthorized");
    expect(none.startsWith("还没接上")).toBe(true);
    expect(broken.startsWith("和 KeepEssence 的连接断开了")).toBe(true);
    for (const d of dicts) {
      expect(d["install.connect_broken"]).toContain("还没接上");
      expect(d["install.connect_broken"]).toContain("连接断开了");
    }
  });

  it("the shortcut sends its owner to the install page and names none of the page's buttons: the page's words can change without a new signature", () => {
    for (const name of ["NOT_CONNECTED", "unauthorized"]) {
      expect(said(name), name).toContain("回到安装页");
      for (const button of [zh["install.connect_run"], zh["install.code_add"], zh["install.code_copy"]]) expect(said(name), name).not.toContain(`「${button}」`);
    }
  });

  it("nobody is told to paste, copy or type anything: the page's lines for this way do not name the save code or the clipboard", () => {
    for (const d of dicts) {
      for (const k of CONNECT) expect(d[k], k).not.toMatch(/存入码|save code|粘贴|paste|复制|拷贝|\bcopy\b|剪贴板|clipboard|输入|\btype\b/i);
    }
  });

  it("the name of the button is the one in the sentences about it", () => {
    for (const [d, open, close] of [[zh, "「", "」"], [en, "“", "”"]] as [Record<string, string>, string, string][]) {
      const button = `${open}${d["install.connect_run"]}${close}`;
      for (const k of ["install.connect_have", "install.connect_stuck", "install.connect_broken", "install.connect_run_sent", "install.connect_run_retap", "install.connect_run_failed", "install.connect_drive"]) {
        expect(d[k], k).toContain(button);
      }
      const add = `${open}${d["install.code_add"]}${close}`;
      for (const k of ["install.connect_retap", "install.connect_failed"]) expect(d[k], k).toContain(add);
    }
  });

  it("the button that runs the shortcut hands it nothing: the address has the name and no input, and the code goes to the clipboard and nowhere else", () => {
    expect(page).toContain("href={SHORTCUT_RUN}");
    expect(page).toContain("location.assign(SHORTCUT_RUN)");
    expect(page).not.toMatch(/SHORTCUT_RUN\s*[+}]\s*[`"'&]|input=|text=/);
    // One place where the code is taken up, and what it does with it: the clipboard.
    expect(page.match(/heldSaveCode\(\)/g)!.length).toBe(1);
    expect(page).toMatch(/async function codeToClipboard\(asking\?: \(\) => void\): Promise<boolean> \{\n {2}const have = heldSaveCode\(\);\n {2}if \(have\) return await copyNow\(have\);\n {2}asking\?\.\(\);\n {2}return copyWhenHere\(saveCode\(t\("install\.code_device"\)\)\);\n\}/);
  });

  it("the download is begun by the page only after the code is on the clipboard", () => {
    // In the steps for this way, `begin` is called in one place: what runs once the clipboard has taken the code.
    expect(page.match(/\bbegin\(link\)/g)!.length).toBe(1);
    expect(page).toMatch(/const go = \(\) => \{\n {4}setPhase\("copied"\);\n {4}begin\(link\);\n {4}onAdd\(\);\n {2}\};/);
    expect(page).toMatch(/if \(await codeToClipboard\(\(\) => setPhase\("busy"\)\)\) go\(\);\n {6}else setPhase\("held"\);/);
  });
});
