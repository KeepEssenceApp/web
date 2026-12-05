// web#150: when the item under "saved" is read again for the page's title, what a reading says, and how the list on the
// same page gets the title. `e2e/web-150.spec.ts` has the page.
import { describe, expect, it } from "vitest";
import { READ_EVERY_MS, READ_FOR_MS, READ_UNTIL_AGE_MS, mayGetTitle, namedBySite, readingSays, tooOld, withTitlesRead } from "../src/saved-title";

const now = Date.parse("2026-12-06T10:00:00Z");
const ago = (ms: number) => new Date(now - ms).toISOString();
const link = (more: Record<string, unknown> = {}) => ({ kind: "link", title: "blog.example.org", site: "blog.example.org", url: "https://www.blog.example.org/a/b", created_at: ago(5000), content_unavailable: false, video_state: null, ...more });

describe("web#150: a link called by its site", () => {
  it("its title is its site, or the host of its address, with or without www.", () => {
    expect(namedBySite(link())).toBe(true);
    expect(namedBySite(link({ title: "www.blog.example.org" }))).toBe(true);
    expect(namedBySite(link({ site: "www.blog.example.org" }))).toBe(true);
    expect(namedBySite(link({ title: " Blog.Example.org " }))).toBe(true);
    // The site is the page's own name by now, the title is still the host.
    expect(namedBySite(link({ site: "The Blog" }))).toBe(true);
    expect(namedBySite(link({ site: null }))).toBe(true);
    expect(namedBySite(link({ title: "blog.example.org:8443", site: null, url: "https://blog.example.org:8443/x" }))).toBe(true);
  });

  it("not a link with a title of its own, not one with no title, not another kind, and an address that cannot be read decides nothing", () => {
    expect(namedBySite(link({ title: "How to brew tea" }))).toBe(false);
    expect(namedBySite(link({ title: "" }))).toBe(false);
    expect(namedBySite(link({ title: "  " }))).toBe(false);
    expect(namedBySite(link({ kind: "text" }))).toBe(false);
    expect(namedBySite(link({ kind: "image", title: "图片", site: null, url: null }))).toBe(false);
    expect(namedBySite(link({ title: "other.example.org", site: null, url: "not an address" }))).toBe(false);
    expect(namedBySite(link({ title: "other.example.org" }))).toBe(false);
  });
});

describe("web#150: whether the page's title may still come", () => {
  it("a link called by its site, saved less than ten minutes ago", () => {
    expect(READ_UNTIL_AGE_MS).toBe(10 * 60000);
    expect(mayGetTitle(link(), now)).toBe(true);
    expect(mayGetTitle(link({ created_at: ago(READ_UNTIL_AGE_MS - 1) }), now)).toBe(true);
    // The core's clock a little ahead of the page's.
    expect(mayGetTitle(link({ created_at: ago(-3000) }), now)).toBe(true);
  });

  it("not when the core has given the page up, when the item has a video, or at ten minutes", () => {
    expect(mayGetTitle(link({ content_unavailable: true }), now)).toBe(false);
    for (const video_state of ["reading", "read", "too_long", "unavailable"]) expect(mayGetTitle(link({ video_state }), now)).toBe(false);
    expect(mayGetTitle(link({ created_at: ago(READ_UNTIL_AGE_MS) }), now)).toBe(false);
    expect(mayGetTitle(link({ created_at: ago(3600000) }), now)).toBe(false);
    expect(mayGetTitle(link({ created_at: "no time" }), now)).toBe(false);
    expect(tooOld(link({ created_at: undefined }), now)).toBe(true);
  });

  it("not an item that has a title already, or that is no link", () => {
    expect(mayGetTitle(link({ title: "How to brew tea" }), now)).toBe(false);
    expect(mayGetTitle(link({ kind: "image" }), now)).toBe(false);
  });

  it("read every few seconds for a minute", () => {
    expect(READ_EVERY_MS).toBe(2500);
    expect(READ_FOR_MS).toBe(60000);
  });
});

describe("web#150: what a later reading says", () => {
  const first = link();
  it("another title: taken, whatever else the item says, and not compared with its site", () => {
    expect(readingSays(first, link({ title: "How to brew tea" }))).toBe("title");
    // The core put the page's own site in at the same moment, and it may be what the title is.
    expect(readingSays(first, link({ title: "The Blog", site: "The Blog" }))).toBe("title");
    // A page of which only the shell came back: its title is kept, and it has no content.
    expect(readingSays(first, link({ title: "A slow page", content_unavailable: true }))).toBe("title");
    expect(readingSays(first, link({ title: "阳台上的薄荷", video_state: "reading" }))).toBe("title");
  });

  it("the same title and the core has finished with the page: no title will come", () => {
    expect(readingSays(first, link({ content_unavailable: true }))).toBe("nothing");
    for (const video_state of ["reading", "read", "too_long", "unavailable"]) expect(readingSays(first, link({ video_state }))).toBe("nothing");
  });

  it("the same title and neither: wait; the stage says nothing", () => {
    expect(readingSays(first, link())).toBe("wait");
    for (const stage of ["saved", "triaged", "analysed"]) expect(readingSays(first, link({ stage }))).toBe("wait");
    expect(readingSays(first, link({ site: "The Blog" }))).toBe("wait");
  });
});

describe("web#150: the list on the same page", () => {
  const items = [
    { id: "a", title: "one", site: "x.example" },
    { id: "b", title: "blog.example.org", site: "blog.example.org" },
    { id: "c", title: "three", site: null },
  ];
  it("has the title that was read, in the same place; everything else as it was", () => {
    const out = withTitlesRead(items, { b: { from: "blog.example.org", title: "How to brew tea", site: "The Blog" } });
    expect(out.map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(out[1]).toEqual({ id: "b", title: "How to brew tea", site: "The Blog" });
    expect(out[0]).toBe(items[0]);
    expect(out[2]).toBe(items[2]);
    // Nothing was said of the site: the item's own stays.
    expect(withTitlesRead(items, { b: { from: "blog.example.org", title: "T" } })[1].site).toBe("blog.example.org");
  });

  it("a list that was read later and has another name is left as it is; with nothing to put in, the same list is given back", () => {
    const later = [{ id: "b", title: "A newer title", site: "The Blog" }];
    expect(withTitlesRead(later, { b: { from: "blog.example.org", title: "How to brew tea" } })).toBe(later);
    expect(withTitlesRead(items, {})).toBe(items);
    expect(withTitlesRead(items, { z: { from: "one", title: "T" } })).toBe(items);
  });
});
