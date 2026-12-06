// What the cases about Today's empty list share (QA #44, web#66). Not a spec: it holds no test.
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { credentialOf } from "./helpers";

/**
 * Deletes what is in Today's list, as the user would from the item pages. The list is then empty and there is no digest
 * today, but the day's saved count is what it was: it records the saves and is not lowered (the fake keeps it, as the core does).
 */
export async function emptyTodayList(page: Page, request: APIRequestContext) {
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  const list = await (await request.get("/v1/items?state=today&limit=100", { headers })).json();
  for (const item of list.items) expect((await request.delete(`/v1/items/${item.id}`, { headers })).ok()).toBe(true);
}

/**
 * A day on which nothing was saved, in an account that saved on earlier days. The fake has no such day: its seed counts
 * seven saves for today, deleting does not lower that, and only an account that never saved anything has none. So the
 * fake's own status answer is passed on with `saved_today` set to 0, and nothing else in it is changed.
 *
 * `calendar: true` does the same to the calendar, for a page that is looked at as a whole: today's mark `saved` becomes
 * `empty` and the month's count loses today's saves. Leave it out where the case holds the calendar answer itself (a
 * route registered later answers first, and one that continues to the network does not pass through this one).
 */
export async function noSavesToday(page: Page, request: APIRequestContext, options: { calendar?: boolean } = {}) {
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  const counted: number = (await (await request.get("/v1/status", { headers })).json()).saved_today;
  await page.route("**/v1/status", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), saved_today: 0 } });
  });
  if (!options.calendar) return;
  await page.route("**/v1/calendar*", async (route) => {
    const response = await route.fetch();
    const cal = await response.json();
    const today = cal.days.find((d: { day: string }) => d.day === cal.today);
    if (today) {
      if (today.mark === "saved") today.mark = "empty";
      cal.counts.saved = Math.max(0, cal.counts.saved - counted);
    }
    await route.fulfill({ response, json: cal });
  });
}
