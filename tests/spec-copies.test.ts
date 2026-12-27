// How the copies of spec files are held against a spec checkout (web#648): dev/spec-copies-lib.mjs on made-up
// directories, the command dev/spec-copies.mjs and how it ends, the list held to the one dev/sync-spec.mjs copies
// by, and what the nightly workflow does with it. Nothing is fetched here: that the copies are spec main's is what
// the nightly run says, not these tests.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { COPIES, differences } from "../dev/spec-copies-lib.mjs";
import { ROOT, read } from "./helpers";

const top = fs.mkdtempSync(path.join(os.tmpdir(), "ke-test-spec-copies-"));
afterAll(() => fs.rmSync(top, { recursive: true, force: true }));

let made = 0;
/** A new directory with these files in it. */
function dirWith(files: Record<string, string | Buffer>): string {
  const dir = path.join(top, `d${++made}`);
  fs.mkdirSync(dir);
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

// Two copies, one of them under another name here than in spec.
const PAIRS = [
  ["contract/api.yaml", "contract/api.yaml"],
  ["product/words.md", "design/words.md"],
];
const SPEC = { "contract/api.yaml": "openapi: 3.1.0\npaths: {}\n", "product/words.md": "# 词\n\n- 条目\n" };
const HERE = { "contract/api.yaml": SPEC["contract/api.yaml"], "design/words.md": SPEC["product/words.md"] };
const lines = (spec: Record<string, string | Buffer>, here: Record<string, string | Buffer>) => differences(dirWith(spec), dirWith(here), PAIRS).map((d) => d.line);

describe("spec copies: the comparison", () => {
  it("gives no line for copies that are the spec files byte for byte", () => {
    expect(lines(SPEC, HERE)).toEqual([]);
  });

  it("names the one copy in which one byte was changed, and no other", () => {
    expect(differences(dirWith(SPEC), dirWith({ ...HERE, "design/words.md": "# 词\n\n- 条日\n" }), PAIRS)).toEqual([
      { file: "design/words.md", line: "differs from spec: design/words.md (spec's product/words.md; first different byte at 12, counted from 0; size here 16, in spec 16)" },
    ]);
  });

  it("names two copies that differ at once, in the order of the list", () => {
    expect(lines(SPEC, { "contract/api.yaml": "openapi: 3.1.1\npaths: {}\n", "design/words.md": "# 词\n" })).toEqual([
      "differs from spec: contract/api.yaml (spec's contract/api.yaml; first different byte at 13, counted from 0; size here 25, in spec 25)",
      "differs from spec: design/words.md (spec's product/words.md; first different byte at 6, counted from 0; size here 6, in spec 16)",
    ]);
  });

  it("takes a line ending more or less at the very end, and a CR, as a difference", () => {
    const one = (mine: string) => lines(SPEC, { ...HERE, "contract/api.yaml": mine });
    expect(one("openapi: 3.1.0\npaths: {}\n\n")[0]).toContain("first different byte at 25, counted from 0; size here 26, in spec 25");
    expect(one("openapi: 3.1.0\npaths: {}")[0]).toContain("first different byte at 24, counted from 0; size here 24, in spec 25");
    expect(one("openapi: 3.1.0\r\npaths: {}\n")[0]).toContain("first different byte at 14, counted from 0");
  });

  it("says which side a file is missing on", () => {
    expect(lines({ "contract/api.yaml": SPEC["contract/api.yaml"] }, HERE)).toEqual(["missing in spec: product/words.md (its copy here is design/words.md)"]);
    expect(lines(SPEC, { "contract/api.yaml": HERE["contract/api.yaml"] })).toEqual(["missing here: design/words.md (the copy of spec's product/words.md)"]);
  });
});

describe("spec copies: the list", () => {
  it("is the four files dev/sync-spec.mjs copies, from the same places to the same places", () => {
    const sync = [...read("dev/sync-spec.mjs").matchAll(/\["\.\.\/spec\/([^"]+)",\s*"([^"]+)"\]/g)].map((m) => [m[1], m[2]]);
    expect(sync.length).toBe(4);
    expect(COPIES).toEqual(sync);
  });

  it("is the four files tests/words.test.ts holds against a checkout beside this one", () => {
    const line = read("tests/words.test.ts").split("\n").find((l) => l.includes('"../spec/design/tokens.css"')) ?? "";
    const there = [...line.matchAll(/\["([^"]+)",\s*"\.\.\/spec\/([^"]+)"\]/g)].map((m) => `${m[2]} -> ${m[1]}`).sort();
    expect(there).toEqual(COPIES.map(([inSpec, here]) => `${inSpec} -> ${here}`).sort());
  });

  it("names files that are here", () => {
    for (const [, here] of COPIES) expect(fs.existsSync(path.join(ROOT, here)), here).toBe(true);
  });
});

// A made-up spec checkout that holds this repository's own four copies, each under its name in spec.
const specOfOurs = () => Object.fromEntries(COPIES.map(([inSpec, here]) => [inSpec, fs.readFileSync(path.join(ROOT, here))]));
const run = (args: string[], env: Record<string, string> = {}) => {
  const r = spawnSync(process.execPath, [path.join(ROOT, "dev/spec-copies.mjs"), ...args], { encoding: "utf8", env: { ...process.env, GITHUB_ACTIONS: "", ...env } });
  return { status: r.status, out: r.stdout.trim().split("\n").filter(Boolean), err: r.stderr.trim() };
};

describe("spec copies: the command", () => {
  it("ends with 0 and says all four are the same when the checkout holds this repository's copies", () => {
    const spec = dirWith(specOfOurs());
    expect(run([spec])).toEqual({ status: 0, out: [`4 copies of spec files held against ${spec}: all the same`], err: "" });
  });

  it.each(COPIES)("ends with 1 and names %s -> %s alone when one byte of it is other in spec", (inSpec, here) => {
    const files = specOfOurs();
    const bytes = Buffer.from(files[inSpec]);
    bytes[10] ^= 1;
    const spec = dirWith({ ...files, [inSpec]: bytes });
    const r = run([spec]);
    expect(r.status).toBe(1);
    expect(r.out).toEqual([
      `differs from spec: ${here} (spec's ${inSpec}; first different byte at 10, counted from 0; size here ${bytes.length}, in spec ${bytes.length})`,
      `4 copies of spec files held against ${spec}: 1 not the same`,
    ]);
  });

  it("under GitHub Actions writes the line as an error on the file", () => {
    const files = specOfOurs();
    const spec = dirWith({ ...files, "design/terms.md": Buffer.concat([files["design/terms.md"], Buffer.from("\n")]) });
    const r = run([spec], { GITHUB_ACTIONS: "true" });
    expect(r.status).toBe(1);
    expect(r.out[0]).toMatch(/^::error file=design\/terms\.md,title=A copy of a spec file is not spec's::differs from spec: design\/terms\.md \(spec's design\/terms\.md; /);
  });

  it("ends with 2, not 1, when there is nothing to compare with", () => {
    expect(run([]).status).toBe(2);
    const gone = path.join(top, "not-there");
    expect(run([gone])).toEqual({ status: 2, out: [], err: `nothing was compared: ${gone} is not a directory` });
    expect(run([gone], { GITHUB_ACTIONS: "true" }).out).toEqual([`::error title=The copies of spec files were not compared::nothing was compared: ${gone} is not a directory`]);
  });

  it("names a copy that is not in this repository", () => {
    const spec = dirWith(specOfOurs());
    const here = dirWith(Object.fromEntries(COPIES.filter(([, h]) => h !== "design/glossary.md").map(([, h]) => [h, fs.readFileSync(path.join(ROOT, h))])));
    const r = run([spec, here]);
    expect(r.status).toBe(1);
    expect(r.out[0]).toBe("missing here: design/glossary.md (the copy of spec's product/glossary.md)");
  });
});

describe("spec copies: the workflows", () => {
  const nightly = read(".github/workflows/spec-copies.yml");
  const body = nightly.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");

  it("runs every night and by hand, and on nothing else", () => {
    expect(body).toMatch(/^on:\n  schedule:\n    - cron: "37 17 \* \* \*"\n  workflow_dispatch:\npermissions:\n  contents: read\n/m);
    expect(body).not.toMatch(/pull_request|^\s+push:|workflow_run/m);
  });

  it("fetches spec main without a secret, keeps no credentials, and runs the command strictly", () => {
    expect(body).toContain("repository: KeepEssenceApp/spec\n          ref: main\n          path: .spec-main\n          persist-credentials: false");
    expect(body).toContain("node dev/spec-copies.mjs .spec-main");
    expect(body).not.toMatch(/secrets\.|token:/);
    expect(body.match(/persist-credentials: false/g)?.length).toBe(2);
    // Only the fetch may fail without ending the job; the comparison itself is not softened.
    expect(body.match(/continue-on-error/g)?.length).toBe(1);
  });

  it("has one job, whose name no other workflow has; ci and release do not know of it", () => {
    expect([...body.matchAll(/^  ([a-z0-9-]+):$/gm)].map((m) => m[1]).filter((n) => n !== "schedule" && n !== "workflow_dispatch" && n !== "contents")).toEqual(["spec-copies-nightly"]);
    for (const other of ["ci.yml", "release.yml", "e2e-broken.yml", "e2e-motion.yml"]) {
      const text = read(`.github/workflows/${other}`);
      expect(text, other).not.toContain("spec-copies");
    }
  });
});
