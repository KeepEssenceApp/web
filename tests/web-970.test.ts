// Ticket 970: the built-in assistant's name goes with the page's language (d), and the daily digest's English
// sentences have no straight apostrophe left (e).
import { describe, expect, it } from "vitest";
import { assistantNameIn } from "../src/i18n/built-in-name";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";

describe("the built-in assistant's name", () => {
  it("is the page's own word for it, whichever of its two names the core gave", () => {
    for (const given of ["内置助手", "Built-in assistant"]) {
      expect(assistantNameIn(given, "Built-in assistant")).toBe("Built-in assistant");
      expect(assistantNameIn(given, "内置助手")).toBe("内置助手");
    }
  });
  it("leaves every other name as it is, and a name that only has the words in it", () => {
    for (const given of ["阿读", "Claude Code", "内置助手 2", "My Built-in assistant", "built-in assistant", ""]) expect(assistantNameIn(given, "Built-in assistant")).toBe(given);
  });
  it("is said with the words the two dictionaries have, which are the core's two names", () => {
    expect(zh["assistant.built_in"]).toBe("内置助手");
    expect(en["assistant.built_in"]).toBe("Built-in assistant");
  });
});

describe("the daily digest's English sentences", () => {
  it("have no straight apostrophe", () => {
    const straight = Object.entries(en).filter(([key, text]) => key.startsWith("digest.") && typeof text === "string" && text.includes("'"));
    expect(straight.map(([key]) => key)).toEqual([]);
  });
});
