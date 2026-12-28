// Which runs of ci.yml stop one another (web#732): the lines of `concurrency` as they are written, where they
// stand, and that no other workflow cancels a run. What GitHub does with them is not shown here: the runs are on
// the pull request of web#732 (a newer push cancelled the run of the push before it; a push to `main` and a run
// started by hand were left alone). This file holds the words, so that a change of them is a change of this file.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, read } from "./helpers";

const text = read(".github/workflows/ci.yml");
const GROUP = "  group: ${{ github.workflow }}-${{ github.event_name == 'pull_request' && format('pr-{0}', github.event.pull_request.number) || format('run-{0}', github.run_id) }}\n";
const CANCEL = "  cancel-in-progress: ${{ github.event_name == 'pull_request' }}\n";

describe("ci.yml: which runs stop one another", () => {
  it("has one group for the runs of a pull request and one for every other run, and cancels in the first only", () => {
    // A pull request's runs: `ci-pr-<its number>`. Any other run: `ci-run-<its own id>`, which no other run has.
    // One group for the runs of `main` with nothing cancelled would not do: GitHub keeps one run waiting in a
    // group and cancels it when another comes to wait (`queue: single`, its default).
    expect(text).toContain(`\nconcurrency:\n${GROUP}${CANCEL}\npermissions:\n`);
    expect(text).not.toMatch(/^\s*queue:/m);
  });

  it("says it once, for the whole run: no job has a group of its own", () => {
    expect(text.match(/^\s*concurrency:/gm)).toEqual(["concurrency:"]);
    expect(text.match(/cancel-in-progress:/g)).toHaveLength(1);
    expect(text.indexOf("\nconcurrency:\n")).toBeGreaterThan(text.indexOf("\non:\n"));
    expect(text.indexOf("\nconcurrency:\n")).toBeLessThan(text.indexOf("\njobs:\n"));
  });

  it("is started by a push to main, a pull request and by hand, as it was", () => {
    const on = text.slice(text.indexOf("\non:\n") + 1, text.indexOf("\nconcurrency:\n"));
    expect(on.split("\n").filter((line) => /^ {2}\S/.test(line) && !line.startsWith("  #"))).toEqual(["  push:", "  pull_request:", "  workflow_dispatch:"]);
    expect(on).toContain("  push:\n    branches: [main]\n");
  });

  it("keeps the two names the rule of main asks for: the jobs `check` and `install-e2e`, under no other name", () => {
    const jobs = [...text.slice(text.indexOf("\njobs:\n")).matchAll(/^ {2}([a-z0-9-]+):$/gm)].map((m) => m[1]);
    expect(jobs).toContain("check");
    expect(jobs).toContain("install-e2e");
    // A job with a `name:` is reported under that name and not under its key.
    expect(text).not.toMatch(/^ {4}name:/m);
  });

  it("is the only workflow that cancels a run: the ones started by hand have no group at all", () => {
    const dir = path.join(ROOT, ".github/workflows");
    const others = fs.readdirSync(dir).filter((name) => name !== "ci.yml").sort();
    expect(others).toContain("e2e-broken.yml");
    expect(others).toContain("e2e-commit.yml");
    for (const name of others) {
      const other = fs.readFileSync(path.join(dir, name), "utf8");
      expect(other, name).not.toContain("cancel-in-progress");
      // release.yml lets one release run at a time (`concurrency: release`), and cancels none that runs.
      if (name !== "release.yml") expect(other, name).not.toMatch(/^\s*concurrency:/m);
    }
  });
});
