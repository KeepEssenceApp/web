// web#669: web#647 named the button "撤销" / "Undo"; the sentence beside it and the start page's English still said
// "收回" / "take back". The three sentences say the button's word.
import { expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";

it("the hint beside Undo begins with the button's word in both languages, and the start page's English says \"can be undone\", not \"taken back\"", () => {
  expect(zh["action.restore_hint"].startsWith(zh["action.restore"])).toBe(true);
  expect(zh["action.restore_hint"].startsWith("撤销「{what}」。")).toBe(true);
  expect(en["action.restore_hint"].startsWith(en["action.restore"])).toBe(true);
  expect(en["action.restore_hint"].startsWith("Undo “{what}”.")).toBe(true);
  expect(en["start.act_body"]).toContain("can be undone");
  expect(en["start.act_body"]).not.toContain("taken back");
});
