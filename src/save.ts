// Saving from the web inbox and the share target. The sentence shown is the core's.
import { api, ApiError } from "./api";
import { meta, refresh } from "./session";
import { shared, t } from "./i18n";
import { imageFrames } from "./frames";
import { mib } from "./size";
import { errText, sha256Hex, toWebp } from "./lib";
import { noteOwnSave } from "./install-entry";

const ASSET_TYPES = ["image/webp", "image/png", "image/jpeg", "image/gif", "application/pdf", "text/plain", "text/markdown"];
/**
 * What the file picker offers: the same kinds the core takes. A Markdown file often has no type
 * of its own, so its extensions are listed too (the type is then guessed from the name below).
 */
export const PICKER_ACCEPT = [...ASSET_TYPES, ".pdf", ".txt", ".md", ".markdown"].join(",");
const limit = (name: string, fallback: number) => {
  const v = meta.get()?.limits?.[name];
  return typeof v === "number" ? v : fallback;
};

/** The longest edge, in pixels, that a saved picture keeps: the one value that saving uses and the notes say. */
export const imageLongEdge = () => limit("image_long_edge_px", 1600);

export interface Outcome {
  ok: boolean;
  sentence: string;
}

function failed(reason: string): Outcome {
  const template = meta.get()?.shared_rules.save_messages.failed;
  return { ok: false, sentence: template ? shared(template, { reason }) : reason };
}

/**
 * What is said when a save was sent and it is not known whether it went through: neither "saved" nor "not saved". It
 * also says that saving again will not save it twice, which holds where the same thing can be sent again from the page
 * that is open, under the key it has there: the inbox's box, which keeps what is not confirmed, and the share page's
 * "Try again".
 */
function unsure(): Outcome {
  return { ok: false, sentence: t("inbox.unsure") };
}

/** Raised and caught in this file only: the save was sent, and what came back, if anything, was not the core's answer. */
class Unsure extends Error {}

/**
 * One Idempotency-Key for each thing being saved. It is kept from the first try until the core has answered that the
 * save went through, so every further try of the same thing is the same request to the core: one that already went
 * through gives its first answer again and adds nothing, one that did not is carried out. Once the core has said so the
 * key is let go, and saving the same thing again is a new save. Kept for as long as the page is open, and nowhere else
 * (web#49).
 *
 * What "the same thing" is: a text or an address is the same by what is sent for it (the words or the address, the
 * title, the entry). A file is the same only as the part the user picked, the `File` the page keeps while it waits to
 * be tried again: two files of one press are two saves even when their bytes are equal, and their names too.
 *
 * `open`: a try under this key was sent and no answer of the core's came back, so the thing may be saved already. From
 * then until the core answers, only the core can say that it is not.
 */
interface Attempt {
  key: string;
  open: boolean;
}
type Thing = string | File;
const texts = new Map<string, Attempt>();
const files = new WeakMap<File, Attempt>();
const attemptOf = (thing: Thing) => (typeof thing === "string" ? texts.get(thing) : files.get(thing));
const mayBeSaved = (thing: Thing) => attemptOf(thing)?.open === true;

type Save = Parameters<typeof api.save>[0];

async function send(thing: Thing, body: Save) {
  const mine = attemptOf(thing) ?? { key: crypto.randomUUID(), open: false };
  if (typeof thing === "string") texts.set(thing, mine);
  else files.set(thing, mine);
  // Read before the request: with no connection at all it does not leave, and "not saved" is then what is known of this try.
  const cut = typeof navigator !== "undefined" && navigator.onLine === false;
  try {
    const res = await api.save(body, mine.key);
    // Saved by this page, not through the Share menu: the install card does not take it for its first save.
    if (res.status === "saved") noteOwnSave(res.item_id);
    if (typeof thing === "string") texts.delete(thing);
    else files.delete(thing);
    return res;
  } catch (err) {
    // "Not saved" is said for two failures only: the one the core stated itself, and a request that never left, as
    // long as no earlier try of this thing may have gone through.
    if (err instanceof ApiError && (err.stated || (err.status === 0 && cut && !mine.open))) throw err;
    mine.open = true;
    throw new Unsure();
  }
}

const URL_ONLY = /^https?:\/\/\S+$/i;

export async function saveText(raw: string, entry: string, title?: string): Promise<Outcome> {
  const text = raw.trim();
  try {
    const body = URL_ONLY.test(text)
      ? { kind: "link" as const, url: text, title: title || undefined, entry }
      : { kind: "text" as const, text, title: title || undefined, entry };
    const res = await send(JSON.stringify(body), body);
    refresh.set((n) => n + 1);
    return { ok: true, sentence: res.message };
  } catch (err) {
    if (err instanceof Unsure) return unsure();
    // The reason is the one every page gives for a failed call (`errText`): the core's sentence, or one of the interface's.
    return failed(errText(err));
  }
}

export async function saveFile(file: File, entry: string): Promise<Outcome> {
  const max = limit("asset_max_bytes", 3145728);
  try {
    let blob: Blob = file;
    let type = file.type || (/\.(md|markdown)$/i.test(file.name) ? "text/markdown" : "");
    const isImage = type.startsWith("image/");
    // An animation (a GIF, an APNG, an animated WebP) is kept as one still picture. Say so only when the file really holds
    // more than one, counted from its bytes and not from its type, and not that it is the "first" of them: what is known
    // is that one picture is kept (QA #87).
    const animation = isImage && imageFrames(new Uint8Array(await file.arrayBuffer())) > 1;
    if (isImage) {
      // Every image goes up as WebP with the long edge at the contract's limit.
      blob = await toWebp(file, imageLongEdge(), max);
      type = "image/webp";
    }
    if (!ASSET_TYPES.includes(type)) return failed(t("inbox.bad_type"));
    if (blob.size > max) return failed(t("inbox.too_large", { mib: mib(max) }));
    const bytes = await blob.arrayBuffer();
    const asset = await api.requestUpload({ sha256: await sha256Hex(bytes), bytes: blob.size, content_type: type });
    if (asset.status === "upload" && asset.upload_url) {
      // The bytes go to the signed address, outside `api`, so a refusal there brings no sentence this page can show:
      // what comes back is in the browser's language, not the interface's, or is not the core's at all. The reason is
      // said here, and neither the status nor a code nor the browser's own words are (web#42).
      let put: Response;
      try {
        put = await fetch(asset.upload_url, { method: "PUT", headers: { "Content-Type": type }, body: bytes });
      } catch {
        // No answer at all: the same as any other request that did not get through.
        throw new ApiError(0, "offline", "");
      }
      if (!put.ok) return mayBeSaved(file) ? unsure() : failed(t("inbox.upload_failed"));
      await api.completeUpload(asset.asset_id);
    }
    // `over_quota`: nothing is uploaded; the core still records the item and says so.
    const res = await send(file, {
      kind: isImage ? "image" : "file",
      asset_id: asset.asset_id,
      title: file.name && !/^image\.\w+$/.test(file.name) ? file.name.slice(0, 300) : undefined,
      entry,
    });
    refresh.set((n) => n + 1);
    // Only when the picture was stored: a save whose picture was not (the quota answer) has no frame to speak of.
    return { ok: true, sentence: animation && res.message_key === "saved" ? `${res.message} ${t("inbox.gif_one_frame")}` : res.message };
  } catch (err) {
    // A step before the save itself that fails on a later try (the upload address, the bytes) does not make an earlier
    // try, which may have gone through, not saved.
    if (err instanceof Unsure || (mayBeSaved(file) && !(err instanceof ApiError && err.stated))) return unsure();
    return failed(err instanceof Error && err.message === "webp" ? t("inbox.bad_type") : errText(err));
  }
}

/** A file that came with a share and did not reach the page: nothing of it was saved. */
export function lostFile(): Outcome {
  return failed(t("share.file_lost"));
}

/** Several things saved together still end in the fewest sentences that are true. */
export function combine(outcomes: Outcome[]): Outcome {
  const sentences = [...new Set(outcomes.map((o) => o.sentence))];
  return { ok: outcomes.every((o) => o.ok), sentence: sentences.join(" ") };
}
