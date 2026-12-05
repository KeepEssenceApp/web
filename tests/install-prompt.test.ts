// The browser's own install prompt on an Android phone (Chrome's `beforeinstallprompt`): what `askInstall` says
// happened, which is what the install card's button goes by. KE QA's return on web#121 (7433432310): a prompt the
// browser offered and then would not show used to pass for one that was shown, so that press gave the owner nothing.
import { describe, expect, it } from "vitest";
import { askInstall, installPrompt } from "../src/install-entry";
import { read } from "./helpers";

describe("install entry: the browser's own install prompt", () => {
  type Offer = NonNullable<ReturnType<typeof installPrompt.get>>;
  /** Chrome's event, as far as the page uses it: `prompt` is the test's own, and how often it was asked for is counted. */
  const offer = (prompt: () => Promise<unknown>, userChoice: Promise<unknown> = Promise.resolve({ outcome: "accepted" })) => {
    const asked = { times: 0 };
    installPrompt.set({ prompt: () => (asked.times++, prompt()), userChoice } as unknown as Offer);
    return asked;
  };

  it("nothing on offer: nothing was shown", async () => {
    installPrompt.set(null);
    expect(await askInstall()).toBe(false);
  });

  it("shown and accepted, or shown and declined: both were shown, and the offer is used up", async () => {
    for (const outcome of ["accepted", "dismissed"]) {
      const asked = offer(() => Promise.resolve({ outcome }), Promise.resolve({ outcome }));
      expect(await askInstall(), outcome).toBe(true);
      expect(asked.times).toBe(1);
      expect(installPrompt.get()).toBeNull();
      // Nothing is left to ask the browser for.
      expect(await askInstall()).toBe(false);
      expect(asked.times).toBe(1);
    }
  });

  it("the browser will not show the prompt it offered, by a rejected promise or by throwing: not shown, asked for once, the offer gone", async () => {
    const withdrawn = () => Object.assign(new Error("the prompt is no longer on offer"), { name: "InvalidStateError" });
    const ways: Array<() => Promise<unknown>> = [
      () => Promise.reject(withdrawn()),
      () => {
        throw withdrawn();
      },
    ];
    for (const prompt of ways) {
      // An answer that never comes: a prompt that was not shown must not be waited on.
      const asked = offer(prompt, new Promise(() => {}));
      expect(await askInstall()).toBe(false);
      expect(asked.times).toBe(1);
      expect(installPrompt.get()).toBeNull();
    }
  });

  it("shown, and the answer cannot be read: it was shown all the same", async () => {
    const lost = Promise.reject(new Error("no answer"));
    lost.catch(() => {});
    offer(() => Promise.resolve(), lost);
    expect(await askInstall()).toBe(true);
  });

  it("the Android part gives the other way at the press that got no prompt, and counts such presses so that each opens the fold again", () => {
    const card = read("src/components/InstallEntry.tsx");
    expect(card).toContain("void askInstall().then((shown) => shown || noPrompt());");
    expect(card).toContain("const noPrompt = () => setStuck((n) => n + 1);");
    expect(card).toContain("<Help open={stuck} close={close}>");
  });
});
