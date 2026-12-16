// Motion: every time and every curve of a transition or an animation comes from design/tokens.css (docs/motion.md).
// What was written before the tokens stands in OLD below, line for line, until it is moved onto them; nothing new
// is added to that list.
import { describe, expect, it } from "vitest";
import { read, walk } from "./helpers";

/** What may change along a straight line: colour and opacity, nothing that moves or grows. */
const PLAIN = new Set(["color", "background-color", "border-color", "outline-color", "text-decoration-color", "fill", "stroke", "opacity"]);
const TIMED = new Set(["transition", "transition-duration", "transition-delay", "transition-timing-function", "animation", "animation-duration", "animation-delay", "animation-timing-function"]);
const TIME = /(?<![\w.-])(\d*\.?\d+)m?s(?![\w-])/g;
const CURVE = /(?<![\w-])(ease-in-out|ease-in|ease-out|ease|linear|step-start|step-end)(?![\w(-])|(?<![\w-])(cubic-bezier|steps|linear)\s*\(/g;
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "");

/** The properties each `@keyframes` of a style sheet changes, by its name. */
function keyframes(css: string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const m of css.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g)) {
    const props = new Set<string>();
    for (const d of m[2].matchAll(/([a-z-]+)\s*:/g)) props.add(d[1]);
    out.set(m[1], props);
  }
  return out;
}

/** Is every thing this one transition or animation changes a colour or opacity? */
function plainOnly(prop: string, part: string, frames: Map<string, Set<string>>): boolean {
  const words = part.replace(/var\([^)]*\)|[\w-]+\([^)]*\)/g, " ").split(/\s+/).filter(Boolean);
  if (prop === "transition") return words.some((w) => PLAIN.has(w)) && !words.some((w) => w === "all");
  if (prop === "animation") {
    const of = words.map((w) => frames.get(w)).find(Boolean);
    return !!of && of.size > 0 && [...of].every((p) => PLAIN.has(p));
  }
  return false;
}

/** What is wrong with one declaration's value: a time written out, a curve written out. Empty when it is in order. */
export function wrong(prop: string, value: string, frames = new Map<string, Set<string>>()): string[] {
  const said: string[] = [];
  // One transition or animation at a time: the commas inside brackets do not part them.
  for (const part of value.split(/,(?![^(]*\))/)) {
    const bare = part.replace(/var\([^)]*\)/g, " ");
    for (const m of bare.matchAll(TIME)) if (Number(m[1]) !== 0) said.push(`a time written out (${m[0]})`);
    for (const m of bare.matchAll(CURVE)) {
      const name = m[1] ?? m[2];
      if (name === "linear" && m[1] && plainOnly(prop, part, frames)) continue;
      said.push(`a curve written out (${name})`);
    }
  }
  return said;
}

/** Every transition or animation of a file that writes out a time or a curve, as "file :: property: value". */
export function found(file: string, text: string): string[] {
  const out: string[] = [];
  const tidy = (v: string) => v.replace(/\s+/g, " ").trim();
  if (/\.(css|svg)$/.test(file)) {
    const css = strip(text);
    const frames = keyframes(css);
    for (const m of css.matchAll(/(?<![\w-])((?:transition|animation)(?:-[a-z-]+)?)\s*:\s*([^;{}"]+)/g)) {
      if (TIMED.has(m[1]) && wrong(m[1], m[2], frames).length) out.push(`${file} :: ${m[1]}: ${tidy(m[2])}`);
    }
  } else {
    const code = strip(text).replace(/^\s*\/\/.*$/gm, "");
    for (const m of code.matchAll(/\b((?:transition|animation)[A-Za-z]*)\s*:\s*(["'`])(.*?)\2/g)) {
      const prop = m[1].replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
      if (TIMED.has(prop) && wrong(prop, m[3]).length) out.push(`${file} :: ${m[1]}: ${tidy(m[3])}`);
    }
    // An animation started from script holds its time and its curve in the call: each one is looked at by hand.
    for (const _ of code.matchAll(/\.animate\s*\(/g)) out.push(`${file} :: .animate(`);
  }
  return out;
}

// Written before the tokens (2026-12-16). A line goes from here when its transition or animation is moved onto
// the tokens. Nothing is added: what is new takes its time and its curve from design/tokens.css.
const OLD = [
  "src/styles/app.css :: transition: transform 0.12s",
  "src/styles/app.css :: animation: ke-compose 0.18s ease-out",
  "src/styles/app.css :: animation: ke-fade 0.4s ease-out",
  "src/styles/app.css :: animation: ke-turn 0.9s linear infinite",
  "src/styles/app.css :: transition: transform 0.18s",
  "src/styles/app.css :: transition: transform 0.15s",
  "src/styles/app.css :: animation: ke-drop-under 240ms ease-out",
  "src/styles/app.css :: animation: ke-turn 0.9s linear infinite",
  "src/styles/app.css :: animation: ke-fade 160ms ease-out",
  "src/styles/app.css :: animation: ke-drop 240ms ease-out",
  "src/styles/app.css :: animation: ke-rise 240ms ease-out",
  "src/styles/app.css :: animation: ke-fade 160ms ease-out",
  "src/styles/app.css :: animation: ke-wait 0.9s ease-in-out infinite alternate",
  "src/styles/app.css :: animation: ke-fade 160ms ease-out",
  "src/styles/app.css :: animation: ke-slide 200ms ease-out",
  "src/styles/app.css :: animation: ke-fade 160ms ease-out",
  "src/styles/app.css :: transition: transform 0.15s",
  // The drawing of the desk put in order (web#368): the steam is drawn in and the sparks come.
  "src/art/all-clear-desk.svg :: animation: kac-b-draw .55s .2s ease-out both",
  "src/art/all-clear-desk.svg :: animation-delay: .3s",
  "src/art/all-clear-desk.svg :: animation: kac-pop .3s .5s cubic-bezier(.3,1.6,.5,1) both",
];

const ms = (name: string) => {
  const m = read("design/tokens.css").match(new RegExp(`${name}:\\s*(\\d+)ms;`));
  return m ? Number(m[1]) : NaN;
};
const curve = (name: string) => {
  const m = read("design/tokens.css").match(new RegExp(`${name}:\\s*cubic-bezier\\(([^)]+)\\);`));
  return m ? m[1].split(",").map(Number) : [];
};
/** How far past its end a curve goes, as a part of the whole way. */
const past = ([, y1, , y2]: number[]) => {
  let top = 0;
  for (let i = 0; i <= 2000; i++) {
    const t = i / 2000;
    top = Math.max(top, 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t * t * y2 + t ** 3);
  }
  return top - 1;
};

describe("motion", () => {
  it("has the times of the tokens, none over 700ms, and what leaves about 30 % shorter than what comes", () => {
    expect(["instant", "quick", "base", "base-exit", "slow", "reduced"].map((n) => ms(`--ke-dur-${n}`))).toEqual([80, 160, 260, 180, 420, 120]);
    expect(ms("--ke-stagger")).toBe(40);
    expect(ms("--ke-stagger-max")).toBe(500);
    expect(ms("--ke-wait-show")).toBe(400);
    expect(ms("--ke-loop")).toBeLessThanOrEqual(1200);
    const all = [...read("design/tokens.css").matchAll(/--ke-dur-[a-z-]+:\s*(\d+)ms/g)].map((m) => Number(m[1]));
    expect(Math.max(...all)).toBeLessThanOrEqual(700);
    expect(ms("--ke-dur-base-exit") / ms("--ke-dur-base")).toBeGreaterThan(0.6);
    expect(ms("--ke-dur-base-exit") / ms("--ke-dur-base")).toBeLessThan(0.8);
  });

  it("has the four curves: only the spring goes past its end, by 5 to 10 %", () => {
    for (const name of ["out", "in", "in-out", "spring"]) expect(curve(`--ke-ease-${name}`), name).toHaveLength(4);
    for (const name of ["out", "in", "in-out"]) expect(past(curve(`--ke-ease-${name}`)), name).toBeLessThan(0.001);
    expect(past(curve("--ke-ease-spring"))).toBeGreaterThanOrEqual(0.05);
    expect(past(curve("--ke-ease-spring"))).toBeLessThanOrEqual(0.1);
  });

  it("tells a time or a curve written out from one taken from the tokens", () => {
    const frames = keyframes("@keyframes fade { from { opacity: 0; } } @keyframes rise { from { translate: 0 8px; opacity: 0; } }");
    const ok: [string, string][] = [
      ["transition", "transform var(--ke-dur-quick) var(--ke-ease-spring)"],
      ["transition", "none"],
      ["transition", "opacity var(--ke-dur-instant) linear, transform var(--ke-dur-quick) var(--ke-ease-out)"],
      ["transition", "color var(--ke-dur-instant) linear 0s"],
      ["animation", "fade var(--ke-dur-reduced) linear both"],
      ["animation", "rise var(--ke-dur-base) var(--ke-ease-out) calc(var(--i) * var(--ke-stagger)) both"],
      ["animation", "none"],
      ["animation-delay", "min(calc(var(--i) * var(--ke-stagger)), var(--ke-stagger-max))"],
    ];
    for (const [prop, value] of ok) expect(wrong(prop, value, frames), `${prop}: ${value}`).toEqual([]);
    const bad: [string, string, string[]][] = [
      ["transition", "transform 0.12s", ["a time written out (0.12s)"]],
      ["transition", "transform 160ms ease", ["a time written out (160ms)", "a curve written out (ease)"]],
      ["transition", "transform var(--ke-dur-quick) linear", ["a curve written out (linear)"]],
      ["transition", "all var(--ke-dur-quick) linear", ["a curve written out (linear)"]],
      ["transition", "opacity var(--ke-dur-quick) linear, transform var(--ke-dur-quick) linear", ["a curve written out (linear)"]],
      ["transition", "opacity var(--ke-dur-quick) ease-out", ["a curve written out (ease-out)"]],
      ["transition", "opacity .2s linear", ["a time written out (.2s)"]],
      ["animation", "rise var(--ke-dur-base) linear", ["a curve written out (linear)"]],
      ["animation", "fade var(--ke-dur-base) cubic-bezier(.3, 1.6, .5, 1)", ["a curve written out (cubic-bezier)"]],
      ["animation", "fade var(--ke-dur-base) linear(0, 1.1, 1)", ["a curve written out (linear)"]],
      ["animation", "fade var(--ke-dur-base) steps(3)", ["a curve written out (steps)"]],
      ["animation-delay", ".3s", ["a time written out (.3s)"]],
      ["transition-timing-function", "linear", ["a curve written out (linear)"]],
    ];
    for (const [prop, value, says] of bad) expect(wrong(prop, value, frames), `${prop}: ${value}`).toEqual(says);
    expect(found("a.tsx", 'style={{ transition: "none" }}\n// transition: "x 1s"\nstyle={{ transition: "translate 200ms ease-out", animationDuration: `1s` }}\nel.animate([], 200)')).toEqual([
      "a.tsx :: transition: translate 200ms ease-out",
      "a.tsx :: animationDuration: 1s",
      "a.tsx :: .animate(",
    ]);
    expect(found("a.css", ".a { transition: transform 0.2s; animation-name: ease; } /* animation: x 1s */ .b { transition-property: transform; }")).toEqual(["a.css :: transition: transform 0.2s"]);
  });

  it("writes out no time and no curve in src/ beyond what was there before the tokens", () => {
    const now = walk("src", [".css", ".svg", ".ts", ".tsx"]).sort().flatMap((file) => found(file, read(file)));
    const left = [...OLD];
    const added: string[] = [];
    for (const line of now) {
      const at = left.indexOf(line);
      if (at < 0) added.push(line);
      else left.splice(at, 1);
    }
    // Added: take the time and the curve from design/tokens.css (docs/motion.md).
    expect(added).toEqual([]);
    // Left over: that line is on the tokens now (or gone); take it out of OLD.
    expect(left).toEqual([]);
  });
});
