// public/robots.txt is a file of the build, served at /robots.txt as it stands: every crawler may read every
// address, which is what having no such file meant. The build copies public/ as it is; that the package of a
// release has the file is the "release package drill" step of .github/workflows/ci.yml.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, read } from "./helpers";

describe("robots.txt", () => {
  it("is a file of public/, and lets every crawler read everything", () => {
    expect(fs.statSync(path.join(ROOT, "public/robots.txt")).isFile()).toBe(true);
    expect(read("public/robots.txt")).toBe("User-agent: *\nDisallow:\n");
  });
});
