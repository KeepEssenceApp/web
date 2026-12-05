import { describe, expect, it } from "vitest";
import { mib } from "../src/size";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";

describe("QA #87: the size limit is counted in MiB, and the sentence a person reads says MB", () => {
  it("3,145,728 bytes is 3 MiB; other limits keep one decimal, rounded down so that 'larger than N' is true of every refused file", () => {
    expect(mib(3145728)).toBe("3");
    expect(mib(5 * 1048576)).toBe("5");
    expect(mib(1572864)).toBe("1.5");
    expect(mib(3000000)).toBe("2.8"); // 2.86 MiB: a file of 2.87 MiB is refused, and is larger than 2.8, not than 2.9
    expect(mib(3145729)).toBe("3"); // one byte over 3 MiB is larger than 3
    expect(mib(1)).toBe("0");
  });

  // internal-qa#87, 2026-12-05: what a person reads says MB; the contract and the code keep MiB. Only the letters of
  // the unit changed, so the number is still the one mib() gives.
  it("the sentences say MB in both languages, and never MiB", () => {
    for (const text of [en["inbox.too_large"], zh["inbox.too_large"]]) {
      expect(text).toContain("{mib} MB");
      expect(text).not.toContain("MiB");
    }
    expect(zh["inbox.too_large"].replace("{mib}", mib(3145728))).toBe("文件超过 3 MB");
    expect(en["inbox.too_large"].replace("{mib}", mib(3145728))).toBe("The file is larger than 3 MB");
  });
});
