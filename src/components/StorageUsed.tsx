import { lang, t } from "../i18n";
import { storageUsed } from "../storage-used";
import type { Settings } from "../types";

/**
 * On the account page: how much of the storage is used (core#97), one line. From nine tenths of the total a second
 * small line says what being full means, and from the total on what to do about it: same colour, no percentage.
 * Nothing when the core sent no numbers. `apart` leaves room under it, where other text of the section follows.
 * `elsewhere`: this device cannot delete items (only the manage tier can), so the full line says where to do it.
 */
export function StorageUsed({ storage, apart, elsewhere }: { storage: Settings["storage"] | null | undefined; apart?: boolean; elsewhere?: boolean }) {
  const said = storageUsed(storage, lang());
  if (!said) return null;
  return (
    <div class={apart ? "stack tight storage-used apart" : "stack tight storage-used"} data-level={said.level}>
      <p class="small" data-testid="storage-used">
        {t("account.storage_used", { used: said.under ? t("account.storage_under") : said.used, total: said.total })}
      </p>
      {said.level !== "room" && (
        <p class="small" data-testid="storage-hint">{t(said.level !== "full" ? "account.storage_near" : elsewhere ? "account.storage_full_elsewhere" : "account.storage_full")}</p>
      )}
    </div>
  );
}
