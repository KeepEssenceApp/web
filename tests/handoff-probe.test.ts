// public/handoff-probe.html is a test page that stands alone (cto, 2026-12-07; it goes when the measuring is done).
// What it must not do is held here, from its source, because none of it shows in a browser: no code of the app,
// nothing read of the sign-in, no request to the core, no manifest, and nothing in the app that leads to it.
// What it does when 「放」 is pressed is e2e/handoff-probe.spec.ts, in a real browser.
import { describe, expect, it } from "vitest";
import { read, walk } from "./helpers";

const PAGE = "public/handoff-probe.html";
const page = read(PAGE);
const scripts = [...page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];

describe("the handoff probe page stands alone", () => {
  it("is one file: one script written into it, and nothing fetched for it", () => {
    expect(scripts).toHaveLength(1);
    expect(scripts[0][1].trim(), "the script has no src and no type").toBe("");
    // No style sheet, icon, picture, frame, form or link: the page asks for no second file and leads nowhere.
    expect(page).not.toMatch(/<(link|img|iframe|form|a|object|embed|video|audio|source)\b/i);
    expect(page).not.toMatch(/\bsrc\s*=|\bhref\s*=|@import|url\(/i);
    expect(page).not.toMatch(/\bimport\s*[({"']|\/src\/|\/assets\//);
  });

  it("makes no request and starts no worker", () => {
    expect(scripts[0][2]).not.toMatch(/fetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|serviceWorker|Worker\s*\(|\.open\s*\(|location\.(href|assign|replace)\s*[=(]/);
    expect(page).not.toMatch(/\/v1\/|\/oauth|\/mcp/);
  });

  it("reads nothing of the sign-in: its one key in local storage is its own", () => {
    const script = scripts[0][2];
    const keys = [...script.matchAll(/localStorage\.\w+\(([^,)]*)/g)].map((m) => m[1].trim());
    expect(keys).toEqual(["KEY", "KEY", "KEY"]);
    expect(script).toContain('var KEY = "ke_probe";');
    // The app's own keys all begin with "ke." (ke.credential, ke.push, …).
    expect(page).not.toMatch(/ke\.[a-z]/);
    expect(script).not.toMatch(/sessionStorage|indexedDB|caches\b/);
  });

  it("has no manifest, says it can be opened from the main screen, and is not to be indexed", () => {
    expect(page).not.toMatch(/rel\s*=\s*["']?manifest|webmanifest|manifest\.json/i);
    expect(page).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />');
    expect(page).toContain('<meta name="robots" content="noindex" />');
  });

  it("writes the cookie under its name with the four attributes, and takes it back the same way", () => {
    const written = [...scripts[0][2].matchAll(/document\.cookie = COOKIE \+ "([^"]*)"(?: \+ w \+ "([^"]*)")?;/g)].map((m) => m.slice(1, 3));
    expect(scripts[0][2]).toContain('var COOKIE = "__Host-ke_probe";');
    expect(written).toEqual([
      ["=", "; Secure; Path=/; SameSite=Strict; Max-Age=600"],
      ["=; Secure; Path=/; SameSite=Strict; Max-Age=0", undefined],
    ]);
  });

  it("nothing in the app, its pages, its worker, its manifest or its build names the page", () => {
    const files = [...walk("src", [".ts", ".tsx", ".css"]), "index.html", "save.html", "public/sw.js", "public/manifest.webmanifest", "vite.config.ts"];
    expect(files.length).toBeGreaterThan(50);
    expect(files.filter((file) => /handoff|ke_probe/i.test(read(file)))).toEqual([]);
  });
});
