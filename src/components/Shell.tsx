import type { ComponentChildren } from "preact";
import { t, type Key } from "../i18n";
import { assistantTrouble } from "../assistant-trouble";
import { PHONE, useMedia } from "../lib";
import { accountEmail, canManage, digestUnread, session, statusSeen } from "../session";
import { useStore } from "../store";
import { Inbox } from "./Inbox";
import { NotifyStrip } from "./NotifyStrip";
import { StatusBar } from "./StatusBar";
import { TodayLine, useStatusWatch } from "./TodayLine";
import { Logo } from "./ui";
import todayIcon from "../icons/tabbar/today.svg?raw";
import digestIcon from "../icons/tabbar/digest.svg?raw";
import notesIcon from "../icons/tabbar/notes.svg?raw";
import assistantsIcon from "../icons/tabbar/assistants.svg?raw";

type Entry = "today" | "digest" | "notes" | "assistants";
/** `short`: the entry's name on a phone's bottom row, where its own does not fit (the word list: 摘要 / Digest, there only). */
const ENTRIES: { id: Entry; href: string; label: Key; short?: Key }[] = [
  { id: "today", href: "/", label: "nav.today" },
  { id: "digest", href: "/digest", label: "nav.digest", short: "nav.digest_short" },
  { id: "notes", href: "/notes", label: "nav.notes" },
  { id: "assistants", href: "/assistants", label: "nav.assistants" },
];

// The four tab icons are the brand's files, unchanged. They are inlined so that their
// strokes follow the entry's text colour (currentColor).
const ICONS: Record<Entry, string> = { today: todayIcon, digest: digestIcon, notes: notesIcon, assistants: assistantsIcon };

/** Where Account is for this device: a section of Assistants with the manage tier, a small page of its own otherwise. */
export const accountHref = () => (canManage() ? "/assistants/account" : "/account");

/**
 * The way in to Account, for every tier (QA #28): one quiet line, not an entry. It names the
 * account by its email, which only the manage tier is told; other devices see their own name.
 */
export function AccountLink({ place, current = false }: { place: "rail" | "today" | "settings"; current?: boolean }) {
  const email = useStore(accountEmail);
  const device = useStore(session).device;
  const who = (canManage() ? email : device?.name) || null;
  return (
    <a
      class={`account-link account-link-${place}`}
      href={accountHref()}
      data-testid={`${place}-account`}
      aria-label={who ? `${t("set.account")} · ${who}` : undefined}
      aria-current={current ? "page" : undefined}
      title={who ?? undefined}
    >
      {place === "settings" ? <span>{who ?? t("set.account")}</span> : who ?? t("set.account")}
    </a>
  );
}

/** Two quiet lines beside the way in to Account: how to use it, and where to say what is wrong. */
export function HelpLinks({ place }: { place: "rail" | "today" }) {
  return (
    <span class={`help-links help-links-${place}`} data-testid={`${place}-help`}>
      <a href="/start">{t("start.link")}</a>
      <a href="/feedback">{t("feedback.title")}</a>
    </span>
  );
}

/**
 * The way in to Account and the two quiet links, at the foot of a page on a phone, which has no rail (QA #28). With
 * the manage tier they stand at the foot of the settings, three rows to press (web#283); a device without that tier
 * has no settings to put them in, and keeps them as one quiet line at the foot of Today. Drawn on a phone only (the
 * style sheet).
 */
export function PageFoot({ place }: { place: "today" | "settings" }) {
  if (place === "settings")
    return (
      <div class="foot-rows" data-testid="settings-foot">
        <AccountLink place="settings" />
        <a href="/start" data-testid="settings-start">
          <span>{t("start.link")}</span>
        </a>
        <a href="/feedback" data-testid="settings-feedback">
          <span>{t("feedback.title")}</span>
        </a>
      </div>
    );
  return (
    <p class="today-foot">
      <AccountLink place="today" />
      <HelpLinks place="today" />
    </p>
  );
}

/**
 * Four entries in a fixed order: a left rail on wide screens; on a phone one floating row at the foot of every page
 * (web#283): the entries in a capsule, each with its word, and beside it the round "+" that saves what is on the
 * clipboard (`Inbox`, `dock`). The row takes the place of the two layers there were, the bar and the two ways to save.
 * `current` is null on a page that belongs to none of them; `account` marks the Account page.
 * The strip that says notifications stopped on this device hangs here, above whatever page is shown, with one
 * exception (`strip` false): Notifications in settings. That page says the same sentence itself, with the same
 * button, so the strip is not drawn there at all (it is not in the page, and takes no height): a screen has the
 * sentence once and the button once. Not drawn is all it is: nothing is written down and nothing is closed, and on
 * the next page the strip is whatever it would have been.
 */
export function Shell({ current, account = false, strip = true, children }: { current: Entry | null; account?: boolean; strip?: boolean; children: ComponentChildren }) {
  const unread = useStore(digestUnread);
  // The assistants are in trouble: a red "!" on the settings' entry, on every page, the way the gold dot hangs on the
  // digest's (web#282). It is told from the dot by its shape and its character, not by its colour alone. A phone has
  // no status bar that asks for the status, so there the shell asks.
  const trouble = assistantTrouble(useStore(statusSeen));
  const phone = useMedia(PHONE);
  useStatusWatch(phone);
  // A device without the manage tier has no Assistants entry at all.
  const entries = ENTRIES.filter((e) => e.id !== "assistants" || canManage());
  return (
    <div class="shell">
      <nav class="nav" aria-label={t("nav.label")}>
        <a class="nav-logo" href="/" aria-label="KeepEssence">
          <Logo size={32} />
        </a>
        {entries.map((e) => (
          <a key={e.id} class="nav-entry" href={e.href} aria-current={e.id === current ? "page" : undefined} data-entry={e.id}>
            <span class="nav-icon">
              <span class="nav-glyph" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[e.id] }} />
              {e.id === "digest" && unread && <i class="dot gold nav-dot" role="img" aria-label={t("nav.unread")} data-testid="digest-unread" />}
              {e.id === "assistants" && trouble && <TroubleMark place="nav" />}
            </span>
            <span class="nav-text">{t(phone && e.short ? e.short : e.label)}</span>
          </a>
        ))}
        <AccountLink place="rail" current={account} />
        <HelpLinks place="rail" />
      </nav>
      {/* Beside the capsule, not in it: the round "+". Its layer and its notices stand above everything, so it is not
          wrapped in anything that is laid over the page. */}
      {phone && <Inbox dock />}
      <main class="main">
        {strip && <NotifyStrip />}
        {children}
      </main>
    </div>
  );
}

/** The red "!" that says the assistants are in trouble: on the settings' entry, and on the card of the one it is about. */
export function TroubleMark({ place }: { place: "nav" | "card" }) {
  return (
    <i class={`trouble-mark trouble-mark-${place}`} role="img" aria-label={t("nav.trouble")} data-testid={`${place}-trouble`}>
      !
    </i>
  );
}

/**
 * The top of a main page: its name, and on a screen wider than a phone the status bar, which is always there. A phone
 * has no bar (web#282): nothing stands beside the name, and Today has one line under it, only when there is something
 * to say (`TodayLine`).
 */
export function PageHead({ title, page = "other", children }: { title: string; page?: "today" | "other"; children?: ComponentChildren }) {
  const phone = useMedia(PHONE);
  return (
    <div class={`page-head page-head-${page}`}>
      <div class="page-title">
        <h1>{title}</h1>
        {page === "other" && !phone && <StatusBar page="other" />}
        {children}
      </div>
      {page === "today" && (phone ? <TodayLine /> : <StatusBar page="today" />)}
    </div>
  );
}
