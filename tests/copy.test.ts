// Copying says what really happened (web#75, core#43). A connect credential is shown once: a "Copied." that is not
// true sends the user away from the only page that had it. The same helper copies the connect address, the opening
// line of a deep dive and a note, so the rule holds for all of them.
//
// What is copied here is plain text; no credential of any kind is used. The clipboard and the page are stand-ins.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const TEXT = "plain text to copy";
const WORDS = { zh: { copied: "已复制。", failed: "没复制成。请选中文字，手动复制。" }, en: { copied: "Copied.", failed: "Could not copy. Select the text and copy it by hand." } } as const;

type Old = "copies" | "refuses" | "throws";
/** The page as the helper sees it: fields that are added and taken away are counted, and the older way to copy is scripted. */
function page(old: Old) {
  const onPage: object[] = [];
  const seen = { added: 0, removed: 0, selected: 0, asked: 0, copied: [] as string[] };
  const field = () => {
    const el = {
      value: "",
      style: {} as Record<string, string>,
      select: () => void seen.selected++,
      remove: () => {
        const at = onPage.indexOf(el);
        if (at >= 0) {
          onPage.splice(at, 1);
          seen.removed++;
        }
      },
    };
    return el;
  };
  const document = {
    documentElement: { lang: "" },
    createElement: (tag: string) => {
      if (tag !== "textarea") throw new Error("unexpected element " + tag);
      return field();
    },
    body: { appendChild: (el: object) => (onPage.push(el), seen.added++, el) },
    execCommand: (command: string) => {
      seen.asked++;
      if (command !== "copy") throw new Error("unexpected command " + command);
      if (old === "throws") throw new Error("the older way is not allowed here");
      if (old === "copies") seen.copied.push((onPage[onPage.length - 1] as { value: string }).value);
      return old === "copies";
    },
  };
  return { document, seen, onPage };
}

async function open(lang: "zh" | "en", clipboard: "writes" | "refuses" | "missing", old: Old) {
  vi.resetModules();
  const kept = new Map<string, string>([["ke.lang", lang]]);
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  const p = page(old);
  vi.stubGlobal("document", p.document);
  vi.stubGlobal("window", { setTimeout: () => 0 });
  const written: string[] = [];
  vi.stubGlobal(
    "navigator",
    clipboard === "missing"
      ? {}
      : { clipboard: { writeText: async (text: string) => (clipboard === "writes" ? void written.push(text) : Promise.reject(new DOMException("denied", "NotAllowedError"))) } },
  );
  const lib = await import("../src/lib");
  return { ...p, written, lib };
}

describe("copy", () => {
  beforeEach(() => vi.useRealTimers());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  for (const lang of ["zh", "en"] as const) {
    it(`says "copied" when the browser's clipboard took the text, and touches the page with no field (${lang})`, async () => {
      const { lib, seen, onPage, written } = await open(lang, "writes", "refuses");
      expect(await lib.copyText(TEXT)).toBe(true);
      expect(written).toEqual([TEXT]);
      expect(lib.said.get()).toMatchObject({ text: WORDS[lang].copied, bad: false });
      expect([seen.added, seen.removed, seen.asked, onPage.length]).toEqual([0, 0, 0, 0]);
    });

    it(`says "copied" when the clipboard refused and the older way copied, and leaves no field behind (${lang})`, async () => {
      const { lib, seen, onPage } = await open(lang, "refuses", "copies");
      expect(await lib.copyText(TEXT)).toBe(true);
      expect(seen.copied).toEqual([TEXT]);
      expect(lib.said.get()).toMatchObject({ text: WORDS[lang].copied, bad: false });
      expect([seen.added, seen.removed, seen.selected, seen.asked, onPage.length]).toEqual([1, 1, 1, 1, 0]);
    });

    it(`says it was not copied when both refused, and leaves no field behind (${lang})`, async () => {
      const { lib, seen, onPage } = await open(lang, "refuses", "refuses");
      expect(await lib.copyText(TEXT)).toBe(false);
      expect(lib.said.get()).toMatchObject({ text: WORDS[lang].failed, bad: true });
      expect(lib.said.get()!.text).not.toBe(WORDS[lang].copied);
      expect([seen.added, seen.removed, seen.asked, onPage.length]).toEqual([1, 1, 1, 0]);
    });

    it(`says it was not copied when the older way throws, and still takes its field off the page (${lang})`, async () => {
      const { lib, seen, onPage } = await open(lang, "refuses", "throws");
      await expect(lib.copyText(TEXT)).resolves.toBe(false);
      expect(lib.said.get()).toMatchObject({ text: WORDS[lang].failed, bad: true });
      expect([seen.added, seen.removed, seen.asked, onPage.length]).toEqual([1, 1, 1, 0]);
    });
  }

  it("uses the older way where the browser has no clipboard interface at all", async () => {
    const { lib, seen, onPage } = await open("en", "missing", "copies");
    expect(await lib.copyText(TEXT)).toBe(true);
    expect(seen.copied).toEqual([TEXT]);
    expect(onPage.length).toBe(0);
  });

  it("the quiet helper answers the same and says nothing itself", async () => {
    for (const [clipboard, old, copied] of [["writes", "refuses", true], ["refuses", "copies", true], ["refuses", "refuses", false], ["refuses", "throws", false]] as const) {
      const { lib, onPage } = await open("en", clipboard, old);
      expect(await lib.copyTextQuiet(TEXT), `${clipboard}/${old}`).toBe(copied);
      expect(lib.said.get()).toBeNull();
      expect(onPage.length).toBe(0);
    }
  });

  it("is what every Copy of the app goes through, and each one that reports for itself reports what happened", async () => {
    const { read, walk } = await import("./helpers");
    const users = walk("src", [".ts", ".tsx"]).filter((f) => /\bcopyText(Quiet)?\(/.test(read(f)) && f !== "src/lib.ts");
    expect(users.sort()).toEqual(["src/components/DeepDive.tsx", "src/pages/AssistantsPage.tsx", "src/pages/ConnectCredential.tsx", "src/pages/NotePage.tsx"]);
    // Nothing else writes to the clipboard on its own (the inbox reads from it, which is another matter).
    for (const f of walk("src", [".ts", ".tsx"])) if (f !== "src/lib.ts") expect(read(f), f).not.toMatch(/clipboard\.write|execCommand/);
    // The note page reports for itself, and only says "copied" when it was.
    expect(read("src/pages/NotePage.tsx")).toContain('if (await copyTextQuiet(text)) say(t("notes.share_copied"));');
  });
});
