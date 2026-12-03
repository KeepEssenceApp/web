// The deep-dive queue as a page reads it (internal-qa#145).
import { useEffect, useRef, useState } from "preact/hooks";
import { ApiError, api } from "./api";
import { WATCH_EVERY_MS, errText } from "./lib";
import { anyPending } from "./queue-state";
import { watchQueue } from "./queue-watch";
import { refresh } from "./session";
import type { QueueEntry } from "./types";

/**
 * The one reader of the queue the page has. The Notes list, the panel beside it and whatever is open there all show
 * what this one read: on a wide screen too, the page makes one request and not one for each of them.
 *
 * What the core says of an entry changes with no act of the user's while the entry waits for a deep read or is being
 * read: an assistant claims it, the claim ends (the core does not say when), the deep read is handed in. So while a
 * row is in either state and the page is in front, the queue is asked again every quarter of a minute; not in the
 * background, and at once when the page comes back to the front. With no such row nothing is asked. After a change the
 * page itself makes or hears of (`refresh`) the queue is read again, once.
 */
const queue = watchQueue<{ entries: QueueEntry[] }>({
  ask: () => api.queue(),
  pending: (answer) => anyPending(answer.entries),
  inFront: () => document.visibilityState === "visible",
  every: WATCH_EVERY_MS,
  failed: (err) => ({ error: errText(err), status: err instanceof ApiError ? err.status : 0 }),
});
document.addEventListener("visibilitychange", queue.front);
refresh.subscribe(queue.reload);

/**
 * The queue, and whether its last answer still stands (`sure`).
 *
 * An ask that fails leaves the list as it was and takes `sure` away; `queueStateOf` then shows no busy sign. `sure` is
 * back with the next answer. Only the read started last decides `sure`, whichever order the answers arrive in.
 */
export function useQueue() {
  const [view, setView] = useState(queue.view);
  useEffect(() => {
    const follow = () => setView(queue.view());
    const off = queue.subscribe(follow);
    queue.enter();
    // What was answered between the render and now.
    follow();
    return () => {
      off();
      queue.leave();
    };
  }, []);
  return { ...view, reload: queue.reload };
}

/**
 * The queue for what is open beside the list: the deep read of an entry, or the entry's item. It is the answer the
 * list has, with no request of its own, as it was when this was opened and as each load since has answered: the first
 * read, and the read after each change the page makes or hears of. The quiet asks in between move what the rows say
 * and nothing here: what somebody has open, and may be reading or writing in, is not replaced because a quarter of a
 * minute has passed.
 */
export function useQueueBeside() {
  const live = useQueue();
  const held = useRef<typeof live | null>(null);
  const answered = live.data !== undefined || live.error !== null;
  if (answered && held.current?.asOf !== live.asOf) held.current = live;
  return held.current ?? live;
}
