// web#286 (cto c8104780700): the deep-dive queue reads each entry's item, at most four at the same time.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { QUEUE_READS_AT_ONCE, limited } from "../src/item-reads";

const read = (f: string) => fs.readFileSync(f, "utf8");
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("reads let through a few at a time", () => {
  it("has at most `limit` calls under way, starts the others in the order they were asked, and answers each with its own answer", async () => {
    const started: number[] = [];
    const done = new Map<number, (v: string) => void>();
    const one = limited(2, (n: number) => new Promise<string>((r) => (started.push(n), done.set(n, r))));
    const got = [1, 2, 3, 4, 5].map((n) => one(n));
    await tick();
    expect(started).toEqual([1, 2]);
    done.get(2)!("two");
    await tick();
    expect(started).toEqual([1, 2, 3]);
    done.get(1)!("one");
    done.get(3)!("three");
    await tick();
    expect(started).toEqual([1, 2, 3, 4, 5]);
    done.get(4)!("four");
    done.get(5)!("five");
    expect(await Promise.all(got)).toEqual(["one", "two", "three", "four", "five"]);
  });

  it("a call that fails, or throws before it is sent, gives its place up, and only its own answer is the failure", async () => {
    let n = 0;
    const one = limited(1, (what: string) => {
      n++;
      if (what === "throws") throw new Error("thrown");
      return what === "fails" ? Promise.reject(new Error("failed")) : Promise.resolve(what);
    });
    const got = await Promise.allSettled([one("fails"), one("throws"), one("fine")]);
    expect(got.map((g) => g.status)).toEqual(["rejected", "rejected", "fulfilled"]);
    expect((got[2] as PromiseFulfilledResult<string>).value).toBe("fine");
    expect(n).toBe(3);
  });

  it("never more than the limit, with many", async () => {
    let under = 0, most = 0;
    const one = limited(4, async (n: number) => {
      most = Math.max(most, ++under);
      await tick();
      under--;
      return n;
    });
    expect(await Promise.all(Array.from({ length: 30 }, (_, n) => one(n)))).toEqual(Array.from({ length: 30 }, (_, n) => n));
    expect(most).toBe(4);
  });
});

describe("the deep-dive queue's page", () => {
  const page = read("src/pages/NotesPage.tsx");
  it("reads at most four items at a time, each through the one gate", () => {
    expect(QUEUE_READS_AT_ONCE).toBe(4);
    expect(page).toContain("limited(QUEUE_READS_AT_ONCE, (id: string) => api.item(id))");
    // The one place of the page that reads an item.
    expect(page.split("api.item(")).toHaveLength(2);
    expect(page).not.toContain("Promise.all(");
  });
  it("asks for an item when its card is on the screen, and once", () => {
    expect(page).toContain("new IntersectionObserver(");
    expect(page).toContain("if (!seen.some((s) => s.isIntersecting)) return;");
    expect(page).toContain("if (asked.current.has(id)) return;");
  });
});
