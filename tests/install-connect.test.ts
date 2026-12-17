// internal-qa#196: where the published shortcut takes its save code by itself (`"way": "connect"`), the install page and
// the shortcut speak of each other. The page tells its owner what the shortcut will say ("connected"), and which of the
// shortcut's sentences mean "press Connect"; the shortcut sends its owner to Account in Settings, by the names the
// page's navigation has, and names no button there. The shortcut is built by `ios/build_public.py`, whose sentences
// are read here as they are written there, so that a change on one side that the other does not follow is seen
// without a phone. The words on both sides are user experience's (internal-qa#196 c7691112777; what to tap in the
// Shortcuts app, c7718267798; the box the shortcut says "connected" in since r8.4, c7770326788; what to tap once
// "Connect" has opened the Shortcuts app, `install.connect_run_then`, after the seventh window: web#417 c7791483977)
// and are held here word for word; so is the order of what the page draws, by the lines of `InstallPaste.tsx` that
// draw it.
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
const entry = fs.readFileSync(path.join(ROOT, "src", "components", "InstallEntry.tsx"), "utf8");
const css = fs.readFileSync(path.join(ROOT, "src", "styles", "app.css"), "utf8");
/** The mark of the button that runs a shortcut from its card, as the sentences write it: with U+FE0E after it. */
const PLAY = "\u25B6\uFE0E";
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
    // The shortcut speaks Chinese only: wherever the English quotes those three characters, it says what they mean.
    for (const [k, v] of Object.entries(en).filter(([k]) => k.startsWith("install."))) {
      expect(v.split("“接上了”").slice(1).every((after) => after.startsWith(" (connected)")), k).toBe(true);
    }
    expect(Object.entries(en).filter(([k, v]) => k.startsWith("install.") && v.includes("“接上了”")).map(([k]) => k).sort()).toEqual(["install.connect_next", "install.connect_stuck", "install.connect_waits"]);
  });

  it("where the shortcut says that it is connected: in a box of the system's with one button and no Cancel, which the run waits at; the page says that a box pops up and to tap the button in it, and calls the button by no name", () => {
    // r8.4: the run that keeps a save code says its sentence in Show Alert (`ALERT` in the builder), not in the
    // notification at the top of the screen. Whoever takes the box out of the shortcut finds the page's two sentences here.
    expect(builder).toMatch(/^ALERT = \{"WFAlertActionTitle": NAME, "WFAlertActionMessage": text\(OBJ, variable\("话"\)\), "WFAlertActionCancelButtonShown": False\}$/m);
    for (const k of ["install.connect_next", "install.connect_waits"]) {
      expect(zh[k as keyof typeof zh], k).toContain("等它弹出一个框说「接上了」，点一下框里的按钮");
      expect(en[k as keyof typeof zh], k).toContain("A box will pop up saying “接上了” (connected). Tap the button in it");
      for (const d of dicts) expect(d[k], k).not.toMatch(/屏幕顶上|top of the screen/);
    }
    // What is written on that button was read on no phone yet: no sentence of this way calls it by a name. (The two
    // names in `connect_asks` are the buttons of the phone's own questions, which were read.)
    for (const d of dicts) {
      for (const k of CONNECT.filter((k) => k !== "install.connect_asks")) expect(d[k], k).not.toMatch(/「好」|「OK」|“OK”|“Done”|「完成」/);
    }
    // The line for when it said nothing is as it was: it fits a box as it fitted a note.
    expect(zh["install.connect_stuck"]).toBe("没说「接上了」？点下面的「接上」，在弹出的框里选「打开」。");
  });

  it("the shortcut's three sentences, word for word: connected is said of this phone, and the two that send its owner back end alike", () => {
    expect(said("CONNECTED")).toBe("接上了。这部手机以后在哪儿都能直接存。");
    expect(said("NOT_CONNECTED")).toBe("还没接上 KeepEssence，这次没存上。你要存的东西还在原处。打开 KeepEssence，在「设置」的「账户」里接一次，再存就行。");
    expect(said("unauthorized")).toBe("和 KeepEssence 的连接断开了，这次没存上。你要存的东西还在原处。打开 KeepEssence，在「设置」的「账户」里接一次，再存就行。");
    const tail = (text: string) => text.slice(text.indexOf("这次没存上。"));
    expect(tail(said("NOT_CONNECTED"))).toBe(tail(said("unauthorized")));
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

  it("the shortcut sends its owner to Account in Settings, by the two names the page's navigation has, and names none of the page's buttons", () => {
    // No page is called "the install page", and the card on Today is gone once "not now" was pressed: what stays is the
    // part in Account. The two names are the navigation's. They are in a signed file: whoever changes either of them
    // on the page signs and publishes the shortcut anew first (user experience, internal-qa#196 c7691112777), and this
    // line is where that is seen. The page's other words can change without a new signature.
    const where = `打开 KeepEssence，在「${zh["nav.assistants"]}」的「${zh["set.account"]}」里接一次，再存就行。`;
    expect(where).toBe("打开 KeepEssence，在「设置」的「账户」里接一次，再存就行。");
    for (const name of ["NOT_CONNECTED", "unauthorized"]) {
      expect(said(name).endsWith(where), name).toBe(true);
      expect(said(name), name).not.toMatch(/安装页|开始用/);
      for (const button of [zh["install.connect_run"], zh["install.code_add"], zh["install.code_copy"]]) expect(said(name), name).not.toContain(`「${button}」`);
    }
    // And Account is where the standing part is, with the way to connect in each state of it: the Account inside
    // Settings (a device that manages the account), and the page of that name every other device has.
    for (const file of ["AssistantsPage.tsx", "AccountPage.tsx"]) {
      const text = fs.readFileSync(path.join(ROOT, "src", "pages", file), "utf8");
      expect(text, file).toMatch(/<InstallSection\b/);
      expect(text, file).toContain('t("set.account")');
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
      for (const k of ["install.connect_stuck", "install.connect_broken", "install.connect_run_sent", "install.connect_run_retap", "install.connect_run_failed", "install.connect_drive"]) {
        expect(d[k], k).toContain(button);
      }
      const add = `${open}${d["install.code_add"]}${close}`;
      for (const k of ["install.connect_retap", "install.connect_failed"]) expect(d[k], k).toContain(add);
    }
  });

  it("what to tap in the Shortcuts app is said so that neither system leads astray: the mark in the card's corner where there is one (iOS 27.0, where a tap on the card opens it), else the card itself; the mark stays a plain sign and is read by the button's name", () => {
    for (const d of dicts) {
      // Wherever the mark is written, U+FE0E follows it: without it an iPhone draws the picture, a blue square.
      for (const [k, v] of Object.entries(d)) expect(v.split("\u25B6").slice(1).every((after) => after.startsWith("\uFE0E")), k).toBe(true);
      // Said where someone is about to tap, and where the tap went wrong; nowhere else.
      expect(Object.entries(d).filter(([, v]) => v.includes(PLAY)).map(([k]) => k).sort()).toEqual(["install.carry_on", "install.connect_next", "install.connect_opened", "install.connect_run_then", "install.connect_waits"]);
    }
    expect(zh["install.connect_next"]).toContain(`点它右上角的 ${PLAY}；没有 ${PLAY} 就点它本身。`);
    for (const k of ["install.connect_waits", "install.carry_on"] as const) expect(zh[k], k).toContain(`点它右上角的 ${PLAY}（没有 ${PLAY} 就点它本身）`);
    expect(en["install.connect_next"]).toContain(`tap the ${PLAY} in its top right corner. No ${PLAY} there? Tap the shortcut itself.`);
    for (const k of ["install.connect_waits", "install.carry_on"] as const) expect(en[k], k).toContain(`tap the ${PLAY} in its top right corner (no ${PLAY} there? tap the shortcut itself)`);
    // The two that are not said at the moment of the tap name no gesture: two places fewer that could be wrong.
    for (const k of ["install.connect_pitch", "install.connect_drive_title"] as const) {
      expect(zh[k], k).not.toMatch(/点它|点一下|点了|▶/);
      expect(en[k], k).not.toMatch(/tap it|tapped|▶/i);
    }
    // Drawn as a sign of its own in each of the five, which a screen reader reads as "Play" (the button's name on
    // iOS 27.0) and which is told once more to stay a plain sign.
    expect(entry).toContain('const PLAY = "\\u25B6\\uFE0E";');
    expect(entry).toContain('text.split(PLAY).flatMap((piece, i) => (i ? [<span class="play-mark" role="img" aria-label={t("install.play_mark")}>{PLAY}</span>, piece] : [piece]));');
    expect(zh["install.play_mark"]).toBe("播放");
    expect(en["install.play_mark"]).toBe("Play");
    expect(css).toContain(".play-mark { font-variant-emoji: text; }");
    expect(entry).toContain('const CarryOn = ({ id }: { id: string }) => <p class="small" data-testid={id}>{marked(t("install.carry_on"))}</p>;');
    expect(page).toContain('{marked(t("install.connect_next", { name: SHORTCUT_NAME }))}');
    expect(page).toContain('const next = connect ? marked(t("install.connect_waits")) : t("install.next");');
    expect(page).toContain('{marked(t("install.connect_opened"))}');
    expect(page).toContain('{marked(t("install.connect_run_then", { name: SHORTCUT_NAME }))}');
    for (const text of [page, entry]) expect(text).not.toMatch(/\{t\("install\.(carry_on|connect_next|connect_waits|connect_opened|connect_run_then)"/);
  });

  it("\"Connect\" runs the shortcut by no name: it opens the Shortcuts app, where its owner runs it from its card; the address hands over nothing, and the code goes to the clipboard and nowhere else", () => {
    // The name a shortcut gets in the library is the name of the file it was added from, and Safari numbers a download
    // whose name Downloads holds already: the seventh window's card was "存入 KeepEssence 11", and the address that ran
    // it by the published name found nothing (internal-qa#196 c7787813767). So this page knows no address that runs
    // or opens a shortcut by a name.
    expect(page).toContain("href={SHORTCUTS_APP}");
    expect(page).toContain("location.assign(SHORTCUTS_APP)");
    expect(page).not.toMatch(/SHORTCUT_RUN|run-shortcut|open-shortcut|shortcuts:\/\/|[?&]name=|input=|text=/);
    expect(fs.readFileSync(path.join(ROOT, "src", "install-entry.ts"), "utf8")).toContain('export const SHORTCUTS_APP = "shortcuts://";');
    // What to tap there is read before the press takes its owner away: between the sentence over the button and the
    // button, once in each place the button is.
    expect(page).toMatch(/<p class="small" data-testid=\{`\$\{id\}-lead`\}>\{t\(lead\)\}<\/p>\s*<p class="small" data-testid=\{`\$\{id\}-then`\}>\{marked\(t\("install\.connect_run_then", \{ name: SHORTCUT_NAME \}\)\)\}<\/p>\s*<div class="row">\s*<a class="btn quiet small" href=\{SHORTCUTS_APP\}/);
    expect(page.match(/install\.connect_run_then/g)).toHaveLength(1);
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

// The page's words for this way, as user experience settled them (internal-qa#196 c7691112777; `connect_pitch`,
// `connect_drive_title` and the new `connect_opened` in c7718267798; `connect_next` and `connect_waits` in
// c7770326788, for the shortcut that says "connected" in a box), and where they are drawn.
describe("the install page for the shortcut that takes its save code by itself: the settled words and their order", () => {
  it("the Chinese, word for word", () => {
    expect(zh["install.connect_pitch"]).toBe("点下面的按钮添加快捷指令。添加好以后，还要在「快捷指令」里把它接上你的账户，怎么接下面会说。这部手机只接这一次，以后点分享就直接存好。");
    expect(zh["install.connect_file"]).toBe("点地址栏旁的下载箭头，点刚下载的那一个，再选「添加快捷指令」。");
    expect(zh["install.connect_next"]).toBe("然后在「快捷指令」里找到「{name}」，点它右上角的 ▶︎；没有 ▶︎ 就点它本身。等它弹出一个框说「接上了」，点一下框里的按钮，就可以存了。");
    expect(zh["install.connect_asks"]).toBe("接上和第一次存的时候，iPhone 会问你几次。有「始终允许」就点它；没有，就点「允许」或「好」。");
    expect(zh["install.connect_opened"]).toBe("点开看到的是一长串步骤？那是它里面的样子，什么都不用改。退回上一屏，这次点右上角的 ▶︎；没有 ▶︎ 就点卡片中间。");
    expect(zh["install.connect_waits"]).toBe("先在「快捷指令」里找到「存入 KeepEssence」，点它右上角的 ▶︎（没有 ▶︎ 就点它本身）。等它弹出一个框说「接上了」，点一下框里的按钮。接上以后，在任何 App 里打开分享菜单，选它。存好后，这一页会告诉你。");
    expect(zh["install.connect_late_title"]).toBe("添加好了吗？先接上，再去存第一条");
    expect(zh["install.connect_broken"]).toBe("存的时候说「还没接上」或「连接断开了」？点下面的「接上」，在弹出的框里选「打开」。");
    expect(zh["install.connect_stuck"]).toBe("没说「接上了」？点下面的「接上」，在弹出的框里选「打开」。");
    expect(zh["install.connect_run_sent"]).toBe("没接上？再点一次「接上」，在弹出的框里选「打开」。");
    expect(zh["install.connect_ready_help"]).toBe("存不上了？");
    expect(zh["install.connect_drive_title"]).toBe("接的时候，弹出的是一个报错的框");
    expect(zh["install.connect_drive"]).toBe("多半是这部手机没开 iCloud 云盘。打开 iPhone 的「设置」，点最上面你的名字，进「iCloud」，把「iCloud 云盘」打开，再回到这一页点「接上」。");
  });

  it("the English, word for word", () => {
    expect(en["install.connect_pitch"]).toBe("Tap the button below to add the shortcut. Once it’s added, you connect it to your account in the Shortcuts app; the steps below show how. You do this once on this iPhone. After that, sharing saves right away.");
    expect(en["install.connect_file"]).toBe("Tap the download arrow by the address bar, tap the file you just downloaded, then choose “Add Shortcut”.");
    expect(en["install.connect_next"]).toBe("Then find “{name}” in the Shortcuts app and tap the ▶︎ in its top right corner. No ▶︎ there? Tap the shortcut itself. A box will pop up saying “接上了” (connected). Tap the button in it, and you can save.");
    expect(en["install.connect_asks"]).toBe("While connecting and on your first save, iPhone asks a few times. Tap “Always Allow” if it’s there; otherwise “Allow” or “OK”.");
    expect(en["install.connect_opened"]).toBe("Opened it and see a long list of steps? That’s the inside of the shortcut; don’t change anything. Go back one screen and tap the ▶︎ in the top right corner this time. No ▶︎ there? Tap the middle of the card.");
    expect(en["install.connect_waits"]).toBe("First find “存入 KeepEssence” in the Shortcuts app and tap the ▶︎ in its top right corner (no ▶︎ there? tap the shortcut itself). A box will pop up saying “接上了” (connected). Tap the button in it. Once it’s connected, open the share menu in any app and choose it. When it’s saved, this page will tell you.");
    expect(en["install.connect_late_title"]).toBe("Added it? Connect it, then save your first one");
    expect(en["install.connect_stuck"]).toBe("Didn’t see “接上了” (connected)? Tap “Connect” below, then choose Open in the box that appears.");
    expect(en["install.connect_ready_help"]).toBe("Can’t save any more?");
    expect(en["install.connect_drive_title"]).toBe("Got an error box while connecting");
    expect(en["install.connect_drive"]).toBe("Most likely iCloud Drive is off on this iPhone. Open the iPhone’s Settings app, tap your name at the top, go to iCloud, turn on iCloud Drive, then come back to this page and tap “Connect”.");
  });

  it("what to tap once \"Connect\" has opened the Shortcuts app, word for word as user experience settled it (web#417 c7791483977): the card is told by how its name begins, since a number may follow; the tap is said as everywhere else; and of several cards it is the one with the highest number", () => {
    const [zhThen, enThen] = [zh["install.connect_run_then"], en["install.connect_run_then"]];
    expect(zhThen).toBe(`「快捷指令」打开后，找到名字以「{name}」开头的那一条（后面可能带个数字），点它右上角的 ${PLAY}；没有 ${PLAY} 就点它本身。有好几条，就点数字最大的那一条。`);
    expect(enThen).toBe(`When the Shortcuts app opens, find the shortcut whose name starts with “{name}” (it may end in a number) and tap the ${PLAY} in its top right corner. No ${PLAY} there? Tap the shortcut itself. If there are several, tap the one with the highest number.`);
    // The two phrases it is put together from are the ones settled before: how `help_empty` tells the card, and how
    // `connect_next` says the tap.
    expect(zhThen).toContain("名字以「{name}」开头的");
    expect(zhThen).toContain("（后面可能带个数字）");
    expect(zh["install.help_empty"]).toContain("名字以「{name}」开头的（后面可能带个数字）");
    expect(zhThen).toContain(`点它右上角的 ${PLAY}；没有 ${PLAY} 就点它本身。`);
    expect(zh["install.connect_next"]).toContain(`点它右上角的 ${PLAY}；没有 ${PLAY} 就点它本身。`);
    expect(enThen).toContain("whose name starts with “{name}” (it may end in a number)");
    expect(en["install.help_empty"]).toContain("whose name starts with “{name}” (it may end in a number)");
    expect(enThen).toContain(`tap the ${PLAY} in its top right corner. No ${PLAY} there? Tap the shortcut itself.`);
    expect(en["install.connect_next"]).toContain(`tap the ${PLAY} in its top right corner. No ${PLAY} there? Tap the shortcut itself.`);
    // Which of several: said last, once, after the tap. "The highest number is the newest one added" is a reading of
    // how the cards came by their numbers (docs/pitfalls.md), not a measurement: the eighth window measures it.
    expect(zhThen.endsWith("有好几条，就点数字最大的那一条。")).toBe(true);
    expect(enThen.endsWith(" If there are several, tap the one with the highest number.")).toBe(true);
    // It says when: once the app is open. And it does not say what the shortcut then says: the lines over it do.
    expect(zhThen.startsWith("「快捷指令」打开后，")).toBe(true);
    expect(enThen.startsWith("When the Shortcuts app opens, ")).toBe(true);
    for (const then of [zhThen, enThen]) expect(then).not.toContain("接上了");
    // The name is filled in where it is drawn, as in `connect_next`: no sentence of this way's button writes it out.
    for (const d of dicts) for (const k of CONNECT.filter((k) => k.startsWith("install.connect_run"))) expect(d[k], k).not.toContain("存入 KeepEssence");
  });

  it("no line asks whether someone \"added it already\": before any press the way to connect is led by what the shortcut says when it cannot save", () => {
    for (const d of dicts) expect("install.connect_have" in d).toBe(false);
    expect(page).not.toContain("connect_have");
    expect(page).toContain('{connect && <Reconnect lead={added || waits ? "install.connect_stuck" : "install.connect_broken"} />}');
    expect(page).toContain('{connect && <Reconnect lead="install.connect_broken" id="install-reconnect" />}');
  });

  it("under the button that was pressed: first what to do, in the order it is done, then what to do when something did not happen", () => {
    const stack = /<div class="row wrap">\s*\{link \? \(\s*<a class=\{btn\} href=\{link\} data-testid="install-main" data-way="icloud" onClick=\{onAdd\}>\{t\("install\.code_add"\)\}<\/a>\s*\) : \(\s*<Download cls=\{btn\} id="install-main" label=\{t\("install\.code_add"\)\} onPress=\{onAdd\} \/>\s*\)\}\s*<\/div>\s*\{added && !link && <p class="small" role="status" data-testid="install-code-file">\{t\("install\.connect_file"\)\}<\/p>\}\s*<p class="small" data-testid="install-connect-next">\{marked\(t\("install\.connect_next", \{ name: SHORTCUT_NAME \}\)\)\}<\/p>\s*\{added && <ConnectAsks \/>\}\s*<p class="small" data-testid="install-connect-again">\{t\("install\.connect_again"\)\}<\/p>\s*\{added && !link && <p class="small" data-testid="install-code-files-app">\{t\("install\.code_files_app", \{ name: SHORTCUT_NAME \}\)\}<\/p>\}\s*<ConnectOpened \/>\s*<\/div>/;
    expect(page).toMatch(stack);
    // What did not happen is in the order it can go wrong in: the download, the arrow, then the tap in the Shortcuts
    // app that opened the shortcut and did not run it (iOS 27.0), the last line of the steps.
    expect(page).toContain('const ConnectOpened = ({ id = "install-connect-opened" }: { id?: string }) => <p class="small" data-testid={id}>{marked(t("install.connect_opened"))}</p>;');
    // On the card of someone who came back a minute on, it is right under what to tap; nowhere else.
    expect(page).toMatch(/data-testid="install-late">\{next\}<\/p>\s*\{connect && <ConnectOpened id="install-late-opened" \/>\}\s*\{connect \? <Reconnect lead="install\.connect_stuck" id="install-late-connect" \/> : <CarryOn id="install-late-carry-on" \/>\}/);
    expect(page.match(/<ConnectOpened /g)).toHaveLength(2);
    // The last of them, "it did not say that it is connected", with the button, is right under the steps.
    expect(page).toMatch(/<Steps link=\{link\} added=\{added\} begun=\{added\} onAdd=\{add\} \/>\s*\{connect && <Reconnect lead=/);
    // The sentence about the file is this way's own: it ends at the system's "Add Shortcut", which the other one leaves out.
    expect(page.match(/install\.connect_file/g)).toHaveLength(1);
    expect(page.match(/install\.help_tap_only/g)).toHaveLength(1);
    expect(page.slice(page.indexOf("function ConnectSteps("))).not.toContain("install.help_tap_only");
  });

  it("what the phone asks is said for this way on the card as in Account: under the lines for someone who has it until the button was pressed, then among the steps; once at a time", () => {
    expect(page).toContain('const ConnectAsks = () => <p class="small" data-testid="install-asks" data-way="connect">{t("install.connect_asks")}</p>;');
    expect(page.match(/<ConnectAsks \/>/g)).toHaveLength(2);
    // Not by the `asks` the standing part passes (the card passes none): by the way itself.
    expect(page).toMatch(/\{!waits && <HaveIt \/>\}\s*\{\/\*.*?\*\/\}\s*\{connect \? !added && <ConnectAsks \/> : asks && <Asks \/>\}\s*<Help open=\{back\} still=\{back\} close=\{close\}>/);
    // The other ways' sentence is not this way's: that one says the phone asks at the first save, this one at connecting too.
    expect(page.match(/<Asks \/>/g)).toHaveLength(1);
    for (const d of dicts) expect(d["install.connect_asks"]).not.toBe(d["install.first_asks"]);
  });

  it("a device that cannot hand out a code is not told to press a button that is not there", () => {
    expect(page).toMatch(/\) : connect \? \(\s*\/\/.*\n\s*canManage\(\) && <p class="install-pitch" data-testid="install-code-pitch">\{t\("install\.connect_pitch"\)\}<\/p>\s*\) : \(\s*<p class="install-pitch" data-testid="install-code-pitch">\{t\("install\.code_pitch"\)\}<\/p>/);
    expect(page.match(/install\.connect_pitch/g)).toHaveLength(1);
    // The sentence it is told in the place of the button is not settled yet (the way out it names does not lead anywhere): as it was.
    expect(zh["install.connect_no_manage"]).toBe("这台设备没有「管理」权限，装不了。请在有「管理」权限的设备上打开这一页。");
  });

  it("the late card says once to delete what there is too much of, and its heading says to connect before saving", () => {
    expect(page).toMatch(/<Several id="install-late-several" \/>\s*\{\/\*.*?\*\/\}\s*\{!connect && <HaveIt \/>\}\s*<Help key="late" close=\{close\}>/);
    expect(entry).toContain('<h2 class="install-title">{t(late ? (connect ? "install.connect_late_title" : "install.late_title") : waits ? "install.wait_title" : "install.card_title")}</h2>');
    expect(entry).toContain("<Title late={isLate} waits={waits} connect={connect} />");
  });

  it("pressed in the late card's fold: the steps that come into view at that press begin as pressed ones, and those of a fold never do", () => {
    // Both kinds of steps, the ones that paste and the ones that connect, begin by what they are told when first drawn.
    expect(page.match(/const \[phase, setPhase\] = useState<Phase>\(begun \? "copied" : "idle"\);/g)).toHaveLength(2);
    expect(page).not.toContain('useState<Phase>("idle")');
    // Told so in one place: the steps in view, on the card the late one gives way to. Not in the late card's fold (a
    // press there is to put the code on the clipboard again), nor in the fold of a phone that has it.
    expect(page.match(/ begun=\{/g)).toHaveLength(1);
    expect(page).toContain("<Steps link={link} added={added} begun={added} onAdd={add} />");
    expect(page).toMatch(/<p class="small" data-testid="install-again">\{t\("install\.again"\)\}<\/p>\s*\{\/\*.*?\*\/\}\s*<Steps link=\{link\} small added=\{added\} onAdd=\{add\} \/>\s*<\/Help>/);
    expect(page).toContain("<Steps link={link} small added={again} onAdd={add} />");
    // That it was pressed is set before the press is told, which is what draws the card anew.
    expect(page).toContain("const add = () => void window.setTimeout(() => { setAdded(true); setAgain(has); notePressed(); });");
  });

  it("the fold of a phone that has it is named by what brought its owner there", () => {
    expect(page).toContain('<Help title={t(connect ? "install.connect_ready_help" : "install.ready_help")} open={again} close={close}>');
    // In it the way to connect is the first line.
    expect(page).toMatch(/open=\{again\} close=\{close\}>\s*\{connect && <Reconnect lead="install\.connect_broken" id="install-reconnect" \/>\}/);
  });
});
