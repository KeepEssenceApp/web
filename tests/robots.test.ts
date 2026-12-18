// public/robots.txt is a file of the build, served at /robots.txt as it stands: every crawler is asked to leave
// four paths alone and may read the rest. The build copies public/ as it is; that the package of a release has
// the file is the "release package drill" step of .github/workflows/ci.yml.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, read } from "./helpers";

const TEXT = [
  "# Only for crawlers that follow the rules. Not a security measure.",
  "User-agent: *",
  "Disallow: /v1/",
  "Disallow: /mcp",
  "Disallow: /oauth/",
  "Disallow: /c/",
  "",
].join("\n");

describe("robots.txt", () => {
  it("is a file of public/, word for word", () => {
    expect(fs.statSync(path.join(ROOT, "public/robots.txt")).isFile()).toBe(true);
    expect(read("public/robots.txt")).toBe(TEXT);
  });

  it("has one group, for every crawler, that keeps it from four paths and from nothing else", () => {
    const lines = read("public/robots.txt").split("\n").filter((line) => line !== "" && !line.startsWith("#"));
    expect(lines.filter((line) => /^user-agent:/i.test(line))).toEqual(["User-agent: *"]);
    expect(lines.filter((line) => /^disallow:/i.test(line)).sort()).toEqual(["Disallow: /c/", "Disallow: /mcp", "Disallow: /oauth/", "Disallow: /v1/"]);
    expect(lines).toHaveLength(5);
  });
});
