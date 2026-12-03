// One reader of the deep-dive queue for the whole page, however many parts of the page show the queue (internal-qa#145).
// Nothing of the browser is in here: what it asks with, whether the page is in front and how a failure is worded are
// handed in, so that every case can be checked without a browser (`tests/queue-watch.test.ts`).

/** What the page has of the queue. */
export interface Watched<T> {
  data: T | undefined;
  error: string | null;
  status: number;
  /** Whether the answer of the read started last stands: false from the moment that read fails until a read answers. */
  sure: boolean;
  /**
   * The load this answer is as new as. A load is the first read and the read after each change the page knows of; the
   * quiet asks in between leave the number as it is. What is open beside the list follows this number (`useQueueBeside`).
   */
  asOf: number;
}

export interface WatchOptions<T> {
  ask: () => Promise<T>;
  /** Whether something in the answer can change with no act of the user's: only then does the page keep asking. */
  pending: (data: T) => boolean;
  /** Whether the page is in front. */
  inFront: () => boolean;
  /** How long after one read the next quiet ask is made, in milliseconds. */
  every: number;
  /** How a read that failed is said. */
  failed: (err: unknown) => { error: string; status: number };
}

export interface Watch<T> {
  view: () => Watched<T>;
  subscribe: (fn: () => void) => () => void;
  /** A part of the page starts showing the queue. The first one makes the page read it. */
  enter: () => void;
  /** That part is gone. With the last one the reading stops and what was read is dropped. */
  leave: () => void;
  /** Reads again after a change, as a load does: a failure is shown. Several in one go are one read. */
  reload: () => void;
  /** The page came to the front or went to the back. */
  front: () => void;
}

/**
 * Reads once for everyone who shows the queue, and keeps it current.
 *
 * While the page is in front and the answer has something `pending`, it asks again quietly `every` so often, counted
 * from the read made last, whoever asked for that one: one request an interval for the page, never one for each part
 * of it. In the background nothing is asked; back in front it asks at once, and the interval starts again from there.
 * With nothing pending, or nobody showing the queue, nothing is asked.
 *
 * A quiet ask that fails leaves what is shown and takes `sure` away until a read answers. A load that fails takes the
 * list away and shows the failure. Only the load started last may answer as a load, only the quiet ask started last as
 * a quiet ask, and neither when a read started after it has already answered, in whichever order the answers arrive.
 */
export function watchQueue<T>(o: WatchOptions<T>): Watch<T> {
  let shown: Watched<T> = { data: undefined, error: null, status: 0, sure: true, asOf: 0 };
  const subs = new Set<() => void>();
  let users = 0;
  // Every read is numbered in the order it was started.
  let started = 0;
  let lastLoad = 0;
  let lastQuiet = 0;
  // The read whose answer is on the page.
  let answered = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let due = false;

  const put = (next: Partial<Watched<T>>) => {
    shown = { ...shown, ...next };
    subs.forEach((fn) => fn());
    arm(false);
  };
  const asking = () => users > 0 && o.inFront() && shown.data !== undefined && o.pending(shown.data);
  /** Keeps the timer as it should be. `again`: a read was just started, so the interval is counted from now. */
  function arm(again: boolean) {
    if (timer !== undefined && (again || !asking())) {
      clearTimeout(timer);
      timer = undefined;
    }
    if (timer === undefined && asking())
      timer = setTimeout(() => {
        timer = undefined;
        if (asking()) read(false);
      }, o.every);
  }

  function read(load: boolean) {
    const order = ++started;
    if (load) lastLoad = order;
    else lastQuiet = order;
    arm(true);
    const may = () => order > answered && (load ? order === lastLoad : order === lastQuiet && order > lastLoad);
    // `sure` is the word of the read started last, whether or not its answer changes what is shown.
    const stands = (ok: boolean) => order === started && shown.sure !== ok && put({ sure: ok });
    o.ask().then(
      (data) => {
        if (may()) {
          answered = order;
          const same = !load && shown.asOf === lastLoad && shown.data !== undefined && JSON.stringify(shown.data) === JSON.stringify(data);
          if (!same) put({ data, error: null, status: 200, asOf: lastLoad });
        }
        stands(true);
      },
      (err) => {
        // A quiet ask that fails changes nothing that is shown, and is no answer: a load still on its way may give one.
        if (load && may()) {
          answered = order;
          put({ data: undefined, ...o.failed(err), asOf: lastLoad });
        }
        stands(false);
      },
    );
  }

  function load() {
    if (due) return;
    due = true;
    queueMicrotask(() => {
      due = false;
      if (users > 0) read(true);
    });
  }

  return {
    view: () => shown,
    subscribe(fn) {
      subs.add(fn);
      return () => void subs.delete(fn);
    },
    enter() {
      if (++users === 1) load();
    },
    leave() {
      if (--users > 0) return;
      // Nobody shows the queue: what was read is not kept for a later visit, and no read on its way may answer.
      answered = lastLoad = lastQuiet = ++started;
      put({ data: undefined, error: null, status: 0, sure: true, asOf: lastLoad });
    },
    reload() {
      if (users > 0) load();
    },
    front() {
      if (asking()) read(false);
      else arm(false);
    },
  };
}
