// Saving from the web inbox and the share target. The sentence shown is the core's.
import { api, ApiError } from "./api";
import { meta, refresh } from "./session";
import { shared, t } from "./i18n";
import { imageFrames } from "./frames";
import { mib } from "./size";
import { errText, sha256Hex, toWebp } from "./lib";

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

/** The entry the share page saves under. */
const SHARE = "share";

/**
 * What is said when a save was sent and it is not known whether it went through: neither "saved" nor "not saved".
 * In the inbox the same thing can be saved again from where it still stands, and that goes out under the same key, so
 * the sentence says that it will not be saved twice. The share page cannot say so: nothing can be pressed again there,
 * and sharing once more opens a new page, which has a new key.
 */
function unsure(entry: string): Outcome {
  return { ok: false, sentence: t(entry === SHARE ? "share.unsure" : "inbox.unsure") };
}

/** Raised and caught in this file only: the save was sent, and what came back, if anything, was not the core's answer. */
class Unsure extends Error {}

/**
 * One Idempotency-Key for each thing being saved, by what it is: the request for a text or a link, the bytes and the
 * entry for a file. It is kept from the first try until the core has answered that the save went through, so every
 * further try of the same thing is the same request to the core: one that already went through gives its first answer
 * again and adds nothing, one that did not is carried out. Once the core has said so the key is let go, and saving the
 * same thing again is a new save. Kept for as long as the page is open, and nowhere else (web#49).
 *
 * `open`: a try under this key was sent and no answer of the core's came back, so the thing may be saved already. From
 * then until the core answers, only the core can say that it is not.
 */
const held = new Map<string, { key: string; open: boolean }>();
const mayBeSaved = (input: string) => held.get(input)?.open === true;

type Save = Parameters<typeof api.save>[0];

async function send(input: string, body: Save) {
  const mine = held.get(input) ?? { key: crypto.randomUUID(), open: false };
  held.set(input, mine);
  // Read before the request: with no connection at all it does not leave, and "not saved" is then what is known of this try.
  const cut = typeof navigator !== "undefined" && navigator.onLine === false;
  try {
    const res = await api.save(body, mine.key);
    held.delete(input);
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
    if (err instanceof Unsure) return unsure(entry);
    // The reason is the one every page gives for a failed call (`errText`): the core's sentence, or one of the interface's.
    return failed(errText(err));
  }
}

export async function saveFile(file: File, entry: string): Promise<Outcome> {
  const max = limit("asset_max_bytes", 3145728);
  /** What this file is as a thing to save, once its bytes have been read. */
  let input = "";
  try {
    let blob: Blob = file;
    let type = file.type || (/\.(md|markdown)$/i.test(file.name) ? "text/markdown" : "");
    const isImage = type.startsWith("image/");
    // An animation (a GIF, an APNG, an animated WebP) is kept as one still picture. Say so only when the file really holds
    // more than one, counted from its bytes and not from its type, and not that it is the "first" of them: what is known
    // is that one picture is kept (QA #87).
    const original = isImage ? await file.arrayBuffer() : null;
    const animation = original !== null && imageFrames(new Uint8Array(original)) > 1;
    if (isImage) {
      // Every image goes up as WebP with the long edge at the contract's limit.
      blob = await toWebp(file, imageLongEdge(), max);
      type = "image/webp";
    }
    if (!ASSET_TYPES.includes(type)) return failed(t("inbox.bad_type"));
    if (blob.size > max) return failed(t("inbox.too_large", { mib: mib(max) }));
    const bytes = await blob.arrayBuffer();
    const sha256 = await sha256Hex(bytes);
    // What makes two saves the same file is the file as it was chosen, not what a picture was turned into on the way.
    input = `file ${original ? await sha256Hex(original) : sha256} ${entry}`;
    const asset = await api.requestUpload({ sha256, bytes: blob.size, content_type: type });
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
      if (!put.ok) return mayBeSaved(input) ? unsure(entry) : failed(t("inbox.upload_failed"));
      await api.completeUpload(asset.asset_id);
    }
    // `over_quota`: nothing is uploaded; the core still records the item and says so.
    const res = await send(input, {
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
    if (err instanceof Unsure || (mayBeSaved(input) && !(err instanceof ApiError && err.stated))) return unsure(entry);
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
