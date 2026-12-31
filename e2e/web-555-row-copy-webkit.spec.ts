// web#555, point 4: "Copy key" in a row of the list "Your keys", in WebKit on a phone 390 wide (project
// `webkit-phone`, only with KE_E2E_WEBKIT=1: playwright.config.ts). The four cases of e2e/web-434-webkit.spec.ts are
// all about the block above the list; a row's button goes through the same function, and this is the case for it.
//
// NOT IN CI YET. `e2e-webkit` names its files one by one and this one is not among them: how many cases WebKit gets
// is being decided, and this file waits for that. It has not been run anywhere: the machine it was written on has no
// WebKit. Whoever adds it to ci.yml runs it first.
//
// What is held: the press hands the clipboard the key within the press itself, WebKit takes it, what is on the
// clipboard afterwards is the key the core answered with, nothing of it is in the page, and the copy is a line of
// the row's record. How it is seen, and what a WebKit on Linux does not say about Safari on an iPhone, is at the top
// of e2e/web-434-webkit.spec.ts: the recorder and the pasting are the same.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, saidSentence, signIn } from "./helpers";

test.skip(!FAKE, "needs the fake's keys");

const HOUR = 3600e3, DAY = 86400e3;

type Write = { inPress: boolean; outcome: string };
/** The recorder (see the top of the file). Before the page's own script. */
const record = (page: Page) =>
  page.addInitScript(() => {
    const writes: { inPress: boolean; outcome: string }[] = [];
    (window as unknown as { __writes: unknown }).__writes = writes;
    // Within a press: from the press's own event until the browser is done with it. An answer of the core comes later.
    let inPress = false;
    for (const type of ["click", "submit"])
      window.addEventListener(
        type,
        () => {
          inPress = true;
          setTimeout(() => (inPress = false), 0);
        },
        true,
      );
    const clip = navigator.clipboard;
    const write = clip.write.bind(clip);
    clip.write = (items: ClipboardItems) => {
      const at = writes.push({ inPress, outcome: "pending" }) - 1;
      const done = write(items);
      done.then(
        () => (writes[at].outcome = "taken"),
        (err) => (writes[at].outcome = `refused: ${err?.name}`),
      );
      return done;
    };
  });
const writes = (page: Page) => page.evaluate(() => (window as unknown as { __writes: Write[] }).__writes);
/** What is on the clipboard, pasted into a field of the case's own. After everything that looks for the key in the page. */
async function pasted(page: Page) {
  await page.evaluate(() => {
    const field = document.createElement("textarea");
    field.id = "pasted-here";
    document.body.append(field);
  });
  const field = page.locator("#pasted-here");
  await field.focus();
  await page.keyboard.press("Control+v");
  await expect(field).not.toHaveValue("");
  const text = await field.inputValue();
  await field.evaluate((el) => el.remove());
  return text;
}

test.beforeEach(async ({ request, browserName }) => {
  expect(browserName).toBe("webkit");
  await reset(request);
});

test("\"Copy key\" in a row hands the clipboard that row's key within the press, WebKit takes it, it is the key the core answered with, and the copy is a line of the row's record", async ({ page, request }) => {
  const put = await request.post("/__test/keys", {
    data: {
      none: true,
      switches: { key_copy: true, analyzer_key_delete: true },
      keys: [
        { name: "只管收集的", kind: "writer", used_ms: 2 * HOUR, by: "curl/8.5", action: "save", made_ms: 10 * DAY },
        { name: "书房电脑上的助手", kind: "analyzer", made_ms: 2 * DAY },
      ],
    },
  });
  expect(put.ok()).toBe(true);
  const ids = (await put.json()).ids as string[];
  await record(page);
  await signIn(page, "/assistants/devices");
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  // The row of the key that is not the one picked in the block above.
  const row = page.getByTestId("keys-list").locator(`.key-row[data-key="${ids[0]}"]`);
  await row.locator(".key-row-head").click();
  await expect(row.getByTestId("key-log-none")).toHaveCount(1);
  const answer = page.waitForResponse((r) => new URL(r.url()).pathname === `/v1/keys/${ids[0]}/copy`);
  await row.getByTestId("key-row-copy").click();
  const key = (await (await answer).json()).key as string;
  expect(key).toMatch(/^kw_FAKE-not-a-key-made-up-by-the-fake-core-\d{4}-EXAMPLE$/);
  await expect(saidSentence(page)).toHaveText("钥匙已复制，没有显示在屏幕上。按助手说的方式交给它。");
  await expect(page.getByTestId("said")).not.toHaveClass(/\bbad\b/);
  expect(await writes(page)).toEqual([{ inPress: true, outcome: "taken" }]);
  await expect(row.locator(".key-line .key-line-what")).toHaveText([/^在「.+」上复制了钥匙$/]);
  // Nothing the page draws or keeps has the key's text in it.
  const held = await page.evaluate(() => [document.documentElement.outerHTML, JSON.stringify(Object.entries(localStorage)), JSON.stringify(Object.entries(sessionStorage)), location.href].join("\n"));
  expect(held).not.toContain(key);
  expect(await pasted(page)).toBe(key);
});
