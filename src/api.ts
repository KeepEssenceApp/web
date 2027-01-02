// The only way the app talks to the core: the contract, at the same origin.
import type * as T from "./types";
import { credential, dropSession, pageStands, sessionTurn, statusSeen } from "./session";
import { lang } from "./i18n";
import { allDigestDays, DIGEST_PAGE, type DigestsPage } from "./digest-days";
import { allItems, ITEM_PAGE, type ItemsPage } from "./item-pages";

export class ApiError extends Error {
  /**
   * `stated`: the answer was the core's own, its JSON with `error.code` in it, so what failed is the core's to say. It is
   * false for a request that got no answer, for a gateway's page and for anything else that cannot be read as the core's:
   * then nothing is known of what the core did with the request (web#49).
   */
  constructor(public status: number, public code: string, message: string, public stated = false) {
    super(message);
  }
  /**
   * The time the request was allowed (`withinMs`) ran out before its answer came. Like any request with no answer
   * (status 0), but here the request may well have reached the core: what the core did with it is not known.
   */
  late = false;
}

/**
 * How long a request that changes something on "Settings › Devices" may take (web#574): revoking, renaming, making a
 * key, removing an assistant connected earlier, clearing a record. Past it the request is taken back and fails `late`.
 * It is set here, in the calls themselves, and not by who calls them. The list that is read to learn what became of
 * such a request is given as long.
 */
export const CHANGE_WITHIN_MS = 10_000;
const change = { withinMs: CHANGE_WITHIN_MS };
/**
 * How long the answer to an item's deletion is waited for, from the press of the question's Delete (ticket 902). Past it
 * the request is taken back and fails `late`, and the item's page says what it knows by then. A deletion is answered
 * in a moment; without this the page waited for as long as the browser did.
 */
export const DELETE_WITHIN_MS = 20_000;

/**
 * Whether the core itself refused a request to change something: only its own JSON 4xx says so (web#585).
 */
export const coreRefused = (err: unknown) => err instanceof ApiError && err.stated && err.status >= 400 && err.status < 500;

/**
 * Whether a failed request to change something leaves it unknown what the core did with it: every failure but the
 * core's own refusal (`coreRefused`). No answer came, in time or at all; a 5xx, whoever sent it and whatever its shape
 * (a core that failed half way, or a gateway that failed, says nothing of what was done); an answer that is not the
 * core's, a 4xx page of something in between or a 2xx that is not what the core answers (`notTheCores`). The list is
 * then read, once, and says (web#574, web#585).
 */
export const outcomeUnknown = (err: unknown) => err instanceof ApiError && !coreRefused(err);

/** The core's `conflict` on a save: a request under the same key is still being carried out (an earlier try of this save). */
export const stillCarriedOut = (err: unknown) => err instanceof ApiError && err.status === 409 && err.code === "conflict";

interface Opts {
  method?: string;
  body?: unknown;
  idempotent?: boolean;
  /** The Idempotency-Key to send, when the caller keeps one for this request. Without it every call gets a new one. */
  key?: string;
  accept?: string;
  anonymous?: boolean;
  /** The browser sees the request through though the page that sent it is put away or left meanwhile. */
  keepalive?: boolean;
  /**
   * A read that does not wait behind an earlier read of the same address (web#726). Chromium answers two reads of one
   * address one after the other when they go by its cache, so a read asked while an earlier one is still on its way
   * waited for that one's answer first, and then for its own. Asked this way it goes to the core by itself.
   */
  apart?: boolean;
  /** Another bearer value than this device's credential: the `poll_secret` of a device code. A 401 on it is not this device signed out. */
  bearer?: string;
  /**
   * How long the whole answer may take, in milliseconds. Past it the request itself is taken back (aborted), not merely
   * no longer waited for, and it fails as a request that got no answer does (`ApiError` with status 0). Without it a
   * request waits as long as the browser does.
   */
  withinMs?: number;
  /**
   * What the core answers this request with when it did what was asked (web#585): `nothing`, a 204 with no body, or a
   * body that passes this test. A 2xx that is anything else is not the core's answer (something in between answered
   * in its place) and fails as an answer that says nothing of what the core did (`notTheCores`). Without it any 2xx is taken.
   */
  answers?: "nothing" | ((body: unknown) => boolean);
}

/** A 2xx that is not what the core answers: nothing is known of what the core did with the request (see `outcomeUnknown`). */
const notTheCores = (status: number) => new ApiError(status, "server_error", "", false);

/** The body of a 2xx answer; held to what the core answers where the request says what that is (`answers`). */
async function bodyOf<R>(res: Response, o?: Opts): Promise<R> {
  if (!o?.answers) return res.status === 204 || res.status === 202 ? (undefined as R) : ((await res.json()) as R);
  if (o.answers === "nothing") {
    if (res.status !== 204) throw notTheCores(res.status);
    return undefined as R;
  }
  let body: unknown;
  try {
    body = res.status === 204 ? undefined : await res.json();
  } catch (err) {
    // A body that was cut by the time allowed is the caller's to say; one that is not JSON is not the core's.
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw notTheCores(res.status);
  }
  if (!o.answers(body)) throw notTheCores(res.status);
  return body as R;
}

async function call(path: string, o: Opts = {}, signal?: AbortSignal): Promise<Response> {
  const headers: Record<string, string> = { "Accept-Language": lang(), Accept: o.accept ?? "application/json" };
  // A request under this device's credential is sent only from a page that still stands (internal-qa#228 c8014458021, c8022760320).
  if (!o.anonymous && !o.bearer && !pageStands((o.method ?? "GET") !== "GET")) throw new ApiError(0, "offline", "");
  const cred = o.bearer ?? credential();
  if (cred && !o.anonymous) headers.Authorization = `Bearer ${cred}`;
  if (o.body !== undefined) headers["Content-Type"] = "application/json";
  if (o.idempotent) headers["Idempotency-Key"] = o.key ?? crypto.randomUUID();
  let res: Response;
  try {
    res = await fetch(path, { method: o.method ?? "GET", headers, body: o.body === undefined ? undefined : JSON.stringify(o.body), signal, keepalive: o.keepalive, ...(o.apart ? { cache: "no-store" as const } : {}) });
  } catch {
    throw new ApiError(0, "offline", "");
  }
  if (res.ok) return res;
  // `message` is what the answer gave as the core's sentence, in the language asked for, and stays empty when the
  // answer has none: it is not the core's (a gateway's page), cannot be read, or carries no sentence. `code` is for the
  // app's own use and is never shown. What the user is told, and whether what came is a sentence at all, is decided in
  // one place, `errText` (web#46).
  let code = "server_error";
  let message = "";
  let stated = false;
  try {
    const j = await res.json();
    if (typeof j.error?.code === "string") {
      code = j.error.code;
      stated = true;
    }
    if (typeof j.error?.message === "string") message = j.error.message.trim();
  } catch {
    /* not JSON */
  }
  // A credential the core no longer knows: this device is signed out. Only when it is still the credential this device
  // holds: a request sent under an earlier account that answers after another has signed in fails on its own and leaves
  // the session alone (web#299).
  if (res.status === 401 && cred && !o.anonymous && !o.bearer && credential() === cred) dropSession();
  throw new ApiError(res.status, code, message, stated);
}

async function json<R>(path: string, o?: Opts): Promise<R> {
  if (!o?.withinMs) {
    return bodyOf<R>(await call(path, o), o);
  }
  // The time allowed covers the answer's body too: a body that stops half way is taken back like a request with no answer.
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), o.withinMs);
  try {
    return await bodyOf<R>(await call(path, o, limit.signal), o);
  } catch (err) {
    if (limit.signal.aborted && !(err instanceof ApiError && err.status !== 0)) {
      const none = new ApiError(0, "offline", "");
      none.late = true;
      throw none;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Whether a 2xx body is the core's answer to a save, by the contract's `SaveResult`: what became of the item (`saved`
 * or `duplicate`), the key of the sentence, and the sentence itself, which is what the page shows. `item_id` may be
 * missing. JSON that parses and is something else (`{}`, a body with only a `message`, one with an `error`, a list) does
 * not confirm a save, however it reads.
 */
function isSaveResult(answer: unknown): answer is T.SaveResult {
  const a = answer as Partial<T.SaveResult> | null;
  return (
    typeof a === "object" &&
    a !== null &&
    (a.status === "saved" || a.status === "duplicate") &&
    typeof a.message_key === "string" &&
    a.message_key !== "" &&
    typeof a.message === "string" &&
    a.message.trim() !== ""
  );
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const text = (x: unknown): x is string => typeof x === "string";
const textOrNone = (x: unknown) => x === null || typeof x === "string";
/**
 * Whether something is a key as the core lists one, by what the contract requires of a `Key` and this page goes by:
 * which key it is, its name, its kind, where it came from, and whether it still works. An item that is not one
 * (`null`, a string, `{}`, an object with only an id) makes the list it is in no list of keys (web#585).
 */
export const isKey = (x: unknown): x is T.Key =>
  isObject(x) && text(x.id) && x.id !== "" && text(x.name) && (x.kind === "writer" || x.kind === "analyzer") && text(x.source) && textOrNone(x.revoked_at) && typeof x.expired === "boolean";
/** A row of signed-in devices as the core lists one: which row, its name, whether it is this device's, how many sign-ins. */
export const isDeviceGroup = (x: unknown): x is T.DeviceGroup =>
  isObject(x) && text(x.id) && x.id !== "" && text(x.name) && typeof x.this_device === "boolean" && typeof x.group_count === "number" && typeof x.stale === "boolean";
/** An assistant as the core lists one: which one, and its name. */
export const isAssistant = (x: unknown): x is T.Assistant => isObject(x) && text(x.id) && x.id !== "" && text(x.name);
/** A line of a key's record: which line, and what was done. */
export const isKeyLine = (x: unknown): x is T.KeyLine => isObject(x) && text(x.id) && x.id !== "" && text(x.action);
const count = (x: unknown) => typeof x === "number" && Number.isInteger(x) && x >= 0;
const listOf = (items: unknown, is: (x: unknown) => boolean) => Array.isArray(items) && items.every(is);

/**
 * A list read to learn what became of a request (web#574): given the time a change is given, and null when it does not
 * come in that time or what comes is not the list (a 2xx with something else in it, or a list whose items are not
 * what it lists: web#585).
 */
const looked = <R>(read: Promise<R>, isList: (answer: R) => boolean): Promise<R | null> =>
  read.then(
    (answer) => (typeof answer === "object" && answer !== null && isList(answer) ? answer : null),
    () => null,
  );

const q = (params: Record<string, string | number | undefined | null>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") s.set(k, String(v));
  const out = s.toString();
  return out ? `?${out}` : "";
};
const e = encodeURIComponent;

export const api = {
  meta: () => json<T.Meta>("/v1/meta", { anonymous: true }),

  requestLoginCode: (email: string) =>
    json<void>("/v1/auth/email-codes", { method: "POST", body: { email, lang: lang() }, anonymous: true }),
  signIn: (body: { email: string; code: string; device_name: string; client: "web"; timezone: string }) =>
    json<T.DeviceGrant>("/v1/auth/sessions", { method: "POST", body, anonymous: true }),

  me: () => json<{ device: T.Device; user: T.User }>("/v1/devices/me"),
  signOut: () => json<void>("/v1/devices/me", { method: "DELETE" }),
  devices: () => json<{ devices: T.Device[] }>("/v1/devices"),
  updateDevice: (id: string, body: { name?: string; tier?: T.Tier }) =>
    json<T.Device>(`/v1/devices/${e(id)}`, { method: "PATCH", body }),
  revokeDevice: (id: string) => json<void>(`/v1/devices/${e(id)}`, { method: "DELETE" }),
  /** `withinMs`: how long the answer may take; without it the list is waited for as long as the browser waits. */
  deviceGroups: (withinMs?: number) => json<{ groups: T.DeviceGroup[] }>("/v1/device-groups", { withinMs }),
  /** The row the devices are in afterwards: a new name is a new id, and a name another row has puts them into that row. */
  renameDeviceGroup: (id: string, name: string) => json<T.DeviceGroup>(`/v1/device-groups/${e(id)}`, { method: "PATCH", body: { name }, ...change, answers: isDeviceGroup }),
  /** Every device of the row but the calling one. */
  revokeDeviceGroup: (id: string) => json<{ revoked: number }>(`/v1/device-groups/${e(id)}`, { method: "DELETE", ...change, answers: (a) => isObject(a) && count(a.revoked) }),
  /** Of the rows named, those that are still stale. */
  revokeStaleDeviceGroups: (ids: string[]) => json<{ revoked: number; groups: number }>("/v1/device-groups/stale/revoke", { method: "POST", body: { ids }, ...change, answers: (a) => isObject(a) && count(a.revoked) && count(a.groups) }),
  pushKey: () => json<{ public_key: string }>("/v1/push/key"),
  registerPush: (body: { kind: "webpush"; endpoint: string; keys: { p256dh: string; auth: string } }) =>
    json<void>("/v1/devices/me/push", { method: "PUT", body }),
  unregisterPush: () => json<void>("/v1/devices/me/push", { method: "DELETE" }),

  codeRequest: (code: string) => json<T.DeviceCodeRequest>(`/v1/device-codes/${e(code)}/request`),
  approveCode: (code: string, tier: T.Tier) =>
    json<T.Device>(`/v1/device-codes/${e(code)}/approve`, { method: "POST", body: { tier } }),
  denyCode: (code: string) => json<void>(`/v1/device-codes/${e(code)}/deny`, { method: "POST" }),
  /** A code for a shortcut that only saves; asked for as anyone may, with no credential. `save-code.ts` is its one caller. */
  newShortcutCode: (device_name: string) =>
    json<T.DeviceCode>("/v1/device-codes", { method: "POST", body: { device_name, client: "shortcut", requested_tier: "save" }, anonymous: true }),
  /** What became of a code, asked with its `poll_secret`. The grant comes once, on the first asking after it was allowed. */
  pollCode: (code: string, poll_secret: string) => json<T.DeviceCodePoll>(`/v1/device-codes/${e(code)}`, { bearer: poll_secret }),

  /**
   * `key` is this save's Idempotency-Key. The caller keeps it for as long as it does not know that the save went through,
   * so that the same thing sent again is the same request to the core (web#49). An answer is given back only when it is
   * the core's answer to a save (`isSaveResult`). Anything else that comes with a 2xx (a page, JSON that is something
   * else, nothing) is a failure the core did not state: the request may have been carried out all the same.
   */
  async save(body: { kind: T.ItemKind; url?: string; title?: string; text?: string; asset_id?: string; entry: string }, key: string): Promise<T.SaveResult> {
    let res: Response;
    try {
      res = await call("/v1/items", { method: "POST", body, idempotent: true, key });
    } catch (err) {
      // The core's `conflict` on a save is about the key: a request under it is still being carried out, which is an
      // earlier try of this same save. It does not say that this save failed, so it is not a failure the core stated.
      if (err instanceof ApiError && err.status === 409 && err.code === "conflict") throw new ApiError(409, "conflict", "");
      throw err;
    }
    const answer: unknown = await res.json().catch(() => null);
    if (!isSaveResult(answer)) throw new ApiError(res.status, "server_error", "");
    return answer;
  },
  /** Every item of today, from all the pages, until the core gives no next page (QA #116). It fails as a whole when a page fails. */
  today: (): Promise<T.Item[]> =>
    allItems((cursor) => json<ItemsPage>(`/v1/items${q({ state: "today", limit: ITEM_PAGE, cursor })}`)),
  // `apart`: the item is read again after every mark and every "Undo", often while the read before is still on its way.
  item: (id: string) => json<T.ItemDetail>(`/v1/items/${e(id)}`, { apart: true }),
  /** The conversation about an item with the built-in assistant, as the core keeps it. */
  itemThread: (id: string, withinMs?: number) => json<T.ItemThread>(`/v1/items/${e(id)}/thread`, { withinMs }),
  /** The next question of that conversation. The core answers when the answer is there, so this can take as long as the answer does. */
  sendThreadQuestion: (id: string, body: { turn_id: string; after: string | null; question: string }) =>
    json<T.ItemThread>(`/v1/items/${e(id)}/thread`, { method: "POST", body }),
  /** Ask a failed or stopped last question again (waits as a question does), or keep an answer as a note. */
  updateThreadTurn: (id: string, turn: Pick<T.ThreadTurn, "id" | "attempt">, action: "retry" | "keep") =>
    json<T.ItemThread>(`/v1/items/${e(id)}/thread/${e(turn.id)}`, { method: "POST", body: { action, attempt: turn.attempt } }),
  /** A new conversation: the one about this item is deleted. Notes kept from it stay. */
  clearThread: (id: string, withinMs?: number) => json<T.ItemThread>(`/v1/items/${e(id)}/thread`, { method: "DELETE", withinMs }),
  updateItem: (id: string, body: { expiry_days?: number; dispatch_to?: string }) =>
    json<T.ItemDetail>(`/v1/items/${e(id)}`, { method: "PATCH", body }),
  /** `withinMs`: how long the answer may take (the item's page gives `DELETE_WITHIN_MS`); without it the answer is waited for as long as the browser waits. */
  deleteItem: (id: string, withinMs?: number) => json<void>(`/v1/items/${e(id)}`, { method: "DELETE", withinMs }),
  pin: (id: string, on: boolean) => json<void>(`/v1/items/${e(id)}/pin`, { method: on ? "PUT" : "DELETE" }),
  signal: (id: string, signal: T.Signal) => json<void>(`/v1/items/${e(id)}/signal`, { method: "PUT", body: { signal } }),
  clearSignal: (id: string) => json<void>(`/v1/items/${e(id)}/signal`, { method: "DELETE" }),

  digests: (limit = 1, cursor?: string) => json<DigestsPage>(`/v1/digests${q({ limit, cursor })}`),
  /** Every daily digest, newest first, from all the pages (QA #114). It fails as a whole when a page fails. */
  allDigests: () => allDigestDays((cursor) => api.digests(DIGEST_PAGE, cursor)),
  digest: (day: string) => json<T.Digest>(`/v1/digests/${e(day)}`),
  markRead: (day: string) => json<void>(`/v1/digests/${e(day)}/read`, { method: "POST" }),

  queue: () => json<{ entries: T.QueueEntry[] }>("/v1/deep-read-queue"),
  enqueue: (id: string) => json<T.QueueEntry>(`/v1/deep-read-queue/${e(id)}`, { method: "PUT" }),
  /** `last`: sent as the page goes behind something or away, and seen through without it (web#717). */
  dequeue: (id: string, last = false) => json<void>(`/v1/deep-read-queue/${e(id)}`, { method: "DELETE", keepalive: last || undefined }),
  /** The user went: the core writes it down (web#651). Called when the line is copied or the assistant opened, never to show the line. */
  startDeepDive: (item_id: string, assistant_id?: string) =>
    json<T.DeepDiveEntry>("/v1/deep-dive-requests", { method: "POST", body: { item_id, assistant_id } }),
  /** What `startDeepDive` would answer, with nothing written down: for showing the way before the user goes. */
  previewDeepDive: (item_id: string, assistant_id?: string) =>
    json<T.DeepDiveEntry>(`/v1/deep-dive-requests/preview?${new URLSearchParams(assistant_id ? { item_id, assistant_id } : { item_id })}`),

  notes: (query?: string) => json<{ notes: T.NoteSummary[] }>(`/v1/notes${q({ q: query, limit: 100 })}`),
  /**
   * The notes that came out of one item, newest first (`item_id` of `listNotes`): every note of the item, whoever wrote it and
   * however it was handed in. One page of the largest size the core gives.
   *
   * Only the notes whose own `item_id` is this item are given back (cto, web#264 c7574011184): the web and the core go live
   * and go back separately, and a core that does not know the `item_id` filter answers with every note there is. Listing those
   * under each item would show the wrong notes; out of such a core's one page of 100 the item's notes may be fewer than it has.
   */
  notesOfItem: async (itemId: string) => {
    const { notes } = await json<{ notes: T.NoteSummary[] }>(`/v1/notes${q({ item_id: itemId, limit: 100 })}`);
    return { notes: notes.filter((n) => n.item_id === itemId) };
  },
  note: (id: string) => json<T.Note>(`/v1/notes/${e(id)}`),
  /** Deletes a note: 204 without a body, no Idempotency-Key; one that is not there (deleted before) is 404. `withinMs` as for `deleteItem`. */
  deleteNote: (id: string, withinMs?: number) => json<void>(`/v1/notes/${e(id)}`, { method: "DELETE", withinMs }),
  async noteMarkdown(id: string): Promise<string | null> {
    const res = await call(`/v1/notes/${e(id)}`, { accept: "text/markdown" });
    return (res.headers.get("content-type") ?? "").includes("markdown") ? res.text() : null;
  },
  pasteNote: (body: { title: string; body: string; item_id?: string; assistant_id?: string }) =>
    json<T.Note>("/v1/notes", { method: "POST", body, idempotent: true }),

  requestUpload: (body: { sha256: string; bytes: number; content_type: string }) =>
    json<{ asset_id: string; status: "stored" | "upload" | "over_quota"; upload_url?: string }>("/v1/assets", { method: "POST", body }),
  completeUpload: (id: string) => json<void>(`/v1/assets/${e(id)}/complete`, { method: "POST" }),
  asset: (id: string) => json<{ download_url: string; content_type: string; bytes: number }>(`/v1/assets/${e(id)}`),
  /**
   * The bytes of a stored file. The signed address lasts five minutes, so it is asked for at the
   * moment the file is wanted, never kept from when the page was loaded (QA #31).
   */
  async file(id: string): Promise<Blob> {
    const a = await api.asset(id);
    const res = await call(a.download_url, { anonymous: true, accept: a.content_type });
    return new Blob([await res.arrayBuffer()], { type: a.content_type });
  },

  sendFeedback: (body: { where?: string; doing?: string; wrong: string; wish?: string }) =>
    json<{ id: string }>("/v1/feedback", { method: "POST", body }),
  /** Every answer is kept where the whole app reads the assistants' trouble from (`statusSeen`, web#282). An answer to
   *  a request sent before this page signed out or in is handed back and not kept (as web#299 does for a 401): after
   *  signing out and in again on the same page, one account never sees the state of another's assistants. */
  status: async () => {
    const asked = sessionTurn();
    const s = await json<T.Status>("/v1/status");
    if (sessionTurn() === asked) statusSeen.set(s);
    return s;
  },
  calendar: (month?: string) => json<T.Calendar>(`/v1/calendar${q({ month })}`),
  /** The last `days` days, today included, as numbers. */
  stats: (days: number) => json<{ days: T.DayCounts[] }>(`/v1/stats${q({ days })}`),

  /** What each assistant used in the last `days` days. */
  usage: (days: number) => json<{ assistants: T.AssistantUsage[] }>(`/v1/usage${q({ days })}`),

  settings: () => json<T.Settings>("/v1/settings"),
  updateSettings: (body: T.SettingsChange) => json<T.Settings>("/v1/settings", { method: "PATCH", body }),
  rotateCalendarImage: () => json<T.Settings>("/v1/settings/calendar-image/rotate", { method: "POST" }),

  /** The whole export, as the text the core sent: it is kept as a file exactly as it came. */
  exportData: async () => (await call("/v1/export")).text(),
  deleteAccount: (confirm_email: string) => json<void>("/v1/account", { method: "DELETE", body: { confirm_email } }),

  // Fixed keys (spec#66). The two answers that hold the text of a key are `createKey`'s, while the copy is switched
  // off, and `copyKey`'s: whoever calls them puts the text on the clipboard and keeps it nowhere.
  /** `withinMs`: how long the answer may take; without it the list is waited for as long as the browser waits. */
  keys: (withinMs?: number) => json<T.KeyList>("/v1/keys", { withinMs }),
  createKey: (body: { kind: T.KeyKind; name: string }) => json<T.KeyMade>("/v1/keys", { method: "POST", body, ...change, answers: isKey }),
  /** `withinMs`: how long the answer may take; past it the copy is given up like a request with no answer. */
  copyKey: (id: string, withinMs?: number) => json<{ key: string }>(`/v1/keys/${e(id)}/copy`, { method: "POST", withinMs }),
  /** Past the time allowed the error is `late`, and whether the key was revoked is not known. */
  revokeKey: (id: string) => json<void>(`/v1/keys/${e(id)}`, { method: "DELETE", ...change, answers: "nothing" }),
  renameKey: (id: string, name: string) => json<T.Key>(`/v1/keys/${e(id)}`, { method: "PATCH", body: { name }, ...change, answers: isKey }),
  keyActivity: (id: string, cursor?: string | null, withinMs?: number) =>
    json<{ entries: T.KeyLine[]; next_cursor?: string | null }>(`/v1/keys/${e(id)}/activity${q({ cursor: cursor ?? undefined, limit: 100 })}`, { withinMs }),
  clearKeyActivity: (id: string) => json<void>(`/v1/keys/${e(id)}/activity`, { method: "DELETE", ...change, answers: "nothing" }),
  clearKeyLine: (id: string, line: string) => json<void>(`/v1/keys/${e(id)}/activity/${e(line)}`, { method: "DELETE", ...change, answers: "nothing" }),
  /** `withinMs`: how long the answer may take; without it the list is waited for as long as the browser waits. */
  assistants: (withinMs?: number) => json<{ assistants: T.Assistant[]; connect_url: string }>("/v1/assistants", { withinMs }),
  updateAssistant: (id: string, body: { name?: string; steps?: T.Step[] }) =>
    json<T.Assistant>(`/v1/assistants/${e(id)}`, { method: "PATCH", body }),
  /** `withinMs`: for the row of an assistant connected earlier on "Settings › Devices" (`CHANGE_WITHIN_MS`); the assistants' own page gives none. */
  revokeAssistant: (id: string, withinMs?: number) => json<void>(`/v1/assistants/${e(id)}`, { method: "DELETE", withinMs, ...(withinMs ? { answers: "nothing" as const } : {}) }),

  // What stands now, read once after a change whose outcome is not known (web#574). Null: it could not be learned.
  keysNow: () => looked(api.keys(CHANGE_WITHIN_MS), (a) => listOf(a.keys, isKey)),
  deviceGroupsNow: () => looked(api.deviceGroups(CHANGE_WITHIN_MS), (a) => listOf(a.groups, isDeviceGroup)),
  assistantsNow: () => looked(api.assistants(CHANGE_WITHIN_MS), (a) => listOf(a.assistants, isAssistant)),

  authRequest: (id: string) => json<T.AuthorizationRequest>(`/v1/oauth/requests/${e(id)}`),
  decide: (id: string, body: { allow: boolean; name?: string; kind?: T.AssistantKind; steps?: T.Step[] }) =>
    json<{ redirect_to: string }>(`/v1/oauth/requests/${e(id)}/decision`, { method: "POST", body }),
};
