// What the core says of today, read once for every place on Today's page that shows it (internal-qa#49).
import { useEffect, useRef, useState } from "preact/hooks";
import type { Calendar, Status } from "./types";

/** One of the two answers: what the core said, or the sentence for a read that failed. */
export type Part<T> = { data: T; error: null } | { data: undefined; error: string };

/** What the page shows of today. A part is missing until its first answer has come. */
export interface TodayReading {
  status?: Part<Status>;
  calendar?: Part<Calendar>;
}

export interface TodayReadings {
  /** What is on the page now. A new object whenever any of it changes. */
  now(): TodayReading;
  /** `fn` is called whenever what is on the page changes. Returns the way to stop listening. */
  listen(fn: () => void): () => void;
  /** A place asks for the reading of this refresh. One read serves every place that asks for the same refresh while it is under way. */
  ask(tick: number): void;
  /** The status alone is read again. False when it could not be read: nothing on the page is changed then. */
  rereadStatus(): Promise<boolean>;
}

/**
 * On a wide screen Today's status line, the numbers in the column beside the list and the month in that column say the
 * same things of the same day: how many were saved today, how many wait, whether anything was saved today. Each used to
 * ask the core for itself, so after a save each changed when its own answer came. For as long as one answer was later
 * than another, or did not come, the status line said "1 saved today" beside a column that said 0 and a month that said
 * "Nothing saved" (internal-qa#49).
 *
 * Here they are read once and shown from one place:
 * - one request for the status and one for the calendar serve every place that asks for the same refresh;
 * - what is on the page changes when both answers are in, in one drawing. Only a part of which nothing is on the page
 *   yet (a page that is just opening) is shown as soon as it comes;
 * - every read is numbered in the order it was started, and an answer is put on the page only when it is from a later
 *   read than what the page shows of that part: an older answer that comes back late changes nothing;
 * - a read that failed is an answer too (the sentence for it), and is shown with the other part of the same read;
 * - when no place listens any more (the page was left, the device signed out), what was read is forgotten, and an
 *   answer still on its way to that page is dropped: the next page starts with nothing, as a page that opens does.
 */
export function createTodayReading(
  read: { status: () => Promise<Status>; calendar: () => Promise<Calendar> },
  words: (err: unknown) => string,
): TodayReadings {
  let shown: TodayReading = {};
  const listeners = new Set<() => void>();
  let started = 0;
  // The read each part on the page is from.
  const from = { status: 0, calendar: 0 };
  // Reads up to this one were asked for a page that has been left.
  let left = 0;
  // The read of both parts that has not answered in full, and the refresh it was asked for.
  let under: { tick: number; order: number } | null = null;

  const settle = <T>(asked: Promise<T>): Promise<Part<T>> =>
    asked.then(
      (data): Part<T> => ({ data, error: null }),
      (err): Part<T> => ({ data: undefined, error: words(err) }),
    );

  function put(order: number, parts: TodayReading) {
    if (order <= left) return;
    let next = shown;
    if (parts.status && order > from.status) {
      next = { ...next, status: parts.status };
      from.status = order;
    }
    if (parts.calendar && order > from.calendar) {
      next = { ...next, calendar: parts.calendar };
      from.calendar = order;
    }
    if (next === shown) return;
    shown = next;
    // A copy: a place that leaves while the others are told does not make one of them be passed over.
    [...listeners].forEach((fn) => fn());
  }

  function readBoth(tick: number) {
    const order = ++started;
    under = { tick, order };
    const got: TodayReading = {};
    const came = (part: TodayReading) => {
      Object.assign(got, part);
      if (got.status && got.calendar) {
        if (under?.order === order) under = null;
        put(order, got);
      } else if ((part.status && !shown.status) || (part.calendar && !shown.calendar)) put(order, part);
    };
    void settle(read.status()).then((status) => came({ status }));
    void settle(read.calendar()).then((calendar) => came({ calendar }));
  }

  return {
    now: () => shown,
    listen(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
        if (listeners.size > 0) return;
        shown = {};
        from.status = from.calendar = 0;
        left = started;
        under = null;
      };
    },
    ask(tick) {
      if (under?.tick === tick) return;
      readBoth(tick);
    },
    rereadStatus() {
      const order = ++started;
      return settle(read.status()).then((status) => {
        if (status.error !== null) return false;
        put(order, { status });
        return true;
      });
    },
  };
}

/**
 * The reading as it is on the page, for a place that shows it. The place is drawn again whenever the reading changes,
 * and asks for the reading of the refresh it is drawn for.
 */
export function useReading(readings: TodayReadings, tick: number): TodayReading {
  const [, draw] = useState(0);
  const value = readings.now();
  const drawn = useRef(value);
  drawn.current = value;
  useEffect(() => {
    const again = () => draw((n) => n + 1);
    const leave = readings.listen(again);
    // A place starts to listen after it was drawn. What was put on the page in between came while it did not listen yet.
    if (readings.now() !== drawn.current) again();
    return leave;
  }, [readings]);
  useEffect(() => readings.ask(tick), [readings, tick]);
  return value;
}
