// The deep-dive queue as a page reads it (internal-qa#145).
import { useRef, useState } from "preact/hooks";
import { api } from "./api";
import { useLoad, useWatch } from "./lib";
import { anyReading } from "./queue-state";
import { refresh } from "./session";
import { useStore } from "./store";

/**
 * The queue, and whether its last answer still stands (`sure`).
 *
 * "Being read" is true of an entry only while that entry's claim holds, and the core does not say when the claim ends.
 * So while a row shows it, the page asks again, quietly, for as long as the row does (every quarter of a minute while
 * the page is in front, and at once when it comes back to the front), and the row follows what the core says then: read,
 * handed back to wait, or nobody left to read it. An ask that fails leaves the list as it was and takes `sure` away;
 * `queueStateOf` then shows no busy sign. `sure` is back with the next answer.
 * Only the ask started last decides `sure`, whichever order the answers arrive in.
 */
export function useQueue() {
  const tick = useStore(refresh);
  const asked = useRef(0);
  const [sure, setSure] = useState(true);
  const queue = useLoad(() => {
    const mine = ++asked.current;
    const stands = (ok: boolean) => void (mine === asked.current && setSure(ok));
    return api.queue().then(
      (answer) => {
        stands(true);
        return answer;
      },
      (err) => {
        stands(false);
        throw err;
      },
    );
  }, [tick]);
  useWatch(anyReading(queue.data?.entries), () => queue.poll(), Infinity);
  return { ...queue, sure };
}
