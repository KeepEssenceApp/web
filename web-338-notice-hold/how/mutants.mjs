// Deliberate breaks, one at a time, on a copy of the fix (run inside the Linux container at /work). For each: which
// of the cases that guard web#338 go red. Usage: node mutants.mjs
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const FILES = ["src/styles/app.css", "src/components/ui.tsx", "src/lib.ts"];
const kept = Object.fromEntries(FILES.map((f) => [f, readFileSync(f, "utf8")]));
const swap = (file, from, to) => {
  const s = readFileSync(file, "utf8");
  if (s.split(from).length !== 2) throw new Error(`"${from.slice(0, 50)}" is in ${file} ${s.split(from).length - 1} times`);
  writeFileSync(file, s.replace(from, to));
};
const MUTANTS = [
  ["0 nothing changed (the fix as it is)", () => undefined],
  ["1 the notice's words can be selected again (both user-select lines gone)", () => swap("src/styles/app.css", " -webkit-user-select: none; user-select: none; }\n  .said > .link", " }\n  .said > .link")],
  ["2 only the prefixed user-select line is gone", () => swap("src/styles/app.css", " -webkit-user-select: none; user-select: none; }\n  .said > .link", " user-select: none; }\n  .said > .link")],
  ["3 the callout line is gone", () => swap("src/styles/app.css", " touch-action: none; -webkit-touch-callout: none; -webkit-user-select: none;", " touch-action: none; -webkit-user-select: none;")],
  ["4 the words cannot be selected at any width", () => {
    swap("src/styles/app.css", " -webkit-user-select: none; user-select: none; }\n  .said > .link", " }\n  .said > .link");
    swap("src/styles/app.css", "\n.said.bad { ", "\n.said { -webkit-user-select: none; user-select: none; }\n.said.bad { ");
  }],
  ["5 the system's menu for a long press is shown again", () => swap("src/components/ui.tsx", `if (!("pointerType" in ev) || ev.pointerType !== "mouse") ev.preventDefault();`, "")],
  ["6 the mouse's other button loses its menu too", () => swap("src/components/ui.tsx", `if (!("pointerType" in ev) || ev.pointerType !== "mouse") ev.preventDefault();`, "ev.preventDefault();")],
  ["7 the menu is kept back wider than a phone too", () => swap("src/components/ui.tsx", "      onContextMenu={\n        byHand\n", "      onContextMenu={\n        true\n")],
  ["8 a browser that does not say what pressed keeps its menu", () => swap("src/components/ui.tsx", `if (!("pointerType" in ev) || ev.pointerType !== "mouse") ev.preventDefault();`, `if ("pointerType" in ev && ev.pointerType !== "mouse") ev.preventDefault();`)],
  ["9 a finger put down does not stop the clock", () => swap("src/lib.ts", "export const holdSaid = () => clearTimeout(sayTimer);", "export const holdSaid = () => undefined;")],
  ["10 let go, it does not count again", () => swap("src/lib.ts", "  if (now && timed) arm(now.id, 6000);", "")],
  ["11 let go, it counts one second", () => swap("src/lib.ts", "  if (now && timed) arm(now.id, 6000);", "  if (now && timed) arm(now.id, 1000);")],
  ["12 a finger held and lifted is a tap", () => swap("src/lib.ts", "!onButton && (heldMs === null || heldMs < SAID_HOLD_MS)", "!onButton")],
];
const only = process.argv[2];
for (const [name, apply] of MUTANTS) {
  if (only && !name.startsWith(only + " ")) continue;
  for (const f of FILES) writeFileSync(f, kept[f]);
  apply();
  let e2e = "";
  try {
    e2e = execSync(`CI=1 npx playwright test e2e/web-283.spec.ts --project=phone -g "338|wider than a phone|held on it and let go|stays six seconds" --reporter=list 2>&1`, { encoding: "utf8" });
  } catch (err) {
    e2e = String(err.stdout ?? err);
  }
  let unit = "";
  try {
    unit = execSync(`npx vitest run tests/web-283.test.ts 2>&1`, { encoding: "utf8" });
  } catch (err) {
    unit = String(err.stdout ?? err);
  }
  console.log(`=== ${name}`);
  for (const line of e2e.split("\n")) if (/^\s+(✓|✘)\s+\d+ /.test(line)) console.log("  e2e " + line.trim().replace(/\[phone\] › e2e\/web-283\.spec\.ts:/, ":").slice(0, 130));
  console.log("  e2e " + (e2e.split("\n").filter((l) => /^\s+\d+ (passed|failed)/.test(l)).map((l) => l.trim()).join(", ") || "NO RESULT: " + e2e.slice(-400)));
  for (const line of unit.split("\n")) if (/(×|✗|FAIL).*›/.test(line)) console.log("  unit " + line.trim().slice(0, 200));
  console.log("  unit " + (unit.split("\n").find((l) => /^\s+Tests\s/.test(l)) ?? "NO RESULT").trim());
}
for (const f of FILES) writeFileSync(f, kept[f]);
