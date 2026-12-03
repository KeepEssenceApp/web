// web#92: on a wide screen, a manage-tier device opened Account from the rail and then loaded /notes; now and then
// the account line at the foot of the rail stayed "Account" and never showed the account's email.
//
// In the three failing runs that were kept, the settings (which carry the email) were asked for before the rail
// was painted and answered within 2 ms, more than 10 ms before the page's after-paint requests went out. The rail's
// account line begins to listen for the email only then (a component listens from an effect, which runs after the
// page is painted): the email was in the store, and the line never drew it. The unread dot on the daily digest entry
// is written at the same moment, and in those three runs it was gone from the rail as well.
// The settings are asked for that early when the page takes in who this device is, and draws for it, before it takes
// in the shared rules: the request is left pending from that first drawing, and the library runs a component's
// pending effects before it draws that component again. Taken in the other way round, the request and the line's
// listening start in one batch of effects, and the answer cannot come before the line listens.
//
// Here the page is handed those answers in a set order, so that the order is not left to chance. Every request still
// goes to the core and every answer is the core's own: only the moment the page gets it is set, and each wait is for
// something that happened in the page, never for a length of time. The assertions are the ones of QA #28, unchanged.
import { expect, test, type Page } from "@playwright/test";
import { EMAIL, FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "needs the fake's seed");
test.beforeEach(async ({ request }) => reset(request));

/**
 * `device-first`: who the device is, then the shared rules, then the settings and the latest daily digest once the
 *   rail's line is in the page. Those two are asked for after the device is known and their answers are kept back;
 *   the rules are handed over only when both are in hand, so the rail is drawn while the email and the unread mark
 *   are still on their way to their stores.
 * `rules-first`: the shared rules, then who the device is; the other two as they come, once the line is in the page.
 */
type Order = "device-first" | "rules-first";

/** From the next load on, the page gets these four answers in `order`. */
async function handOver(page: Page, order: Order) {
  await page.addInitScript((order: Order) => {
    const real = window.fetch.bind(window);
    const ME = "/v1/devices/me";
    const META = "/v1/meta";
    // The first answer to each of these is kept back until the rail is in the page.
    const KEPT = ["/v1/settings", "/v1/digests"];
    const gate = () => {
      let open = () => {};
      const opened = new Promise<void>((done) => (open = done));
      return { open, opened };
    };
    // Open one task after the page has read that answer: by then it has drawn for it.
    const taken: Record<string, ReturnType<typeof gate>> = { [ME]: gate(), [META]: gate() };
    // Open when that first answer is in hand (not yet given to the page).
    const inHand: Record<string, ReturnType<typeof gate>> = Object.fromEntries(KEPT.map((path) => [path, gate()]));
    // Open as soon as the rail's account line is in the page.
    const line = gate();
    const there = () => !!document.querySelector('[data-testid="rail-account"]');
    const watch = new MutationObserver(() => {
      if (!there()) return;
      watch.disconnect();
      line.open();
    });
    watch.observe(document, { childList: true, subtree: true });

    const seen = new Set<string>();
    window.fetch = async (input, init) => {
      const path = new URL(input instanceof Request ? input.url : String(input), location.href).pathname;
      const res = await real(input, init);
      const kept = KEPT.includes(path) && !seen.has(path);
      if (!res.ok || !(path === ME || path === META || kept)) return res;
      if (kept) seen.add(path);
      const value: unknown = await res.json();
      if (kept) {
        inHand[path].open();
        await line.opened;
      } else if (order === "device-first" && path === META) {
        await taken[ME].opened;
        await Promise.all(KEPT.map((path) => inHand[path].opened));
      } else if (order === "rules-first" && path === ME) {
        await taken[META].opened;
      }
      // The same answer, already read: the page's own reading of it takes no further turn of the network.
      const given = new Response(null, { status: res.status, statusText: res.statusText, headers: res.headers });
      given.json = () => {
        if (!kept) setTimeout(taken[path].open, 0);
        return Promise.resolve(value);
      };
      return given;
    };
  }, order);
}

test.describe("web#92: the rail's account line after Account, then Notes", () => {
  test.skip(({ isMobile }) => isMobile, "the rail is for wide screens");

  for (const order of ["device-first", "rules-first"] as Order[]) {
    test(`answers handed over ${order}: the line shows the account's email on Notes`, async ({ page }) => {
      await signIn(page);
      const link = page.getByTestId("rail-account");
      const dot = page.getByTestId("digest-unread");
      await expect(link).toHaveText(EMAIL);
      // The seed's latest daily digest is unread.
      await expect(dot).toBeVisible();
      await link.click();
      await expect(page).toHaveURL(/\/assistants\/account$/);
      await expect(page.getByTestId("account")).toBeVisible();

      await handOver(page, order);
      await page.goto("/notes");
      await expect(link).toHaveText(EMAIL);
      await expect(link).toHaveAttribute("title", EMAIL);
      await expect(link).not.toHaveAttribute("aria-current", "page");
      await expect(dot).toBeVisible();
    });
  }
});
