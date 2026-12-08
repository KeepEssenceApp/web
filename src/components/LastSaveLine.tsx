import { useEffect, useRef, useState } from "preact/hooks";
import { api } from "../api";
import { t } from "../i18n";
import { handledLastSave, keepHandledLastSave, lastSaveLine } from "../last-save";
import { useFront, useLoad } from "../lib";
import { canManage } from "../session";
import { accountHref } from "./Shell";

/**
 * What became of the account's last save, sent from another device (web#224, `last-save.ts`): one line under the status
 * line, above everything else, for whoever has notifications off. It asks for the account's devices with the page
 * (`tick`) and each time the page comes back to the front; a read that fails, a core that sends no `last_save` and a
 * device that may not list the devices (only the manage tier may) all show nothing. There is nothing here that sends
 * the save again: neither the core nor the place it was sent from kept what was sent.
 */
export function LastSaveLine({ tick }: { tick: number }) {
  const may = canManage();
  const devices = useLoad(async () => (may ? (await api.devices()).devices : []), [tick, may]);
  useFront(may, () => devices.poll());
  const [handled, setHandled] = useState(handledLastSave);
  // The `at` of the quiet line on the page: it was recorded as shown when it was drawn, and stays while this page does.
  const showing = useRef<string | null>(null);
  const line = lastSaveLine(devices.data, Date.now(), handled, showing.current);
  const once = !!line && (line.says === "saved" || line.says === "duplicate");
  showing.current = once ? line.at : null;
  useEffect(() => {
    if (!line || !once || line.at === handled) return;
    keepHandledLastSave(line.at);
    setHandled(line.at);
  }, [line?.at, once]);
  if (!line) return null;
  const gotIt = () => {
    keepHandledLastSave(line.at);
    setHandled(line.at);
  };
  if (line.says === "saved" || line.says === "duplicate") {
    return (
      <p class="last-save quiet small" role="status" data-testid="last-save" data-says={line.says}>
        {t(`today.last.${line.says}`, { kind: t(`today.last.kind.${line.kind}`) })}
      </p>
    );
  }
  return (
    <div class="last-save last-save-refused" role="status" data-testid="last-save" data-says={line.says} data-why={line.says === "refused" ? line.why : undefined}>
      <p>
        {line.says === "refused"
          ? t("today.last.refused", { kind: t(`today.last.kind.${line.kind}`), why: t(`today.last.why.${line.why}`) })
          : t("today.last.unknown")}
      </p>
      <p class="last-save-actions">
        {line.says === "refused" && line.why === "no_room" && (
          <a class="btn quiet" href={accountHref()} data-testid="last-save-space">
            {t("today.last.free_space")}
          </a>
        )}
        <button class="btn quiet" type="button" onClick={gotIt} data-testid="last-save-ok">
          {t("today.last.got_it")}
        </button>
      </p>
    </div>
  );
}
