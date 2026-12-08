// What the core calls an item that has no title of its own, by its kind and in both languages (core `displayTitle`).
// These are not words of this interface: Today's cards only recognise them, to say such an item the way a
// notification does (`today-list.ts`, web#245). When the core changes how it names such items, this follows.
import type { ItemKind } from "../types";

export const CORE_KIND_NAMES: Record<ItemKind, readonly string[]> = {
  link: ["网页", "Web page"],
  text: ["文字", "Text"],
  image: ["图片", "Image"],
  file: ["文件", "File"],
};
