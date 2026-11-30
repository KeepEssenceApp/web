// Reading and writing the conversation about an item, in one place. The page that shows a conversation talks to a
// `ConversationStore` and does not know where the conversation is kept. There are two:
//
// - `coreStore`: the core keeps it, per account, item and assistant (the contract's thread operations). Any of the
//   account's devices reads the same conversation.
// - `deviceStore`: for a core that keeps no conversation. It is kept in this browser only, per account, item and
//   assistant; each question goes to the core's stateless question with the kept turns as its history. Only answered
//   turns are kept; a question without an answer is at most offered again in the box. Everything kept is removed when
//   the device is signed out, and an item's when the core says the item is gone.
//
// Nothing here knows the app's own `api`, session or words: they are handed in, so both stores can be checked on their own.
import { historyOf } from "./ask-turns";
import { askable, isMade } from "./thread-turns";
import type { AskAnswer, AskTurn, Assistant, ItemDetail, ItemThread, ThreadTurn } from "./types";

/** A conversation as a store gives it: the contract's thread, and for a device-kept one a question that never got an answer. */
export interface Conversation extends ItemThread {
  /** A question that was on its way when the page was left, or that failed: offered again in the box, nothing more. */
  draft?: string;
  /**
   * Kept in this browser: whether the conversation is with an assistant the user made. Such an assistant is named in what
   * is asked of the core for this conversation (a question, a document); the built-in one is not, as the core takes it
   * when nobody is named. The store says it from the same read that gave the conversation, so who answered never waits
   * for, or depends on, anything else the page reads (web#60).
   */
  made?: boolean;
}

export interface ConversationStore {
  /** Where the conversation is kept. Only for the one line that tells the user so. */
  readonly kept: "core" | "device";
  /** Whether `load` can say what came of a question while its `send` has not come back (so the page asks now and then). */
  readonly polls: boolean;
  /** The conversation about the item with this assistant; without one, with the assistant asked last (else the built-in one). */
  load(itemId: string, assistantId?: string): Promise<Conversation>;
  /** The next question. Comes back when the answer is there (or was stopped, or the conversation was cleared meanwhile). */
  send(itemId: string, assistantId: string, q: { turn_id: string; after: string | null; question: string }): Promise<Conversation>;
  /** Ask a failed or stopped last question again, stop waiting for an answer, or keep an answer as a note. */
  act(itemId: string, assistantId: string, turn: Pick<ThreadTurn, "id" | "attempt">, action: "retry" | "stop" | "keep"): Promise<Conversation>;
  /** A new conversation: this one is removed. A question still being answered is dropped with it. */
  clear(itemId: string, assistantId: string): Promise<Conversation>;
}

/** Which store an item's conversation has: the core's when the core keeps conversations, the device's when it only answers questions. */
export function storeFor(item: Pick<ItemDetail, "can_chat" | "can_ask">, stores: { core: ConversationStore; device: ConversationStore }): ConversationStore | null {
  if (item.can_chat === true) return stores.core;
  return item.can_chat === undefined && item.can_ask ? stores.device : null;
}

// ---------------------------------------------------------------- kept by the core
export interface CoreApi {
  itemThread(id: string, assistant?: string): Promise<ItemThread>;
  sendThreadQuestion(id: string, body: { turn_id: string; after: string | null; question: string; assistant?: string }): Promise<ItemThread>;
  updateThreadTurn(id: string, turn: Pick<ThreadTurn, "id" | "attempt">, action: "retry" | "stop" | "keep"): Promise<ItemThread>;
  clearThread(id: string, assistant: string): Promise<ItemThread>;
}

export function coreStore(api: CoreApi): ConversationStore {
  return {
    kept: "core",
    polls: true,
    load: (itemId, assistantId) => api.itemThread(itemId, assistantId),
    send: (itemId, assistantId, q) => api.sendThreadQuestion(itemId, { ...q, assistant: assistantId }),
    act: (itemId, _assistantId, turn, action) => api.updateThreadTurn(itemId, turn, action),
    clear: (itemId, assistantId) => api.clearThread(itemId, assistantId),
  };
}

// ---------------------------------------------------------------- kept in this browser
/** Every key of a kept conversation starts with this; `v1` is the shape below. */
export const KEPT_PREFIX = "ke.chat.v1.";
/** No more conversations than this are kept in one browser: the ones asked longest ago go first. */
export const KEPT_MAX = 200;

/** One answered question, as it is kept. */
export interface KeptTurn {
  id: string;
  question: string;
  answer: AskAnswer;
  /** When the answer came, in milliseconds. */
  at: number;
  note_id: string | null;
}
/** One conversation, as it is kept under its key. */
export interface Kept {
  /** When it last changed, in milliseconds: the newest is the one "asked last", the oldest go first when there are too many. */
  at: number;
  turns: KeptTurn[];
  /** The question that was on its way and has no answer (yet). */
  asking?: string;
}

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

// A dot separates the three parts of a key, so a dot inside a part is written out.
const part = (s: string) => encodeURIComponent(s).replace(/\./g, "%2E");
export const keptKey = (userId: string, itemId: string, assistantId: string) => `${KEPT_PREFIX}${part(userId)}.${part(itemId)}.${part(assistantId)}`;

function keptKeys(storage: Storage): string[] {
  const keys: string[] = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k?.startsWith(KEPT_PREFIX)) keys.push(k);
    }
  } catch {
    /* storage unavailable */
  }
  return keys;
}
function drop(storage: Storage, key: string) {
  try {
    storage.removeItem(key);
  } catch {
    /* storage unavailable */
  }
}
function readKept(storage: Storage, key: string): Kept | null {
  try {
    const kept = JSON.parse(storage.getItem(key) ?? "null") as Kept | null;
    return kept && typeof kept.at === "number" && Array.isArray(kept.turns) ? kept : null;
  } catch {
    return null;
  }
}

/** Signing out: every conversation kept in this browser goes, whoever's it was. */
export function wipeKept(storage: Storage): void {
  for (const k of keptKeys(storage)) drop(storage, k);
}

/** The item is gone: the conversations about it kept in this browser go too (of this account, or of any when it is not known). */
export function forgetKept(storage: Storage, itemId: string, userId?: string | null): void {
  const middle = `.${part(itemId)}.`;
  const mine = userId ? `${KEPT_PREFIX}${part(userId)}${middle}` : null;
  for (const k of keptKeys(storage)) if (mine ? k.startsWith(mine) : k.slice(KEPT_PREFIX.length).includes(middle)) drop(storage, k);
}

export interface DeviceApi {
  item(id: string): Promise<ItemDetail>;
  assistants(): Promise<{ assistants: Assistant[] }>;
  ask(id: string, question: string, history: AskTurn[], opts?: { assistant?: string; signal?: AbortSignal }): Promise<AskAnswer>;
  pasteNote(body: { title: string; body: string; item_id?: string; assistant_id?: string }): Promise<{ id: string }>;
}
export interface DeviceEnv {
  api: DeviceApi;
  storage: Storage;
  /** The signed-in account. Nothing is kept without one. */
  userId: () => string | null;
  now: () => number;
  /** How many earlier messages the core takes with a question. */
  maxHistory: () => number;
  /** The first line of a kept note: the question, in the interface's words. */
  noteQuestion: (question: string) => string;
  /** Whether a failed read says the thing is gone (the core's 404). */
  isGone: (err: unknown) => boolean;
}

export function deviceStore(env: DeviceEnv): ConversationStore {
  // The question on its way, per conversation: this page's only. A reload forgets it, and the answer with it.
  const flying = new Map<string, { turn_id: string; question: string; ctl: AbortController; stopped: boolean }>();
  // What could not be written (storage full or switched off): shown for as long as the page lives.
  const unwritten = new Map<string, Kept>();
  // What the last reads said, for the views that follow them.
  const items = new Map<string, ItemDetail>();
  let list: Assistant[] = [];

  const user = (): string => {
    const id = env.userId();
    if (!id) throw new Error("not signed in");
    return id;
  };
  const read = (key: string): Kept | null => readKept(env.storage, key) ?? unwritten.get(key) ?? null;
  function write(key: string, kept: Kept) {
    const text = JSON.stringify(kept);
    for (let tries = 0; tries < 2; tries++) {
      try {
        env.storage.setItem(key, text);
        unwritten.delete(key);
        bound(key);
        return;
      } catch {
        // Full: the conversations asked longest ago make room, once.
        bound(key, Math.floor(KEPT_MAX / 2));
      }
    }
    unwritten.set(key, kept);
  }
  /** No more than `max` conversations stay; the one just written always does. */
  function bound(justWritten: string, max = KEPT_MAX) {
    const all = keptKeys(env.storage);
    if (all.length <= max) return;
    const byAge = all.filter((k) => k !== justWritten).map((k) => ({ k, at: readKept(env.storage, k)?.at ?? 0 })).sort((a, b) => a.at - b.at);
    for (const { k } of byAge.slice(0, all.length - max)) drop(env.storage, k);
  }
  function remove(key: string) {
    drop(env.storage, key);
    unwritten.delete(key);
  }

  async function itemOf(itemId: string, fresh: boolean): Promise<ItemDetail> {
    const have = items.get(itemId);
    if (have && !fresh) return have;
    try {
      const item = await env.api.item(itemId);
      items.set(itemId, item);
      return item;
    } catch (err) {
      if (env.isGone(err)) {
        forgetKept(env.storage, itemId, env.userId());
        for (const k of [...unwritten.keys()]) if (k.includes(`.${part(itemId)}.`)) unwritten.delete(k);
      }
      throw err;
    }
  }
  async function assistantOf(assistantId: string, fresh: boolean): Promise<Assistant | undefined> {
    if (fresh || !list.some((a) => a.id === assistantId)) list = askable((await env.api.assistants()).assistants);
    return list.find((a) => a.id === assistantId);
  }

  function view(item: ItemDetail, a: Assistant, key: string): Conversation {
    const kept = read(key);
    const f = flying.get(key);
    const turns: ThreadTurn[] = (kept?.turns ?? []).map((t) => ({ id: t.id, question: t.question, attempt: 1, status: "answered", answer: t.answer, failure: null, note_id: t.note_id }));
    if (f && !f.stopped) turns.push({ id: f.turn_id, question: f.question, attempt: 1, status: "pending", answer: null, failure: null, note_id: null });
    return {
      title: item.title,
      site: item.site ?? null,
      url: item.url ?? null,
      assistant: { id: a.id, name: a.name },
      made: isMade(a),
      // The core that only answers questions says with the item whether one can be asked now.
      unavailable: item.can_ask ? null : "assistant",
      original_available: true,
      turns,
      ...(!f && kept?.asking ? { draft: kept.asking } : {}),
    };
  }
  /** The view for a conversation whose item and assistant were read before (a question, an action). */
  async function again(itemId: string, assistantId: string): Promise<{ item: ItemDetail; a: Assistant; key: string }> {
    const [item, a] = await Promise.all([itemOf(itemId, false), assistantOf(assistantId, false)]);
    if (!a) throw new Error("no such assistant");
    return { item, a, key: keptKey(user(), itemId, assistantId) };
  }

  return {
    kept: "device",
    polls: false,

    async load(itemId, assistantId) {
      const me = user();
      const [item, all] = await Promise.all([itemOf(itemId, true), env.api.assistants()]);
      list = askable(all.assistants);
      // Asked last about this item, when nobody is named: the newest of what is kept. An assistant that is gone has no conversation.
      const mine = `${KEPT_PREFIX}${part(me)}.${part(itemId)}.`;
      const here = [...new Set([...keptKeys(env.storage), ...unwritten.keys()])]
        .filter((k) => k.startsWith(mine))
        .map((k) => ({ k, id: decodeURIComponent(k.slice(mine.length)), at: read(k)?.at ?? 0 }))
        .sort((x, y) => y.at - x.at);
      for (const c of here) if (!list.some((a) => a.id === c.id)) remove(c.k);
      const wanted = assistantId ?? here.find((c) => list.some((a) => a.id === c.id))?.id;
      const a = list.find((x) => x.id === wanted) ?? list.find((x) => !isMade(x));
      if (!a) throw new Error("no assistant to ask");
      return view(item, a, keptKey(me, itemId, a.id));
    },

    async send(itemId, assistantId, q) {
      const { item, a, key } = await again(itemId, assistantId);
      const before = read(key) ?? { at: env.now(), turns: [] };
      // The same question under the same id again: it was answered, nothing new is asked.
      if (before.turns.some((t) => t.id === q.turn_id)) return view(item, a, key);
      if (flying.has(key)) throw new Error("a question is already on its way");
      const mine = { turn_id: q.turn_id, question: q.question, ctl: new AbortController(), stopped: false };
      flying.set(key, mine);
      // Kept from now on only as the question that has no answer: a reload offers it again.
      write(key, { ...before, asking: q.question });
      const landed = () => {
        if (flying.get(key) === mine) flying.delete(key);
      };
      let answer: AskAnswer;
      try {
        answer = await env.api.ask(itemId, q.question, historyOf(before.turns, env.maxHistory()), {
          // The built-in assistant is whom the core asks when nobody is named (and a core from before custom assistants takes no name).
          ...(isMade(a) ? { assistant: a.id } : {}),
          signal: mine.ctl.signal,
        });
      } catch (err) {
        landed();
        // Stopped, or the conversation was cleared, while the question was on its way: that is not a failure.
        if (mine.stopped) return view(item, a, key);
        throw err;
      }
      landed();
      // Stopped or cleared while the answer was on its way: the answer is not kept.
      if (mine.stopped) return view(item, a, key);
      const now = read(key) ?? { at: 0, turns: [] };
      write(key, { at: env.now(), turns: [...now.turns, { id: q.turn_id, question: q.question, answer, at: env.now(), note_id: null }] });
      return view(item, a, key);
    },

    async act(itemId, assistantId, turn, action) {
      const { item, a, key } = await again(itemId, assistantId);
      if (action === "stop") {
        const f = flying.get(key);
        if (f?.turn_id === turn.id) {
          f.stopped = true;
          flying.delete(key);
          f.ctl.abort();
          // The user gave the question up: it is not offered again after a reload.
          const kept = read(key);
          if (kept?.asking !== undefined) write(key, { at: kept.at, turns: kept.turns });
        }
      } else if (action === "keep") {
        const kept = read(key);
        const t = kept?.turns.find((x) => x.id === turn.id);
        if (kept && t && !t.note_id) {
          const note = await env.api.pasteNote({
            title: item.title.slice(0, 200),
            body: `> ${env.noteQuestion(t.question.replace(/\s*\n\s*/g, " "))}\n\n${t.answer.answer}`,
            item_id: itemId,
            assistant_id: t.answer.assistant.id,
          });
          const now = read(key) ?? kept;
          write(key, { ...now, turns: now.turns.map((x) => (x.id === turn.id ? { ...x, note_id: note.id } : x)) });
        }
      }
      // "retry": a question without an answer is not kept here, so there is nothing to ask again.
      return view(item, a, key);
    },

    async clear(itemId, assistantId) {
      const { item, a, key } = await again(itemId, assistantId);
      const f = flying.get(key);
      if (f) {
        f.stopped = true;
        flying.delete(key);
        f.ctl.abort();
      }
      remove(key);
      return view(item, a, key);
    },
  };
}
