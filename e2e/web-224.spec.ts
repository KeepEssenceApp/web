// web#224: one line at the top of Today says what became of the account's last save, for whoever has notifications
// off. It reads `Device.last_save` (spec#43) of the device whose `at` is the latest, not counting this browser's own.
// The Chinese is web#224's, the English and `unsupported` are from its comment c7500808218 (KE v2 用户体验).
// web#234: `attached` (spec#44: a picture was added to the item saved last) is held to the rule of `saved`; its words
// are from web#234 c7509664129 (KE v2 用户体验).
// Synthetic data only: the fake core's `/__test/last-save` writes what a device's last save became; a save "from this
// browser" is a POST made with the page's own credential, which the fake records as the core does.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's last-save hook");

const MIN = 60000, HOUR = 3600000;

const WORDS = {
  zh: {
    kind: { link: "链接", text: "文字", image: "图片", file: "文件" },
    saved: (k: string) => `上次存入的${k}已存好。`,
    duplicate: (k: string) => `上次那个${k}之前已经存过，没有重复存。`,
    attached: "上次存的那一条，截屏也补进去了。",
    refused: (k: string, why: string) => `上次的${k}没存成：${why}`,
    why: {
      no_room: "空间满了，放不下。删掉一些带图片或文件的条目，再回到原来的地方存一次。",
      too_large: "这张图太大了。可以改成存链接，或者截小一点再存。",
      bad_address: "这个链接的地址认不出来。回到原来的地方核对一下，再存一次。",
      file_gone: "图片没传完。如果还需要，回到原来的画面再存一次。",
      file_pending: "图片没传完。如果还需要，回到原来的画面再存一次。",
      wrong_type: "图片没传完。如果还需要，回到原来的画面再存一次。",
      invalid: "如果还需要，回到原来的地方再存一次。",
      unsupported: "这种文件现在还收不了，再存一次也一样。如果它有链接，可以改存链接；或者截个屏再存。",
    },
    unknown: "上次有一次存入，结果没拿到。看看下面有没有那一条，没有就再存一次。",
    space: "去清理空间",
    ok: "知道了",
    again: /再试一次|重试/,
  },
  en: {
    kind: { link: "link", text: "text", image: "image", file: "file" },
    saved: (k: string) => `The ${k} you last sent is saved.`,
    duplicate: (k: string) => `The ${k} you last sent was already here, so it wasn't saved twice.`,
    attached: "A screenshot was added to the item you last saved.",
    refused: (k: string, why: string) => `The ${k} you last sent wasn't saved: ${why}`,
    why: {
      no_room: "You're out of space. Delete some items with images or files, then go back and save it again.",
      too_large: "That image is too large. Save the link instead, or crop it smaller and save again.",
      bad_address: "That link's address doesn't look right. Go back, check it, and save it again.",
      file_gone: "The image didn't finish uploading. If you still need it, go back to that screen and save it again.",
      file_pending: "The image didn't finish uploading. If you still need it, go back to that screen and save it again.",
      wrong_type: "The image didn't finish uploading. If you still need it, go back to that screen and save it again.",
      invalid: "If you still need it, go back and save it again.",
      unsupported: "We can't take this kind of file yet, and trying again won't change that. If it has a link, save the link instead, or save a screenshot of it.",
    },
    unknown: "Something was sent last time, but we didn't get the result. Check below for it. If it's not there, save it again.",
    space: "Free up space",
    ok: "Got it",
    again: /try again|retry/i,
  },
} as const;
type Lang = keyof typeof WORDS;
type Kind = "link" | "text" | "image" | "file";
/** The kind a refusal for each reason would come with. */
const REASONS: [keyof (typeof WORDS)["zh"]["why"], Kind][] = [
  ["no_room", "image"], ["too_large", "image"], ["bad_address", "link"], ["file_gone", "image"], ["file_pending", "image"], ["wrong_type", "file"], ["invalid", "text"], ["unsupported", "file"],
];

const line = (page: Page) => page.getByTestId("last-save");
const ok = (page: Page) => page.getByTestId("last-save-ok");

/** What a device's last save became, `agoMs` before now. Without `device_id` it is the seed's other client, not this browser. */
async function lastSave(request: APIRequestContext, last_save: Record<string, unknown> | null, agoMs = 0, device_id?: string) {
  expect((await request.post("/__test/last-save", { data: { last_save, ago_ms: agoMs, ...(device_id ? { device_id } : {}) } })).ok()).toBe(true);
}
/** Today opened anew, and the account's devices have answered: what is on the page is what the page made of them. */
async function open(page: Page) {
  const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/devices" && r.request().method() === "GET");
  await page.goto("/");
  await answered;
  await expect(page.locator(".page.today")).toBeVisible();
}
async function start(page: Page, request: APIRequestContext, lang: Lang) {
  await reset(request, lang === "en" ? { account_lang: "en" } : {});
  // The Today that signing in lands on asks for the devices itself. Until that has answered, a `lastSave()` could
  // land first: that page would show the line once and note it, and `open()` would then rightly find nothing.
  const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/devices" && r.request().method() === "GET" && r.status() === 200);
  await signIn(page);
  await answered;
}
/** The page goes behind another app and comes back, as the browser tells it. */
async function comeBack(page: Page) {
  for (const hidden of [true, false]) {
    await page.evaluate((h) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  }
}

for (const lang of ["zh", "en"] as const) {
  const w = WORDS[lang];
  test.describe(`web#224 (${lang})`, () => {
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });

    for (const result of ["saved", "duplicate"] as const) {
      test(`${result}, 9 minutes ago: the line is shown once, faint and with nothing to press; opened again it is not there`, async ({ page, request }) => {
        await start(page, request, lang);
        await lastSave(request, { result, kind: "link", item_id: "it_x" }, 9 * MIN);
        await open(page);
        await expect(line(page)).toHaveText(w[result](w.kind.link));
        await expect(line(page)).toHaveAttribute("data-says", result);
        await expect(line(page).locator("button, a")).toHaveCount(0);
        // The first thing under the status line.
        expect(await page.evaluate(() => document.querySelector(".page.today .page-head")?.nextElementSibling?.getAttribute("data-testid"))).toBe("last-save");
        await open(page);
        await expect(line(page)).toHaveCount(0);
      });

      test(`${result}, 11 minutes ago: no line`, async ({ page, request }) => {
        await start(page, request, lang);
        await lastSave(request, { result, kind: "image", item_id: "it_x" }, 11 * MIN);
        await open(page);
        await expect(line(page)).toHaveCount(0);
      });
    }

    // web#234
    test("attached, 9 minutes ago: its one sentence whatever the kind, drawn as `saved` is, with nothing to press; opened again it is not there", async ({ page, request }) => {
      await start(page, request, lang);
      await lastSave(request, { result: "saved", kind: "link", item_id: "it_x" }, 9 * MIN);
      await open(page);
      await expect(line(page)).toHaveAttribute("data-says", "saved");
      const look = () => line(page).evaluate((el) => {
        const s = getComputedStyle(el), r = el.getBoundingClientRect();
        return { tag: el.tagName, cls: el.className, role: el.getAttribute("role"), color: s.color, size: s.fontSize, weight: s.fontWeight, background: s.backgroundColor, border: s.borderTopWidth, left: r.left, top: r.top, margin: s.marginBottom };
      });
      const saved = await look();
      for (const [kind, device_id] of [["link", undefined], ["text", "dev_b"], ["image", "dev_c"]] as const) {
        await start(page, request, lang);
        await lastSave(request, { result: "attached", kind, item_id: "it_x" }, 9 * MIN, device_id);
        await open(page);
        await expect(line(page), kind).toHaveText(w.attached);
        await expect(line(page)).toHaveAttribute("data-says", "attached");
        await expect(line(page).locator("button, a")).toHaveCount(0);
        await expect(ok(page)).toHaveCount(0);
        await expect(line(page)).not.toContainText(/\d/);
        expect(await look(), kind).toEqual(saved);
        expect(await page.evaluate(() => document.querySelector(".page.today .page-head")?.nextElementSibling?.getAttribute("data-testid"))).toBe("last-save");
      }
      await open(page);
      await expect(line(page)).toHaveCount(0);
    });

    test("attached, 11 minutes ago: no line", async ({ page, request }) => {
      await start(page, request, lang);
      await lastSave(request, { result: "attached", kind: "link", item_id: "it_x" }, 11 * MIN);
      await open(page);
      await expect(line(page)).toHaveCount(0);
    });

    test("saved is on the page, the picture is added: when the page comes back to the front the line says attached; a later save takes its place", async ({ page, request }) => {
      await start(page, request, lang);
      await lastSave(request, { result: "saved", kind: "link", item_id: "it_x" }, 2 * MIN);
      await open(page);
      await expect(line(page)).toHaveText(w.saved(w.kind.link));
      await lastSave(request, { result: "attached", kind: "link", item_id: "it_x" }, MIN);
      await comeBack(page);
      await expect(line(page)).toHaveText(w.attached);
      await expect(page.getByTestId("last-save")).toHaveCount(1);
      await lastSave(request, { result: "saved", kind: "text", item_id: "it_y" }, 0);
      await comeBack(page);
      await expect(line(page)).toHaveText(w.saved(w.kind.text));
    });

    for (const [reason, kind] of REASONS) {
      test(`refused for ${reason}, 23 hours ago: its sentence, “${w.ok}”, and ${reason === "no_room" ? `“${w.space}” which leads to Account` : "nothing else to press"}`, async ({ page, request }) => {
        await start(page, request, lang);
        await lastSave(request, { result: "refused", kind, reason }, 23 * HOUR);
        await open(page);
        await expect(line(page).locator("p").first()).toHaveText(w.refused(w.kind[kind], w.why[reason]));
        await expect(ok(page)).toHaveText(w.ok);
        // Nothing offers to send it again.
        await expect(line(page)).not.toContainText(w.again);
        if (reason === "no_room") {
          await expect(line(page).locator("button, a")).toHaveCount(2);
          await expect(page.getByTestId("last-save-space")).toHaveText(w.space);
          // It only leads to Account: nothing is sent again.
          const items = async () => (await (await request.get("/__test/state")).json()).counts.items as number;
          const before = await items();
          await page.getByTestId("last-save-space").click();
          await expect(page).toHaveURL(/\/assistants\/account$/);
          expect(await items()).toBe(before);
        } else {
          await expect(line(page).locator("button, a")).toHaveCount(1);
        }
        if (reason === "unsupported") {
          await expect(line(page)).not.toContainText(w.why.file_gone);
          await expect(line(page)).not.toContainText(w.why.invalid);
        }
        // It is not put away by being seen.
        if (reason !== "no_room") {
          await open(page);
          await expect(line(page)).toHaveAttribute("data-why", reason === "file_gone" || reason === "file_pending" || reason === "wrong_type" ? "upload" : reason);
        }
      });
    }

    test("refused, 25 hours ago: no line", async ({ page, request }) => {
      await start(page, request, lang);
      await lastSave(request, { result: "refused", kind: "image", reason: "too_large" }, 25 * HOUR);
      await open(page);
      await expect(line(page)).toHaveCount(0);
    });

    test(`“${w.ok}” puts the line away for that \`at\`, also after the page is opened again; a new \`at\` is shown`, async ({ page, request }) => {
      await start(page, request, lang);
      await lastSave(request, { result: "refused", kind: "link", reason: "bad_address" }, 2 * HOUR);
      await open(page);
      await expect(line(page)).toBeVisible();
      await ok(page).click();
      await expect(line(page)).toHaveCount(0);
      await open(page);
      await expect(line(page)).toHaveCount(0);
      // The same refusal once more, later: a new `at`.
      await lastSave(request, { result: "refused", kind: "link", reason: "bad_address" }, HOUR);
      await open(page);
      await expect(line(page).locator("p").first()).toHaveText(w.refused(w.kind.link, w.why.bad_address));
    });

    for (const [what, value] of [
      ["result", { result: "held", kind: "link" }],
      ["reason", { result: "refused", kind: "link", reason: "moon_phase" }],
      ["kind", { result: "saved", kind: "video", item_id: "it_x" }],
    ] as const) {
      test(`a ${what} the page does not know: the sentence that claims nothing, with “${w.ok}”`, async ({ page, request }) => {
        await start(page, request, lang);
        await lastSave(request, value, 5 * MIN);
        await open(page);
        await expect(line(page).locator("p").first()).toHaveText(w.unknown);
        await expect(line(page).locator("button, a")).toHaveCount(1);
        await ok(page).click();
        await expect(line(page)).toHaveCount(0);
      });
    }

    test("no `last_save` on any device: no line, and Today is as it was", async ({ page, request }) => {
      await start(page, request, lang);
      await open(page);
      await expect(line(page)).toHaveCount(0);
      await expect(page.locator(".load-error, [role=alert]")).toHaveCount(0);
    });

    test("a core that sends no `last_save` at all, and one whose list of devices fails: no line and no error", async ({ page, request }) => {
      await start(page, request, lang);
      await lastSave(request, { result: "refused", kind: "image", reason: "no_room" }, HOUR);
      await page.route("**/v1/devices", async (route) => {
        const res = await route.fetch();
        const body = (await res.json()) as { devices: Record<string, unknown>[] };
        await route.fulfill({ response: res, json: { devices: body.devices.map(({ last_save: _gone, ...d }) => d) } });
      });
      await open(page);
      await expect(line(page)).toHaveCount(0);
      await page.unroute("**/v1/devices");
      await page.route("**/v1/devices", (route) => route.fulfill({ status: 500, json: { error: { code: "server_error", message: "x" } } }));
      await open(page);
      await expect(line(page)).toHaveCount(0);
      await expect(page.locator(".page.today li.today-row[data-item]").first()).toBeVisible();
      await page.unroute("**/v1/devices");
      // The same account, read whole: the line is there.
      await open(page);
      await expect(line(page)).toHaveAttribute("data-why", "no_room");
    });

    test("this browser's own save is not spoken of, though it is the latest: the line is about the other device", async ({ page, request }) => {
      await start(page, request, lang);
      await lastSave(request, { result: "refused", kind: "image", reason: "too_large" }, HOUR);
      // Saved from this browser just now: the latest `at` of the account is this device's.
      const headers = { Authorization: `Bearer ${await credentialOf(page)}`, "Idempotency-Key": `web-224-${Date.now()}-${Math.random()}` };
      expect((await request.post("/v1/items", { headers, data: { kind: "link", url: "https://example.org/web-224/own", title: "web-224" } })).status()).toBe(201);
      const devices = (await (await request.get("/v1/devices", { headers })).json()).devices as { this_device: boolean; last_save: { result: string; at: string } | null }[];
      const own = devices.find((d) => d.this_device)!, other = devices.find((d) => !d.this_device && d.last_save)!;
      expect(own.last_save?.result).toBe("saved");
      expect(Date.parse(own.last_save!.at)).toBeGreaterThan(Date.parse(other.last_save!.at));
      await open(page);
      await expect(line(page).locator("p").first()).toHaveText(w.refused(w.kind.image, w.why.too_large));
    });

    test("only this browser has ever saved: no line", async ({ page, request }) => {
      await start(page, request, lang);
      const headers = { Authorization: `Bearer ${await credentialOf(page)}`, "Idempotency-Key": `web-224-${Date.now()}-${Math.random()}` };
      expect((await request.post("/v1/items", { headers, data: { kind: "link", url: "https://example.org/web-224/only-own", title: "web-224" } })).status()).toBe(201);
      await open(page);
      await expect(line(page)).toHaveCount(0);
    });

    test("of two other devices the one with the latest `at` is read, and a newer result takes the line's place when the page comes back to the front", async ({ page, request }) => {
      await start(page, request, lang);
      await lastSave(request, { result: "saved", kind: "link", item_id: "it_x" }, MIN);
      await lastSave(request, { result: "refused", kind: "file", reason: "wrong_type" }, 3 * HOUR, "dev_224_phone");
      await open(page);
      await expect(line(page)).toHaveText(w.saved(w.kind.link));
      // The phone sends another one while this page is behind it.
      await lastSave(request, { result: "refused", kind: "image", reason: "no_room" }, 0, "dev_224_phone");
      await comeBack(page);
      await expect(line(page).locator("p").first()).toHaveText(w.refused(w.kind.image, w.why.no_room));
      // The older device's is the older one again: put away, it does not come back in the newer one's place.
      await ok(page).click();
      await expect(line(page)).toHaveCount(0);
    });

    test("390 wide: the sentence about a full storage is whole, nothing is cut and the page does not scroll sideways", async ({ page, request }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await start(page, request, lang);
      await lastSave(request, { result: "refused", kind: "image", reason: "no_room" }, HOUR);
      await open(page);
      await expect(line(page)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(await line(page).evaluate((el) => [el, ...el.querySelectorAll("*")].every((n) => n.scrollWidth <= n.clientWidth + 1))).toBe(true);
      for (const id of ["last-save-space", "last-save-ok"]) {
        const box = (await page.getByTestId(id).boundingBox())!;
        expect(box.height, id).toBeGreaterThanOrEqual(44);
        expect(box.x >= 0 && box.x + box.width <= 390, id).toBe(true);
      }
    });
  });
}
