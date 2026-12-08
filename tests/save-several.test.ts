// One save carries a page and a copied text, and a second press adds a picture of the screen (spec#44, read in
// `contract/save-several.md` of the spec repository). The personal iPhone shortcut is written and tested against the fake
// core of this repository (`dev/fake-core.mjs`), so the fake has to answer as the contract says. Its own request handler is
// called here, in this process; nothing listens on a port. Every text and address below is made up.
import crypto from "node:crypto";
import { Readable } from "node:stream";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { read } from "./helpers";

/** The fake core starts a server when it is loaded. Here it is handed a server that keeps the handler and never listens. */
type Handler = (req: unknown, res: unknown) => Promise<void>;
const fake = vi.hoisted(() => ({ handler: null as null | ((req: unknown, res: unknown) => Promise<void>) }));
vi.mock("node:http", () => {
  const createServer = (handler: Handler) => {
    fake.handler = handler;
    return { listen: () => undefined };
  };
  return { default: { createServer }, createServer };
});

type Json = Record<string, any>;
interface Answer {
  status: number;
  body: Json;
}
let keys = 0;

/** One request to the fake core's handler. A body that is bytes goes as it is; anything else as JSON. */
async function call(method: string, path: string, credential?: string, body?: unknown, key?: string): Promise<Answer> {
  if (!fake.handler) throw new Error("the fake core is not loaded");
  const raw = body instanceof Uint8Array ? Buffer.from(body) : body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers: Record<string, string> = { host: "core.test", "accept-language": "zh" };
  if (credential) headers.authorization = `Bearer ${credential}`;
  if (raw) headers["content-type"] = body instanceof Uint8Array ? "image/jpeg" : "application/json";
  if (method !== "GET") headers["idempotency-key"] = key ?? `save-several-${++keys}`;
  const req = Object.assign(Readable.from(raw ? [raw] : []), { method, url: path, headers });
  return new Promise<Answer>((resolve, reject) => {
    let status = 200;
    const res = {
      writeHead(s: number) {
        status = s;
      },
      end(data?: Buffer) {
        resolve({ status, body: data?.length ? (JSON.parse(data.toString("utf8")) as Json) : {} });
      },
    };
    fake.handler!(req, res).catch(reject);
  });
}

const sha = (text: string | Uint8Array) => crypto.createHash("sha256").update(text).digest("hex");
const MINUTE = 60_000;
const PAGE = "https://example.com/save-several/a";
const OTHER = "https://example.com/save-several/b";
const COPIED = "拷下来的一段字，合成的。\n第二行 😀";

/** The credential of the browser that signed in (manage tier), and one of a shortcut that may only save. */
let manager: string;
let phone: string;
async function saveOnly(name = "iPhone · 快捷指令"): Promise<string> {
  const asked = await call("POST", "/v1/device-codes", undefined, { device_name: name, client: "shortcut", requested_tier: "save" });
  expect((await call("POST", `/v1/device-codes/${asked.body.code}/approve`, manager, {})).status).toBe(200);
  const polled = await call("GET", `/v1/device-codes/${asked.body.code}`, asked.body.poll_secret);
  return polled.body.grant.credential as string;
}

const save = (body: Json, credential = phone) => call("POST", "/v1/items", credential, { entry: "ios-shortcut", ...body });
const add = (id: string, body: Json, credential = phone) => call("POST", `/v1/items/${id}/attachments`, credential, body);
const me = async (credential = phone) => (await call("GET", "/v1/devices/me", credential)).body.device as Json;
const detail = async (id: string) => (await call("GET", `/v1/items/${id}`, manager)).body;
const state = async () => (await call("GET", "/__test/state")).body;
const later = (minutes: number) => call("POST", "/__test/clock", undefined, { ms: minutes * MINUTE });

/** A picture, uploaded the way a client does it (ask, put, complete). Returns its id. */
async function picture(words = "a made-up screen", type = "image/jpeg"): Promise<string> {
  const bytes = new TextEncoder().encode(`ÿØ ${words}`);
  const asked = await call("POST", "/v1/assets", phone, { sha256: sha(bytes), bytes: bytes.length, content_type: type });
  expect(asked.body.status).toBe("upload");
  const address = new URL(asked.body.upload_url as string);
  expect((await call("PUT", address.pathname + address.search, undefined, bytes)).status).toBe(204);
  expect((await call("POST", `/v1/assets/${asked.body.asset_id}/complete`, phone)).status).toBe(204);
  return asked.body.asset_id as string;
}

beforeAll(async () => {
  const script = "../dev/fake-core.mjs";
  await import(/* @vite-ignore */ script);
});
beforeEach(async () => {
  expect((await call("POST", "/__test/reset", undefined, {})).status).toBe(200);
  const signedIn = await call("POST", "/v1/auth/sessions", undefined, { email: "reader@example.com", code: "246810", device_name: "save-several", client: "web", timezone: "Asia/Shanghai" });
  manager = signedIn.body.credential as string;
  phone = await saveOnly();
});

describe("the fingerprint of a copied text", () => {
  it("is the SHA-256 of the text's UTF-8 bytes, for every sample of the contract, and the fake hands out the same samples", async () => {
    const samples = [...read("contract/openapi.yaml").matchAll(/^ {6}- \{ text: (".*"), clip_key: "([0-9a-f]{64})" \} # gitleaks:allow$/gm)].map((m) => ({ text: JSON.parse(m[1]) as string, clip_key: m[2] }));
    expect(samples.length).toBe(4);
    for (const s of samples) expect(sha(s.text), s.text).toBe(s.clip_key);
    const meta = (await call("GET", "/v1/meta")).body;
    expect(meta.shared_rules.clip_key.samples).toEqual(samples);
    for (const name of ["clip_text_max_chars", "attach_window_minutes", "item_attachments_max"]) {
      const written = read("contract/openapi.yaml").match(new RegExp(`^  ${name}: (\\d+)$`, "m"));
      expect(meta.limits[name], name).toBe(Number(written![1]));
    }
  });
});

describe("a page and a copied text in one run", () => {
  it("a new link and a text not seen: saved and wanted; the text goes into that item and the device's last save stays the link's", async () => {
    const saved = await save({ kind: "link", url: PAGE, clip_key: sha(COPIED) });
    expect(saved).toMatchObject({ status: 201, body: { status: "saved", clip: "wanted" } });
    expect(saved.body).not.toHaveProperty("attach_to");
    const before = (await me()).last_save;
    expect(before).toMatchObject({ result: "saved", kind: "link", item_id: saved.body.item_id });
    await later(2);
    const added = await add(saved.body.item_id, { clip_text: COPIED });
    expect(added).toEqual({ status: 201, body: { item_id: saved.body.item_id, status: "added" } });
    const item = await detail(saved.body.item_id);
    expect(item.clip_text).toBe(COPIED);
    expect(item.body).toBeNull();
    expect((await me()).last_save).toEqual(before);
    expect((await state()).counts.today).toBe(8);
  });

  it("the same text with another new link: already, nothing is sent and that item carries no copied text", async () => {
    const first = await save({ kind: "link", url: PAGE, clip_key: sha(COPIED) });
    await add(first.body.item_id, { clip_text: COPIED });
    const second = await save({ kind: "link", url: OTHER, clip_key: sha(COPIED) });
    expect(second).toMatchObject({ status: 201, body: { status: "saved", clip: "already" } });
    expect((await detail(second.body.item_id)).clip_text).toBeNull();
    expect((await state()).clip_texts_received).toBe(1);
  });

  it("a link saved long ago and a text not seen: duplicate and wanted, no attach_to; the text becomes an item of its own; the next press may add a picture", async () => {
    const old = await save({ kind: "link", url: PAGE });
    await later(30);
    const again = await save({ kind: "link", url: PAGE, clip_key: sha(COPIED) });
    expect(again).toMatchObject({ status: 200, body: { status: "duplicate", item_id: old.body.item_id, clip: "wanted" } });
    expect(again.body).not.toHaveProperty("attach_to");
    const added = await add(old.body.item_id, { clip_text: COPIED });
    expect(added).toMatchObject({ status: 201, body: { item_id: old.body.item_id, status: "added" } });
    const own = await detail(added.body.clip_item_id);
    expect(own).toMatchObject({ kind: "text", body: COPIED });
    expect((await detail(old.body.item_id)).clip_text).toBeNull();
    // The device still names the link.
    expect((await me()).last_save).toMatchObject({ result: "duplicate", kind: "link", item_id: old.body.item_id });
    const third = await save({ kind: "link", url: PAGE, clip_key: sha(COPIED) });
    expect(third.body).toMatchObject({ status: "duplicate", clip: "already", attach_to: old.body.item_id });
  });

  it("a link saved a moment ago, then a text copied and the key pressed again: the text goes into that item", async () => {
    const first = await save({ kind: "link", url: PAGE });
    await later(3);
    const again = await save({ kind: "link", url: PAGE, clip_key: sha(COPIED) });
    expect(again.body).toMatchObject({ status: "duplicate", clip: "wanted" });
    expect(again.body).not.toHaveProperty("attach_to");
    expect(await add(first.body.item_id, { clip_text: COPIED })).toEqual({ status: 201, body: { item_id: first.body.item_id, status: "added" } });
    expect((await detail(first.body.item_id)).clip_text).toBe(COPIED);
  });

  it("a text saved alone first leaves the device once: its fingerprint is remembered then", async () => {
    const alone = await save({ kind: "text", text: COPIED });
    expect(alone.body.status).toBe("saved");
    expect((await save({ kind: "link", url: PAGE, clip_key: sha(COPIED) })).body).toMatchObject({ status: "saved", clip: "already" });
    expect((await state()).clip_texts_received).toBe(0);
    // The item with the words is deleted: the fingerprint no longer counts as seen.
    expect((await call("DELETE", `/v1/items/${alone.body.item_id}`, manager)).status).toBe(204);
    expect((await save({ kind: "link", url: OTHER, clip_key: sha(COPIED) })).body).toMatchObject({ status: "saved", clip: "wanted" });
  });

  it("the same words with other spacing: wanted first, already when the text is sent, nothing stored, and already from then on", async () => {
    await save({ kind: "text", text: COPIED });
    // Blanks at both ends, and a run of blanks where there was one line end. (A blank where there was none is another text.)
    const spaced = `  ${COPIED.replace("\n", "  \n ")}\n`;
    const link = await save({ kind: "link", url: PAGE, clip_key: sha(spaced) });
    expect(link.body.clip).toBe("wanted");
    const items = (await state()).counts.items;
    expect(await add(link.body.item_id, { clip_text: spaced })).toEqual({ status: 200, body: { item_id: link.body.item_id, status: "already" } });
    expect((await state()).counts.items).toBe(items);
    expect((await detail(link.body.item_id)).clip_text).toBeNull();
    expect((await save({ kind: "link", url: OTHER, clip_key: sha(spaced) })).body.clip).toBe("already");
  });

  it("the text that could not be sent: the next press is duplicate and wanted again, and the text is taken then", async () => {
    const link = await save({ kind: "link", url: PAGE, clip_key: sha(COPIED) });
    // (The request with the text never arrived.)
    const again = await save({ kind: "link", url: PAGE, clip_key: sha(COPIED) });
    expect(again.body).toMatchObject({ status: "duplicate", item_id: link.body.item_id, clip: "wanted" });
    expect(again.body).not.toHaveProperty("attach_to");
    expect((await add(link.body.item_id, { clip_text: COPIED })).body.status).toBe("added");
    expect((await detail(link.body.item_id)).clip_text).toBe(COPIED);
  });

  it("a text whose words an item carries as its copied text is a duplicate of that item", async () => {
    const link = await save({ kind: "link", url: PAGE, clip_key: sha(COPIED) });
    await add(link.body.item_id, { clip_text: COPIED });
    expect(await save({ kind: "text", text: ` ${COPIED} ` })).toMatchObject({ status: 200, body: { status: "duplicate", item_id: link.body.item_id } });
  });

  it("refuses a fingerprint with anything but a link, one of another shape, and a body that is not exactly one thing", async () => {
    for (const body of [{ kind: "text", text: "一段字", clip_key: sha(COPIED) }, { kind: "link", url: PAGE, clip_key: sha(COPIED).toUpperCase() }, { kind: "link", url: PAGE, clip_key: "abc" }]) {
      const refused = await save(body);
      expect(refused.status, JSON.stringify(body)).toBe(400);
      expect(JSON.stringify(refused.body)).not.toContain(String(body.clip_key));
      // Kept by the device: refused, the kind of the request, no item.
      const last = (await me()).last_save;
      expect(last).toMatchObject({ result: "refused", kind: body.kind, reason: "invalid" });
      expect(last).not.toHaveProperty("item_id");
    }
    const link = await save({ kind: "link", url: PAGE, clip_key: sha(COPIED) });
    const shot = await picture();
    const before = (await me()).last_save;
    for (const body of [{}, { asset_id: shot, clip_text: COPIED }, { clip_text: " \n " }, { clip_text: "长".repeat(200001) }, { text: COPIED }]) {
      expect((await add(link.body.item_id, body)).status, JSON.stringify(body).slice(0, 60)).toBe(400);
    }
    expect((await detail(link.body.item_id)).clip_text).toBeNull();
    // None of these is written: the device's last save is still the link's.
    expect((await me()).last_save).toEqual(before);
    // Both or neither is answered before the gate: 400 for an item this device may not add to, too.
    for (const body of [{}, { asset_id: shot, clip_text: COPIED }]) expect((await add("it_not_there", body)).status).toBe(400);
    expect((await add("it_not_there", { asset_id: shot })).status).toBe(403);
  });

  it("a request without the new fields is answered as before", async () => {
    const saved = await save({ kind: "link", url: PAGE });
    expect(Object.keys(saved.body).sort()).toEqual(["item_id", "message", "message_key", "status"]);
    const other = await saveOnly("another phone");
    const again = await save({ kind: "link", url: PAGE }, other);
    expect(Object.keys(again.body).sort()).toEqual(["item_id", "message", "message_key", "status"]);
  });
});

describe("a second press on the same thing", () => {
  it("names the item to add to within ten minutes of this device's last save, and only then", async () => {
    const first = await save({ kind: "link", url: PAGE });
    await later(9);
    expect((await save({ kind: "link", url: PAGE })).body.attach_to).toBe(first.body.item_id);
    // More than ten minutes after the last answer: not this press, the one right after it.
    await later(11);
    expect((await save({ kind: "link", url: PAGE })).body).not.toHaveProperty("attach_to");
    expect((await save({ kind: "link", url: PAGE })).body.attach_to).toBe(first.body.item_id);
    // Another device; something else saved in between; a text; a picture.
    expect((await save({ kind: "link", url: PAGE }, await saveOnly("another phone"))).body).not.toHaveProperty("attach_to");
    await save({ kind: "link", url: OTHER });
    expect((await save({ kind: "link", url: PAGE })).body).not.toHaveProperty("attach_to");
    const text = await save({ kind: "text", text: COPIED });
    expect((await save({ kind: "text", text: COPIED })).body).toMatchObject({ status: "duplicate", attach_to: text.body.item_id });
    const shot = await picture();
    const image = await save({ kind: "image", asset_id: shot });
    expect(image.body.status).toBe("saved");
    expect((await save({ kind: "image", asset_id: shot })).body).not.toHaveProperty("attach_to");
  });

  it("a picture is added, the device's last save says attached, and the next press may add another", async () => {
    const link = await save({ kind: "link", url: PAGE });
    const again = await save({ kind: "link", url: PAGE });
    const shot = await picture();
    const added = await add(again.body.attach_to, { asset_id: shot });
    expect(added).toEqual({ status: 201, body: { item_id: link.body.item_id, status: "added", asset_id: shot, attachment_ids: [shot] } });
    expect((await me()).last_save).toMatchObject({ result: "attached", kind: "image", item_id: link.body.item_id });
    expect((await detail(link.body.item_id)).attachment_ids).toEqual([shot]);
    // The same picture under a new key: nothing more is written.
    expect((await add(link.body.item_id, { asset_id: shot })).body).toMatchObject({ status: "already", attachment_ids: [shot] });
    expect((await save({ kind: "link", url: PAGE })).body.attach_to).toBe(link.body.item_id);
    const second = await picture("another made-up screen");
    expect((await add(link.body.item_id, { asset_id: second })).body.attachment_ids).toEqual([shot, second]);
  });

  it("an item that has all the pictures it can take answers full, writes nothing, and the same picture can be saved as an item of its own", async () => {
    const link = await save({ kind: "link", url: PAGE });
    await call("POST", "/__test/attachments", undefined, { item_id: link.body.item_id, count: 9 });
    const again = await save({ kind: "link", url: PAGE });
    const before = (await me()).last_save;
    const shot = await picture();
    const full = await add(again.body.attach_to, { asset_id: shot });
    expect(full).toMatchObject({ status: 200, body: { item_id: link.body.item_id, status: "full", asset_id: shot } });
    expect(full.body.attachment_ids).toHaveLength(9);
    expect((await me()).last_save).toEqual(before);
    expect(await save({ kind: "image", asset_id: shot })).toMatchObject({ status: 201, body: { status: "saved" } });
  });

  it("says the same 403 for an item that is not the device's last one, one that is not there, one past the window, and a text for a text item", async () => {
    const earlier = await save({ kind: "link", url: OTHER });
    const link = await save({ kind: "link", url: PAGE });
    const shot = await picture();
    const answers = [await add(earlier.body.item_id, { asset_id: shot }), await add("it_not_there", { asset_id: shot }), await add(earlier.body.item_id, { clip_text: COPIED }),
      await add(link.body.item_id, { asset_id: shot }, await saveOnly("another phone"))];
    await later(11);
    answers.push(await add(link.body.item_id, { asset_id: shot }), await add(link.body.item_id, { clip_text: COPIED }));
    const text = await save({ kind: "text", text: "另一段合成的字" });
    answers.push(await add(text.body.item_id, { clip_text: COPIED }));
    for (const answer of answers) expect(answer).toEqual({ status: 403, body: answers[0].body });
    expect(answers[0].body.error.code).toBe("forbidden");
    expect((await detail(link.body.item_id)).attachment_ids).toEqual([]);
  });

  it("a picture that is not there, or is not a picture, is a refusal the device keeps, and the item can still be added to", async () => {
    const link = await save({ kind: "link", url: PAGE });
    expect((await add(link.body.item_id, { asset_id: "as_not_there" })).status).toBe(400);
    expect((await me()).last_save).toMatchObject({ result: "refused", kind: "image", reason: "file_gone", item_id: link.body.item_id });
    // The last refused save names no item, whichever answer wrote it.
    expect((await me()).last_failed).toMatchObject({ kind: "image", reason: "file_gone" });
    expect((await me()).last_failed).not.toHaveProperty("item_id");
    // The window counts from the refusal: nine minutes after it the same item takes a picture, and the next press is told so.
    await later(9);
    expect((await save({ kind: "link", url: PAGE })).body).toMatchObject({ status: "duplicate", attach_to: link.body.item_id });
    const pdf = await picture("a made-up document", "application/pdf");
    expect((await add(link.body.item_id, { asset_id: pdf })).status).toBe(400);
    expect((await me()).last_save).toMatchObject({ result: "refused", kind: "image", reason: "wrong_type", item_id: link.body.item_id });
    const shot = await picture();
    expect((await add(link.body.item_id, { asset_id: shot })).body).toMatchObject({ status: "added", attachment_ids: [shot] });
  });

  it("a picture may be added to an item just answered saved: the core does not ask whether attach_to was given", async () => {
    const link = await save({ kind: "link", url: PAGE });
    expect(link.body).not.toHaveProperty("attach_to");
    const shot = await picture();
    expect((await add(link.body.item_id, { asset_id: shot })).body).toMatchObject({ status: "added", attachment_ids: [shot] });
  });

  it("what is wrong with a picture is said in one order (not there, bytes not arrived, not an image), a 400 is not replayed, and already comes before full", async () => {
    const link = await save({ kind: "link", url: PAGE });
    const id = link.body.item_id as string;
    // Asked for and never put: its bytes have not arrived, whatever its type.
    const bytes = new TextEncoder().encode("never put");
    const pending = (await call("POST", "/v1/assets", phone, { sha256: sha(bytes), bytes: bytes.length, content_type: "application/pdf" })).body.asset_id;
    expect((await add(id, { asset_id: pending })).status).toBe(400);
    expect((await me()).last_save).toMatchObject({ result: "refused", reason: "file_pending", item_id: id });
    // The same request under the same key again is a new request, not a replay: refused and written again.
    const first = (await me()).last_save.at;
    await later(1);
    expect((await call("POST", `/v1/items/${id}/attachments`, phone, { asset_id: pending }, "save-several-same-key")).status).toBe(400);
    const second = (await me()).last_save.at;
    await later(1);
    expect((await call("POST", `/v1/items/${id}/attachments`, phone, { asset_id: pending }, "save-several-same-key")).status).toBe(400);
    expect(new Set([first, second, (await me()).last_save.at]).size).toBe(3);
    // Eight pictures and a ninth; the ninth sent again: already. A tenth: full. Neither is written.
    await call("POST", "/__test/attachments", undefined, { item_id: id, count: 8 });
    const shot = await picture();
    expect((await add(id, { asset_id: shot })).body).toMatchObject({ status: "added" });
    const before = (await me()).last_save;
    expect(before).toMatchObject({ result: "attached", item_id: id });
    expect((await add(id, { asset_id: shot })).body).toMatchObject({ status: "already" });
    expect((await add(id, { asset_id: await picture("another made-up screen") })).body).toMatchObject({ status: "full" });
    expect((await me()).last_save).toEqual(before);
    // A full item is given attach_to like any other.
    expect((await save({ kind: "link", url: PAGE })).body.attach_to).toBe(id);
  });

  it("a refusal where the upload is asked for names no item: the next press is a duplicate without attach_to, the one after it has it", async () => {
    const link = await save({ kind: "link", url: PAGE });
    await call("POST", "/__test/refuse-type", undefined, { content_type: "image/jpeg" });
    const bytes = new TextEncoder().encode("a made-up screen");
    expect((await call("POST", "/v1/assets", phone, { sha256: sha(bytes), bytes: bytes.length, content_type: "image/jpeg" })).status).toBe(415);
    expect((await me()).last_save).not.toHaveProperty("item_id");
    const next = await save({ kind: "link", url: PAGE });
    expect(next.body).toMatchObject({ status: "duplicate", item_id: link.body.item_id });
    expect(next.body).not.toHaveProperty("attach_to");
    expect((await save({ kind: "link", url: PAGE })).body.attach_to).toBe(link.body.item_id);
  });
});

describe("a link or a text saved together with pictures", () => {
  it("is judged in three steps: the request itself, then duplicate, then the pictures one by one", async () => {
    const shot = await picture();
    const pdf = await picture("a made-up document", "application/pdf");
    const reason = async () => (await me()).last_save;
    // 1. The request itself, whether or not the link is a duplicate.
    const old = await save({ kind: "link", url: OTHER });
    for (const body of [{ kind: "link", url: OTHER, attachment_ids: [shot, shot] }, { kind: "link", url: PAGE, attachment_ids: Array.from({ length: 10 }, (_, i) => `as_${i}`) }]) {
      expect((await save(body)).status, JSON.stringify(body).slice(0, 80)).toBe(400);
      expect(await reason()).toMatchObject({ result: "refused", kind: "link", reason: "invalid" });
    }
    // 2. A duplicate: none of the pictures is looked at, and nothing is added.
    const again = await save({ kind: "link", url: OTHER, attachment_ids: ["as_not_there", pdf] });
    expect(again).toMatchObject({ status: 200, body: { status: "duplicate", item_id: old.body.item_id } });
    expect((await detail(old.body.item_id)).attachment_ids).toEqual([]);
    // That answer names the item, so a picture goes the way of the add-a-picture operation.
    expect((await add(old.body.item_id, { asset_id: shot })).body.status).toBe("added");
    // 3. A new item: the first picture at fault gives the reason, and nothing is written, the link neither.
    const items = (await state()).counts.items;
    expect((await save({ kind: "link", url: PAGE, attachment_ids: [shot, pdf, "as_not_there"] })).status).toBe(400);
    expect(await reason()).toMatchObject({ result: "refused", kind: "link", reason: "wrong_type" });
    expect(await reason()).not.toHaveProperty("item_id");
    expect((await save({ kind: "text", text: "一段合成的字", attachment_ids: ["as_not_there", pdf] })).status).toBe(400);
    expect(await reason()).toMatchObject({ result: "refused", kind: "text", reason: "file_gone" });
    expect((await state()).counts.items).toBe(items);
    // Nothing at fault: saved, and the item's pictures are in the order of the request, those added later after them.
    const second = await picture("another made-up screen");
    const saved = await save({ kind: "link", url: PAGE, attachment_ids: [second, shot] });
    expect(saved).toMatchObject({ status: 201, body: { status: "saved" } });
    const third = await picture("a third made-up screen");
    expect((await add(saved.body.item_id, { asset_id: third })).body.attachment_ids).toEqual([second, shot, third]);
  });
});

describe("a type the core does not take", () => {
  it("is answered 415 where the upload is asked for, and stays in last_failed after a save that went through", async () => {
    await call("POST", "/__test/refuse-type", undefined, { content_type: "image/jpeg" });
    const bytes = new TextEncoder().encode("a made-up screen");
    const asked = await call("POST", "/v1/assets", phone, { sha256: sha(bytes), bytes: bytes.length, content_type: "image/jpeg" });
    expect(asked).toMatchObject({ status: 415, body: { error: { code: "unsupported_type" } } });
    const failed = (await me()).last_failed;
    expect(failed).toMatchObject({ kind: "image", reason: "unsupported" });
    expect((await me()).last_save).toMatchObject({ result: "refused", kind: "image", reason: "unsupported", at: failed.at });
    await save({ kind: "link", url: PAGE });
    expect((await me()).last_save.result).toBe("saved");
    expect((await me()).last_failed).toEqual(failed);
  });
});
