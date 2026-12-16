import { useEffect, useRef, useState } from "preact/hooks";
import { api } from "../api";
import { t } from "../i18n";
import { useSavedFile } from "./SavedFile";
import { KindIcon } from "./ui";

/**
 * The pictures a link or a text was saved with, or was given afterwards (`attachment_ids`, web#268), in that order. Each
 * is asked for on its own, so one that cannot be had (its file is gone, its address has run out) leaves a blank frame
 * and takes nothing else with it. A picture is pressed to open the file itself, the way the picture of an image item is.
 *
 * A text's are inside "Original", and none is asked for while "Original" is shut. A link's stand above its reading
 * (`above`, web#415): one row of frames of one size, three wide by four high, each picture cut to its frame; a row
 * too long for the page is scrolled sideways by itself. The frames are there before the pictures are.
 */
export function ItemPictures({ ids, title, above = false }: { ids: string[]; title: string; above?: boolean }) {
  const list = useRef<HTMLUListElement>(null);
  const [wanted, setWanted] = useState(false);
  useEffect(() => {
    if (wanted) return;
    const fold = list.current?.closest("details");
    if (!fold || fold.open) return setWanted(true);
    const opened = () => fold.open && setWanted(true);
    fold.addEventListener("toggle", opened);
    return () => fold.removeEventListener("toggle", opened);
  }, [wanted]);
  const only = !above && ids.length === 1;
  return (
    <ul class={above ? "item-pictures above" : only ? "item-pictures one" : "item-pictures"} data-testid="item-pictures" ref={list}>
      {ids.map((id, i) => (
        <li key={id}>{wanted ? <Picture id={id} n={i + 1} of={ids.length} title={title} only={only} /> : <span class="item-picture" />}</li>
      ))}
    </ul>
  );
}

/** One picture: a frame until its address is there, the picture once it is, and the frame with the mark of a picture when it cannot be had. */
function Picture({ id, n, of, title, only }: { id: string; n: number; of: number; title: string; only: boolean }) {
  const [state, setState] = useState<{ src?: string; type?: string; gone?: boolean }>({});
  useEffect(() => {
    let alive = true;
    api.asset(id).then(
      (a) => alive && setState({ src: a.download_url, type: a.content_type }),
      () => alive && setState({ gone: true }),
    );
    return () => void (alive = false);
  }, [id]);
  // The picture's width over its height, once it has arrived: what the frame of an only picture is cut to (web#276).
  const [shape, setShape] = useState(0);
  const arrived = (img: HTMLImageElement | null) => {
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) setShape(img.naturalWidth / img.naturalHeight);
  };
  const [busy, press] = useSavedFile(id, state.type ?? "image/*", title);
  if (state.gone) {
    return (
      <span class="item-picture gone" data-testid="item-picture-gone">
        <KindIcon kind="image" />
      </span>
    );
  }
  if (!state.src) return <span class="item-picture" aria-busy="true" />;
  return (
    <button class="item-picture" type="button" data-testid="item-picture" disabled={busy} aria-busy={busy} aria-label={of === 1 ? t("item.open_image") : `${t("item.open_image")} ${n}`} style={only && shape > 0 ? { "--shape": shape } : undefined} onClick={press}>
      <img src={state.src} alt={title} ref={arrived} onLoad={(e) => arrived(e.currentTarget)} onError={() => setState({ gone: true })} />
    </button>
  );
}
