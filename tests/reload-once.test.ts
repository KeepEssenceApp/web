// public/reload-once.js asks for the page again, once, when one of its files under /assets/ does not load.
// Held here from the sources: the app's two pages load it as a file, in the head, before the place where the build
// puts the files under /assets/, and no page has code written into it. What the file does is run here in a window
// that is made up; in a real browser it is e2e/reload-once.spec.ts, e2e/qa-77.spec.ts and e2e/web-101.spec.ts.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { writtenIntoPage } from "../dev/release-tarball.mjs";
import { read, ROOT, walk } from "./helpers";

const FILE = "public/reload-once.js";
const ADDRESS = "/reload-once.js";
const SAID = "KeepEssence could not be loaded. Reload the page. / 页面没有载入，请刷新。";
const MARK = "ke.reloaded";

describe("the pages load the script as a file", () => {
  for (const [page, entry] of [
    ["index.html", "/src/main.tsx"],
    ["save.html", "/src/save-link/main.tsx"],
  ]) {
    it(`${page}: one plain script tag in the head, and the page's own module after it`, () => {
      const html = read(page);
      const scripts = [...html.matchAll(/<script\b[^>]*>[\s\S]*?<\/script>/g)].map((m) => m[0]);
      expect(scripts).toEqual([`<script src="${ADDRESS}"></script>`, `<script type="module" src="${entry}"></script>`]);
      // The build adds the files under /assets/ just before </head>: the tag is the last thing in the head, so they follow it.
      expect(html).toMatch(new RegExp(`<script src="${ADDRESS}"></script>\\n  </head>`));
      expect(writtenIntoPage(html)).toEqual([]);
    });
  }

  it("the file is at the top of public/, so its address has no version in it", () => {
    expect(fs.statSync(path.join(ROOT, FILE)).isFile()).toBe(true);
    expect(read("vite.config.ts")).not.toMatch(/publicDir|reload-once/);
  });

  it("no page of the sources has code written into it", () => {
    const pages = [...fs.readdirSync(ROOT).filter((name) => name.endsWith(".html")), ...walk("public", [".html"])];
    expect(pages).toEqual(expect.arrayContaining(["index.html", "save.html"]));
    expect(pages.filter((page) => writtenIntoPage(read(page)).length)).toEqual([]);
  });
});

type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void };
type Target = { tagName?: string; src?: string; href?: string };

/** A store that keeps what it is given. */
function keeps(start: Record<string, string> = {}): Store & { held: Map<string, string> } {
  const held = new Map(Object.entries(start));
  return { held, getItem: (key) => held.get(key) ?? null, setItem: (key, value) => void held.set(key, value), removeItem: (key) => void held.delete(key) };
}

/** Runs the file in a window that is made up: its storage, one #app, and a count of how often the page was asked for again. */
function opened(sessionStorage: Store, app: { firstChild: unknown; textContent: string } | null = { firstChild: null, textContent: "" }) {
  const listeners: { type: string; listener: (ev: { target: Target }) => void; capture: unknown }[] = [];
  const page = { reloads: 0, app };
  vm.runInNewContext(read(FILE), {
    sessionStorage,
    location: { reload: () => void page.reloads++ },
    document: { getElementById: (id: string) => (id === "app" ? app : null) },
    addEventListener: (type: string, listener: (ev: { target: Target }) => void, capture?: unknown) => void listeners.push({ type, listener, capture }),
  });
  const fire = (type: string, target: Target = {}) => listeners.filter((l) => l.type === type).forEach((l) => l.listener({ target }));
  return { page, listeners, fails: (target: Target) => fire("error", target), loads: () => fire("load") };
}

const SCRIPT: Target = { tagName: "SCRIPT", src: "https://made-up.example/assets/index-AbC123.js" };
const STYLE: Target = { tagName: "LINK", href: "https://made-up.example/assets/index-AbC123.css" };

describe("what the file does, in a window that is made up", () => {
  it("listens for a file that fails before the failure reaches the file's own tag", () => {
    const { listeners } = opened(keeps());
    // A file that does not load says so at its own tag and nowhere above it: only a listener that is told first hears it.
    expect(listeners.map((l) => [l.type, l.capture])).toEqual([["error", true], ["load", undefined]]);
  });

  it("a file under /assets/ fails: the mark is written and the page is asked for again, once", () => {
    const store = keeps();
    const { page, fails } = opened(store);
    fails(SCRIPT);
    expect(page.reloads).toBe(1);
    expect(store.held.get(MARK)).toBe("1");
    // the style sheet of the same page fails a moment later: nothing more is done on a page that is leaving
    fails(STYLE);
    expect(page.reloads).toBe(1);
    expect(page.app?.textContent).toBe("");
  });

  it("the page that was asked for again does not ask: it says that it could not be loaded", () => {
    const store = keeps({ [MARK]: "1" });
    const { page, fails, loads } = opened(store);
    fails(STYLE);
    expect(page.reloads).toBe(0);
    expect(page.app?.textContent).toBe(SAID);
    // and its mark stays when the page has finished loading, so a reload by hand is one fetch
    loads();
    expect(store.held.get(MARK)).toBe("1");
  });

  it("a page that is drawn is not written over, and a page with no #app is left as it is", () => {
    const drawn = { firstChild: {}, textContent: "the app" };
    const one = opened(keeps({ [MARK]: "1" }), drawn);
    one.fails(SCRIPT);
    expect(drawn.textContent).toBe("the app");
    const none = opened(keeps({ [MARK]: "1" }), null);
    expect(() => none.fails(SCRIPT)).not.toThrow();
    expect(none.page.reloads).toBe(0);
  });

  it("a page whose files all loaded loses the mark, so the next new version is asked for again once more", () => {
    const store = keeps({ [MARK]: "1" });
    const { loads } = opened(store);
    loads();
    expect(store.held.has(MARK)).toBe(false);
  });

  it("only a script or a style sheet under /assets/ counts", () => {
    const store = keeps();
    const { page, fails } = opened(store);
    fails({ tagName: "IMG", src: "https://made-up.example/assets/picture.png" });
    fails({ tagName: "SCRIPT", src: "https://made-up.example/reload-once.js" });
    fails({ tagName: "LINK", href: "https://made-up.example/manifest.webmanifest" });
    fails({ tagName: "IMG", src: "https://made-up.example/v1/assets/as_1/download" });
    fails({}); // an error of a script that ran: its target is the window
    expect(page.reloads).toBe(0);
    expect(page.app?.textContent).toBe("");
    expect(store.held.size).toBe(0);
  });

  it("a browser that will not keep the mark is not asked again: one try fewer, never without end", () => {
    const throws: Store = {
      getItem: () => {
        throw new Error("no storage");
      },
      setItem: () => {
        throw new Error("no storage");
      },
      removeItem: () => {
        throw new Error("no storage");
      },
    };
    const refused = opened(throws);
    refused.fails(SCRIPT);
    expect(refused.page.reloads).toBe(0);
    expect(refused.page.app?.textContent).toBe(SAID);
    expect(() => refused.loads()).not.toThrow();

    const full: Store = {
      getItem: () => null,
      setItem: () => {
        throw new Error("full");
      },
      removeItem: () => undefined,
    };
    const cannotWrite = opened(full);
    cannotWrite.fails(SCRIPT);
    expect(cannotWrite.page.reloads).toBe(0);
    expect(cannotWrite.page.app?.textContent).toBe(SAID);

    const drops: Store = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
    const dropped = opened(drops);
    dropped.fails(SCRIPT);
    expect(dropped.page.reloads).toBe(0);
    expect(dropped.page.app?.textContent).toBe(SAID);
  });
});
