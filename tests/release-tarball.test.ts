// web#99: a release uploads the built app as keepessence-web-v<version>.tar.gz with its .sha256, and the server takes
// that package by its tag instead of building the app itself. dev/release-tarball.mjs makes the package and checks it
// before anything is published. The folders packed here are written by this test, not by the build: the packer and
// the check have to work on a folder whoever made it. The real build is rehearsed by the "release package drill"
// step of .github/workflows/ci.yml.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { ASSETS, checkPackage, tarballName, tarballOf, tarOf, writePackage, writtenIntoPage } from "../dev/release-tarball.mjs";
import { versionJson } from "../dev/version-json";
import { ROOT } from "./helpers";

const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ke-release-tarball-"));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const VERSION = "1.2.3";
/** A commit's full id, made up. */
const COMMIT = "ab12".repeat(10);
const PAGE = [
  '<!doctype html><html><head><link rel="manifest" href="/manifest.webmanifest" />',
  "<!-- a comment may show a tag: <script>not read</script> -->",
  '<script src="/reload-once.js"></script>',
  '<script type="module" crossorigin src="/assets/index-AbC123.js"></script>',
  '<link rel="stylesheet" crossorigin href="/assets/index-AbC123.css"></head>',
  '<body><div id="app"></div></body></html>',
].join("\n");

type Files = Record<string, string | undefined>;
const APP: Files = {
  "index.html": PAGE,
  "assets/index-AbC123.js": "console.log(1);",
  "assets/index-AbC123.css": "body{}",
  "icons/icon-192.png": "not really a picture",
  "manifest.webmanifest": "{}",
  "reload-once.js": "var src = el && (el.src || el.href);",
  "sw.js": "// worker",
  "version.json": versionJson({ KE_VERSION: VERSION, KE_COMMIT: COMMIT }),
};

/** A folder holding `files`, written in the order given. */
function folder(files: Files): string {
  const dir = fs.mkdtempSync(path.join(tmp, "app-"));
  for (const [name, text] of Object.entries(files)) {
    if (text === undefined) continue;
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
}
/** The built app, with some files changed or (undefined) left out. */
const app = (change: Files = {}): string => folder({ ...APP, ...change });

/** Packs `dir` the way a release does and returns the package's path; its .sha256 is beside it. */
function packed(dir: string, version = VERSION): string {
  const tarball = path.join(fs.mkdtempSync(path.join(tmp, "out-")), tarballName(version));
  writePackage(dir, tarball);
  return tarball;
}
const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

/** The headers of a tar archive, read here field by field. */
function headers(tar: Buffer): { name: string; mode: string; uid: string; gid: string; size: number; time: string; type: string; owner: string; group: string }[] {
  const text = (block: Buffer, at: number, length: number) => block.subarray(at, at + length).toString("latin1").replace(/\0.*$/s, "");
  const found = [];
  for (let at = 0; at + 512 <= tar.length; ) {
    const block = tar.subarray(at, at + 512);
    if (block.every((byte) => byte === 0)) break;
    const size = parseInt(text(block, 124, 12), 8);
    found.push({ name: text(block, 0, 100), mode: text(block, 100, 8), uid: text(block, 108, 8), gid: text(block, 116, 8), size, time: text(block, 136, 12), type: text(block, 156, 1), owner: text(block, 265, 32), group: text(block, 297, 32) });
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return found;
}

describe("web#99 dist/version.json", () => {
  it("a release's build says its version and its commit, and nothing else", () => {
    expect(versionJson({ KE_VERSION: "1.12.16", KE_COMMIT: COMMIT })).toBe(`{"name":"keepessence-web","version":"1.12.16","commit":"${COMMIT}"}\n`);
  });

  it("a local build, given neither, says 0.0.0-development and no commit", () => {
    expect(versionJson({})).toBe('{"name":"keepessence-web","version":"0.0.0-development","commit":""}\n');
    expect(versionJson({ KE_VERSION: "", KE_COMMIT: "" })).toBe(versionJson({}));
  });
});

describe("web#99 the package is the same whoever makes it and when", () => {
  it("one set of files gives the same bytes, whatever order they were written in, whatever their times and modes", () => {
    const first = app();
    const second = folder(Object.fromEntries(Object.entries(APP).reverse()));
    const long = new Date("2001-02-03T04:05:06Z");
    for (const name of Object.keys(APP)) {
      fs.utimesSync(path.join(second, name), long, long);
      fs.chmodSync(path.join(second, name), 0o600);
    }
    fs.chmodSync(path.join(second, "assets"), 0o700);
    expect(sha256(tarballOf(second))).toBe(sha256(tarballOf(first)));
    expect(sha256(tarballOf(first))).toBe(sha256(tarballOf(first)));
  });

  it("the archive lists a folder before its files, in byte order, with time 0, owner 0:0 without names, 644 and 755", () => {
    // "B" before "a", and "assets-x" before "assets/": the order of the bytes, not of any language
    const dir = app({ "B.txt": "b", "a.txt": "a", "assets-x.txt": "x" });
    const found = headers(tarOf(dir));
    expect(found.map((entry) => entry.name)).toEqual([
      "B.txt",
      "a.txt",
      "assets-x.txt",
      "assets/",
      "assets/index-AbC123.css",
      "assets/index-AbC123.js",
      "icons/",
      "icons/icon-192.png",
      "index.html",
      "manifest.webmanifest",
      "reload-once.js",
      "sw.js",
      "version.json",
    ]);
    for (const entry of found) {
      const isFolder = entry.name.endsWith("/");
      expect(entry, entry.name).toMatchObject({ mode: isFolder ? "0000755" : "0000644", uid: "0000000", gid: "0000000", time: "00000000000", type: isFolder ? "5" : "0", owner: "", group: "" });
    }
    expect(found.find((entry) => entry.name === "index.html")?.size).toBe(Buffer.byteLength(PAGE));
  });

  it("the gzip header has no file name and no time, and names one system wherever it was made", () => {
    // magic, deflate, no flags (so no name), time 0 (four bytes), best compression, Unix
    expect([...tarballOf(app()).subarray(0, 10)]).toEqual([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 2, 3]);
  });

  it("the system's tar lists and unpacks it: the same names, the same bytes", () => {
    const dir = app();
    const tarball = packed(dir);
    const listed = execFileSync("tar", ["-tzf", tarball], { encoding: "utf8" }).trim().split("\n");
    expect(listed).toEqual(headers(tarOf(dir)).map((entry) => entry.name));
    const into = fs.mkdtempSync(path.join(tmp, "unpacked-"));
    execFileSync("tar", ["-xzf", tarball, "-C", into]);
    for (const name of Object.keys(APP)) expect(fs.readFileSync(path.join(into, name), "utf8"), name).toBe(APP[name]);
  });

  it("the .sha256 beside it is one line as sha256sum writes it, of the package's own bytes", () => {
    const tarball = packed(app());
    const line = fs.readFileSync(`${tarball}.sha256`, "utf8");
    expect(line).toBe(`${sha256(fs.readFileSync(tarball))}  keepessence-web-v1.2.3.tar.gz\n`);
  });

  it("what is neither a file nor a folder is not packed, and a path too long for the archive is refused", () => {
    const linked = app();
    fs.symlinkSync(path.join(linked, "sw.js"), path.join(linked, "link.js"));
    expect(() => tarOf(linked)).toThrow(/link\.js is neither a file nor a folder/);
    expect(() => tarOf(app({ [`assets/${"x".repeat(100)}.js`]: "long" }))).toThrow(/more than 100 bytes/);
  });
});

describe("web#99 the check a package passes before it is released", () => {
  it("a package that says the release's version and commit passes, and the check says what it found", () => {
    const dir = app();
    const tarball = packed(dir);
    expect(checkPackage(tarball, VERSION, COMMIT, dir)).toEqual({ tarball: "keepessence-web-v1.2.3.tar.gz", sha256: sha256(fs.readFileSync(tarball)), version: VERSION, commit: COMMIT, files: 8 });
    // a downloaded package is checked without the folder it was built from, and without naming a commit
    expect(checkPackage(tarball, VERSION).commit).toBe(COMMIT);
  });

  it("another version fails, and the message names both; only an exact match passes", () => {
    expect(() => checkPackage(packed(app({ "version.json": versionJson({ KE_VERSION: "1.0.0", KE_COMMIT: COMMIT }) })), VERSION, COMMIT)).toThrow(/says version "1\.0\.0", but this release is 1\.2\.3 \(tag v1\.2\.3\)/);
    for (const found of ["1.2", "1.2.30", "1.2.3.0", "1.2.3-beta.1", " 1.2.3", "v1.2.3"]) {
      expect(() => checkPackage(packed(app({ "version.json": versionJson({ KE_VERSION: found, KE_COMMIT: COMMIT }) })), VERSION, COMMIT), found).toThrow(/but this release is 1\.2\.3/);
    }
    // a local build says 0.0.0-development: never a release
    expect(() => checkPackage(packed(app({ "version.json": versionJson({}) })), VERSION, COMMIT)).toThrow(/says version "0\.0\.0-development"/);
  });

  it("another commit fails, and so does a package that names no commit or a shortened one", () => {
    const other = "cd34".repeat(10);
    expect(() => checkPackage(packed(app()), VERSION, other)).toThrow(new RegExp(`says commit ${COMMIT}, but this release is made from ${other}`));
    for (const found of ["", COMMIT.slice(0, 8), COMMIT.toUpperCase(), `${COMMIT}0`]) {
      const tarball = packed(app({ "version.json": versionJson({ KE_VERSION: VERSION, KE_COMMIT: found }) }));
      expect(() => checkPackage(tarball, VERSION, COMMIT), found).toThrow(/which is not a commit's full id/);
      expect(() => checkPackage(tarball, VERSION), found).toThrow(/which is not a commit's full id/);
    }
  });

  it("a version.json that says more than name, version and commit fails: a time would make two builds differ", () => {
    const said = JSON.stringify({ name: "keepessence-web", version: VERSION, commit: COMMIT, time: "2026-12-05T00:00:00Z" });
    expect(() => checkPackage(packed(app({ "version.json": said })), VERSION, COMMIT)).toThrow(/version\.json also says time/);
    expect(() => checkPackage(packed(app({ "version.json": JSON.stringify({ name: "another", version: VERSION, commit: COMMIT }) })), VERSION, COMMIT)).toThrow(/says name "another", not "keepessence-web"/);
  });

  it("a package that cannot say its version fails instead of passing by default", () => {
    expect(() => checkPackage(packed(app({ "version.json": undefined })), VERSION, COMMIT)).toThrow(/has no version\.json at its top/);
    expect(() => checkPackage(packed(app({ "version.json": undefined, "assets/version.json": APP["version.json"] })), VERSION, COMMIT)).toThrow(/has no version\.json at its top/);
    expect(() => checkPackage(packed(app({ "version.json": "{ not json" })), VERSION, COMMIT)).toThrow(/is not JSON/);
    expect(() => checkPackage(packed(app({ "version.json": '"1.2.3"' })), VERSION, COMMIT)).toThrow(/is not an object/);
  });

  it("every file index.html names must be in the package, and it must name a script", () => {
    expect(() => checkPackage(packed(app({ "assets/index-AbC123.js": undefined })), VERSION, COMMIT)).toThrow(/index\.html names \/assets\/index-AbC123\.js, and the package has no assets\/index-AbC123\.js/);
    expect(() => checkPackage(packed(app({ "assets/index-AbC123.css": undefined })), VERSION, COMMIT)).toThrow(/the package has no assets\/index-AbC123\.css/);
    expect(() => checkPackage(packed(app({ "manifest.webmanifest": undefined })), VERSION, COMMIT)).toThrow(/the package has no manifest\.webmanifest/);
    expect(() => checkPackage(packed(app({ "index.html": undefined })), VERSION, COMMIT)).toThrow(/has no index\.html at its top/);
    expect(() => checkPackage(packed(app({ "reload-once.js": undefined })), VERSION, COMMIT)).toThrow(/index\.html names \/reload-once\.js, and the package has no reload-once\.js/);
    // a page that names no script the build made: the one at the top of the package is there before the build too
    expect(() => checkPackage(packed(app({ "index.html": PAGE.replace(/<script type[^\n]*\n/, "") })), VERSION, COMMIT)).toThrow(/names no script under assets\//);
    // a file on another site is not the package's to hold
    const outside = PAGE.replace("</head>", '<link rel="preconnect" href="https://example.com/x.css"></head>');
    expect(checkPackage(packed(app({ "index.html": outside })), VERSION, COMMIT).files).toBe(8);
  });

  it("every page of the package is held to that, not only index.html", () => {
    const save = '<!doctype html><html><head><script src="/reload-once.js"></script><script type="module" crossorigin src="/assets/save-AbC123.js"></script></head><body></body></html>';
    expect(checkPackage(packed(app({ "save.html": save, "assets/save-AbC123.js": "console.log(2);" })), VERSION, COMMIT).files).toBe(10);
    expect(() => checkPackage(packed(app({ "save.html": save })), VERSION, COMMIT)).toThrow(/save\.html names \/assets\/save-AbC123\.js, and the package has no assets\/save-AbC123\.js/);
    expect(() => checkPackage(packed(app({ "ios/help.html": '<!doctype html><link rel="stylesheet" href="/ios/help.css">' })), VERSION, COMMIT)).toThrow(/ios\/help\.html names \/ios\/help\.css, and the package has no ios\/help\.css/);
  });

  it("no page of the package has a script written into it: every script is a file the page loads", () => {
    const withScript = (script: string) => PAGE.replace("</body>", `${script}</body>`);
    const refused = (files: Files) => () => checkPackage(packed(app(files)), VERSION, COMMIT);
    expect(refused({ "index.html": withScript("<script>var a = 1;</script>") })).toThrow(/index\.html has a script written into it \(<script>\): a page's script is a file it loads with src/);
    expect(refused({ "index.html": withScript('<script type="module">import "/assets/index-AbC123.js";</script>') })).toThrow(/index\.html has a script written into it \(<script type="module">\)/);
    expect(refused({ "index.html": withScript('<script src="">var a = 1;</script>') })).toThrow(/index\.html has a script written into it/);
    expect(refused({ "index.html": withScript("<SCRIPT\n>var a = 1;</SCRIPT>") })).toThrow(/index\.html has a script written into it/);
    // a page that is not the app's, at the top or in a folder
    expect(refused({ "probe.html": "<!doctype html><title>t</title><script>var a = 1;</script>" })).toThrow(/probe\.html has a script written into it/);
    expect(refused({ "ios/help.html": "<!doctype html><title>t</title><script>var a = 1;</script>" })).toThrow(/ios\/help\.html has a script written into it/);
    // a page of words alone passes, and so does the same script as a file
    expect(checkPackage(packed(app({ "probe.html": '<!doctype html><title>t</title><p>words</p><script src="/reload-once.js"></script>' })), VERSION, COMMIT).files).toBe(9);
  });

  it("nor an event handled in an attribute, nor an address that is javascript:", () => {
    const withBody = (inside: string) => PAGE.replace('<div id="app"></div>', inside);
    const refused = (page: string) => () => checkPackage(packed(app({ "index.html": page })), VERSION, COMMIT);
    expect(refused(PAGE.replace("<body>", '<body onload="start()">'))).toThrow(/index\.html handles an event in an attribute \(<body onload="start\(\)">\)/);
    expect(refused(withBody('<button type="button" ONCLICK=go()>go</button>'))).toThrow(/index\.html handles an event in an attribute/);
    expect(refused(withBody('<a href="javascript:void(0)">go</a>'))).toThrow(/index\.html has a javascript: address \(<a href="javascript:void\(0\)">\)/);
    expect(refused(withBody("<a href=' JavaScript:go()'>go</a>"))).toThrow(/index\.html has a javascript: address/);
    // words that only look like it are not code: a name that begins with "on", the word in a sentence
    expect(checkPackage(packed(app({ "index.html": withBody('<div id="app" data-once="1" class="on"></div><p>javascript: a word, onclick=a word</p>') })), VERSION, COMMIT).files).toBe(8);
  });

  it("what is written into a page is named thing by thing, and a comment is not read", () => {
    expect(writtenIntoPage(PAGE)).toEqual([]);
    expect(writtenIntoPage('<body onload="a()"><script>b()</script><a href="javascript:c()">c</a><!-- <script>d()</script> --></body>')).toEqual([
      'handles an event in an attribute (<body onload="a()">)',
      "has a script written into it (<script>): a page's script is a file it loads with src",
      'has a javascript: address (<a href="javascript:c()">)',
    ]);
    expect(writtenIntoPage("<script src='/a.js'></script><script src=/b.js></script><script defer src=\"/c.js\"></script>")).toEqual([]);
    expect(writtenIntoPage(`<script data-long="${"x".repeat(200)}">`)[0]).toMatch(/^has a script written into it \(<script data-long="x{58}\.\.\.\)/);
  });

  it("the .sha256 must be there and must be of this very file", () => {
    const gone = packed(app());
    fs.rmSync(`${gone}.sha256`);
    expect(() => checkPackage(gone, VERSION, COMMIT)).toThrow(/\.sha256 cannot be read/);

    const changed = packed(app());
    fs.appendFileSync(changed, "x");
    expect(() => checkPackage(changed, VERSION, COMMIT)).toThrow(/\.sha256 does not say/);

    const renamed = packed(app());
    fs.writeFileSync(`${renamed}.sha256`, `${sha256(fs.readFileSync(renamed))}  another.tar.gz\n`);
    expect(() => checkPackage(renamed, VERSION, COMMIT)).toThrow(/\.sha256 does not say/);

    expect(() => checkPackage(path.join(tmp, "missing.tar.gz"), VERSION, COMMIT)).toThrow(/cannot be read/);
  });

  it("a file that is not an archive fails, even with a right .sha256", () => {
    const text = path.join(fs.mkdtempSync(path.join(tmp, "out-")), tarballName(VERSION));
    fs.writeFileSync(text, "this is text");
    fs.writeFileSync(`${text}.sha256`, `${sha256(fs.readFileSync(text))}  ${path.basename(text)}\n`);
    expect(() => checkPackage(text, VERSION, COMMIT)).toThrow(/does not unpack/);
  });

  it("at a release the unpacked files must be the built folder's, no more, no fewer, byte for byte", () => {
    const tarball = packed(app());
    expect(() => checkPackage(tarball, VERSION, COMMIT, app({ "extra.js": "x" }))).toThrow(/unpacks to other files than .* holds: missing extra\.js; not built none/);
    expect(() => checkPackage(tarball, VERSION, COMMIT, app({ "sw.js": undefined }))).toThrow(/missing none; not built sw\.js/);
    expect(() => checkPackage(tarball, VERSION, COMMIT, app({ "sw.js": "// another worker" }))).toThrow(/sw\.js unpacks to other bytes/);
  });
});

/* The command line is how a person re-checks a downloaded package. It must answer the same whether the script is
   reached by its real path or through a symlink (on a Mac /tmp is one): see the extension's docs/pitfalls.md. */
describe("web#99 the command", () => {
  it("refuses a wrong package, accepts a right one and prints its usage, by the real path and through a symlink", () => {
    const real = path.join(ROOT, "dev");
    const link = path.join(tmp, "dev-link");
    fs.symlinkSync(real, link);
    const tarball = packed(app(), "9.9.9");
    const right = packed(app({ "version.json": versionJson({ KE_VERSION: "9.9.9", KE_COMMIT: COMMIT }) }), "9.9.9");
    const run = (script: string, args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
    for (const script of [path.join(real, "release-tarball.mjs"), path.join(link, "release-tarball.mjs")]) {
      const wrong = run(script, ["--check", tarball, "9.9.9"]);
      expect(wrong.status, script).toBe(1);
      expect(wrong.stderr).toMatch(/^FAIL: .*says version "1\.2\.3", but this release is 9\.9\.9 \(tag v9\.9\.9\)/);
      const ok = run(script, ["--check", right, "9.9.9"]);
      expect(ok.status, script).toBe(0);
      expect(ok.stdout).toMatch(new RegExp(`^ok: keepessence-web-v9\\.9\\.9\\.tar\\.gz: 8 files, sha256 [0-9a-f]{64}; version\\.json says version 9\\.9\\.9, commit ${COMMIT}\\n$`));
      expect(run(script, ["--check", right, "9.9.9", COMMIT]).status, script).toBe(0);
      const otherCommit = run(script, ["--check", right, "9.9.9", "cd34".repeat(10)]);
      expect(otherCommit.status, script).toBe(1);
      expect(otherCommit.stderr).toMatch(/^FAIL: .*but this release is made from (cd34){10}/);
      for (const args of [[], ["--check"], ["--check", right], ["--pack", "9.9.9"], ["9.9.9", "extra"]]) {
        const nothing = run(script, args);
        expect(nothing.status, `${script} ${args.join(" ")}`).toBe(1);
        expect(nothing.stderr).toMatch(/usage: node dev\/release-tarball\.mjs/);
      }
    }
  });
});

describe("web#99 the release", () => {
  const rc = JSON.parse(fs.readFileSync(path.join(ROOT, ".releaserc.json"), "utf8")) as { plugins: (string | [string, { assets?: string[] }])[] };
  const names = rc.plugins.map((plugin) => (typeof plugin === "string" ? plugin : plugin[0]));

  it("packs and checks before anything is published", () => {
    expect(names).toContain("./dev/release-tarball.mjs");
    expect(names.indexOf("./dev/release-tarball.mjs")).toBeLessThan(names.indexOf("@semantic-release/github"));
  });

  it("uploads the package and its .sha256, and only those", () => {
    const github = rc.plugins.find((plugin) => Array.isArray(plugin) && plugin[0] === "@semantic-release/github") as [string, { assets: string[] }];
    expect(github[1].assets).toEqual(ASSETS);
    // each pattern takes one of the two files of a version and not the other
    const takes = (pattern: string, name: string) => new RegExp(`^${pattern.replace(/\./g, "\\.").replace(/\*/g, ".*")}$`).test(name);
    const tarball = tarballName("1.12.16");
    expect([takes(ASSETS[0], tarball), takes(ASSETS[0], `${tarball}.sha256`)]).toEqual([true, false]);
    expect([takes(ASSETS[1], tarball), takes(ASSETS[1], `${tarball}.sha256`)]).toEqual([false, true]);
  });

  it("the repository no longer carries the Worker's settings", () => {
    expect(fs.existsSync(path.join(ROOT, "wrangler.toml"))).toBe(false);
  });
});
