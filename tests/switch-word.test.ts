// web#191: the shared switch does not move sideways when it is turned.
//
// The switch is its track and one word, "On" or "Off" (开 / 关), and every row it stands in pushes it to the right. In
// English the two words are not one width, so the switch was as wide as the word it showed and its track moved by the
// difference each time it was turned. Its word now stands in a cell that keeps the room of the wider of the two words:
// the other word is laid under the one that is shown by the style sheet (`data-other`, `::after`), unseen, without
// height, and not in the page's text. Held in a browser by e2e/qa-111.spec.ts (left edge and width, on, off, on again);
// here the markup and the two rules are pinned, because the browser cases do not run on every push.
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { read } from "./helpers";

const ui = read("src/components/ui.tsx");
const css = read("src/styles/app.css");

describe("the switch's word keeps the room of the wider of its two words (web#191)", () => {
  it("the two words are the ones they were", () => {
    expect([zh["common.on"], zh["common.off"]]).toEqual(["开", "关"]);
    expect([en["common.on"], en["common.off"]]).toEqual(["On", "Off"]);
  });

  it("the switch shows the one word and carries the other for its width; what it says and how it is named are as they were", () => {
    // The button: role, state, name and waiting as before.
    expect(ui).toContain(
      '<button class={`switch${shown ? " on" : ""}`} type="button" role="switch" aria-checked={shown} aria-label={label} aria-busy={waiting !== null} disabled={disabled || waiting !== null} onClick={press}>',
    );
    // The word: one element whose only text is the word that is shown; the other word is an attribute, not text.
    expect(ui).toContain('<span class="switch-word" data-other={shown ? t("common.off") : t("common.on")}>{shown ? t("common.on") : t("common.off")}</span>');
    // Each word is named twice in the component and no more: once to be shown, once to lend its width.
    expect(ui.split('t("common.on")')).toHaveLength(3);
    expect(ui.split('t("common.off")')).toHaveLength(3);
    // Nowhere else is a switch's word written: every switch is this component.
    for (const file of ["src/pages/AssistantsPage.tsx"]) expect(read(file)).not.toMatch(/common\.(on|off)\b/);
  });

  it("the cell is as wide as the wider word by the words themselves: no width is written down, and the other word is unseen and has no height", () => {
    expect(css).toContain(".switch-word { display: inline-grid; justify-items: start; }");
    expect(css).toContain(".switch-word::after { content: attr(data-other); height: 0; overflow: hidden; visibility: hidden; }");
    const rules = css.split("\n").filter((line) => line.includes(".switch-word"));
    expect(rules).toHaveLength(2);
    // No width of any kind, and no length in any unit (the only number is the height of nothing).
    for (const rule of rules) expect(rule).not.toMatch(/width|\d\s*(px|ch|em|rem|ex|vw|%)/);
  });

  it("the rules are the switch's own: nothing is written for one page", () => {
    // The word's rules name no page, row or part, and no other rule reaches into the switch's word.
    for (const line of css.split("\n").filter((l) => l.includes("switch-word"))) expect(line).toMatch(/^\.switch-word(::after)? \{/);
  });
});
