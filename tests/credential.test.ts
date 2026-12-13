// W11 (static half): the credential is read in one place and handed only to the request header.
// The browser half is e2e/credential.spec.ts.
import { describe, expect, it } from "vitest";
import { read, walk } from "./helpers";

const files = walk("src", [".ts", ".tsx"]);

describe("credential", () => {
  it("is read from storage only in session.ts", () => {
    const users = files.filter((f) => read(f).includes("ke.credential"));
    expect(users).toEqual(["src/session.ts"]);
  });

  it("is used only by the API client, as the bearer value", () => {
    const callers = files.filter((f) => /\bcredential\(\)/.test(read(f)));
    expect(callers).toEqual(["src/api.ts"]);
    const api = read("src/api.ts");
    expect(api.match(/\bcred\b/g)!.length).toBeLessThanOrEqual(5);
    expect(api).toContain("headers.Authorization = `Bearer ${cred}`");
  });

  it("is never rendered, logged or put in an address", () => {
    for (const f of files) {
      const text = read(f);
      expect(text, f).not.toMatch(/console\.(log|info|debug|warn|error)/);
      if (f.endsWith(".tsx")) expect(text, f).not.toMatch(/grant\.credential\s*}/);
    }
    // The only place a grant's credential is touched is where it is stored.
    const touching = files.filter((f) => /(?<!ke)\.credential\b/.test(read(f)));
    // And where the save code is collected (internal-qa#196): not this device's credential but that of a new device
    // which may only save, made for the shortcut and handed to the owner's clipboard on the install page.
    expect(touching).toEqual(["src/pages/SignIn.tsx", "src/save-code.ts"]);
  });

  it("the save code is held in memory only: not in the browser's storage, not in an address, and no component reads it but to copy it", () => {
    const code = read("src/save-code.ts");
    expect(code).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|location\b|history\b/);
    const users = files.filter((f) => /\b(saveCode|heldSaveCode)\(/.test(read(f)) && f !== "src/save-code.ts");
    expect(users).toEqual(["src/components/InstallPaste.tsx"]);
    const page = read("src/components/InstallPaste.tsx");
    // What comes of it there goes to the clipboard and into nothing that is drawn.
    expect(page.match(/saveCode\(/g)!.length).toBe(1);
    expect(page).toContain("copyWhenHere(saveCode(t(\"install.code_device\")))");
    expect(page).toContain("const have = heldSaveCode();");
    expect(page).toContain("await copyNow(have)");
    // (The word alone: `install-have-it` is a line's name, not the code.)
    expect(page.match(/(?<![-\w])have(?![-\w])/g)!.length).toBe(3);
  });

  it("has no field where a credential could be typed or pasted", () => {
    for (const f of files.filter((x) => x.endsWith(".tsx"))) expect(read(f), f).not.toMatch(/type="password"/);
  });
});
