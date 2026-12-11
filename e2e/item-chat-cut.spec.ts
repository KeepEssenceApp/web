// project#8 c7567717741 (2): a question whose request is cut, or answered 502 by what stands in front of the core, is not
// "no answer". The core goes on with it: the answer is written when it comes, or the turn is marked as not answered. The
// page reads the conversation again and shows what it reads; while that cannot be read either, the question goes on
// waiting on the page. The fake core cuts the request (`cut`) and goes on with the question, as the core does.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");

type Cut = "502" | "dropped";
const CUTS: { cut: Cut; said: string }[] = [
  { cut: "502", said: "answered 502" },
  { cut: "dropped", said: "cut with no answer" },
];
const Q1 = "这个结论根据原文哪一段？";
const Q2 = "它适用于我之前说的小团队场景吗？";
// The core's own sentence for a question that got no answer, and the page's sentences for a request that failed.
const NO_REPLY = { zh: "这次没答上来。", en: "No answer came this time." };
const FAILED = "出错了，请稍后再试。";
const OFFLINE = "连不上，请稍后再试。";

const hook = (request: APIRequestContext, data: Record<string, unknown>) => request.post("/__test/thread", { data });
async function ask(page: Page, question: string) {
  await page.getByTestId("ask-box").fill(question);
  await page.getByTestId("ask-send").click();
}
const answers = (page: Page) => page.getByTestId("ask-answer");
const questions = (page: Page) => page.getByTestId("ask-question");
/** The answers this page got from the conversation's address from here on, as "METHOD status" ("METHOD none": no answer came). */
function threadAnswers(page: Page): string[] {
  const seen: string[] = [];
  const mine = (url: string) => /\/v1\/items\/it_worth\/thread(\/|$)/.test(new URL(url).pathname);
  page.on("response", (r) => {
    if (mine(r.url())) seen.push(`${r.request().method()} ${r.status()}`);
  });
  page.on("requestfailed", (r) => {
    if (mine(r.url())) seen.push(`${r.method()} none`);
  });
  return seen;
}
/** Nothing on the page says a request failed, and the question is not handed back. */
async function nothingSaid(page: Page) {
  await expect(page.getByTestId("ask-fail")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(FAILED);
  await expect(page.locator("body")).not.toContainText(OFFLINE);
  await expect(page.getByTestId("ask-box")).toHaveValue("");
}

test.beforeEach(async ({ request }) => reset(request));

for (const { cut, said } of CUTS) {
  test(`a question ${said} while the core is still answering: the conversation is read again, the question waits on, and the answer is shown when it is there`, async ({ page, request }) => {
    await signIn(page, "/item/it_worth/chat");
    const seen = threadAnswers(page);
    await hook(request, { answer_ms: 2500, cut, cut_ms: 300 });
    await ask(page, Q1);
    // The request is over, and it was that: a 502, or no answer at all.
    await expect.poll(() => seen).toContain(cut === "502" ? "POST 502" : "POST none");
    // The answer is not there yet: the question waits, and nothing is said of the request.
    await expect(page.getByTestId("ask-waiting")).toBeVisible();
    await expect(answers(page)).toHaveCount(0);
    await nothingSaid(page);
    await expect(page.getByTestId("ask-failed")).toHaveCount(0);
    // The core writes the answer after the request is gone: the page finds it.
    await expect(answers(page)).toHaveCount(1, { timeout: 10_000 });
    await expect(answers(page)).toContainText(Q1.slice(0, 10));
    await expect(page.getByTestId("ask-waiting")).toHaveCount(0);
    await expect(questions(page)).toHaveText([new RegExp(Q1)]);
    await nothingSaid(page);
    // Asked once, and the next question goes on from it.
    expect((await state(request)).thread_requests).toHaveLength(1);
    await ask(page, Q2);
    await expect(answers(page)).toHaveCount(2);
    expect((await state(request)).thread_requests.map((r: { kind: string }) => r.kind)).toEqual(["send", "send"]);
  });

  test(`a question ${said} and the conversation read again has the answer: the page shows the answer, and says nothing of the request`, async ({ page, request }) => {
    await signIn(page, "/item/it_worth/chat");
    const seen = threadAnswers(page);
    // The answer is written at once; the request ends after it, without it.
    await hook(request, { cut, cut_ms: 400 });
    await ask(page, Q1);
    await expect(answers(page)).toHaveCount(1);
    await expect(answers(page)).toContainText(Q1.slice(0, 10));
    await expect.poll(() => seen).toContain(cut === "502" ? "POST 502" : "POST none");
    // The read after the cut is there, and it is what the page shows.
    await expect.poll(() => seen.slice(seen.findIndex((x) => x.startsWith("POST")) + 1)).toContain("GET 200");
    await expect(page.getByTestId("ask-waiting")).toHaveCount(0);
    await expect(page.getByTestId("ask-failed")).toHaveCount(0);
    await expect(questions(page)).toHaveText([new RegExp(Q1)]);
    await nothingSaid(page);
    expect((await state(request)).thread_requests).toHaveLength(1);
  });

  for (const lang of ["zh", "en"] as const) {
    test(`${lang}: a question ${said} and the conversation read again says "no answer": the core's sentence and "ask again", and nothing of the request; asked again, it is answered`, async ({ page, request }) => {
      await page.addInitScript((l) => localStorage.setItem("ke.lang", l), lang);
      await signIn(page, "/item/it_worth/chat");
      const seen = threadAnswers(page);
      await hook(request, { no_answer: true, answer_ms: 1200, cut, cut_ms: 300 });
      await ask(page, Q1);
      await expect.poll(() => seen).toContain(cut === "502" ? "POST 502" : "POST none");
      // Not yet marked: it waits. Then the core marks it, and the page shows the core's sentence, whole and alone.
      const failed = page.getByTestId("ask-failed");
      await expect(failed.getByTestId("ask-failure")).toHaveText(NO_REPLY[lang], { timeout: 10_000 });
      await expect(failed.getByTestId("ask-retry")).toHaveText(lang === "zh" ? "再问一次" : "Ask again");
      await expect(answers(page)).toHaveCount(0);
      await expect(page.getByTestId("ask-waiting")).toHaveCount(0);
      await expect(page.getByTestId("ask-fail")).toHaveCount(0);
      await expect(page.getByTestId("ask-box")).toHaveValue("");
      // "Ask again" asks the same question again, and it is answered.
      await hook(request, { answer_ms: 0 });
      await page.getByTestId("ask-retry").click();
      await expect(answers(page)).toHaveCount(1);
      await expect(page.getByTestId("ask-failed")).toHaveCount(0);
      const s = await state(request);
      expect(s.thread_requests.map((r: { kind: string }) => r.kind)).toEqual(["send", "retry"]);
      expect(s.thread_requests[1].turn_id).toBe(s.thread_requests[0].turn_id);
    });
  }
}

test("a question answered 502 and the conversation cannot be read for some seconds either (the core is changing over): the question waits on, nothing is said, and the answer is shown once a read gets through", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  // The conversation is read before its reads are made to fail.
  await expect(page.getByTestId("ask-box")).toBeVisible();
  const seen = threadAnswers(page);
  // The answer is written at once; the request and the reads after it get the gateway's page.
  await hook(request, { cut: "502", cut_ms: 200, reads_fail: 4 });
  await ask(page, Q1);
  await expect.poll(() => seen).toContain("POST 502");
  await expect.poll(() => seen.filter((x) => x === "GET 502").length).toBeGreaterThanOrEqual(2);
  // Reads have failed after the question did: it still waits, and nothing is said.
  await expect(page.getByTestId("ask-waiting")).toBeVisible();
  await nothingSaid(page);
  await expect(page.getByTestId("ask-send")).toBeDisabled();
  await expect(answers(page)).toHaveCount(1, { timeout: 10_000 });
  await expect(page.getByTestId("ask-waiting")).toHaveCount(0);
  await nothingSaid(page);
  expect(seen.filter((x) => x === "GET 502")).toHaveLength(4);
  expect((await state(request)).thread_requests).toHaveLength(1);
});

test("a question answered 502 and the conversation cannot be read for twenty seconds: only then the page says the request failed and the question is back in the box; sent again as it is, it is recorded once and its answer is shown", async ({ page, request }) => {
  test.setTimeout(70_000);
  await signIn(page, "/item/it_worth/chat");
  // The conversation is read before its reads are made to fail.
  await expect(page.getByTestId("ask-box")).toBeVisible();
  await hook(request, { cut: "502", cut_ms: 200, reads_fail: 100000 });
  await ask(page, Q1);
  const sent = Date.now();
  await expect(page.getByTestId("ask-waiting")).toBeVisible();
  // Well into the wait, nothing is said yet.
  await page.waitForTimeout(12_000);
  await expect(page.getByTestId("ask-waiting")).toBeVisible();
  await nothingSaid(page);
  // Then it is: one sentence, the question the user's again, and nothing waits on.
  await expect(page.getByTestId("ask-fail")).toHaveText(FAILED, { timeout: 20_000 });
  expect(Date.now() - sent).toBeGreaterThan(17_000);
  await expect(page.getByTestId("ask-box")).toHaveValue(Q1);
  await expect(page.getByTestId("ask-waiting")).toHaveCount(0);
  await expect(questions(page)).toHaveCount(0);
  await expect(page.getByTestId("ask-send")).toBeEnabled();
  // The core is back. The same question goes under the same id: the core has it already, and its answer is shown.
  await hook(request, { reads_fail: 0 });
  await page.getByTestId("ask-send").click();
  await expect(answers(page)).toHaveCount(1);
  await expect(questions(page)).toHaveText([new RegExp(Q1)]);
  await expect(page.getByTestId("ask-fail")).toHaveCount(0);
  await expect(page.getByTestId("ask-box")).toHaveValue("");
  expect((await state(request)).thread_requests).toHaveLength(1);
});

for (const { cut, said } of CUTS) {
  test(`"ask again" ${said}: the conversation is read again, the question waits on, and the answer is shown when it is there`, async ({ page, request }) => {
    await signIn(page, "/item/it_worth/chat");
    await hook(request, { no_answer: true });
    await ask(page, Q1);
    await expect(page.getByTestId("ask-retry")).toBeVisible();
    const seen = threadAnswers(page);
    await hook(request, { answer_ms: 2000, cut, cut_ms: 300 });
    await page.getByTestId("ask-retry").click();
    await expect.poll(() => seen).toContain(cut === "502" ? "POST 502" : "POST none");
    await expect(page.getByTestId("ask-waiting")).toBeVisible();
    await expect(page.getByTestId("ask-fail")).toHaveCount(0);
    await expect(answers(page)).toHaveCount(1, { timeout: 10_000 });
    await expect(page.getByTestId("ask-failed")).toHaveCount(0);
    await expect(page.getByTestId("ask-fail")).toHaveCount(0);
    await expect(questions(page)).toHaveCount(1);
    expect((await state(request)).thread_requests.map((r: { kind: string }) => r.kind)).toEqual(["send", "retry"]);
  });
}

test("a question answered 502 that the core never had: the conversation read again does not have it, the page says the request failed, and the question is back in the box at once", async ({ page, request }) => {
  await signIn(page, "/item/it_worth/chat");
  // What stands in front of the core answers for it: the question does not get there.
  await page.route("**/v1/items/it_worth/thread", (route) =>
    route.request().method() === "POST" ? route.fulfill({ status: 502, contentType: "text/html", body: "<html><body><h1>502 Bad Gateway</h1></body></html>" }) : route.continue(),
  );
  await ask(page, Q1);
  await expect(page.getByTestId("ask-fail")).toHaveText(FAILED);
  await expect(page.getByTestId("ask-box")).toHaveValue(Q1);
  await expect(questions(page)).toHaveCount(0);
  await expect(page.getByTestId("ask-waiting")).toHaveCount(0);
  expect((await state(request)).thread_requests).toEqual([]);
  await page.unroute("**/v1/items/it_worth/thread");
  await page.getByTestId("ask-send").click();
  await expect(answers(page)).toHaveCount(1);
  expect((await state(request)).thread_requests).toHaveLength(1);
});
