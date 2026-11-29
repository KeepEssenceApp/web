// Saving from the web inbox and the share target. The sentence shown is the core's.
import { api, ApiError } from "./api";
import { meta, refresh } from "./session";
import { shared, t } from "./i18n";
import { imageFrames } from "./frames";
import { mib } from "./size";
import { sha256Hex, toWebp } from "./lib";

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
function reasonOf(err: unknown): string {
  if (err instanceof ApiError) return err.status === 0 ? t("common.offline") : err.message || err.code;
  return String((err as Error)?.message ?? err);
}

const URL_ONLY = /^https?:\/\/\S+$/i;

export async function saveText(raw: string, entry: string, title?: string): Promise<Outcome> {
  const text = raw.trim();
  try {
    const body = URL_ONLY.test(text)
      ? { kind: "link" as const, url: text, title: title || undefined, entry }
      : { kind: "text" as const, text, title: title || undefined, entry };
    const res = await api.save(body);
    refresh.set((n) => n + 1);
    return { ok: true, sentence: res.message };
  } catch (err) {
    return failed(reasonOf(err));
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
      if (!put.ok) return failed(t("inbox.upload_failed"));
      await api.completeUpload(asset.asset_id);
    }
    // `over_quota`: nothing is uploaded; the core still records the item and says so.
    const res = await api.save({
      kind: isImage ? "image" : "file",
      asset_id: asset.asset_id,
      title: file.name && !/^image\.\w+$/.test(file.name) ? file.name.slice(0, 300) : undefined,
      entry,
    });
    refresh.set((n) => n + 1);
    // Only when the picture was stored: a save whose picture was not (the quota answer) has no frame to speak of.
    return { ok: true, sentence: animation && res.message_key === "saved" ? `${res.message} ${t("inbox.gif_one_frame")}` : res.message };
  } catch (err) {
    return failed(err instanceof Error && err.message === "webp" ? t("inbox.bad_type") : reasonOf(err));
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
