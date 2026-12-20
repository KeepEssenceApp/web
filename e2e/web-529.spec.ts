// web#529: two things about a program on the person's own machine, on the two pages that say where content goes.
//
// 1. The allow page's sentence. In Chinese at 412 wide its second line held one character and the full stop (「里。」).
//    The words stay as they are; the sentence's last clause is kept whole, so a line too short for the sentence
//    breaks after the first clause's mark and the last line is the whole last clause. Measured where the browser
//    broke the lines, at 412, 390, 360 and 320, and at a desktop's width.
// 2. The list of assistants. What a row opens to has the label "Where content is sent", and beside it stood the whole
//    sentence "Content is sent to your computer": said twice. The value is the place alone: "Your computer" for a
//    program on this machine, the address as it is for every other host. The row's own line under the name keeps its
//    whole sentence, and an assistant that has no address keeps the sentence it had.
//
// The requests are made at the stand-in's authorization endpoint, which takes the host from the redirect address the
// way the core does; allowing one makes the assistant the list then shows.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "needs the stand-in's authorization endpoint and its list of assistants");
test.beforeEach(async ({ request }) => reset(request));

// `place` and `lines` are as the user-experience review wrote them (web#529): the value beside the label, and the two
// lines the allow page's sentence breaks into. The others are the sentences that stay as they were. All of them are
// put here by a program (the review's comments, the dictionaries), not typed.
const WORDS = {
  zh: {
    allow: "这个助手运行在这台电脑上，内容会被送到这里。",
    lines: ["这个助手运行在这台电脑上，", "内容会被送到这里。"],
    allowHost: (host: string) => `内容会被送到这个助手运行的地方：${host}`,
    label: "内容送到哪里",
    place: "你的电脑上",
    row: "内容送到你的电脑上",
    rowHost: (host: string) => `内容送到 ${host}`,
    builtIn: "它在这个服务上运行。",
    unknown: "它没有说自己在哪里运行。",
    step: "深挖",
    allowButton: "允许",
  },
  en: {
    allow: "This assistant runs on this computer. Your content will be sent here.",
    lines: ["This assistant runs on this computer.", "Your content will be sent here."],
    allowHost: (host: string) => `Your content will be sent to where this assistant runs: ${host}`,
    label: "Where content is sent",
    place: "Your computer",
    row: "Content is sent to your computer",
    rowHost: (host: string) => `Content is sent to ${host}`,
    builtIn: "It runs on this service.",
    unknown: "It did not say where it runs.",
    step: "Deep dive",
    allowButton: "Allow",
  },
} as const;
type Lang = keyof typeof WORDS;

/** The assistant's side asks: the browser is sent to the authorization endpoint and from there to the allow page. */
async function ask(page: Page, name: string, redirect: string) {
  await page.goto(`/oauth/authorize?response_type=code&client_id=${encodeURIComponent(name)}&redirect_uri=${encodeURIComponent(redirect)}&code_challenge=abc&code_challenge_method=S256&state=xyz&scope=deep_dive`);
  await expect(page).toHaveURL(/\/authorize\?request=/);
  await expect(page.locator(".who")).toContainText(name);
}

/** Allows what is asked, then finds the assistant's row in Settings. */
async function allowAndFind(page: Page, name: string, lang: Lang) {
  await page.getByRole("button", { name: WORDS[lang].allowButton, exact: true }).click();
  await expect(page).toHaveURL(/\/__test\/oauth-done\?allowed=1/);
  await page.goto("/assistants");
  const row = page.locator("[data-assistant]", { hasText: name });
  await expect(row).toHaveCount(1);
  return row;
}

/** The row's own line under the name, and the label and the value of "where content is sent" in what it opens to. */
const ownLine = (row: ReturnType<Page["locator"]>) => row.locator("summary .quiet.small").last();
const sentLabel = (row: ReturnType<Page["locator"]>) => row.locator('[data-about="sent"] dt');
const sentValue = (row: ReturnType<Page["locator"]>) => row.locator('[data-about="sent"] dd');

// What of an address may not be on the page when it is loopback: the host in any of its writings, and the port.
const ADDRESS = /localhost|127\.0\.0\.1|::1|50250|\d{4,5}/i;

/**
 * The lines the allow page's sentence was broken into, as the browser drew them: each character's place, gathered by
 * the line it stands on. A space a line ended on stays at that line's end.
 */
const broken = (page: Page) =>
  page.getByTestId("sent-to").evaluate((p) => {
    const lines: { top: number; text: string }[] = [];
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? "";
      for (let i = 0; i < text.length; i++) {
        const range = document.createRange();
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const box = range.getClientRects()[0];
        // A space the line ended on has no place of its own; it belongs to the line before it.
        const last = lines[lines.length - 1];
        if (!box || (last && Math.abs(last.top - box.top) < box.height / 2)) {
          if (last) last.text += text[i];
          continue;
        }
        lines.push({ top: box.top, text: text[i] });
      }
    }
    return lines.map((l) => l.text);
  });

/** The paragraph's characters, every one, as the page has them. */
const characters = (page: Page) => page.getByTestId("sent-to").evaluate((p) => p.textContent);

for (const lang of ["zh", "en"] as const) {
  const W = WORDS[lang];
  // The language is the browser's; everything else of the page (the phone's size and touch) stays the project's.
  test.describe(lang === "zh" ? "in Chinese" : "in English", () => {
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });

    test(`${lang}: the allow page's sentence about a program on this computer breaks after its first clause and ends in its whole last clause, at 412, 390, 360, 320 and a desktop's width`, async ({ page }) => {
      await signIn(page);
      await ask(page, "Desk Agent L", "http://localhost:50250/callback");
      // How many lines, where that is held (web#529, the review's ruling). A Chinese character is as wide as the type
      // is high, so the Chinese lines are the same on every machine: two at the four phone widths, one at a
      // desktop's. English is as wide as the machine's own typeface makes it, and is held to two lines only where
      // there is room to spare; at 360, at 320 (where the first clause takes two lines itself) and at a desktop's
      // width (where the line does not hold the sentence) only what holds everywhere is asked.
      const count: Record<number, number | undefined> = lang === "zh" ? { 1280: 1, 412: 2, 390: 2, 360: 2, 320: 2 } : { 412: 2, 390: 2 };
      const seen: string[] = [];
      for (const width of [1280, 412, 390, 360, 320]) {
        await page.setViewportSize({ width, height: 860 });
        const lines = await broken(page);
        const at = `at ${width}: ${JSON.stringify(lines)}`;
        seen.push(`${width}: ${lines.length}`);
        // What holds everywhere: the sentence in one line; or the last line is the whole last clause, and the lines
        // before it are the first clause and nothing of the last.
        if (lines.length === 1) expect.soft(lines, at).toEqual([W.allow]);
        else {
          expect.soft(lines[lines.length - 1].trimEnd(), at).toBe(W.lines[1]);
          expect.soft(lines.slice(0, -1).join("").trimEnd(), at).toBe(W.lines[0]);
        }
        if (count[width]) expect.soft(lines.length, at).toBe(count[width]);
      }
      // For the run's log: how many lines this machine's typeface gave at each width.
      console.log(`web#529 ${lang}, lines of the sentence by width: ${seen.join(", ")}`);
      // Not a character is changed or added: the paragraph is the sentence, and the part kept whole is its last clause.
      expect(await characters(page)).toBe(W.allow);
      await expect(page.locator(".sent-to .last-clause")).toHaveCount(1);
      expect(await page.locator(".sent-to .last-clause").evaluate((part) => part.textContent)).toBe(W.lines[1]);
    });

    test(`${lang}: the sentence that ends in an address is not touched: nothing in it is kept whole, and its words are as they were`, async ({ page }) => {
      await signIn(page);
      for (const [name, redirect, host] of [
        ["Far Agent B", "https://agent.example.com:8443/cb", "agent.example.com:8443"],
        ["Sly Agent C", "https://localhost.evil.com:50250/cb", "localhost.evil.com:50250"],
      ] as const) {
        await ask(page, name, redirect);
        for (const width of [412, 320]) {
          await page.setViewportSize({ width, height: 844 });
          expect(await characters(page), `at ${width}`).toBe(W.allowHost(host));
          await expect(page.locator(".sent-to .last-clause")).toHaveCount(0);
          await expect(page.locator(".sent-to *")).toHaveCount(0);
        }
      }
    });

    test(`${lang}: for a program on this computer the row opens to the place alone, and the row's own line keeps its sentence`, async ({ page }) => {
      await signIn(page);
      for (const [name, redirect] of [
        ["Desk Agent L", "http://localhost:50250/callback"],
        ["Desk Agent P", "http://127.0.0.1/callback"],
        ["Desk Agent S", "http://[::1]:50250/callback"],
      ] as const) {
        await ask(page, name, redirect);
        const row = await allowAndFind(page, name, lang);
        await expect(ownLine(row)).toHaveText(`${W.step} — ${W.row}`);
        await row.locator("summary").click();
        await expect(sentLabel(row)).toHaveText(W.label);
        await expect(sentValue(row)).toHaveText(W.place);
        await expect(row).not.toContainText(ADDRESS);
      }
    });

    test(`${lang}: for every other host the row opens to the address alone, and the row's own line keeps its sentence`, async ({ page }) => {
      await signIn(page);
      for (const [name, redirect, host] of [
        ["Far Agent A", "https://agent.example.org/cb", "agent.example.org"],
        ["Far Agent B", "https://agent.example.com:8443/cb", "agent.example.com:8443"],
        // A name that only looks like loopback is an address like any other.
        ["Sly Agent C", "https://localhost.evil.com:50250/cb", "localhost.evil.com:50250"],
      ] as const) {
        await ask(page, name, redirect);
        const row = await allowAndFind(page, name, lang);
        await expect(ownLine(row)).toHaveText(`${W.step} — ${W.rowHost(host)}`);
        await row.locator("summary").click();
        await expect(sentLabel(row)).toHaveText(W.label);
        await expect(sentValue(row)).toHaveText(host);
      }
      // The assistants that were there before: the same.
      for (const [id, host] of [["as_adu", "agent.example.com"], ["as_ashen", "chat.example.com"]] as const) {
        const row = page.locator(`[data-assistant="${id}"]`);
        await expect(ownLine(row)).toContainText(` — ${W.rowHost(host)}`);
        await row.locator("summary").click();
        await expect(sentLabel(row)).toHaveText(W.label);
        await expect(sentValue(row)).toHaveText(host);
      }
    });

    test(`${lang}: an assistant with no address keeps the sentence it had, and its own line names no place`, async ({ page }) => {
      // The stand-in has no assistant that did not say where it runs: one of the list's is handed on without its address.
      await page.route("**/v1/assistants", async (route) => {
        const answer = await route.fetch();
        const body = await answer.json();
        for (const a of body.assistants) if (a.id === "as_ashen") a.runs_at = null;
        await route.fulfill({ response: answer, json: body });
      });
      await signIn(page, "/assistants");
      const builtIn = page.locator('[data-assistant="as_builtin"]');
      await builtIn.locator("summary").click();
      await expect(sentLabel(builtIn)).toHaveText(W.label);
      await expect(sentValue(builtIn)).toHaveText(W.builtIn);
      const silent = page.locator('[data-assistant="as_ashen"]');
      await expect(ownLine(silent)).toHaveText(W.step);
      await silent.locator("summary").click();
      await expect(sentLabel(silent)).toHaveText(W.label);
      await expect(sentValue(silent)).toHaveText(W.unknown);
    });
  });
}
