// `public/ios/latest.json` (served as https://keepessence.app/ios/latest.json) says which signed pair of iPhone
// shortcuts is in `public/ios`: the install page reads it, and from r8 the shortcut's own update check.
// `python3.11 ios/build.py --latest public/ios/latest.json` writes it from the signed files. This checks, without
// Python, that the committed file still says what the committed files are, so a re-signed shortcut or a new
// revision cannot go out beside an old latest.json.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "./helpers";

const IOS = path.join(ROOT, "public", "ios");
const text = fs.readFileSync(path.join(IOS, "latest.json"), "utf8");
const latest = JSON.parse(text);
const build = fs.readFileSync(path.join(ROOT, "ios", "build.py"), "utf8");
/** A constant of `ios/build.py` written as `NAME = "value"` at the start of a line. */
const constant = (name: string) => {
  const found = new RegExp(`^${name} = "([^"]+)"$`, "m").exec(build);
  if (!found) throw new Error(`ios/build.py has no ${name} = "…" line`);
  return found[1];
};
/** The two files, by the key latest.json lists them under and the name the shortcut is imported as. */
const FILES = { release: constant("RELEASE_NAME"), debug: constant("DEBUG_NAME") } as const;

describe("public/ios/latest.json", () => {
  it("has the agreed fields in the agreed order, and nothing else", () => {
    expect(Object.keys(latest)).toEqual(["schema", "revision", "seq", "released", "release", "debug", "notes"]);
    expect(latest.schema).toBe(1);
    expect(latest.released).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(`${latest.released}T00:00:00Z`).toISOString().slice(0, 10)).toBe(latest.released);
    expect(Object.keys(latest.notes)).toEqual(["zh", "en"]);
  });

  it("names the revision the build script builds, and its number is major × 100 + minor", () => {
    expect(latest.revision).toBe(constant("REVISION"));
    const parts = /^r([1-9][0-9]*)(?:\.([0-9]{1,2}))?$/.exec(latest.revision);
    expect(parts).not.toBeNull();
    expect(latest.seq).toBe(Number(parts![1]) * 100 + Number(parts![2] ?? 0));
  });

  for (const key of ["release", "debug"] as const) {
    it(`${key}: the path, size and SHA-256 are those of the signed file in public/ios`, () => {
      const entry = latest[key];
      expect(Object.keys(entry)).toEqual(["path", "bytes", "sha256"]);
      expect(entry.path).toBe(`/ios/${FILES[key]}.shortcut`);
      // The path is the address under the site's root, so the file sits at the same place under public/.
      const bytes = fs.readFileSync(path.join(ROOT, "public", ...entry.path.split("/")));
      // A signed shortcut is an Apple Encrypted Archive ("AEA1"); the unsigned build is a binary plist.
      expect(bytes.subarray(0, 4).toString("latin1")).toBe("AEA1");
      expect(entry.bytes).toBe(bytes.length);
      expect(entry.sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
    });
  }

  it("says what changed in both languages, one line each, with no empty line", () => {
    for (const lang of ["zh", "en"] as const) {
      const lines: unknown[] = latest.notes[lang];
      expect(Array.isArray(lines)).toBe(true);
      expect(lines.length).toBeGreaterThan(0);
      for (const line of lines) {
        expect(typeof line).toBe("string");
        expect((line as string).trim()).toBe(line);
        expect(line).not.toBe("");
        expect(line).not.toMatch(/\n/);
      }
    }
    expect(latest.notes.zh.length).toBe(latest.notes.en.length);
  });

  it("is written the way the build script writes it: two-space JSON, names not escaped, one final newline", () => {
    expect(text).toBe(`${JSON.stringify(latest, null, 2)}\n`);
  });
});
