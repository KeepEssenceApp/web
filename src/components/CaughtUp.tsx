import { useLayoutEffect } from "preact/hooks";
import { t } from "../i18n";
import { digestUnread } from "../session";
import { useStore } from "../store";
import { caughtUpKey, caughtUpShown } from "../today-handled";

/**
 * Nothing of today is left to deal with (web#368): a tick, the sentence that says the day is done, one that counts
 * it, and the way to a daily digest that is not read yet. On a phone it stands where the cards were; from 1024 px it
 * is the column beside the list, in its middle (`TodayNone`). `day` is what the sentence counts; until the list has
 * said it, the sentence is not there.
 *
 * While it is on the page, the line under Today's title does not say a second time that a digest is unread: the
 * button here says it (`caughtUpShown`, read by `TodayLine`).
 */
export function CaughtUp({ day }: { day: { n: number; d: number } | null }) {
  const unread = useStore(digestUnread);
  useLayoutEffect(() => {
    caughtUpShown.set(true);
    return () => caughtUpShown.set(false);
  }, []);
  return (
    <div class="tcaught" data-testid="today-caught-up">
      <svg class="tcaught-tick" viewBox="0 0 64 64" width="64" height="64" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="32" cy="32" r="29" />
        <path d="M20 33.5l8.5 8.5L45 24" />
      </svg>
      <h2 class="tcaught-title">{t("desk.all_done")}</h2>
      {day && (
        <p class="tcaught-sum" data-testid="today-caught-up-sum">
          {/* Chinese has no spaces to break at: each half of the sentence, up to its comma, stays whole on its line. */}
          {t(caughtUpKey(day.d), day)
            .split(/(?<=，)/)
            .map((part, _, all) => (all.length > 1 ? <span class="tcaught-part">{part}</span> : part))}
        </p>
      )}
      {unread && (
        <a class="btn" href="/digest" data-testid="today-caught-up-digest">
          {t("today.caught_up.digest")}
        </a>
      )}
    </div>
  );
}
