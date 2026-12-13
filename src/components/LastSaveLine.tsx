import { useEffect, useRef, useState } from "preact/hooks";
import { api } from "../api";
import { t } from "../i18n";
import { assistantTrouble } from "../assistant-trouble";
import { handledLastSave, isQuiet, keepHandledLastSave, lastSaveLine, sayLastSave } from "../last-save";
import { useFront, useLoad } from "../lib";
import { canManage, statusSeen } from "../session";
import { useStore } from "../store";
import { accountHref } from "./Shell";

/**
 * What became of the account's last save, sent from another device (web#224, `last-save.ts`): one line under the status
 * line, above everything else, for whoever has notifications off. It asks for the account's devices with the page
 * (`tick`) and each time the page comes back to the front; a read that fails, a core that sends no `last_save` and a
 * device that may not list the devices (only the manage tier may) all show nothing. There is nothing here that sends
 * the save again: neither the core nor the place it was sent from kept what was sent.
 * While the assistants are in trouble the sentence that says "saved" is not put on the page, and counts as shown
 * (web#282, `sayLastSave`): the status is the one every place of the app reads (`statusSeen`), nothing more is asked.
 */
export function LastSaveLine({ tick }: { tick: number }) {
  const may = canManage();
  const devices = useLoad(async () => (may ? (await api.devices()).devices : []), [tick, may]);
  useFront(may, () => devices.poll());
  const [handled, setHandled] = useState(handledLastSave);
  // The `at` of the quiet line on the page: it was recorded as shown when it was drawn, and stays while this page does.
  const showing = useRef<string | null>(null);
  const found = lastSaveLine(devices.data, Date.now(), handled, showing.current);
  const status = useStore(statusSeen);
  const said = found ? sayLastSave(found, status ? assistantTrouble(status) : null) : "say";
  const line = said === "say" ? found : null;
  // Recorded as shown: the quiet line that is on the page, and the one left unsaid for the trouble. Not the one that waits.
  const once = !!found && isQuiet(found) && said !== "wait";
  showing.current = line && once ? line.at : null;
  useEffect(() => {
    if (!found || !once || found.at === handled) return;
    keepHandledLastSave(found.at);
    setHandled(found.at);
  }, [found?.at, once]);
  if (!line) return null;
  const gotIt = () => {
    keepHandledLastSave(line.at);
    setHandled(line.at);
  };
  if (isQuiet(line)) {
    return (
      <p class="last-save quiet small" role="status" data-testid="last-save" data-says={line.says}>
        {line.says === "attached" ? t("today.last.attached") : t(`today.last.${line.says}`, { kind: t(`today.last.kind.${line.kind}`) })}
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
