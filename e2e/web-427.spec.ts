// web#427, the first of two: the layout's colours change and nothing changes its size. Asked by KE v2 用户体验 for
// Cheney (2026-12-17).
//
// 1. The page is the paper one step darker, a card is white on it, and a card's line is a fainter one of its own
//    (`--ke-card-line`). `--ke-line` is as it was: the calendar writes a day that cannot be pressed in it.
// 2. The card open beside the list: its 2 px frame is `--ke-frame`, and the card has the faint fill over its ground.
// 3. A button that is not the main one has the faint fill (`--ke-fill`) and no line; "Delete", before it is
//    confirmed, the faint red and no line; the main button is the solid one as before.
// 4. A select is drawn by the app (`appearance: none`): 40 px high, 44 where a finger presses it, rounded 14, the
//    card's ground and line, 14 px before its words and 36 after, one arrow down at its right. Left as the system's,
//    Safari on a Mac draws its own pop-up button 23 px high and takes no height from a style sheet; Chromium takes
//    it, so the height alone says nothing here: the case looks at `appearance`.
// 5. Four pictures beside words, 16 px, 8 from the words, not read out, the words as they were.
// And a card of Today was 118 px high, as it had been; since the second step's second part it is 126.
// 6. Two things no case measured, found by Ke 复核's mutations of web#432 (web#468): the line of a card that is not
//    one of Today's, and the buttons that are words alone having no fill.
import { expect, test, type Page } from "@playwright/test";
//
// The second step, its first part (2026-12-19; the numbers are KE v2 用户体验's table on web#427, c7859085195): the
// sizes, weights and corners that do not change how high a card is.
// Its second part (用户体验's ruling, web#427 c7859993149): 16 above and below a card's words where 12 were, and 12
// from one card to the next where 8 were; the 8 above a card's last line stay. A card of Today is 126 px high and
// 138 from the next. The first screen of a phone is held where it was held: four whole cards at 390 x 844 in every
// state (e2e/web-282.spec.ts), three at 360 x 800 (e2e/web-245.spec.ts, gate 2).
// 7. A list card: its title 16 px medium, what it is about 14 px in the third grey at every width, rounded 20, the
//    gold line ending where the corners begin (20 from the top and the foot), the layer under a swiped card rounded
//    the same; its label medium, 20 high.
// 8. A page's title and an item's title beside a list: 24 px on a line of 32.
// 9. The reading: the names of its parts 13 px, 12 between the parts, a round dot before each point.
// 10. The row that opens the original: 52 high, medium.
// 11. What floats has two faint shadows, a near one and a far one.
import { cameIn, FAKE, reset, signIn, wide } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");
test.beforeEach(async ({ request }) => reset(request));

/** A token's colour as the browser gives a colour back (`rgb(…)`, or `rgba(…)` when it is see-through). */
const token = (page: Page, name: string) =>
  page.evaluate((n) => {
    const probe = document.createElement("i");
    probe.style.color = `var(${n})`;
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  }, name);

const look = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => {
    const c = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return { height: r.height, background: c.backgroundColor, image: c.backgroundImage, border: c.borderTopColor, borderWidth: c.borderTopWidth, radius: c.borderTopLeftRadius, colour: c.color, outline: c.outlineColor, outlineWidth: c.outlineWidth, appearance: c.appearance, paddingTop: c.paddingTop, paddingBottom: c.paddingBottom, paddingLeft: c.paddingLeft, paddingRight: c.paddingRight, fontSize: c.fontSize, fontWeight: c.fontWeight };
  });

// A size measured on the page is compared within 0.01 px, not for equality and not after rounding (web#470). What
// the browser gives back for a box is a float: a card on its way in (`.enters` moves it by `translate`) is
// 118.00001525878906 or 117.99998474121094 px high, 118 give or take 2^-16, and 118 once it has come; none of them is
// a change of size. The
// smallest step a box's size can really take is 1/64 px (0.015625, the unit Chromium lays out in), so 0.01 is under
// any real change and some 600 times what was seen: a card one layout unit higher is still red, and so is one 1 px
// higher. A wider allowance (0.5 px) would pass a card of 118.4.
const SUB = 0.01;
const near = (got: number, want: number, what: string) => {
  expect(got, `${what}: within ${SUB} px of ${want}`).toBeGreaterThanOrEqual(want - SUB);
  expect(got, `${what}: within ${SUB} px of ${want}`).toBeLessThanOrEqual(want + SUB);
};

test("the paper, a card and a card's line; the stronger line is as it was", async ({ page }) => {
  await signIn(page);
  expect(await token(page, "--ke-bg")).toBe("rgb(244, 241, 238)");
  expect(await token(page, "--ke-card")).toBe("rgb(255, 255, 255)");
  expect(await token(page, "--ke-card-line")).toBe("rgb(233, 229, 225)");
  expect(await token(page, "--ke-line")).toBe("rgb(215, 209, 207)");
  const card = await look(page, "a.tcard");
  expect(card.background).toBe("rgb(255, 255, 255)");
  expect(card.border).toBe("rgb(233, 229, 225)");
  near(card.height, 126, "a card of Today's height");
});

// A card that is not one of Today's takes its ground and its line from `.card` itself (web#468): a daily digest's
// card on a phone, the month's card beside the deep-dive queue on a wide screen. With the stronger line back on
// `.card` alone, every case above passed.
test("a card that is not one of Today's is white with the card's line too, 1 px", async ({ page }) => {
  let card;
  if (wide(page)) {
    await signIn(page, "/notes");
    await page.getByTestId("notes-queue-row").click();
    card = await look(page, "a.card.month-card");
  } else {
    await signIn(page, "/digest");
    card = await look(page, "article.card.worth");
  }
  expect(card.background).toBe("rgb(255, 255, 255)");
  expect(card.border).toBe("rgb(233, 229, 225)");
  expect(card.borderWidth).toBe("1px");
});

test("the card open beside the list has the frame's colour and the faint fill; the others have neither", async ({ page }) => {
  test.skip(!wide(page), "a card is open beside the list on a desktop only");
  await signIn(page, "/item/it_worth");
  const open = await look(page, 'a.tcard[aria-current="true"]');
  expect(open.outlineWidth).toBe("2px");
  expect(open.outline).toBe("rgb(96, 91, 89)");
  expect(open.image).toContain("rgba(37, 35, 33, 0.08)");
  near(open.height, 126, "the open card's height");
  const other = await look(page, 'a.tcard:not([aria-current="true"])');
  expect(other.image).toBe("none");
});

test("a button that is not the main one has the faint fill and no line; “Delete” the faint red; the main one is solid", async ({ page }) => {
  await signIn(page, "/item/it_worth");
  const quiet = await look(page, '[data-act="seen"]');
  expect(quiet.background).toBe("rgba(37, 35, 33, 0.08)");
  expect(quiet.border).toBe("rgba(0, 0, 0, 0)");
  expect(quiet.colour).toBe("rgb(37, 35, 33)");
  const main = await look(page, '[data-act="deep_dive"]');
  expect(main.background).toBe("rgb(52, 50, 49)");
  expect(main.colour).toBe("rgb(255, 255, 255)");
  const del = await look(page, ".btn.quiet.danger");
  expect(del.background).toBe("rgb(246, 230, 226)");
  expect(del.colour).toBe("rgb(151, 58, 46)");
  expect(del.border).toBe("rgba(0, 0, 0, 0)");
  // The step that deletes is the red button, as before.
  await page.locator(".btn.quiet.danger").click();
  const sure = await look(page, ".confirm .btn.danger");
  expect(sure.background).toBe("rgb(179, 38, 30)");
});

// The two ways out at the left of the column's foot are words alone (web#468): they are quiet buttons by their
// class, and without their own `background: none` they had the faint fill, with every case above passing.
test("the ways out at the left of the column's foot are words alone: no fill, no line; the action beside them has the fill", async ({ page }) => {
  test.skip(!wide(page), "the column's foot is on a desktop only");
  await signIn(page, "/item/it_worth");
  for (const way of ['[data-testid="open-page"]', '[data-testid="chat-open"]']) {
    const words = await look(page, `.panel-row ${way}`);
    expect({ way, background: words.background, image: words.image, border: words.border }).toEqual({ way, background: "rgba(0, 0, 0, 0)", image: "none", border: "rgba(0, 0, 0, 0)" });
    expect(words.colour).toBe("rgb(37, 35, 33)");
  }
  // In the same row, the one with the fill.
  expect((await look(page, '.panel-row [data-act="seen"]')).background).toBe("rgba(37, 35, 33, 0.08)");
});

test("a select is drawn by the app: no system look, 40 high (44 under a finger), one arrow down that is not read out", async ({ page }) => {
  const high = wide(page) ? 40 : 44;
  for (const path of ["/item/it_worth", "/assistants/account", "/assistants", "/feedback"]) {
    await (path === "/item/it_worth" ? signIn(page, path) : page.goto(path));
    await page.locator("select").first().waitFor();
    const all = await page.locator("select").evaluateAll((list) =>
      list.map((s) => {
        const c = getComputedStyle(s);
        const arrow = s.parentElement?.querySelector(":scope > svg.icon");
        const a = arrow?.getBoundingClientRect();
        const r = s.getBoundingClientRect();
        return { appearance: c.appearance, height: r.height, radius: c.borderTopLeftRadius, border: c.borderTopColor, background: c.backgroundColor, left: c.paddingLeft, right: c.paddingRight, wrapped: s.parentElement?.className, arrow: arrow ? { hidden: arrow.getAttribute("aria-hidden"), name: arrow.getAttribute("data-icon"), size: a!.width, fromRight: r.right - a!.right, fromTop: a!.top - r.top, pressed: getComputedStyle(arrow).pointerEvents } : null };
      }),
    );
    expect(all.length, path).toBeGreaterThan(0);
    for (const { height, arrow, ...s } of all) {
      // Not the system's look: `none`, or, where the browser lets the page draw the list that opens as well, `base-select` (web#479).
      expect(["none", "base-select"], path).toContain(s.appearance);
      s.appearance = "none";
      expect(s, path).toEqual({ appearance: "none", radius: "14px", border: "rgb(233, 229, 225)", background: "rgb(255, 255, 255)", left: "14px", right: "36px", wrapped: "select" });
      near(height, high, `${path}: a select's height`);
      const { size, fromRight, fromTop, ...drawn } = arrow!;
      expect(drawn, path).toEqual({ hidden: "true", name: "down", pressed: "none" });
      near(size, 16, `${path}: the arrow's width`);
      near(fromRight, 12, `${path}: the arrow from the select's right edge`);
      near(fromTop, (high - 16) / 2, `${path}: the arrow from the select's top`);
    }
  }
});

test("the name over a select is 13 px, medium, in the main colour; a press on the arrow's place opens the select's own", async ({ page }) => {
  await signIn(page, "/item/it_worth");
  const name = await look(page, ".label:has(+ .select)");
  expect({ size: name.fontSize, weight: name.fontWeight, colour: name.colour }).toEqual({ size: "13px", weight: "500", colour: "rgb(37, 35, 33)" });
  // The arrow takes no press: what is under the pointer there is the select.
  const hit = await page.locator('[data-testid="kept-for"]').evaluate((s) => {
    const r = s.getBoundingClientRect();
    s.scrollIntoView({ block: "center" });
    const at = s.getBoundingClientRect();
    return document.elementFromPoint(at.right - 20, at.top + r.height / 2) === s;
  });
  expect(hit).toBe(true);
  // And it still chooses.
  await page.locator('[data-testid="kept-for"]').selectOption("never");
  await expect(page.locator('[data-testid="kept-for"]')).toHaveValue("never");
});

test("the pictures beside words: 16 px, 8 before the words, not read out, the words as they were", async ({ page }) => {
  await signIn(page, "/item/it_worth");
  const beside = (selector: string) =>
    page.locator(selector).first().evaluate((el) => {
      const svg = el.querySelector(":scope > svg.icon");
      if (!svg) return null;
      const range = document.createRange();
      range.selectNodeContents(el);
      const words = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      range.selectNode(words[0]);
      const a = svg.getBoundingClientRect();
      return { name: svg.getAttribute("data-icon"), hidden: svg.getAttribute("aria-hidden"), size: a.width, gap: range.getBoundingClientRect().left - a.right, words: el.textContent };
    });
  const picture = async (selector: string, name: string, words: string) => {
    const { size, gap, ...rest } = (await beside(selector))!;
    expect(rest).toEqual({ name, hidden: "true", words });
    near(size, 16, `${name}: the picture's width`);
    near(gap, 8, `${name}: from the picture to the words`);
  };
  await picture(".btn.quiet.danger", "trash", "删除");
  await picture('[data-testid="chat-open"]', "chat", "聊聊这一条");
  if (wide(page)) await picture('[data-testid="open-page"]', "out", "打开原网页");
  // Read out, each is its words alone.
  await expect(page.getByRole("button", { name: "删除", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "聊聊这一条", exact: true })).toBeVisible();
});

// ---------------------------------------------------------------- the second step, its first part

/** What a pseudo-element of the first `selector` is drawn with. */
const drawn = (page: Page, selector: string, pseudo: string) =>
  page.locator(selector).first().evaluate((el, p) => {
    const c = getComputedStyle(el, p);
    return { top: c.top, bottom: c.bottom, width: c.width, height: c.height, radius: c.borderTopLeftRadius, background: c.backgroundColor };
  }, pseudo);

test("a list card: the title 16 px medium, what it is about 14 px in the third grey, rounded 20, the gold line clear of the corners; 16 around its words, 126 high, 138 to the next", async ({ page }) => {
  await signIn(page);
  // The list is on the page before it is asked whether its rows have come in (web#634). `signIn` is over when the
  // field for the code is gone, and the list is read after that: asked at once, `cameIn` can count the rows on
  // their way in on a page that has no row yet, find none and be over. The first read below then waited for a card
  // and the rows were measured some 100 ms into their coming: the first 2.7 px under its place and the second 6.7,
  // each row starting after the one above it, so 141.9 from one to the next where 138 are. A row has its mark
  // (`.enters`) from the frame it is first drawn in (src/enter.ts), so once a card is there `cameIn` waits it out.
  await page.locator("ul.today-list a.tcard").first().waitFor();
  // A row on its way in is measured a hair off (web#470): the rows are measured where they stand.
  await cameIn(page);
  const text = (selector: string) =>
    page.locator(selector).first().evaluate((el) => {
      const c = getComputedStyle(el);
      return { size: c.fontSize, weight: c.fontWeight, line: c.lineHeight, colour: c.color };
    });
  expect(await text("a.tcard .tcard-title")).toEqual({ size: "16px", weight: "500", line: "24px", colour: "rgb(37, 35, 33)" });
  // The same size on a phone and beside a list on a desktop, where it was 13.
  expect(await text("a.tcard .tcard-about")).toEqual({ size: "14px", weight: "400", line: "20px", colour: "rgb(96, 91, 89)" });
  const card = await look(page, "a.tcard");
  expect(card.radius).toBe("20px");
  // 16 around its words, the 8 above its last line as they were: 126 with its two lines.
  expect({ above: card.paddingTop, below: card.paddingBottom, before: card.paddingLeft, after: card.paddingRight }).toEqual({ above: "16px", below: "16px", before: "16px", after: "16px" });
  expect(await page.locator("a.tcard .tcard-foot").first().evaluate((el) => getComputedStyle(el).marginTop)).toBe("8px");
  near(card.height, 126, "a card of Today's height");
  // From one card's top to the next one's: the card and the 12 between cards.
  const step = await page.locator("li.today-row").evaluateAll((rows) => rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().top);
  near(step, 138, "from a card's top to the next card's");
  // The gold line begins and ends where the corners do, so neither end is cut by them.
  const gold = await drawn(page, "a.tcard[data-edge]", "::before");
  expect({ top: gold.top, bottom: gold.bottom, width: gold.width }).toEqual({ top: "20px", bottom: "20px", width: "2px" });
  // Under a card that is swiped (a touch screen): the layer has the card's corners.
  if (!wide(page)) expect((await look(page, ".today-row .swipe")).radius).toBe("20px");
});

// The 12 between cards are a margin under every row, the last one's too; the list takes those last 12 back with a
// margin of its own under it, so it ends where its last card ends. The two went from 8 to 12 together (web#427);
// with the list's left at 8 its end stood 4 px under the last card, and no case measured it (web#504).
test("Today's list ends where its last card ends: the 12 under the last row are taken back", async ({ page }) => {
  await signIn(page);
  await page.locator("ul.today-list a.tcard").first().waitFor();
  // A row on its way in is measured a hair off (web#470): the rows are measured where they stand.
  await cameIn(page);
  const tail = await page.locator("ul.today-list").evaluate((list) => {
    const rows = list.querySelectorAll(":scope > li.today-row");
    const last = rows[rows.length - 1];
    // Where the list ends for what stands after it: under its box, moved by its own margin.
    const end = list.getBoundingClientRect().bottom + parseFloat(getComputedStyle(list).marginBottom);
    return { rows: rows.length, underLastRow: getComputedStyle(last).marginBottom, pastLastCard: end - last.querySelector("a.tcard")!.getBoundingClientRect().bottom };
  });
  // More than one card, so the last row is not the first as well; the 12 under it are the ones between cards.
  expect(tail.rows).toBeGreaterThan(1);
  expect(tail.underLastRow).toBe("12px");
  near(tail.pastLastCard, 0, "from the last card's foot to the end of the list");
});

test("what a card is about is the third grey in the dark as well", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await signIn(page);
  expect((await look(page, "a.tcard .tcard-about")).colour).toBe("rgb(189, 181, 175)");
  // The title stays the main colour: the two lines are told apart by colour, not by size alone.
  expect((await look(page, "a.tcard .tcard-title")).colour).toBe("rgb(246, 243, 240)");
});

test("a card's label is medium and 20 high: 2 above and below its line of 16, 8 at its sides, its words the size they were", async ({ page }) => {
  await signIn(page);
  await cameIn(page);
  const labels = await page.locator("a.tcard .tlabel[data-tone]").evaluateAll((list) =>
    list.map((el) => {
      const c = getComputedStyle(el);
      return { height: el.getBoundingClientRect().height, weight: c.fontWeight, above: c.paddingTop, below: c.paddingBottom, before: c.paddingLeft, after: c.paddingRight, size: c.fontSize };
    }),
  );
  expect(labels.length).toBeGreaterThan(0);
  for (const { height, ...l } of labels) {
    expect(l).toEqual({ weight: "500", above: "2px", below: "2px", before: "8px", after: "8px", size: wide(page) ? "12px" : "13px" });
    near(height, 20, "a label's height");
  }
});

test("a page's title is 24 px on a line of 32, and so is an item's title beside a list", async ({ page }) => {
  await signIn(page);
  const title = page.locator(".page-head-today h1");
  const t = await title.evaluate((el) => {
    const c = getComputedStyle(el);
    return { size: c.fontSize, weight: c.fontWeight, line: c.lineHeight, height: el.getBoundingClientRect().height };
  });
  expect({ size: t.size, weight: t.weight, line: t.line }).toEqual({ size: "24px", weight: "600", line: "32px" });
  near(t.height, 32, "the title's one line");
  await page.goto("/item/it_worth");
  const item = await page.locator(".item-title").first().evaluate((el) => {
    const c = getComputedStyle(el);
    return { size: c.fontSize, weight: c.fontWeight, line: c.lineHeight };
  });
  // On a phone an item's title is the smaller one, as it was, on its own line height.
  expect(item).toEqual(wide(page) ? { size: "24px", weight: "600", line: "32px" } : { size: "20px", weight: "600", line: "25px" });
});

test("the reading: the names of its parts 13 px, 12 between the parts, a round dot before each point", async ({ page }) => {
  await signIn(page, "/item/it_worth");
  await page.locator(".fields dt").first().waitFor();
  const parts = await page.locator(".fields").first().evaluate((el) => {
    const rows = [...el.children].map((row) => row.getBoundingClientRect());
    return { names: [...el.querySelectorAll("dt")].map((dt) => getComputedStyle(dt).fontSize), colour: getComputedStyle(el.querySelector("dt")!).color, between: rows.slice(1).map((r, n) => r.top - rows[n].bottom) };
  });
  expect(parts.names.length).toBeGreaterThan(1);
  expect(new Set(parts.names)).toEqual(new Set(["13px"]));
  expect(parts.colour).toBe("rgb(96, 91, 89)");
  for (const gap of parts.between) near(gap, 12, "from one part of the reading to the next");
  const dot = await drawn(page, ".points li", "::before");
  // As wide as it is high and round: a dot, where a dash 6 wide and 1.5 high was.
  expect(dot).toMatchObject({ width: "4px", height: "4px", radius: "50%", background: "rgb(96, 91, 89)" });
});

test("the row that opens the original is 52 high and medium", async ({ page }) => {
  await signIn(page, "/item/it_worth");
  const original = page.locator("details.original").first();
  await original.waitFor();
  expect(await original.evaluate((el) => (el as HTMLDetailsElement).open)).toBe(false);
  near(await original.evaluate((el) => el.getBoundingClientRect().height), 52, "the row that opens the original, shut");
  expect((await look(page, "details.original > summary")).fontWeight).toBe("500");
});

test("what floats has two faint shadows, a near one and a far one: the row at the foot and the round button that saves", async ({ page }) => {
  await signIn(page);
  const TWO = "rgba(0, 0, 0, 0.06) 0px 2px 8px 0px, rgba(0, 0, 0, 0.08) 0px 12px 28px 0px";
  for (const floats of ["nav.nav", ".dock-plus"]) expect(await page.locator(floats).first().evaluate((el) => getComputedStyle(el).boxShadow), floats).toBe(TWO);
});

// The secondary text is 14 px at every width since this step; a small button took its size from it and would have
// gone from 13 to 14 on a desktop with it. A button's sizes belong to a later step: its words are as they were.
test("a small button's words are the size they were: 13 px, 14 on a phone", async ({ page }) => {
  await signIn(page);
  const size = await page.evaluate(() => {
    const probe = document.createElement("button");
    probe.className = "btn quiet small";
    probe.textContent = "x";
    document.body.append(probe);
    const s = getComputedStyle(probe).fontSize;
    probe.remove();
    return s;
  });
  expect(size).toBe(wide(page) ? "13px" : "14px");
});

// A long list keeps the room of a card for each row that is far from the screen (web#247): that room is a card's
// height, and it follows the card when the card's height changes. With 118 left there, a list of more than a
// hundred cards would grow by 8 px a row as it was scrolled.
test("in a long list a row far from the screen keeps the room of a card as high as a card is", async ({ page, request }) => {
  const H = 3600e3;
  const items = Array.from({ length: 104 }, (_, n) => ({ id: `long_${n + 1}`, title: `Item ${n + 1} of a long list`, url: `https://read.example.com/${n + 1}`, age_ms: (n + 1) * 0.1 * H, analysis: { verdict: "good_to_know", summary: "What it is about, in a sentence of its own." } }));
  expect((await request.post("/__test/today-items", { data: { items } })).ok()).toBe(true);
  await signIn(page);
  await expect(page.locator(".today-list[data-long]")).toHaveCount(1);
  await cameIn(page);
  const rows = page.locator(".today-list[data-long] > li.today-row");
  const card = await rows.first().locator("a.tcard").evaluate((el) => el.getBoundingClientRect().height);
  near(card, 126, "a card's height");
  // The last row is far below the screen and has not been laid out: what it keeps is what the style sheet says.
  const kept = await rows.last().evaluate((el) => getComputedStyle(el).containIntrinsicBlockSize || getComputedStyle(el).getPropertyValue("contain-intrinsic-size"));
  expect(kept).toContain(`${card}px`);
});

// The notes are the same list card (web#281), in a list of their own: as high, and as far from the next.
test("the notes' cards are as high as Today's and as far apart: 126, 138 from one to the next", async ({ page }) => {
  await signIn(page, "/notes");
  await page.locator(".note-list a.tcard").first().waitFor();
  await cameIn(page);
  const groups = await page.locator(".note-list").evaluateAll((lists) =>
    lists.map((list) => [...list.children].map((row) => ({ top: row.getBoundingClientRect().top, card: row.querySelector("a.tcard")!.getBoundingClientRect().height }))),
  );
  const steps = groups.flatMap((rows) => rows.slice(1).map((r, n) => r.top - rows[n].top));
  // A group with two notes or more: without one nothing here is measured.
  expect(steps.length).toBeGreaterThan(0);
  for (const step of steps) near(step, 138, "from a note's card to the next");
  for (const row of groups.flat()) near(row.card, 126, "a note's card");
});

// Every h1 took the title's line height (32) in the step before; the conversation's title is an h1 at the smaller
// size (20 px), and on 32 its head stood 7 px higher a line (found by Ke 复核 on web#500). It has its own again.
test("the conversation's title is 20 px on its own line height, 25, not the page title's 32", async ({ page }) => {
  await signIn(page, "/item/it_worth/chat");
  // The head is drawn once while the conversation is read and again once it has been: the one that stays is measured.
  await page.waitForLoadState("networkidle");
  const title = page.locator(".chat-header h1");
  await expect(title).toBeVisible();
  await expect.poll(() => title.evaluate((el) => getComputedStyle(el).lineHeight)).toBe("25px");
  expect(await title.evaluate((el) => getComputedStyle(el).fontSize)).toBe("20px");
});
