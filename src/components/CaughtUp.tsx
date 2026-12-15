import { useLayoutEffect } from "preact/hooks";
import desk from "../art/all-clear-desk.svg?raw";
import { t } from "../i18n";
import { digestUnread } from "../session";
import { useStore } from "../store";
import { caughtUpKey, caughtUpShown } from "../today-handled";

/**
 * Nothing of today is left to deal with (web#368): a drawing of a desk put in order, the sentence that says the day
 * is done, a small one that counts it, and the way to a daily digest that is not read yet. On a phone it stands where the cards were; from 1024 px it
 * is the column beside the list, in its middle (`TodayNone`). `day` is what the sentence counts; until the list has
 * said it, the sentence is not there.
 *
 * While it is on the page, the line under Today's title does not say a second time that a digest is unread: the
 * button here says it (`caughtUpShown`, read by `TodayLine`).
 *
 * The drawing (src/art/all-clear-desk.svg, from project `design/all-clear-1215/svg/b-desk.svg`) is put in as it is:
 * its colours are the tokens, so dark follows by itself, and its own `<style>` draws the steam once when it comes
 * onto the page, only where less motion is not asked for. It says nothing the title does not: hidden from a reader.
 */
export function CaughtUp({ day }: { day: { n: number; d: number } | null }) {
  const unread = useStore(digestUnread);
  useLayoutEffect(() => {
    caughtUpShown.set(true);
    return () => caughtUpShown.set(false);
  }, []);
  return (
    <div class="tcaught" data-testid="today-caught-up">
      <div class="tcaught-art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: desk }} />
      <h2 class="tcaught-title">{t("desk.all_done")}</h2>
      {day && (
        <p class="tcaught-sum" data-testid="today-caught-up-sum">
          {t(caughtUpKey(day.d), day)}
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
