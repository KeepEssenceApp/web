// A share that came from the shortcut of November is told so on /share, with the way to the new one.
import { describe, expect, it } from "vitest";
import { INSTALL_PART, OLD_NOTE_TIMES, UNREAD, comesToInstall, fromOldShortcut, oldNoteFor, oldNoteShows, type Published } from "../src/install-entry";
import { SAID, bringsShare, comesBack, saidBefore, withSaid } from "../src/share-said";
import { zh } from "../src/i18n/zh";
import { en } from "../src/i18n/en";
import { read } from "./helpers";

describe("/share: a share from the old shortcut", () => {
  it("is known on an iPhone by the address in `url`; not on another device, and not without one", () => {
    expect(fromOldShortcut("?url=https%3A%2F%2Fexample.org%2Fa", "iphone")).toBe(true);
    expect(fromOldShortcut("url=https://example.org/a&title=x", "iphone")).toBe(true);
    expect(fromOldShortcut("?url=https%3A%2F%2Fexample.org%2Fa", "android")).toBe(false);
    expect(fromOldShortcut("?url=https%3A%2F%2Fexample.org%2Fa", "desktop")).toBe(false);
    expect(fromOldShortcut("?text=https%3A%2F%2Fexample.org%2Fa", "iphone")).toBe(false);
    expect(fromOldShortcut("?url=%20", "iphone")).toBe(false);
    expect(fromOldShortcut("", "iphone")).toBe(false);
  });

  it("is not said every time: never after \"not now\", and three times at most without it", () => {
    expect(OLD_NOTE_TIMES).toBe(3);
    expect([0, 1, 2, 3, 4].map((shown) => oldNoteShows(false, shown))).toEqual([true, true, true, false, false]);
    expect(oldNoteShows(true, 0)).toBe(false);
    expect(oldNoteShows(false, Number.NaN)).toBe(true);
    const note = read("src/components/OldShortcut.tsx");
    for (const used of ["oldNoteDue()", "noteOldShown()", "closeOldNote()", 't("install.close")']) expect(note).toContain(used);
    expect(zh["install.close"]).toBe("以后再说");
  });

  it("says it in words a reader knows (not \"the old one\"), sends nobody to delete or replace anything, and goes by the iPhone entry's switch", () => {
    expect(zh["install.old_shortcut"]).toBe("有更省事的存法了。装上它，以后点分享就直接存好，不用再打开这个网页。");
    expect(en["install.old_shortcut"]).toBe("There’s a quicker way to save now. Install it, and sharing saves right away. No need to open this page.");
    for (const v of [zh["install.old_shortcut"], en["install.old_shortcut"]]) expect(v).not.toMatch(/替换|删|旧|那一条|replace|delete|remove|\bold\b/i);
    const note = read("src/components/OldShortcut.tsx");
    expect(note).toContain("iphoneEntryOn()");
    expect(note).toContain("notePressed()");
    expect(note).not.toMatch(/shortcuts:\/\/|keepessence\.app\/|icloud\.com/);
  });
});

// web#438. Where the published shortcut is given a save code, one put on the phone from the note would have none:
// the note's button then leads to the part in Account, which hands the code over.
describe("/share: the note's button where the published shortcut is given a save code (web#438)", () => {
  const APPLE = "https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef";
  const says = (way: Published["way"], icloud: string | null = null): Published => ({ icloud, way, unread: false });
  const note = read("src/components/OldShortcut.tsx");
  /** The one line of the note that draws the button of `testid`. */
  const button = (testid: string) => note.split("\n").filter((line) => line.includes(`data-testid="${testid}"`));

  it("one judgment says what the note is: it leads under `connect` and `paste` on a device that manages the account, with Apple's link or without", () => {
    for (const way of ["connect", "paste"] as const) {
      expect(oldNoteFor(says(way), true), way).toBe("leads");
      expect(oldNoteFor(says(way, APPLE), true), `${way} with Apple's link`).toBe("leads");
    }
    expect(note).toContain('const kind = old ? oldNoteFor(site, canManage()) : "none";');
    expect(note).toContain('const shown = kind !== "none";');
    // Nothing else in the note looks at how the published shortcut saves, or at the tier.
    expect(note).not.toMatch(/\.way\b|\.unread\b|givenCode|canRead|tier\(/);
    expect(note.match(/canManage\(\)/g)).toHaveLength(1);
  });

  it("under `connect` and `paste` it is not drawn on a device that only reads, or only saves (the one would be led to a dead end, the other has no Account)", () => {
    for (const way of ["connect", "paste"] as const) {
      expect(oldNoteFor(says(way), false), way).toBe("none");
      expect(oldNoteFor(says(way, APPLE), false), `${way} with Apple's link`).toBe("none");
    }
  });

  it("the shortcut that saves by itself (no `way` in the file) is installed from the note as ever, on any device, with Apple's link or without: not this ticket's", () => {
    for (const manages of [true, false]) {
      expect(oldNoteFor(says("device"), manages)).toBe("installs");
      expect(oldNoteFor(says("device", APPLE), manages)).toBe("installs");
    }
  });

  it("`web`, a file that could not be read, and no answer yet: not drawn, as before, whatever the device", () => {
    for (const manages of [true, false]) {
      expect(oldNoteFor(says("web"), manages)).toBe("none");
      expect(oldNoteFor(says("web", APPLE), manages)).toBe("none");
      expect(oldNoteFor(UNREAD, manages)).toBe("none");
      // Not read, whatever else the stand-in holds: nothing is drawn by it.
      for (const way of ["device", "connect", "paste"] as const) expect(oldNoteFor({ ...says(way, APPLE), unread: true }, manages), way).toBe("none");
      expect(oldNoteFor(undefined, manages)).toBe("none");
    }
  });

  it("the button that leads has user experience's words to the letter, in a key of its own; the words of the button that installs are untouched", () => {
    expect(zh["install.old_shortcut_go"]).toBe("去安装 ›");
    expect(en["install.old_shortcut_go"]).toBe("Set it up ›");
    // One plain space, then U+203A: not a narrow or a no-break space, and not ">".
    expect([...zh["install.old_shortcut_go"]].map((c) => c.codePointAt(0))).toEqual([0x53bb, 0x5b89, 0x88c5, 0x20, 0x203a]);
    expect([...en["install.old_shortcut_go"]].slice(-2).map((c) => c.codePointAt(0))).toEqual([0x20, 0x203a]);
    expect(zh["install.button"]).toBe("安装到 iPhone");
    expect(en["install.button"]).toBe("Install on iPhone");
    // The sentence above it is the same one (user experience: it says what comes of installing; the part in Account says the rest).
    expect(zh["install.old_shortcut"]).toBe("有更省事的存法了。装上它，以后点分享就直接存好，不用再打开这个网页。");
    expect(en["install.old_shortcut"]).toBe("There’s a quicker way to save now. Install it, and sharing saves right away. No need to open this page.");
  });

  it("the button that leads is a link to the part in Account and nothing else: no file, no link of Apple's, no press kept, no line about a download", () => {
    const leads = button("old-shortcut-go");
    expect(leads).toHaveLength(1);
    expect(leads[0].trim()).toBe('<a class="btn" href={`${accountHref()}#${INSTALL_PART}`} data-testid="old-shortcut-go" data-way="account">{t("install.old_shortcut_go")}</a>');
    expect(leads[0]).not.toMatch(/download|SHORTCUT_|link\b|notePressed|setDownloaded|onClick|install\.button/);
    // It is drawn by the judgment, before Apple's link is looked at.
    expect(note.indexOf('{kind === "leads" ? (')).toBeGreaterThan(-1);
    expect(note.indexOf('{kind === "leads" ? (')).toBeLessThan(note.indexOf(") : link ? ("));
    // The two that install are as they were: each keeps the press, and only the file says where it went.
    const installs = button("old-shortcut-install");
    expect(installs).toHaveLength(2);
    expect(installs[0].trim()).toBe('<a class="btn" href={link} data-testid="old-shortcut-install" data-way="icloud" onClick={() => notePressed()}>{t("install.button")}</a>');
    expect(installs[1].trim()).toBe('<a class="btn" href={SHORTCUT_PATH} download={SHORTCUT_FILE} data-testid="old-shortcut-install" data-way="download" onClick={() => (notePressed(), setDownloaded(true))}>{t("install.button")}</a>');
    expect(note.match(/notePressed\(\)/g)).toHaveLength(2);
    expect(note.match(/setDownloaded\(true\)/g)).toHaveLength(1);
    // The line about the file is said under a button that installs, and under no other: what the site published is asked
    // again at each coming back (web#444), and a note whose file was pressed for can be the one that leads by then.
    expect(note).toContain('{downloaded && kind === "installs" && <p class="small" role="status" data-testid="old-shortcut-hint">{t("install.ios_download_hint")}</p>}');
    expect(note.match(/old-shortcut-hint/g)).toHaveLength(1);
  });

  it("the part in Account is come to by one address only: `#install`, and no other fragment", () => {
    expect(INSTALL_PART).toBe("install");
    expect(comesToInstall("#install")).toBe(true);
    for (const other of ["", "#", "install", "#Install", "#install2", "#install-help", "#account", "#/install", "?install", "#install#install"]) expect(comesToInstall(other), other).toBe(false);
  });

  it("come to by that address, the part is put in its place once, when what it holds is decided, and its heading takes the focus; by any other address nothing is done", () => {
    const entry = read("src/components/InstallEntry.tsx");
    expect(entry).toContain(
      [
        '  const settled = where !== "iphone" || (!!site && devices !== null);',
        "  const came = useRef(false);",
        "  useLayoutEffect(() => {",
        "    if (came.current || !settled || !comesToInstall(location.hash)) return;",
        "    came.current = true;",
        '    part.current?.scrollIntoView({ block: "start" });',
        "    title.current?.focus({ preventScroll: true });",
        "  }, [settled]);",
      ].join("\n"),
    );
    // Set, not moved (user experience, 2026-12-17: at once is the steadiest): no scroll of the browser's own making,
    // whose time and curve are not the tokens' (docs/motion.md), and no class that sets the part moving.
    expect(entry.match(/comesToInstall\(/g)).toHaveLength(1);
    expect(entry.match(/part\.current/g)).toHaveLength(1);
    expect(entry.match(/title\.current/g)).toHaveLength(1);
    expect(entry).not.toMatch(/behavior:\s*"smooth"/);
    expect(entry).toContain('<section class="stack tight install-section" ref={part} data-part="install" data-testid="install-section" data-platform={where}>');
    // Nothing on the page has an `id` of the address's name: the browser would bring it into view itself, at a moment of its own.
    expect(entry).not.toMatch(/\bid=\{INSTALL_PART\}|\bid="install"/);
    // The heading can be given the focus and is never in the order of the Tab key.
    expect(entry).toContain('<H class="label" ref={title} tabIndex={-1}>{t("install.title")}</H>');
    const css = read("src/styles/app.css");
    // Under the top of the screen by a step of the tokens, and under what the phone keeps there: nothing covers the heading.
    expect(css).toContain(".install-section { scroll-margin-top: calc(var(--ke-space-4) + env(safe-area-inset-top)); }");
    expect(css).toContain(".install-section > .label:focus-visible { outline: none; }");
    expect(css).not.toMatch(/(?<!over)scroll-behavior/);
    // The router is as it was: an address it goes to is compared without its fragment, and the page starts from its top.
    const router = read("src/router.ts");
    expect(router).toContain("if (!stay) window.scrollTo(0, 0);");
    expect(router).not.toMatch(/location\.hash|comesToInstall|INSTALL_PART/);
  });
});

// The page at /share clears its address as soon as it has taken the share. Come back to (Back, from Account), it says
// what it said and saves nothing.
describe("/share come back to: what it said of the share is said again, and nothing is saved again (web#438)", () => {
  const saved = { ok: true, sentence: "已存入。", images: false };

  it("an address brings a share by any of the things one is handed over in; a bare /share brings none", () => {
    for (const search of ["?url=https%3A%2F%2Fexample.org%2Fa", "?text=a", "?title=a", "?files=2", "?lost=1", "url=", "?a=1&text="]) expect(bringsShare(search), search).toBe(true);
    for (const search of ["", "?", "?a=1", "?urls=1", "?URL=https%3A%2F%2Fexample.org"]) expect(bringsShare(search), search).toBe(false);
  });

  it("what was said is kept in the entry's state under its own name, beside whatever else the entry holds", () => {
    expect(SAID).toBe("shareSaid");
    expect(withSaid(null, saved)).toEqual({ shareSaid: saved });
    expect(withSaid({ today: 1 }, saved)).toEqual({ today: 1, shareSaid: saved });
    expect(withSaid({ shareSaid: { ok: false, sentence: "x", images: true } }, saved)).toEqual({ shareSaid: saved });
    for (const not of [undefined, "x", 3]) expect(withSaid(not, saved)).toEqual({ shareSaid: saved });
  });

  it("it is read back only where the address brings nothing: a share in the address is taken, whatever the entry holds", () => {
    expect(saidBefore("", withSaid(null, saved), true)).toEqual(saved);
    expect(saidBefore("", withSaid({ today: 1 }, { ok: false, sentence: "没有存成。", images: true }), true)).toEqual({ ok: false, sentence: "没有存成。", images: true });
    expect(saidBefore("?url=https%3A%2F%2Fexample.org%2Fa", withSaid(null, saved), true)).toBeNull();
    expect(saidBefore("?files=1", withSaid(null, saved), true)).toBeNull();
  });

  it("and only at a coming back through the browser's history: loaded anew where it stands, or opened by its bare address, the page says that nothing was shared, as it always did (QA #123)", () => {
    expect(saidBefore("", withSaid(null, saved), false)).toBeNull();
    // Come back to: the page was on the screen before since the app was loaded; or the app was loaded at another
    // address; or the browser loaded it by the history.
    for (const loadedBy of ["navigate", "reload", "back_forward", undefined]) {
      expect(comesBack(true, true, loadedBy), String(loadedBy)).toBe(true);
      expect(comesBack(false, false, loadedBy), String(loadedBy)).toBe(true);
      expect(comesBack(true, false, loadedBy), String(loadedBy)).toBe(true);
    }
    expect(comesBack(false, true, "back_forward")).toBe(true);
    // Not: loaded at /share, on the screen for the first time, and not loaded by the history.
    for (const loadedBy of ["navigate", "reload", "prerender", "", undefined]) expect(comesBack(false, true, loadedBy), String(loadedBy)).toBe(false);
  });

  it("what is not a kept sentence is as nothing: the page then does what it always did", () => {
    for (const state of [null, undefined, "x", 1, {}, { today: 1 }, { shareSaid: null }, { shareSaid: "已存入。" }, { shareSaid: { ok: true } }, { shareSaid: { sentence: "已存入。" } }, { shareSaid: { ok: "true", sentence: "已存入。" } }]) {
      expect(saidBefore("", state, true), JSON.stringify(state)).toBeNull();
    }
    // Pictures are among what came only where that was kept as such.
    expect(saidBefore("", { shareSaid: { ok: true, sentence: "已存入。" } }, true)).toEqual(saved);
    expect(saidBefore("", { shareSaid: { ok: true, sentence: "已存入。", images: "yes" } }, true)).toEqual(saved);
  });

  it("the page reads it once as it is put on the screen, takes nothing when it is there, and writes it wherever it says a sentence", () => {
    const page = read("src/pages/SharePage.tsx");
    expect(page).toContain(
      ["  const [before] = useState(() => {", "    const back = comesBack(shownBefore, loadedHere, loadedBy());", "    shownBefore = true;", "    return saidBefore(search, history.state, back);", "  });"].join("\n"),
    );
    // Where the app was loaded is read as the page's file is, before anything changes the address; the kind of the
    // navigation is the browser's own word; and that the page was shown is set in that one place.
    expect(page).toContain('\nconst loadedHere = location.pathname === "/share";\n');
    expect(page).toContain('const loadedBy = () => (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;');
    expect(page).toContain("\nlet shownBefore = false;\n");
    expect(page.match(/\bshownBefore = /g)).toHaveLength(2);
    expect(page).toContain("const [result, setResult] = useState<Outcome | null>(before && { ok: before.ok, sentence: before.sentence });");
    // Before anything of the address is read, and before the address is cleared.
    const taken = page.indexOf("    if (before) return;\n");
    expect(taken).toBeGreaterThan(page.indexOf("    started.current = true;\n"));
    expect(taken).toBeLessThan(page.indexOf("    const q = new URLSearchParams(search);"));
    expect(taken).toBeLessThan(page.indexOf('    history.replaceState(null, "", "/share");'));
    // Written on the page's own entry only: left while the save was on its way, the entry is another page's.
    expect(page).toContain('  if (location.pathname === "/share") history.replaceState(withSaid(history.state, said), "");');
    // Every sentence the page says goes through the one that keeps it.
    expect(page.match(/setResult\(/g)).toHaveLength(1);
    expect(page.match(/\bsay\(/g)).toHaveLength(2);
    expect(page).toContain("    setResult(said);\n    keepSaid(");
  });
});
