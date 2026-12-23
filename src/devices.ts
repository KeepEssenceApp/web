// "Settings › Devices" (web#434): the rows of signed-in devices and the assistants connected the old way, as the page
// works them out from what the core lists. Nothing here touches the page.
import { isLoopback } from "./loopback";
import type { Assistant, AssistantStatus, DeviceGroup } from "./types";

/** A device's name may have this many characters (contract: `renameDeviceGroup`). */
export const DEVICE_NAME_MAX = 60;
/** How many assistants connected earlier are shown before the rest is folded. */
export const EARLIER_SHOWN = 3;

/** The rows in the core's order, those not used for long apart: they are drawn as a group of their own under the others. */
export function splitGroups(groups: readonly DeviceGroup[]): { fresh: DeviceGroup[]; stale: DeviceGroup[] } {
  return { fresh: groups.filter((g) => !g.stale), stale: groups.filter((g) => g.stale) };
}

/** How many sign-ins of a row revoking it takes away: all of them, but never the one this page is signed in with. */
export const othersOf = (g: Pick<DeviceGroup, "group_count" | "this_device">) => Math.max(0, g.group_count - (g.this_device ? 1 : 0));

/** How many sign-ins rows have together. */
export const signInsOf = (groups: readonly Pick<DeviceGroup, "group_count">[]) => groups.reduce((n, g) => n + g.group_count, 0);

/** When a row was last used: a sign-in that was never used after it was made counts from when it was made, as the core counts it. */
export const lastUsedOf = (g: Pick<DeviceGroup, "last_used_at" | "created_at">) => g.last_used_at ?? g.created_at;

/** One row of "Assistants connected earlier": one assistant, or the connections of one from this machine under one name. */
export interface EarlierRow {
  /** The id of its first connection: what the row is known by on the page. */
  id: string;
  name: string;
  /** Every connection in the row, in the core's order. */
  ids: string[];
  status: AssistantStatus;
  /** When any of them last came; null when none ever did. */
  last_seen_at: string | null;
}

const RANK: Record<AssistantStatus, number> = { in_use: 2, renewal_only: 1, ended: 0 };
const statusOf = (a: Assistant): AssistantStatus => (a.status === "renewal_only" || a.status === "ended" ? a.status : "in_use");

/**
 * The assistants connected the old way: not the built-in one, and not one that stands for a key (that one is listed
 * with the keys). The same assistant connected several times from this machine is one row: the connections with one
 * name that all run at a loopback address. Nothing else is put together: the same name at another address is a row
 * of its own. A row made of several says the best of their states and the latest time one of them came.
 */
export function earlierAssistants(list: readonly Assistant[]): EarlierRow[] {
  const rows: EarlierRow[] = [];
  const local = new Map<string, EarlierRow>();
  for (const a of list) {
    if (a.built_in || a.key_id) continue;
    const status = statusOf(a);
    const seen = a.last_seen_at ?? null;
    const into = isLoopback(a.runs_at) ? local.get(a.name) : undefined;
    if (into) {
      into.ids.push(a.id);
      if (RANK[status] > RANK[into.status]) into.status = status;
      if (seen && (!into.last_seen_at || Date.parse(seen) > Date.parse(into.last_seen_at))) into.last_seen_at = seen;
      continue;
    }
    const row: EarlierRow = { id: a.id, name: a.name, ids: [a.id], status, last_seen_at: seen };
    rows.push(row);
    if (isLoopback(a.runs_at)) local.set(a.name, row);
  }
  return rows;
}
