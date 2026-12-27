// QA #127: a digest's header said "0 worth a deep dive not dealt with yet" and its empty group said "Everything worth a
// deep dive is handled" while an item of that digest sat in the deep-dive queue with no deep read done. The count is
// right and is not touched here: the core arranges the two groups from what the user did (`getDigest`: handled = a mark,
// or in the queue), so an item added to the queue leaves the count at once. What misled was the wording, which read as
// "the deep reads are done", and the help under the header, which did not say that the queue takes an item out of the count.
// The four sentences below are Project's rulings on internal-qa#127, word for word; a change to them is a new ruling.
// The second ruling rewrote `digest.count_note` after the real buttons: "Deep dive" only opened a dialog, and it was the
// dialog's "Add to the deep-dive queue" that moved the item out of the group and out of the count.
// web#286: "Deep dive" is pressed once and the item is in the queue; the dialog is gone. The two sentences are user
// experience's of web#286 (c8102424229), word for word: one press, and "read" where they said "deep read".
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { read } from "./helpers";

describe("the digest's count of what is not dealt with, and the queue (QA #127)", () => {
  it("the empty group no longer reads as 'the deep reads are done': it says where to see that", () => {
    expect(zh["digest.worth_none"]).toBe("值得深挖的都处理过了。加入了深挖队列的，读好没有，去笔记页的深挖队列看。");
    expect(en["digest.worth_none"]).toBe(
      "Everything worth a deep dive is handled. For anything you added to the deep-dive queue, check the deep-dive queue in Notes to see whether it’s ready.",
    );
  });

  it("the help says what the second number counts, and that the queue takes an item out of it before its deep read", () => {
    expect(zh["digest.count_note"]).toBe(
      "页眉第二个数只算判定为「值得深挖」、你还没加入深挖队列、也没标不感兴趣或看过了的条目。点一下「深挖」，这一条就进了深挖队列，移到「其余的」，标「在深挖队列里」，不再算进去。这时它可能还没读好，读好没有，去笔记页的深挖队列看。",
    );
    expect(en["digest.count_note"]).toBe(
      "The header’s second number counts only items judged worth a deep dive that you haven’t yet added to the deep-dive queue, marked not interested, or marked seen. Press Deep dive and the item joins the deep-dive queue, moves to The rest, marked “In the deep-dive queue”, and stops being counted. It may not have been read yet; check the deep-dive queue in Notes to see whether it’s ready.",
    );
  });

  it("names the actions, the group, the mark and the place the way the page itself does", () => {
    // Chinese: the three buttons of a card, the dialog's button that does the adding, the group's heading, the mark on
    // a line, the entry and the heading in it.
    const z = zh["digest.count_note"];
    for (const key of ["action.deep_dive", "action.not_interested", "action.seen"] as const) expect(z, key).toContain(zh[key]);
    // One step, named after its button: the card's "Deep dive" (web#286; the dialog and its "Add to the deep-dive
    // queue" are gone, and so are their words). What is counted is said by the outcome ("not added to the queue yet"),
    // which a swipe to the right on a phone reaches as well.
    for (const dict of [zh, en]) for (const key of ["dive.queue", "dive.now"]) expect(Object.keys(dict), key).not.toContain(key);
    expect(z).toContain(`点一下「${zh["action.deep_dive"]}」，`);
    expect(z).toContain(`你还没${zh["today.queued"].slice(1, -1)}、`);
    expect(z).not.toContain("再选");
    expect(z).not.toContain("点了深挖");
    expect(z).not.toContain("开始深挖");
    expect(z).not.toContain("精读");
    expect(z).toContain(`「${zh["digest.rest"]}」`);
    expect(z).toContain(`「${zh["digest.in_queue"]}」`);
    expect(z).toContain(`${zh["nav.notes"]}页的${zh["notes.queue"]}`);
    expect(zh["digest.worth_none"]).toContain(`${zh["nav.notes"]}页的${zh["notes.queue"]}`);
    // English: "Deep dive" is the button, letter for letter. The other two are
    // inside a sentence ("marked not interested", "marked seen"), in the case the page's own sentences use for them
    // ("Marked not interested.", "Marked seen."), and so is the outcome ("Added to the deep-dive queue.").
    const e = en["digest.count_note"];
    expect(e).toContain(`Press ${en["action.deep_dive"]} and the item joins the deep-dive queue,`);
    expect(e).not.toContain("and then");
    expect(en["today.queued"]).toBe("Added to the deep-dive queue.");
    expect(e).toContain(`haven’t yet ${en["today.queued"].slice(0, -1).toLowerCase()},`);
    expect(e).not.toContain("sent to a deep dive");
    expect(e).not.toContain("Start a deep dive");
    expect(e).not.toMatch(/deep read/i);
    expect(e).toContain(`marked ${en["action.not_interested"].toLowerCase()}`);
    expect(e).toContain(`marked ${en["action.seen"].toLowerCase()}`);
    expect(en["today.not_interested_done"]).toBe("Marked not interested.");
    expect(en["today.seen_done"]).toBe("Marked seen.");
    expect(e).toContain(`moves to ${en["digest.rest"]},`);
    expect(e).toContain(`“${en["digest.in_queue"]}”`);
    for (const s of [e, en["digest.worth_none"]]) expect(s).toContain(`the ${en["notes.queue"].toLowerCase()} in ${en["nav.notes"]}`);
  });

  it("leaves the header's sentence, the mark on a queued line and the help's label as they were", () => {
    expect(zh["digest.header"]).toBe("这份每日摘要里有 {saved} 条。{worth} 条值得深挖的还没处理。");
    expect(en["digest.header"]).toBe("{saved} in this daily digest. {worth} worth a deep dive not dealt with yet.");
    expect(zh["digest.in_queue"]).toBe("在深挖队列里");
    expect(en["digest.in_queue"]).toBe("In the deep-dive queue");
    expect(zh["digest.scope"]).toBe("每日摘要收哪些条目");
    expect(en["digest.scope"]).toBe("What a daily digest covers");
  });

  it("is a paragraph of its own in the help under the header, after what a digest covers", () => {
    const page = read("src/pages/DigestPage.tsx");
    const from = page.indexOf('<details class="scope"');
    const help = page.slice(from, page.indexOf("</details>", from));
    const body = help.indexOf('<p class="quiet small" data-testid="digest-scope-body">{t("digest.scope_body")}</p>');
    const note = help.indexOf('<p class="quiet small" data-testid="digest-count-note">{t("digest.count_note")}</p>');
    expect(body).toBeGreaterThan(-1);
    expect(note).toBeGreaterThan(body);
    // Said once, there and nowhere else.
    expect(page.split('"digest.count_note"').length).toBe(2);
  });
});
