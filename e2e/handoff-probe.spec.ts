// The test page public/handoff-probe.html (cto, 2026-12-07; it goes when the measuring is done): 「放」 puts one
// random six-character word into the cookie `__Host-ke_probe`, into local storage and after the # of the address,
// and the page's four lines say what is in each place, and what `navigator.standalone` is, every time it is opened.
//
// The page is opened where the server under test serves it. Chromium takes a `__Host-` cookie from the fake core's
// plain http address because that address is this machine itself (127.0.0.1); from any other http address it would not.
import { expect, test, type Page } from "@playwright/test";

const NONE = "没有";
const fourLines = (page: Page) => Promise.all(["cookie", "local", "hash", "standalone"].map((id) => page.locator(`#${id}`).innerText()));

test("handoff probe: after 「放」 the same word is in the cookie, in local storage and after the #, and the four lines say so", async ({ page, context }) => {
  // Everything the browser asks for, the page itself included.
  const asked: string[] = [];
  context.on("request", (request) => asked.push(request.url().split("#")[0]));

  const response = await page.goto("/handoff-probe.html");
  expect(response?.status()).toBe(200);
  expect(response?.headers()["content-type"]).toMatch(/^text\/html/);
  // Where the page is: the address asked for, or the one without ".html" that the core's server sends a browser on to.
  const at = page.url();
  expect(new URL(at).pathname).toMatch(/^\/handoff-probe(\.html)?$/);

  // Nothing put yet: every line says so. Chromium has no `navigator.standalone`.
  expect(await fourLines(page)).toEqual([NONE, NONE, NONE, NONE]);

  await page.getByRole("button", { name: "放", exact: true }).click();
  const [word] = await fourLines(page);
  expect(word).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  expect(await fourLines(page)).toEqual([word, word, word, NONE]);
  // The three places themselves, not the lines.
  const cookies = (await context.cookies(at)).filter((c) => c.name.includes("probe"));
  expect(cookies.map((c) => [c.name, c.value, c.domain, c.path, c.secure, c.sameSite, c.httpOnly])).toEqual([["__Host-ke_probe", word, new URL(at).hostname, "/", true, "Strict", false]]);
  const left = cookies[0].expires - Date.now() / 1000;
  expect(left).toBeGreaterThan(540);
  expect(left).toBeLessThanOrEqual(601);
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({ ke_probe: word });
  expect(page.url()).toBe(`${at}#${word}`);

  // Opened again, the lines are read from the places again.
  await page.reload();
  expect(await fourLines(page)).toEqual([word, word, word, NONE]);

  // Opened the way the icon on an iPhone's main screen opens it: the fourth line is what the browser says.
  const fromIcon = await context.newPage();
  await fromIcon.addInitScript(() => Object.defineProperty(Navigator.prototype, "standalone", { get: () => true, configurable: true }));
  await fromIcon.goto(`${at}#${word}`);
  expect(await fourLines(fromIcon)).toEqual([word, word, word, "true"]);
  await fromIcon.close();

  await page.getByRole("button", { name: "清", exact: true }).click();
  expect(await fourLines(page)).toEqual([NONE, NONE, NONE, NONE]);
  expect((await context.cookies(at)).filter((c) => c.name.includes("probe"))).toEqual([]);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  expect(page.url()).toBe(at);

  // The page asked for itself and for nothing else: no file of the app, no call to the core.
  const own = [at, new URL("/handoff-probe.html", at).href];
  expect(asked.length).toBeGreaterThanOrEqual(3);
  expect([...new Set(asked)].filter((url) => !own.includes(url))).toEqual([]);
});
