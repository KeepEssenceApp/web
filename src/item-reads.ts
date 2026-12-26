/**
 * Reads that are let through a few at a time (web#286, cto c8104780700): the deep-dive queue reads each entry's
 * item with one `GET /v1/items/{id}`, and a long queue must not send them all at once.
 *
 * `limited(limit, read)` gives `read` back with the same arguments and the same answer; at most `limit` of its calls
 * are under way at any moment, and the others wait their turn in the order they were asked. A call that fails gives
 * its place up like one that answers.
 */
export function limited<A, T>(limit: number, read: (arg: A) => Promise<T>): (arg: A) => Promise<T> {
  let under = 0;
  const waiting: (() => void)[] = [];
  const next = () => {
    under--;
    waiting.shift()?.();
  };
  return (arg) =>
    new Promise<T>((resolve, reject) => {
      const start = () => {
        under++;
        let sent: Promise<T>;
        try {
          sent = read(arg);
        } catch (err) {
          next();
          reject(err);
          return;
        }
        sent.then(
          (got) => (next(), resolve(got)),
          (err) => (next(), reject(err)),
        );
      };
      if (under < limit) start();
      else waiting.push(start);
    });
}

/** How many items of the deep-dive queue are read at the same time, at the most. */
export const QUEUE_READS_AT_ONCE = 4;
