// internal-qa#49: on a wide screen Today's status line, the numbers in the column beside the list and the month in that
// column show one reading of the status and the calendar. This is the reading itself (`src/today-reading.ts`), run
// against a stand-in for the core whose answers come when the test lets them, in the order the test picks.
// `e2e/qa-49.spec.ts` has the page.
import { describe, expect, it } from "vitest";
import { createTodayReading } from "../src/today-reading";
import type { Calendar, Status } from "../src/types";

const status = (saved_today: number, waiting: number): Status => ({ assistants: [], saved_today, waiting });
const calendar = (saved: number): Calendar => ({
  month: "2026-12",
  today: "2026-12-05",
  days: [{ day: "2026-12-05", mark: saved > 0 ? "saved" : "empty" }],
  counts: { saved, digests: 0, read: 0, notes: 0 },
});

/** A request the test answers by hand. */
interface Asked<T> {
  answer: (data: T) => Promise<void>;
  fail: (reason: string) => Promise<void>;
}

/** The reading over a core that answers only when told to. `drawn` counts how often the page was told to draw again. */
function page() {
  const asked = { status: [] as Asked<Status>[], calendar: [] as Asked<Calendar>[] };
  const hold = <T>(list: Asked<T>[]) => () =>
    new Promise<T>((resolve, reject) => {
      // The answer has gone through the reading's own steps by the time these return.
      const settled = () => new Promise<void>((r) => setTimeout(r, 0));
      list.push({ answer: (data) => (resolve(data), settled()), fail: (reason) => (reject(new Error(reason)), settled()) });
    });
  const reading = createTodayReading({ status: hold(asked.status), calendar: hold(asked.calendar) }, (err) => `could not be read: ${(err as Error).message}`);
  let drawn = 0;
  const leave = reading.listen(() => drawn++);
  const shows = () => ({ saved_today: reading.now().status?.data?.saved_today, waiting: reading.now().status?.data?.waiting, month: reading.now().calendar?.data?.counts.saved });
  return { reading, asked, leave, shows, drawn: () => drawn };
}

/** A page that is up: its first reading (0 saved today, 0 waiting, nothing saved this month) has been answered. */
async function up() {
  const p = page();
  p.reading.ask(0);
  await p.asked.status[0].answer(status(0, 0));
  await p.asked.calendar[0].answer(calendar(0));
  return { ...p, before: p.drawn() };
}

describe("a page that is just opening", () => {
  it("shows each part as soon as it comes, the status first", async () => {
    const p = page();
    p.reading.ask(0);
    expect(p.reading.now()).toEqual({});
    await p.asked.status[0].answer(status(3, 1));
    expect(p.shows()).toEqual({ saved_today: 3, waiting: 1, month: undefined });
    await p.asked.calendar[0].answer(calendar(9));
    expect(p.shows()).toEqual({ saved_today: 3, waiting: 1, month: 9 });
    expect(p.drawn()).toBe(2);
  });

  it("shows each part as soon as it comes, the calendar first", async () => {
    const p = page();
    p.reading.ask(0);
    await p.asked.calendar[0].answer(calendar(9));
    expect(p.shows()).toEqual({ saved_today: undefined, waiting: undefined, month: 9 });
    await p.asked.status[0].answer(status(3, 1));
    expect(p.shows()).toEqual({ saved_today: 3, waiting: 1, month: 9 });
  });
});

describe("after a save: the reading of the next refresh", () => {
  it("changes nothing while only the status has answered, and changes both parts in one drawing when the calendar answers", async () => {
    const p = await up();
    p.reading.ask(1);
    await p.asked.status[1].answer(status(1, 1));
    expect(p.shows()).toEqual({ saved_today: 0, waiting: 0, month: 0 });
    expect(p.drawn()).toBe(p.before);
    await p.asked.calendar[1].answer(calendar(1));
    expect(p.shows()).toEqual({ saved_today: 1, waiting: 1, month: 1 });
    expect(p.drawn()).toBe(p.before + 1);
  });

  it("the same when the calendar answers first", async () => {
    const p = await up();
    p.reading.ask(1);
    await p.asked.calendar[1].answer(calendar(1));
    expect(p.shows()).toEqual({ saved_today: 0, waiting: 0, month: 0 });
    expect(p.drawn()).toBe(p.before);
    await p.asked.status[1].answer(status(1, 1));
    expect(p.shows()).toEqual({ saved_today: 1, waiting: 1, month: 1 });
    expect(p.drawn()).toBe(p.before + 1);
  });

  it("one request for each part serves every place that asks for the same refresh while it is under way", async () => {
    const p = await up();
    p.reading.ask(1); // the status line
    p.reading.ask(1); // the column beside the list
    expect(p.asked.status).toHaveLength(2);
    expect(p.asked.calendar).toHaveLength(2);
  });

  it("a place that asks once the reading has answered (it came onto the page later) is read for anew", async () => {
    const p = await up();
    p.reading.ask(0);
    expect(p.asked.status).toHaveLength(2);
    expect(p.asked.calendar).toHaveLength(2);
    await p.asked.calendar[1].answer(calendar(4));
    await p.asked.status[1].answer(status(4, 0));
    expect(p.shows()).toEqual({ saved_today: 4, waiting: 0, month: 4 });
    expect(p.drawn()).toBe(p.before + 1);
  });

  it("a part that could not be read is an answer too: it is shown with the other part of the same read, as the sentence for it", async () => {
    const p = await up();
    p.reading.ask(1);
    await p.asked.status[1].answer(status(1, 1));
    await p.asked.calendar[1].fail("503");
    expect(p.reading.now().status?.data?.saved_today).toBe(1);
    expect(p.reading.now().calendar).toEqual({ data: undefined, error: "could not be read: 503" });
    expect(p.drawn()).toBe(p.before + 1);
    // The next refresh brings it back, again with the status of the same read.
    p.reading.ask(2);
    await p.asked.calendar[2].answer(calendar(2));
    expect(p.reading.now().calendar?.error).toBe("could not be read: 503");
    await p.asked.status[2].answer(status(2, 2));
    expect(p.shows()).toEqual({ saved_today: 2, waiting: 2, month: 2 });
  });
});

describe("reads that overlap", () => {
  it("an older read that answers after a newer one changes nothing", async () => {
    const p = await up();
    p.reading.ask(1);
    p.reading.ask(2);
    await p.asked.status[2].answer(status(2, 2));
    await p.asked.calendar[2].answer(calendar(2));
    expect(p.shows()).toEqual({ saved_today: 2, waiting: 2, month: 2 });
    const drawn = p.drawn();
    await p.asked.status[1].answer(status(1, 1));
    await p.asked.calendar[1].answer(calendar(1));
    expect(p.shows()).toEqual({ saved_today: 2, waiting: 2, month: 2 });
    expect(p.drawn()).toBe(drawn);
  });

  it("an older read that answers first is shown whole, and the newer one replaces it whole", async () => {
    const p = await up();
    p.reading.ask(1);
    p.reading.ask(2);
    await p.asked.status[1].answer(status(1, 1));
    await p.asked.calendar[1].answer(calendar(1));
    expect(p.shows()).toEqual({ saved_today: 1, waiting: 1, month: 1 });
    await p.asked.calendar[2].answer(calendar(2));
    expect(p.shows()).toEqual({ saved_today: 1, waiting: 1, month: 1 });
    await p.asked.status[2].answer(status(2, 2));
    expect(p.shows()).toEqual({ saved_today: 2, waiting: 2, month: 2 });
    expect(p.drawn()).toBe(p.before + 2);
  });
});

describe("the status read again by itself (the status line's look once a minute)", () => {
  it("replaces the status for every place and leaves the calendar", async () => {
    const p = await up();
    const read = p.reading.rereadStatus();
    await p.asked.status[1].answer(status(5, 2));
    expect(await read).toBe(true);
    expect(p.shows()).toEqual({ saved_today: 5, waiting: 2, month: 0 });
    expect(p.asked.calendar).toHaveLength(1);
    expect(p.drawn()).toBe(p.before + 1);
  });

  it("says that it could not be read, and changes nothing on the page", async () => {
    const p = await up();
    const shown = p.reading.now();
    const read = p.reading.rereadStatus();
    await p.asked.status[1].fail("offline");
    expect(await read).toBe(false);
    expect(p.reading.now()).toBe(shown);
    expect(p.drawn()).toBe(p.before);
  });

  it("does not put back a status older than the one a refresh has shown since", async () => {
    const p = await up();
    const read = p.reading.rereadStatus();
    p.reading.ask(1);
    await p.asked.status[2].answer(status(1, 1));
    await p.asked.calendar[1].answer(calendar(1));
    await p.asked.status[1].answer(status(0, 0));
    expect(await read).toBe(true);
    expect(p.shows()).toEqual({ saved_today: 1, waiting: 1, month: 1 });
  });

  it("a refresh that was asked before it and answers after it keeps the newer status and brings its calendar", async () => {
    const p = await up();
    p.reading.ask(1);
    const read = p.reading.rereadStatus();
    await p.asked.status[2].answer(status(2, 1));
    expect(await read).toBe(true);
    expect(p.shows()).toEqual({ saved_today: 2, waiting: 1, month: 0 });
    await p.asked.status[1].answer(status(1, 1));
    await p.asked.calendar[1].answer(calendar(1));
    expect(p.shows()).toEqual({ saved_today: 2, waiting: 1, month: 1 });
  });
});

describe("the page is left", () => {
  it("what was read is forgotten when the last place stops listening, and an answer still on its way is dropped", async () => {
    const p = await up();
    p.reading.ask(1);
    p.leave();
    expect(p.reading.now()).toEqual({});
    await p.asked.status[1].answer(status(1, 1));
    await p.asked.calendar[1].answer(calendar(1));
    expect(p.reading.now()).toEqual({});
  });

  it("is not forgotten while another place still listens", async () => {
    const p = await up();
    const other = p.reading.listen(() => undefined);
    p.leave();
    expect(p.shows()).toEqual({ saved_today: 0, waiting: 0, month: 0 });
    other();
    expect(p.reading.now()).toEqual({});
  });

  it("the next page starts with nothing and is read for again, also for the refresh the page before was read for", async () => {
    const p = await up();
    p.leave();
    let drawn = 0;
    p.reading.listen(() => drawn++);
    p.reading.ask(0);
    expect(p.asked.status).toHaveLength(2);
    await p.asked.status[1].answer(status(7, 0));
    expect(p.shows()).toEqual({ saved_today: 7, waiting: 0, month: undefined });
    await p.asked.calendar[1].answer(calendar(7));
    expect(p.shows()).toEqual({ saved_today: 7, waiting: 0, month: 7 });
    expect(drawn).toBe(2);
  });

  it("a place that leaves while the others are being told does not make one of them be passed over", async () => {
    const p = page();
    const told: string[] = [];
    const first = p.reading.listen(() => {
      told.push("first");
      first();
    });
    p.reading.listen(() => told.push("second"));
    p.reading.ask(0);
    await p.asked.status[0].answer(status(1, 0));
    expect(told).toEqual(["first", "second"]);
  });
});
