// `public/ios/latest.json` (served as https://keepessence.app/ios/latest.json) says which signed iPhone shortcut is
// in `public/ios`: the install entry reads it, and from r8 the shortcut's own update check.
// `python3.11 ios/build_web.py --latest public/ios/latest.json` writes it from the signed file. This checks, without
// Python, that the committed file still says what the committed file is, so a re-signed shortcut or a new revision
// cannot go out beside an old latest.json. The one optional field, `icloud`, is there only when
// `ios/icloud-link.txt` gives the link for this revision.
//
// Since r7.8 the published shortcut saves through the page at `/save` (`"way": "web"`): it is one file, built by
// `ios/build_web.py`. The shortcut that saves by itself as a device of the account (`ios/build.py`, r7.5, with its
// debug copy) is not published beside it.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "./helpers";

const IOS = path.join(ROOT, "public", "ios");
const text = fs.readFileSync(path.join(IOS, "latest.json"), "utf8");
const latest = JSON.parse(text);
const build = fs.readFileSync(path.join(ROOT, "ios", "build_web.py"), "utf8");
/** A constant of `ios/build_web.py` written as `NAME = "value"` at the start of a line. */
const constant = (name: string) => {
  const found = new RegExp(`^${name} = "([^"]+)"$`, "m").exec(build);
  if (!found) throw new Error(`ios/build_web.py has no ${name} = "…" line`);
  return found[1];
};
/** `ios/icloud-link.txt`, when someone has put the iCloud share link there: the revision it was copied from, then the link. */
const LINK = path.join(ROOT, "ios", "icloud-link.txt");
const link = fs.existsSync(LINK) ? fs.readFileSync(LINK, "utf8").trim().split(/\s+/) : null;

describe("public/ios/latest.json", () => {
  it("has the agreed fields in the agreed order, and nothing else", () => {
    const optional = link ? ["icloud"] : [];
    expect(Object.keys(latest)).toEqual(["schema", "revision", "seq", "released", "release", ...optional, "way", "notes"]);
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

  it("says the published shortcut saves through the web page, in the word the install entry reads", () => {
    expect(latest.way).toBe("web");
    expect(constant("WAY")).toBe("web");
  });

  it("release: the path, size and SHA-256 are those of the signed file in public/ios", () => {
    const entry = latest.release;
    expect(Object.keys(entry)).toEqual(["path", "bytes", "sha256"]);
    expect(entry.path).toBe(`/ios/${constant("NAME")}.shortcut`);
    // The path is the address under the site's root, so the file sits at the same place under public/.
    const bytes = fs.readFileSync(path.join(ROOT, "public", ...entry.path.split("/")));
    // A signed shortcut is an Apple Encrypted Archive ("AEA1"); the unsigned build is a binary plist.
    expect(bytes.subarray(0, 4).toString("latin1")).toBe("AEA1");
    expect(entry.bytes).toBe(bytes.length);
    expect(entry.sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
  });

  it("is the only shortcut published: no debug copy, no test piece, nothing of the shortcut that saves by itself", () => {
    expect(latest).not.toHaveProperty("debug");
    expect(fs.readdirSync(IOS).sort()).toEqual([`${constant("NAME")}.shortcut`, "latest.json"].sort());
    // The name is the one the site downloads and "save a first one" runs: the earlier builder's release name.
    const earlier = fs.readFileSync(path.join(ROOT, "ios", "build.py"), "utf8");
    expect(earlier).toContain(`RELEASE_NAME = "${constant("NAME")}"`);
    // A build for any other origin is named apart and is refused under public/.
    expect(constant("TEST_NAME")).not.toBe(constant("NAME"));
    expect(build).toContain('raise ValueError("a test piece does not go under public/")');
  });

  it("gives the iCloud link only when ios/icloud-link.txt holds one copied from this revision, and then that link as it is", () => {
    if (!link) {
      expect(latest).not.toHaveProperty("icloud");
      return;
    }
    expect(link).toHaveLength(2);
    // A link shares the shortcut as it was when the link was copied, so one left over from another revision must not go out.
    expect(link[0]).toBe(constant("REVISION"));
    expect(link[1]).toMatch(/^https:\/\/www\.icloud\.com\/shortcuts\/[0-9A-Za-z]+$/);
    expect(latest.icloud).toBe(link[1]);
  });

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

// What the shortcut itself may hold is checked by the build script before it signs (`check` in ios/build_web.py,
// tried by `--self-test`). Here only that the script still says so, since the signed file cannot be read.
describe("ios/build_web.py", () => {
  it("allows only actions that show nothing and touch nothing, one read of the clipboard, and one action that leaves the shortcut", () => {
    expect(build).toContain('ALLOWED = ("comment", "text.replace", "detect.link", "urlencode", IF, CLIPBOARD) + tuple(LAST_ACTIONS)');
    expect(build).toMatch(/^LAST = "(openurl|showwebpage)"$/m);
    // The If and the clipboard (r7.9) are named between quotes once each, where their two constants are set: every
    // place that builds or checks them goes through those.
    expect(build).toContain('IF, CLIPBOARD = "conditional", "getclipboard"');
    for (const once of ['"conditional"', '"getclipboard"']) expect(build.split(once)).toHaveLength(2);
    // Named between quotes only where the self-test builds a piece that must be refused.
    for (const never of ["notification", "ask", "choosefrommenu", "runworkflow", "downloadurl", "documentpicker", "takescreenshot", "setvariable"]) {
      expect(build).not.toContain(`"${never}`);
      expect(build).not.toContain(`.${never}`);
    }
    expect(build.match(/is\.workflow\.actions\.alert/g)).toHaveLength(1);
  });

  it("reads the clipboard only when nothing was handed over, and marks the address when it did", () => {
    // What `check` refuses, in the script's own words: the read anywhere but alone in the Otherwise of the one If
    // on the input, and anything but the fixed mark at the end of the address.
    expect(build).toContain("the clipboard must be read once, alone in the Otherwise of one If that asks whether anything was handed over");
    expect(build).toContain('COPIED_MARK = "&c=1"');
    expect(build).toContain("the address must end with the clipboard's mark");
  });

  it("opens the page at /save with u, t and x, each percent-encoded, and s=sc; the last place holds the clipboard's mark or nothing", () => {
    expect(build).toContain('ADDRESS = "{origin}/save#u=\\ufffc&t=\\ufffc&x=\\ufffc&s=sc\\ufffc"');
    expect(constant("PRODUCTION")).toBe("https://keepessence.app");
    expect(constant("MARK")).toBe("web-save");
  });
});
