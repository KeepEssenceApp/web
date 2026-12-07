// web#92: a component that reads a store starts to listen in an effect, which runs after the page has been painted.
// A value written after the component drew and before that effect was never heard of: the rail's account line drew
// "Account", the settings answered with the email before the line listened, and the line stayed "Account".
//
// The hook is run for real here, with the library's own scheduling. `act` holds the effects back until its callback
// has returned, so "written after the drawing, before the effect" is an order the test sets, not a race it hopes for.
// The component draws nothing (it only records what it read), so no page is needed: the root is a plain object.
import { Fragment, h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createStore, useStore, type Store } from "../src/store";

/** What `render` is given to draw into. Nothing is drawn, so nothing of a page is asked of it. */
type Root = Parameters<typeof render>[1];
let root: Root;

beforeEach(() => {
  // `render` compares its target with `document`, which this environment does not have.
  vi.stubGlobal("document", {});
  root = {} as Root;
});
afterEach(() => {
  render(null, root);
  vi.unstubAllGlobals();
});

/** A component that reads `store` and writes down each value it drew. */
function reader<T>(store: Store<T>) {
  const drew: T[] = [];
  function Reader() {
    drew.push(useStore(store));
    return null;
  }
  return { drew, vnode: h(Reader, {}) };
}

test("a value written after the drawing and before the component listens is drawn (web#92)", async () => {
  const store = createStore<string | null>(null);
  const { drew, vnode } = reader(store);
  await act(() => {
    render(vnode, root);
    expect(drew).toEqual([null]);
    // The effect has not run: nobody listens yet.
    store.set("someone@example.com");
  });
  expect(drew).toEqual([null, "someone@example.com"]);
});

test("a function given to set in that gap is applied once, and its result is drawn", async () => {
  const store = createStore(0);
  const { drew, vnode } = reader(store);
  await act(() => {
    render(vnode, root);
    store.set((n) => n + 1);
  });
  expect(drew).toEqual([0, 1]);
  expect(store.get()).toBe(1);
});

test("nothing written in that gap: the component draws once", async () => {
  const store = createStore("same");
  const { drew, vnode } = reader(store);
  await act(() => {
    render(vnode, root);
  });
  expect(drew).toEqual(["same"]);
});

test("the same value written again in that gap: no second drawing", async () => {
  const store = createStore(false);
  const { drew, vnode } = reader(store);
  await act(() => {
    render(vnode, root);
    store.set(false);
  });
  expect(drew).toEqual([false]);
});

test("a value written once the component listens is drawn, as before", async () => {
  const store = createStore(0);
  const { drew, vnode } = reader(store);
  await act(() => {
    render(vnode, root);
  });
  await act(() => {
    store.set(1);
  });
  await act(() => {
    store.set(2);
  });
  expect(drew).toEqual([0, 1, 2]);
});

test("written in the gap and again later: each is drawn, none twice", async () => {
  const store = createStore("a");
  const { drew, vnode } = reader(store);
  await act(() => {
    render(vnode, root);
    store.set("b");
  });
  await act(() => {
    store.set("c");
  });
  expect(drew).toEqual(["a", "b", "c"]);
});

test("two components on one store both draw a value written before either listens", async () => {
  const store = createStore<string | null>(null);
  const one = reader(store);
  const two = reader(store);
  await act(() => {
    render(h(Fragment, {}, one.vnode, two.vnode), root);
    store.set("x");
  });
  expect(one.drew).toEqual([null, "x"]);
  expect(two.drew).toEqual([null, "x"]);
});

test("a component that has gone no longer listens", async () => {
  const store = createStore(0);
  const { drew, vnode } = reader(store);
  await act(() => {
    render(vnode, root);
  });
  await act(() => {
    render(null, root);
  });
  await act(() => {
    store.set(1);
  });
  expect(drew).toEqual([0]);
});
