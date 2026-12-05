// project#4: where the conversation about an item is read and written. The page talks to one interface; behind it the
// conversation is kept by the core, or (for a core that keeps none) in this browser. Checked here without a page: which
// store an item gets, what the browser-kept one keeps and sends, and what removes it.
import { describe, expect, it } from "vitest";
import { coreStore, deviceStore, forgetKept, KEPT_MAX, KEPT_PREFIX, keptKey, storeFor, wipeKept, type DeviceEnv, type Kept } from "../src/conversation";
import { askable, hasCaughtUp, isMade, shownTurns, type InFlight } from "../src/thread-turns";
import type { AskAnswer, AskTurn, Assistant, ItemDetail, ItemThread, ThreadTurn } from "../src/types";

/** A stand-in for the browser's storage: the same five things, and it can be made to refuse writes. */
function memory(limit = Infinity) {
  const map = new Map<string, string>();
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem(k: string, v: string) {
      if (!map.has(k) && map.size >= limit) throw new Error("QuotaExceededError");
      map.set(k, v);
    },
    removeItem: (k: string) => void map.delete(k),
  };
}

const BUILT_IN: Assistant = { id: "as_builtin", name: "内置助手", kind: "scheduled", steps: ["analysis", "digest"], built_in: true, instructions: null };
const CUSTOM: Assistant = { id: "as_made", name: "条理君", kind: "chat", steps: [], built_in: false, instructions: "先给结论。" };
const CONNECTED: Assistant = { id: "as_adu", name: "阿读", kind: "scheduled", steps: ["analysis"], built_in: false, instructions: null };
const ITEM = { id: "it_1", kind: "link", title: "租约与认领", site: "blog.example.dev", url: "https://blog.example.dev/leases", created_at: "2026-11-30T00:00:00Z", stage: "analysed", can_ask: true } as ItemDetail;

class Gone extends Error {}

/** A core that only answers questions: it records what it was asked, and answers when told to (or at once). */
function world(opts: { storage?: ReturnType<typeof memory>; assistants?: Assistant[]; user?: string | null } = {}) {
  const storage = opts.storage ?? memory();
  const asked: { id: string; question: string; history: AskTurn[]; assistant?: string }[] = [];
  const notes: { title: string; body: string; item_id?: string; assistant_id?: string }[] = [];
  const state = { clock: 1000, item: ITEM as ItemDetail | null, assistants: opts.assistants ?? [BUILT_IN, CONNECTED], user: opts.user === undefined ? "u_1" : opts.user, hold: null as null | Promise<void>, fail: null as null | Error };
  const env: DeviceEnv = {
    storage,
    userId: () => state.user,
    now: () => ++state.clock,
    maxHistory: () => 4,
    noteQuestion: (q) => `问：${q}`,
    isGone: (err) => err instanceof Gone,
    api: {
      item: async () => state.item ?? Promise.reject(new Gone()),
      assistants: async () => ({ assistants: state.assistants }),
      async ask(id, question, history, o = {}) {
        asked.push({ id, question, history, ...(o.assistant ? { assistant: o.assistant } : {}) });
        const n = asked.length;
        if (state.hold) {
          await new Promise<void>((resolve, reject) => {
            o.signal?.addEventListener("abort", () => reject(new Error("aborted")));
            void state.hold!.then(resolve);
          });
        }
        if (state.fail) throw state.fail;
        const who = state.assistants.find((a) => a.id === o.assistant) ?? BUILT_IN;
        return { answer: `a${n}`, assistant: { id: who.id, name: who.name }, read: { analysis: true, deep_read: false, rules: false, preference: false, notes: [] }, left_today: 50 - n } satisfies AskAnswer;
      },
      async pasteNote(body) {
        notes.push(body);
        return { id: `n_${notes.length}` };
      },
    },
  };
  return { store: deviceStore(env), storage, asked, notes, state };
}
const q = (n: number, after: string | null = null) => ({ turn_id: `turn-id-number-${String(n).padStart(4, "0")}`, after, question: `q${n}` });
const kept = (storage: ReturnType<typeof memory>, key: string) => JSON.parse(storage.map.get(key)!) as Kept;

describe("which store an item's conversation has", () => {
  const stores = { core: coreStore({} as never), device: world().store };
  it("is the core's when the core keeps conversations, whether or not a question can be asked now", () => {
    expect(storeFor({ can_chat: true, can_ask: true }, stores)).toBe(stores.core);
    expect(storeFor({ can_chat: true, can_ask: false }, stores)).toBe(stores.core);
  });
  it("is this browser's when the core only answers questions, and none when nothing can be asked", () => {
    expect(storeFor({ can_ask: true }, stores)).toBe(stores.device);
    expect(storeFor({ can_ask: false }, stores)).toBeNull();
    expect(storeFor({}, stores)).toBeNull();
    // A core that keeps conversations and says this item has nothing to go on: no conversation, not a fall back to the browser.
    expect(storeFor({ can_chat: false, can_ask: false }, stores)).toBeNull();
  });
  it("says where it keeps the conversation and whether it can be asked what came of a question", () => {
    expect([stores.core.kept, stores.core.polls]).toEqual(["core", true]);
    expect([stores.device.kept, stores.device.polls]).toEqual(["device", false]);
  });
});

describe("a conversation the core keeps", () => {
  it("is the contract's thread operations, with the assistant named", async () => {
    const calls: unknown[][] = [];
    const view = { title: "t", site: null, url: null, assistant: { id: "as_builtin", name: "内置助手" }, unavailable: null, original_available: true, turns: [] } satisfies ItemThread;
    const store = coreStore({
      itemThread: async (...a) => (calls.push(["get", ...a]), view),
      sendThreadQuestion: async (...a) => (calls.push(["send", ...a]), view),
      updateThreadTurn: async (...a) => (calls.push(["turn", ...a]), view),
      clearThread: async (...a) => (calls.push(["clear", ...a]), view),
    });
    await store.load("it_1");
    await store.load("it_1", "as_made");
    await store.send("it_1", "as_made", q(1));
    await store.act("it_1", "as_made", { id: "turn-x", attempt: 2 }, "stop");
    await store.clear("it_1", "as_made");
    expect(calls).toEqual([
      ["get", "it_1", undefined],
      ["get", "it_1", "as_made"],
      ["send", "it_1", { ...q(1), assistant: "as_made" }],
      ["turn", "it_1", { id: "turn-x", attempt: 2 }, "stop"],
      ["clear", "it_1", "as_made"],
    ]);
  });
});

describe("a conversation this browser keeps", () => {
  it("starts empty, with the built-in assistant, and takes the item's own title and address", async () => {
    const { store, storage } = world();
    const v = await store.load("it_1");
    expect(v).toEqual({ title: "租约与认领", site: "blog.example.dev", url: "https://blog.example.dev/leases", assistant: { id: "as_builtin", name: "内置助手" }, made: false, unavailable: null, original_available: true, turns: [] });
    expect(storage.map.size).toBe(0);
  });

  it("keeps each answered question under the account, the item and the assistant, and sends the kept turns as the history", async () => {
    const { store, storage, asked } = world();
    await store.load("it_1");
    const one = await store.send("it_1", "as_builtin", q(1));
    expect(one.turns).toEqual([{ id: q(1).turn_id, question: "q1", attempt: 1, status: "answered", answer: expect.objectContaining({ answer: "a1" }), failure: null, note_id: null }]);
    const two = await store.send("it_1", "as_builtin", q(2, q(1).turn_id));
    expect(two.turns.map((t) => [t.question, t.answer?.answer])).toEqual([["q1", "a1"], ["q2", "a2"]]);
    expect(asked.map((a) => [a.question, a.history, a.assistant])).toEqual([
      ["q1", [], undefined],
      ["q2", [{ role: "user", text: "q1" }, { role: "assistant", text: "a1" }], undefined],
    ]);
    const key = keptKey("u_1", "it_1", "as_builtin");
    expect([...storage.map.keys()]).toEqual([key]);
    expect(key).toBe("ke.chat.v1.u_1.it_1.as_builtin");
    // Only what was asked and answered, when, and the note it was kept as: nothing of what the model was given.
    expect(kept(storage, key).turns.map((t) => Object.keys(t).sort())).toEqual([["answer", "at", "id", "note_id", "question"], ["answer", "at", "id", "note_id", "question"]]);
    expect(kept(storage, key).asking).toBeUndefined();
    // Another page (a reload) reads the same conversation.
    const again = world({ storage });
    expect((await again.store.load("it_1")).turns.map((t) => t.question)).toEqual(["q1", "q2"]);
  });

  it("sends no more earlier turns than the core takes, oldest dropped, and keeps them all", async () => {
    const { store, asked, storage } = world();
    await store.load("it_1");
    for (let n = 1; n <= 4; n++) await store.send("it_1", "as_builtin", q(n));
    expect(asked[3].history.map((h) => h.text)).toEqual(["q2", "a2", "q3", "a3"]);
    expect(kept(storage, keptKey("u_1", "it_1", "as_builtin")).turns).toHaveLength(4);
  });

  it("asks the same question under the same id only once", async () => {
    const { store, asked } = world();
    await store.load("it_1");
    await store.send("it_1", "as_builtin", q(1));
    const again = await store.send("it_1", "as_builtin", q(1));
    expect(asked).toHaveLength(1);
    expect(again.turns).toHaveLength(1);
  });

  it("a custom assistant has its own conversation, is named with the question, and signs its answers; the built-in one is not named", async () => {
    const { store, asked, storage } = world({ assistants: [CONNECTED, CUSTOM, BUILT_IN] });
    await store.load("it_1");
    await store.send("it_1", "as_builtin", q(1));
    const other = await store.load("it_1", "as_made");
    expect([other.assistant, other.turns]).toEqual([{ id: "as_made", name: "条理君" }, []]);
    const answered = await store.send("it_1", "as_made", q(2));
    expect(answered.turns.map((t) => t.answer?.assistant.name)).toEqual(["条理君"]);
    expect(asked.map((a) => [a.question, a.assistant, a.history.length])).toEqual([["q1", undefined, 0], ["q2", "as_made", 0]]);
    expect([...storage.map.keys()].sort()).toEqual([keptKey("u_1", "it_1", "as_builtin"), keptKey("u_1", "it_1", "as_made")]);
    // Without a name, the conversation is the one asked last about this item.
    expect((await store.load("it_1")).assistant.id).toBe("as_made");
    // A connected assistant cannot be asked here: naming it gives the built-in one's conversation.
    expect((await store.load("it_1", "as_adu")).assistant.id).toBe("as_builtin");
  });

  // web#60: the document of a conversation names the assistant when it is one the user made. The page takes that from
  // the conversation, not from its own list of who can be asked, which may come later or not at all.
  it("says with every view whether the conversation is with an assistant the user made", async () => {
    const { store } = world({ assistants: [BUILT_IN, CONNECTED, CUSTOM] });
    expect((await store.load("it_1")).made).toBe(false);
    expect((await store.load("it_1", "as_builtin")).made).toBe(false);
    expect((await store.load("it_1", "as_made")).made).toBe(true);
    const asked = await store.send("it_1", "as_made", q(1));
    expect([asked.assistant.id, asked.made]).toEqual(["as_made", true]);
    expect((await store.act("it_1", "as_made", { id: q(1).turn_id, attempt: 1 }, "keep")).made).toBe(true);
    // Come back to without a name, it is the one asked last: still said to be one the user made.
    const back = await store.load("it_1");
    expect([back.assistant.id, back.made, back.turns.length]).toEqual(["as_made", true, 1]);
    expect((await store.clear("it_1", "as_made")).made).toBe(true);
    // A connected assistant cannot be asked here: naming it gives the built-in one's conversation, which is not a made one's.
    expect((await store.load("it_1", "as_adu")).made).toBe(false);
  });

  it("drops the conversation with a custom assistant that is gone, and goes back to the built-in one", async () => {
    const { store, storage, state } = world({ assistants: [BUILT_IN, CUSTOM] });
    await store.load("it_1", "as_made");
    await store.send("it_1", "as_made", q(1));
    state.assistants = [BUILT_IN];
    const v = await store.load("it_1");
    expect([v.assistant.id, v.turns]).toEqual(["as_builtin", []]);
    expect(storage.map.size).toBe(0);
  });

  it("shows a question as waiting while it is on its way, and keeps it only as the question to offer again", async () => {
    const { store, storage, state } = world();
    await store.load("it_1");
    let release = () => {};
    state.hold = new Promise<void>((r) => (release = r));
    const sending = store.send("it_1", "as_builtin", q(1));
    await Promise.resolve();
    await Promise.resolve();
    const during = await store.load("it_1", "as_builtin");
    expect(during.turns).toEqual([{ id: q(1).turn_id, question: "q1", attempt: 1, status: "pending", answer: null, failure: null, note_id: null }]);
    expect(during.draft).toBeUndefined();
    expect(kept(storage, keptKey("u_1", "it_1", "as_builtin"))).toMatchObject({ turns: [], asking: "q1" });
    // A page that was reloaded meanwhile has no wait to show: the question is offered again in the box, and that is all.
    const reloaded = await world({ storage }).store.load("it_1");
    expect([reloaded.turns, reloaded.draft]).toEqual([[], "q1"]);
    release();
    expect((await sending).turns.map((t) => t.status)).toEqual(["answered"]);
    expect(kept(storage, keptKey("u_1", "it_1", "as_builtin")).asking).toBeUndefined();
  });

  it("a stopped question is given up: the request is aborted, its answer is never kept, and it is not offered again", async () => {
    const { store, storage, state } = world();
    await store.load("it_1");
    await store.send("it_1", "as_builtin", q(1));
    state.hold = new Promise<void>(() => {});
    const sending = store.send("it_1", "as_builtin", q(2, q(1).turn_id));
    await Promise.resolve();
    await Promise.resolve();
    const after = await store.act("it_1", "as_builtin", { id: q(2).turn_id, attempt: 1 }, "stop");
    expect(after.turns.map((t) => t.question)).toEqual(["q1"]);
    // The send comes back as the conversation without the question, not as a failure.
    expect((await sending).turns.map((t) => t.question)).toEqual(["q1"]);
    expect(kept(storage, keptKey("u_1", "it_1", "as_builtin"))).toMatchObject({ turns: [{ question: "q1" }] });
    expect(kept(storage, keptKey("u_1", "it_1", "as_builtin")).asking).toBeUndefined();
    expect((await world({ storage }).store.load("it_1")).draft).toBeUndefined();
  });

  it("a question that fails is not kept as a turn; the failure is the caller's to show, and the question is offered again", async () => {
    const { store, storage, state } = world();
    await store.load("it_1");
    state.fail = new Error("no answer");
    await expect(store.send("it_1", "as_builtin", q(1))).rejects.toThrow("no answer");
    const v = await store.load("it_1");
    expect([v.turns, v.draft]).toEqual([[], "q1"]);
    state.fail = null;
    expect((await store.send("it_1", "as_builtin", q(1))).turns.map((t) => t.status)).toEqual(["answered"]);
    expect(kept(storage, keptKey("u_1", "it_1", "as_builtin")).asking).toBeUndefined();
    // "Ask again" has nothing to act on here: it changes nothing.
    expect((await store.act("it_1", "as_builtin", { id: q(1).turn_id, attempt: 1 }, "retry")).turns).toHaveLength(1);
  });

  it("keeps an answer as a note of the item, signed by who answered, once", async () => {
    const { store, storage, notes } = world();
    await store.load("it_1");
    await store.send("it_1", "as_builtin", { ...q(1), question: "第一行\n 第二行" });
    const v = await store.act("it_1", "as_builtin", { id: q(1).turn_id, attempt: 1 }, "keep");
    expect(v.turns[0].note_id).toBe("n_1");
    expect(notes).toEqual([{ title: "租约与认领", body: "> 问：第一行 第二行\n\na1", item_id: "it_1", assistant_id: "as_builtin" }]);
    await store.act("it_1", "as_builtin", { id: q(1).turn_id, attempt: 1 }, "keep");
    expect(notes).toHaveLength(1);
    expect(kept(storage, keptKey("u_1", "it_1", "as_builtin")).turns[0].note_id).toBe("n_1");
  });

  it("a new conversation removes what was kept, drops a question still on its way, and leaves the other assistant's alone", async () => {
    const { store, storage, state } = world({ assistants: [BUILT_IN, CUSTOM] });
    await store.load("it_1");
    await store.send("it_1", "as_builtin", q(1));
    await store.send("it_1", "as_made", q(2));
    state.hold = new Promise<void>(() => {});
    const sending = store.send("it_1", "as_builtin", q(3, q(1).turn_id));
    await Promise.resolve();
    await Promise.resolve();
    const cleared = await store.clear("it_1", "as_builtin");
    expect(cleared.turns).toEqual([]);
    expect((await sending).turns).toEqual([]);
    expect([...storage.map.keys()]).toEqual([keptKey("u_1", "it_1", "as_made")]);
    const reloaded = await world({ storage, assistants: [BUILT_IN, CUSTOM] }).store.load("it_1", "as_builtin");
    expect([reloaded.turns, reloaded.draft]).toEqual([[], undefined]);
  });

  it("says a question cannot be asked now when the core says so with the item", async () => {
    const { store, state } = world();
    state.item = { ...ITEM, can_ask: false };
    expect((await store.load("it_1")).unavailable).toBe("assistant");
  });

  it("forgets what it kept about an item the core says is gone", async () => {
    const { store, storage, state } = world();
    await store.load("it_1");
    await store.send("it_1", "as_builtin", q(1));
    storage.setItem(keptKey("u_1", "it_2", "as_builtin"), JSON.stringify({ at: 1, turns: [] }));
    state.item = null;
    await expect(store.load("it_1")).rejects.toBeInstanceOf(Gone);
    expect([...storage.map.keys()]).toEqual([keptKey("u_1", "it_2", "as_builtin")]);
  });

  it("keeps nothing without an account", async () => {
    const { store, storage } = world({ user: null });
    await expect(store.load("it_1")).rejects.toThrow();
    expect(storage.map.size).toBe(0);
  });

  it(`keeps no more than ${KEPT_MAX} conversations: the ones asked longest ago go first`, async () => {
    const { store, storage } = world();
    for (let n = 0; n < KEPT_MAX; n++) storage.setItem(keptKey("u_1", `old_${n}`, "as_builtin"), JSON.stringify({ at: n + 1, turns: [] }));
    await store.load("it_1");
    await store.send("it_1", "as_builtin", q(1));
    const keys = [...storage.map.keys()];
    expect(keys).toHaveLength(KEPT_MAX);
    expect(keys).toContain(keptKey("u_1", "it_1", "as_builtin"));
    expect(keys).not.toContain(keptKey("u_1", "old_0", "as_builtin"));
    expect(keys).toContain(keptKey("u_1", "old_1", "as_builtin"));
  });

  it("still shows the conversation on this page when the browser refuses to store it", async () => {
    const storage = memory(0);
    const { store } = world({ storage });
    await store.load("it_1");
    const v = await store.send("it_1", "as_builtin", q(1));
    expect(v.turns.map((t) => t.status)).toEqual(["answered"]);
    expect((await store.load("it_1")).turns).toHaveLength(1);
    expect(storage.map.size).toBe(0);
  });
});

describe("what removes the conversations this browser kept", () => {
  const seed = () => {
    const storage = memory();
    for (const k of [keptKey("u_1", "it_1", "as_builtin"), keptKey("u_1", "it_1", "as_made"), keptKey("u_1", "it_2", "as_builtin"), keptKey("u_2", "it_1", "as_builtin")]) storage.setItem(k, "{}");
    storage.setItem("ke.credential", "kd_x");
    storage.setItem("ke.lang", "zh");
    return storage;
  };
  it("signing out removes every one of them, and nothing else", () => {
    const storage = seed();
    wipeKept(storage);
    expect([...storage.map.keys()].sort()).toEqual(["ke.credential", "ke.lang"]);
  });
  it("an item that is gone takes the conversations about it: this account's, or everybody's when the account is not known", () => {
    const mine = seed();
    forgetKept(mine, "it_1", "u_1");
    expect([...mine.map.keys()].filter((k) => k.startsWith(KEPT_PREFIX)).sort()).toEqual([keptKey("u_1", "it_2", "as_builtin"), keptKey("u_2", "it_1", "as_builtin")].sort());
    const all = seed();
    forgetKept(all, "it_1");
    expect([...all.map.keys()].filter((k) => k.startsWith(KEPT_PREFIX))).toEqual([keptKey("u_1", "it_2", "as_builtin")]);
  });
  it("keys keep their three parts apart whatever the ids hold", () => {
    expect(keptKey("u.1", "it 1", "as/1")).toBe("ke.chat.v1.u%2E1.it%201.as%2F1");
    const storage = memory();
    storage.setItem(keptKey("u_1", "it_1.x", "as_builtin"), "{}");
    forgetKept(storage, "it_1", "u_1");
    expect(storage.map.size).toBe(1);
  });
});

describe("what the page shows while a question is on its way", () => {
  const turn = (id: string, status: ThreadTurn["status"], attempt = 1): ThreadTurn => ({ id, question: `q-${id}`, attempt, status, answer: null, failure: null, note_id: null });
  const flight = (turn_id: string, attempt = 1): InFlight => ({ turn_id, attempt, question: "asked now", after: null, assistant: "as_builtin" });
  it("is the store's turns when nothing is on its way", () => {
    const turns = [turn("a", "answered")];
    expect(shownTurns(turns, null)).toBe(turns);
    expect(hasCaughtUp(turns, null)).toBe(true);
  });
  it("adds a new question as waiting at the end until the store's turns have it", () => {
    const turns = [turn("a", "answered")];
    expect(shownTurns(turns, flight("b")).map((t) => [t.id, t.status, t.question])).toEqual([["a", "answered", "q-a"], ["b", "pending", "asked now"]]);
    expect(hasCaughtUp(turns, flight("b"))).toBe(false);
    const caught = [...turns, turn("b", "pending")];
    expect(shownTurns(caught, flight("b"))).toBe(caught);
    expect(hasCaughtUp(caught, flight("b"))).toBe(true);
  });
  it("shows a question asked again as waiting in its place until the store knows of the new asking", () => {
    const turns = [turn("a", "answered"), turn("b", "failed", 1)];
    expect(shownTurns(turns, flight("b", 2)).map((t) => [t.id, t.status, t.attempt, t.question])).toEqual([["a", "answered", 1, "q-a"], ["b", "pending", 2, "q-b"]]);
    expect(hasCaughtUp(turns, flight("b", 2))).toBe(false);
    expect(hasCaughtUp([turn("a", "answered"), turn("b", "pending", 2)], flight("b", 2))).toBe(true);
  });
});

describe("who can be asked about an item in the product", () => {
  it("is the built-in assistant first, then the custom ones; a connected assistant is not among them", () => {
    expect(askable([CONNECTED, CUSTOM, BUILT_IN]).map((a) => a.id)).toEqual(["as_builtin", "as_made"]);
    expect([isMade(CUSTOM), isMade(BUILT_IN), isMade(CONNECTED), isMade({})]).toEqual([true, false, false, false]);
  });
});
