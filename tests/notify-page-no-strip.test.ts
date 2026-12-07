// The Notifications page has no strip (cto, 2026-12-07 17:44).
//
// The shell's strip says that notifications stopped on this device, on every page that has the shell. Notifications in
// settings says the same sentence itself, with the same button, so on that one page the strip is not drawn: a screen
// has the sentence once and the button once. Not drawn is all it is. What a press came to, and "back on" after the
// load that connected by itself, is then said by that page's column wherever the button was, or it would be said
// nowhere (`saidAt`).
// `e2e/notify-stopped.spec.ts` (30 to 36, and 2b, 10b, 12b, 12d, 12e) has it on a page, with a stand-in for the
// browser; the browser cases do not run in CI, these do.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { read } from "./helpers";

type Push = typeof import("../src/push");
type Pressed = NonNullable<ReturnType<Push["pressed"]["get"]>>;

const code = (file: string) => read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("what a press came to, by the place that says it", () => {
  let push: Push;

  beforeEach(async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    vi.stubGlobal("navigator", { serviceWorker: {}, language: "en" });
    vi.stubGlobal("window", {});
    vi.resetModules();
    push = await import("../src/push");
  });

  const all: Pressed[] = (["strip", "settings"] as const).flatMap((place) => (["back", "stays_off", "not_yet"] as const).map((said) => ({ place, said })));

  it("Notifications says all of it, wherever the button was pressed", () => {
    for (const said of all) expect(push.saidAt("settings", said), `${said.place} ${said.said}`).toBe(said.said);
  });

  it("the strip says only what was pressed on it, or what a load says there", () => {
    for (const said of all) expect(push.saidAt("strip", said), `${said.place} ${said.said}`).toBe(said.place === "strip" ? said.said : null);
  });

  it("nothing was pressed: nothing is said in either place", () => {
    expect(push.saidAt("strip", null)).toBeNull();
    expect(push.saidAt("settings", null)).toBeNull();
  });

  it("back on, once drawn in Notifications, is that page's own: the strip does not take it up, and it is the same sentence still", () => {
    const back: Pressed = { place: "strip", said: "back" };
    expect(push.saidAt("strip", back)).toBe("back");
    expect(push.backSaidInSettings(back)).toBe(back);
    expect(push.saidAt("strip", back)).toBeNull();
    expect(push.saidAt("settings", back)).toBe("back");
    // Only "back on" is said once and over: the other two stay where they were pressed, for the page gone to next.
    for (const said of ["stays_off", "not_yet"] as const) expect(push.saidAt("strip", push.backSaidInSettings({ place: "strip", said }))).toBe(said);
  });
});

describe("what ends when the Notifications page is left", () => {
  let push: typeof import("../src/push");
  beforeEach(async () => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    vi.stubGlobal("navigator", { serviceWorker: {}, language: "en" });
    vi.stubGlobal("window", {});
    vi.resetModules();
    push = await import("../src/push");
  });

  it("back on that the page drew, and stays off from a press on that page; nothing else, and nothing when nothing is said", () => {
    const drawn: Pressed = { place: "settings", said: "back" };
    expect(push.endsWithSettings(drawn, drawn)).toBe(true);
    // "Back on" this page did not draw (it is on its way to the strip of the next page) is not ended.
    expect(push.endsWithSettings({ place: "strip", said: "back" }, null)).toBe(false);
    expect(push.endsWithSettings({ place: "strip", said: "back" }, drawn)).toBe(false);
    // The user told the browser no at a press on this page and did not close it: over when the page is left, for a
    // device that had notifications on and for one that never had them on alike (the sentence does not say which).
    expect(push.endsWithSettings({ place: "settings", said: "stays_off" }, null)).toBe(true);
    // The same sentence from a press on the strip is the strip's: the page gone to next still has it.
    expect(push.endsWithSettings({ place: "strip", said: "stays_off" }, null)).toBe(false);
    // "Not on yet" goes on to wherever it is said next.
    expect(push.endsWithSettings({ place: "settings", said: "not_yet" }, null)).toBe(false);
    expect(push.endsWithSettings({ place: "strip", said: "not_yet" }, null)).toBe(false);
    expect(push.endsWithSettings(null, null)).toBe(false);
    expect(push.endsWithSettings(null, drawn)).toBe(false);
  });
});

describe("where the strip is drawn, and who reads what a press came to", () => {
  it("the shell draws the strip unless it is told not to, and draws it in no other way", () => {
    const shell = code("src/components/Shell.tsx");
    expect(shell.match(/<NotifyStrip\b/g)).toHaveLength(1);
    expect(shell).toContain("{strip && <NotifyStrip />}");
    expect(shell).toMatch(/export function Shell\(\{[^}]*\bstrip = true\b/);
  });

  it("only the Notifications section of settings tells it not to", () => {
    const app = code("src/App.tsx");
    const told = app.match(/<Shell\b[^>]*\bstrip=[^>]*>/g) ?? [];
    expect(told).toHaveLength(1);
    expect(told[0]).toContain('strip={section !== "notify"}');
    // Nothing else in the app draws the strip or the shell with it left out.
    for (const file of ["src/pages/AssistantsPage.tsx", "src/pages/AccountPage.tsx", "src/pages/Today.tsx"]) expect(code(file)).not.toMatch(/<NotifyStrip\b|\bstrip=/);
  });

  it("the strip and the column both go by `saidAt`, each for its own place, and neither looks at the place itself", () => {
    const strip = code("src/components/NotifyStrip.tsx");
    const column = code("src/pages/AssistantsPage.tsx");
    expect(strip).toContain('const mine = saidAt("strip", said);');
    expect(strip).toContain('saidAt("settings", useStore(pressed)) !== "not_yet"');
    expect(column).toContain('const mine = saidAt("settings", said);');
    expect(strip + column).not.toMatch(/\.place\s*[!=]==/);
  });

  it("the column makes back on its own when it draws it, and ends what is its own when the page is left", () => {
    const column = code("src/pages/AssistantsPage.tsx");
    expect(column).toContain("if (back && said) saidBack.current = backSaidInSettings(said);");
    expect(column).toContain("if (endsWithSettings(pressed.get(), saidBack.current)) pressed.set(null);");
    // Leaving is the one place it is ended, and entering ends nothing: it is called from the page's clean-up alone.
    expect(column.match(/endsWithSettings\(/g)).toHaveLength(1);
  });

  it("going to that page writes nothing: the strip's own code has no word for the page", () => {
    // Leaving the strip out is the shell's doing alone. The strip, and what is written down about notifications, know
    // nothing of addresses or sections, so nothing is hushed, declined or cleared by going there.
    expect(code("src/components/NotifyStrip.tsx")).not.toMatch(/useRoute|location\.|section|\/assistants/);
    expect(code("src/push.ts")).not.toMatch(/useRoute|location\.|\/assistants/);
  });
});
