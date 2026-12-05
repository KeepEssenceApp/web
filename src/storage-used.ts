import type { Lang, Settings } from "./types";

const MB = 1024 * 1024;
const GB = 1024 * MB;

/**
 * How much of the account's storage is used, as the account page writes it (core#97): "已用 320 MB / 1 GB",
 * "320 MB of 1 GB used". Both numbers are the core's (`GET /v1/settings`, `storage`), counted by 1024.
 *
 * - Under 1 MB, nothing included: `under` is true and the page says "less than 1 MB", never "0 MB".
 * - Up to 999 MB: whole MB. From 1000 MB on: GB with one decimal, so the MB never need a thousands mark
 *   ("0.9 GB", "1.0 GB").
 * - The amount used is cut, never rounded up: an account one byte short of full reads "0.9 GB", not "1 GB",
 *   and "1.0 GB" is written only once a whole GB is in use. It is not capped: more than the total reads as it is.
 * - The total is the core's too, not a number of this page's: whole GB plain ("1 GB"), otherwise one decimal;
 *   under 1 GB, whole MB (the one place a thousands mark can still be written, in English: a total of
 *   1,000 to 1,023 MB, or of 1,000 GB and more).
 * - `level` is for the small line under it: "near" from nine tenths of the total, "full" from the total on
 *   (more than the total is "full" as well). Counted on the bytes, not on the cut numbers.
 *
 * `null` when the core did not send the numbers (one older than this field) or they are not amounts: the page
 * then has no such line.
 */
export function storageUsed(
  storage: Settings["storage"] | null | undefined,
  lang: Lang,
): { used: string; total: string; under: boolean; level: "room" | "near" | "full" } | null {
  if (!storage) return null;
  const { used_bytes: used, quota_bytes: quota } = storage;
  if (!Number.isFinite(used) || !Number.isFinite(quota) || used < 0 || quota <= 0) return null;
  const whole = (n: number) => (lang === "en" ? n.toLocaleString("en-US") : String(n));
  const tenths = (bytes: number) => (Math.floor((bytes / GB) * 10 + 1e-9) / 10).toFixed(1);
  const usedText = used < 1000 * MB ? `${Math.floor(used / MB)} MB` : `${tenths(used)} GB`;
  const totalText = quota < GB ? `${whole(Math.floor(quota / MB))} MB` : `${quota % GB === 0 ? whole(quota / GB) : tenths(quota)} GB`;
  const level = used >= quota ? "full" : used * 10 >= quota * 9 ? "near" : "room";
  return { used: usedText, total: totalText, under: used < MB, level };
}
