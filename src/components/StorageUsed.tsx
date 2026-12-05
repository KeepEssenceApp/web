import { lang, t } from "../i18n";
import { storageUsed } from "../storage-used";
import type { Settings } from "../types";

/** One line on the account page: how much of the storage is used (core#97). Nothing when the core sent no numbers. */
export function StorageUsed({ storage }: { storage: Settings["storage"] | null | undefined }) {
  const said = storageUsed(storage, lang());
  if (!said) return null;
  return (
    <p class="small" data-testid="storage-used">
      {t("account.storage_used", { used: said.under ? t("account.storage_under") : said.used, total: said.total })}
    </p>
  );
}
