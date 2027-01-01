// `e2e-today` of ci.yml on four runners (two since web#538, three since web#846, when the second leg came to
// 14 min 11 s of its fifteen, four since web#948): the words that make it one job with four legs, that give every
// step that runs cases to one leg, and that leave the job `install-e2e` reads as it was. What GitHub does with
// them is not shown here: the runs are on the pull request of web#538 (in run 52254485132 one leg red and one
// green made `install-e2e` red). This file holds the words, so that a step added with no leg, or with a leg that
// is not there, is red here and not a step that runs twice or never.
import { describe, expect, it } from "vitest";
import { read } from "./helpers";

const text = read(".github/workflows/ci.yml");
const begins = text.indexOf("\n  e2e-today:\n") + 1;
const job = text.slice(begins, text.indexOf("\n  playwright-version:\n"));
// A step is what stands between one `      - ` and the next (the comment above the next step is at its end); the
// ones that run cases have a line `run: npx playwright test …`.
const steps = job.split(/^ {6}- /m).slice(1);
const command = (step: string) => step.match(/^ {8}run: (npx playwright test .+)$/m)?.[1];
const cases = steps.filter((step) => command(step));
const legOf = (step: string) => step.match(/^ {8}if: matrix\.leg == (\d+)$/m)?.[1];

describe("ci.yml: e2e-today on four runners", () => {
  it("is one job with four legs, none stops another, and each has the fifteen minutes the job had", () => {
    expect(job.startsWith("  e2e-today:\n    runs-on: ubuntu-latest\n    timeout-minutes: 15\n    strategy:\n      fail-fast: false\n      matrix:\n        leg: [1, 2, 3, 4]\n    steps:\n")).toBe(true);
    expect(text.match(/^ {2}e2e-today[a-z0-9-]*:$/gm)).toEqual(["  e2e-today:"]);
  });

  it("gives every step that runs cases to one leg, and every leg has some", () => {
    expect(cases.length).toBeGreaterThanOrEqual(20);
    for (const step of cases) expect(["1", "2", "3", "4"], step.split("\n")[0]).toContain(legOf(step));
    expect(new Set(cases.map(legOf))).toEqual(new Set(["1", "2", "3", "4"]));
    // Nothing else of the job is one leg's: all set themselves up alike, and all keep what a red case left.
    for (const step of steps.filter((s) => !cases.includes(s))) expect(step, step.split("\n")[0]).not.toContain("matrix.leg ==");
    expect(job).toContain("      - if: failure()\n        uses: actions/upload-artifact@v4\n        with:\n          name: e2e-today-traces-${{ matrix.leg }}\n");
  });

  it("names a case file in one step only, so no leg runs what another runs", () => {
    const files = cases.flatMap((step) => command(step)!.match(/e2e\/[A-Za-z0-9._-]+\.spec\.ts/g) ?? []);
    expect(files.length).toBeGreaterThanOrEqual(25);
    expect(files.filter((file, at) => files.indexOf(file) !== at)).toEqual([]);
  });

  it("leaves the longest step, e2e/web-286.spec.ts, a leg to itself", () => {
    const leg = legOf(cases.find((step) => command(step) === "npx playwright test e2e/web-286.spec.ts")!);
    expect(cases.filter((step) => legOf(step) === leg)).toHaveLength(1);
  });

  it("is read by `install-e2e` as it was: one of the five, by its key", () => {
    expect(text).toContain("  install-e2e:\n    if: always()\n    needs: [e2e-install, e2e-install-keys, e2e-today, e2e-webkit, e2e-unanswered]\n");
    expect(text).toContain('          test "${{ needs.e2e-today.result }}" = success\n');
  });
});
