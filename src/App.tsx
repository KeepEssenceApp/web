import { useEffect, useRef, useState } from "preact/hooks";
import { api } from "./api";
import { DigestPanel, DigestSaid, DigestSaidRead, NotesRest, TodayNone } from "./components/Panels";
import { Shell } from "./components/Shell";
import { SlideOver } from "./components/SlideOver";
import { Split, splitsOn } from "./components/Split";
import { digestNav, notesNewest, restOf, todayRows } from "./desk";
import { digestBase, pickedOf } from "./digest-desk";
import { Loading, Said } from "./components/ui";
import { lang as currentLang, langStore, setLang, t } from "./i18n";
import { MID, WIDE, errText, notice, say, useFront, useMedia } from "./lib";
import { AccountPage } from "./pages/AccountPage";
import { AssistantsPage, type Section } from "./pages/AssistantsPage";
import { Approve } from "./pages/Approve";
import { shortcutBuild, shortcutName } from "./shortcut-return";
import { Authorize } from "./pages/Authorize";
import { calendarFrom } from "./calendar-link";
import { CalendarPage } from "./pages/CalendarPage";
import { DigestDesk } from "./pages/DigestDesk";
import { ItemPage } from "./pages/ItemPage";
import { ItemThreadPage } from "./pages/ItemThreadPage";
import { StartPage } from "./pages/StartPage";
import { FeedbackPage } from "./pages/FeedbackPage";
import { NotePage } from "./pages/NotePage";
import { NotesPage, QueuePage } from "./pages/NotesPage";
import { QueueEntryView } from "./pages/QueueEntryPage";
import { QUEUE_PATH } from "./notes-list";
import { queueItemBack } from "./queue-card";
import { SaveOnly, SharePage } from "./pages/SharePage";
import { SignIn } from "./pages/SignIn";
import { Today } from "./pages/Today";
import { onPermissionChange, settleAtFront, settleOnLoad } from "./push";
import { go, onLinkClick, useRoute } from "./router";
import { accountEmail, digestAsked, digestUnread, dropSession, knownAs, leftFor, meta, refresh, session, tookOver } from "./session";
import type { Tier } from "./types";
import { useStore } from "./store";

const SECTIONS: Section[] = ["assistants", "connect", "rules", "devices", "calendar", "notify", "account"];

/** Addresses people type from memory that are a section of Assistants for the manage tier (QA #28). */
const MANAGE_ALIAS: Record<string, string> = {
  account: "/assistants/account",
  settings: "/assistants/account",
  devices: "/assistants/devices",
  rules: "/assistants/rules",
};

/**
 * Where an address that is not a page of its own leads, or null when it is one. Account's
 * addresses lead to Account as this tier has it; anything unknown leads to Today, and says so.
 */
function elsewhere(seg: string[], tier: Tier | undefined): { to: string; unknown?: boolean } | null {
  const page = seg[0] ?? "";
  if (tier !== "read" && tier !== "manage") return null;
  if (page === "share" || page === "approve" || page === "authorize") return null;
  if (page === "" || page === "digest" || page === "notes" || page === "calendar") return null;
  if (page === "item" && seg[1]) return null;
  if (page === "start" || page === "feedback") return null;
  if (tier === "manage") {
    if (page === "assistants") return null;
    if (MANAGE_ALIAS[page]) return { to: MANAGE_ALIAS[page] };
  } else {
    if (page === "account") return null;
    if (page === "settings" || (page === "assistants" && seg[1] === "account")) return { to: "/account" };
  }
  return { to: "/", unknown: true };
}

export function App() {
  const lang = useStore(langStore);
  const s = useStore(session);
  const m = useStore(meta);
  const tick = useStore(refresh);
  const route = useRoute();
  // Wide screens show a list and, beside it, what is open. Narrower ones show one thing at a time.
  const wide = useMedia(WIDE);
  // Between a phone and the two columns: one column, and an item of Today slides in over it from the right.
  const mid = useMedia(MID);
  // What Today's list shows, for the column beside it; and whether a list with a column beside it is on the screen.
  const deskRows = useStore(todayRows);
  const beside = useStore(splitsOn) > 0;
  const newestNote = useStore(notesNewest);
  // The item the column beside Today opened by itself the last time (`restOf`).
  const restWas = useRef<string | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  // The shared rules come from the core, once.
  useEffect(() => {
    if (!m) api.meta().then(meta.set, (err) => setBootError(errText(err)));
  }, [m]);
  // Who this device is and which tier it has.
  useEffect(() => {
    if (s.signedIn && !s.device)
      api.me().then(
        (me) => session.set({ signedIn: true, device: me.device, user: me.user }),
        (err) => session.get().signedIn && setBootError(errText(err)),
      );
  }, [s.signedIn, s.device]);
  // See internal-qa#228 c8022760320 and c8022840314.
  const who = s.user?.id ?? null;
  useEffect(() => {
    if (!who || !knownAs(who)) return;
    const left = leftFor(who);
    if (left) notice({ text: t(left === "step" ? "session.switched_step" : "session.switched"), whole: true });
  }, [who]);
  const took = useStore(tookOver);
  useEffect(() => {
    if (took) api.me().then((me) => session.get().signedIn && session.set({ signedIn: true, device: me.device, user: me.user }), () => undefined);
  }, [took]);
  // A browser that turned notifications on before the core's push key changed holds a subscription the push
  // service refuses. Once for each load, as soon as the device is known, that is put right without a word
  // (`push.ts`). `/save` is a page of its own and does not come through here.
  const here = s.device;
  useEffect(() => {
    if (here) void settleOnLoad(here);
  }, [here?.id]);
  // The sentences about a browser that does not allow notifications send the user to its settings and tell them to
  // come back here. They come back to this page, still open: each time it is at the front again, and when the browser
  // says its permission changed while it is at the front, what the browser says is looked at again (`push.ts`). A look
  // that finds what the last one found does nothing.
  const lookAgain = () => {
    const device = session.get().device;
    if (device) void settleAtFront(device);
  };
  useFront(!!here, lookAgain);
  useEffect(() => (here ? onPermissionChange(lookAgain) : undefined), [here?.id]);
  // The account has one language: analyses and daily digests are written in it, and the interface
  // of a signed-in device follows it (QA #18). Before sign-in the language this browser has kept decides,
  // else `?lang=` in the address it came in with, else the browser's language (`i18n/start.ts`, web#85).
  const accountLang = s.user?.lang;
  useEffect(() => {
    if (accountLang && accountLang !== currentLang()) setLang(accountLang);
  }, [accountLang]);
  // One dot on the daily digest entry while the latest one is unread.
  const reads = s.device?.tier === "read" || s.device?.tier === "manage";
  useEffect(() => {
    if (!reads) return;
    api.digests(1).then(
      (d) => {
        digestUnread.set(d.digests[0]?.read === false);
        digestAsked.set(true);
      },
      // Not known, and nothing waits for it any longer.
      () => digestAsked.set(true),
    );
  }, [reads, tick, route.path]);

  // The account's email for the quiet line that leads to Account; only the manage tier is told it.
  const manages = s.device?.tier === "manage";
  useEffect(() => {
    if (manages) api.settings().then((v) => accountEmail.set(v.email ?? null), () => undefined);
  }, [manages]);

  // An address that is not a page leads somewhere that is. The page is drawn for where it leads
  // at once; the address bar follows, and an unknown address is told so in one sentence, once.
  const asked = route.path.split("/").filter(Boolean);
  const move = s.signedIn && s.device && m ? elsewhere(asked, s.device.tier) : null;
  const moveTo = move?.to;
  const moveUnknown = !!move?.unknown;
  useEffect(() => {
    if (!moveTo) return;
    if (moveUnknown) say(t("route.unknown"));
    go(moveTo, true);
  }, [moveTo, moveUnknown, route.path]);

  const path = moveTo ?? route.path;
  const seg = path.split("/").filter(Boolean);
  const page = seg[0] ?? "";
  const query = new URLSearchParams(moveTo ? "" : route.search);

  // The deep-dive queue has a page of its own, `/notes/queue` (web#281). What a queue entry opened used to be an
  // address of the notes' page (`/notes?read=…`, `/notes?item=…`): such an address, in a page left open, in the
  // browser's history or in a link someone kept, is drawn as the queue's at once and its address follows.
  const oldQueue = page === "notes" && !seg[1] && (query.has("read") || query.has("item"));
  const inQueue = oldQueue || (page === "notes" && seg[1] === "queue" && !seg[2]);
  useEffect(() => {
    if (oldQueue) go(`${QUEUE_PATH}${route.search}`, true);
  }, [oldQueue, route.search]);

  let body;
  if (!s.signedIn) body = <SignIn returning={page === "approve" || page === "authorize"} />;
  else if (!s.device || !m) body = <main class="standalone"><Loading error={bootError} whole /></main>;
  else if (page === "share") body = <SharePage search={route.search} />;
  else if (s.device.tier === "save") body = <SaveOnly onSignOut={() => api.signOut().then(dropSession, dropSession)} />;
  else if (page === "approve")
    body = <Approve code={(query.get("code") ?? "").trim().toUpperCase()} shortcut={query.get("from") === "shortcut" ? shortcutName(query.get("name")) : null} build={shortcutBuild(query.get("v"))} />;
  else if (page === "authorize") body = <Authorize request={query.get("request") ?? ""} />;
  // The conversation about one item, on its own full screen: entered from the item and held under its address, not an entry of its own.
  else if (page === "item" && seg[1] && seg[2] === "chat") body = <ItemThreadPage key={seg[1]} id={seg[1]} />;
  else if (page === "calendar") {
    // Opened from Today or from Notes (QA #43): the way back and the marked entry say which.
    const from = calendarFrom(query);
    body = <Shell current={from === "today" ? "today" : "notes"}><CalendarPage month={seg[1]} wide={wide} day={query.get("day")} from={from} /></Shell>;
  }
  else if (page === "assistants" && s.device.tier === "manage") {
    const section = (SECTIONS.includes(seg[1] as Section) ? seg[1] : "assistants") as Section;
    // Notifications says itself what the shell's strip says: the strip is not drawn on that one page.
    body = <Shell current="assistants" strip={section !== "notify"}><AssistantsPage section={section} wide={wide} /></Shell>;
  } else if (page === "account") body = <Shell current={null}><AccountPage /></Shell>;
  else if (page === "start") body = <Shell current={null}><StartPage /></Shell>;
  else if (page === "feedback") body = <Shell current={null}><FeedbackPage /></Shell>;
  else if (wide) {
    // The same addresses as on a narrow screen; the opened thing sits beside its list.
    const at = moveTo ?? route.path + route.search;
    if (page === "digest") {
      // The month and the day's rows in the list's column; beside them what the row named in the address holds, the
      // day's summary with none named (web#350). Escape goes back to the summary.
      const day = seg[1] ?? "latest";
      const base = digestBase(day);
      const picked = pickedOf(query.toString());
      body = (
        <Shell current="digest">
          <Split
            label={t("panel.digest")}
            anywhere
            at={at}
            close={base}
            list={<DigestDesk day={day} picked={picked} />}
            panel={picked?.part === "item" ? <ItemPage key={picked.id} id={picked.id} back={base} panel nav={digestNav(base)} above={<DigestSaid day={day} id={picked.id} />} /> : <DigestPanel key={day} day={day} part={picked?.part === "question" ? "question" : "summary"} />}
          />
        </Shell>
      );
    } else if (page === "notes" && inQueue) {
      // The deep-dive queue on its own page: the entry a card opened (`read`), or the item itself (`item`), is beside it.
      const read = query.get("read");
      const item = read ? null : query.get("item");
      body = (
        <Shell current="notes">
          <Split
            label={t("panel.note")}
            anywhere
            at={at}
            close={item ? queueItemBack(item, query.get("from")) : QUEUE_PATH}
            list={<QueuePage beside reading={read ?? item} />}
            panel={read ? <QueueEntryView key={read} itemId={read} panel /> : item ? <ItemPage key={item} id={item} back={queueItemBack(item, query.get("from"))} panel /> : <NotesRest queue={false} />}
          />
        </Shell>
      );
    } else if (page === "notes") {
      // With no note named the newest one is open (web#285), its card marked and the address left as it is. Nothing
      // closes the column. With no note at all it says what it said: the queue in short, and the month.
      const note = seg[1] ?? newestNote ?? undefined;
      body = (
        <Shell current="notes">
          <Split
            label={t("panel.note")}
            anywhere
            at={note ? `/notes/${note}` : at}
            list={<NotesPage selected={note} />}
            panel={note ? <NotePage key={note} id={note} panel /> : newestNote === undefined ? <TodayNone why="wait" /> : <NotesRest />}
          />
        </Shell>
      );
    } else {
      // `/?item=…` is the address of the card that comes up on a phone (web#284): here the item is beside the list.
      // With no item named the newest one with a reading that was not dealt with is open (web#285; the newest, with
      // none such); its card is marked, and the address stays as it is, so
      // nothing is opened that was not asked for when the window is made narrow. An empty list, or one whose items
      // were all dealt with, opens nothing and says so in one sentence.
      const named = page === "item" ? seg[1] : (query.get("item") ?? undefined);
      const rest = named ? null : restOf(deskRows, restWas.current);
      const item = named ?? (rest && "open" in rest ? rest.open : undefined);
      // What was opened unasked stays while the address names nothing; an item named, or no list yet, starts it anew.
      if (named || !deskRows) restWas.current = null;
      else if (rest && "open" in rest) restWas.current = rest.open;
      body = (
        <Shell current="today">
          <Split
            label={t("panel.item")}
            anywhere
            at={item ? `/item/${item}` : at}
            list={<Today selected={item} />}
            panel={item ? <ItemPage key={item} id={item} back="/" panel /> : <TodayNone why={rest && "none" in rest ? rest.none : "wait"} />}
          />
        </Shell>
      );
    }
  } else if (mid && (page === "" || (page === "item" && seg[1]))) {
    // 761 to 1023 px wide (web#285): Today is the page, under `/` and under an item's address alike, so that it is
    // the same page before and after and stands where it stood; the item named is over it, slid in from the right.
    // `/?item=…` is still the card that comes up from the bottom (an address a phone made).
    const item = page === "item" ? seg[1] : undefined;
    body = (
      <Shell current="today">
        <Today open={item ? undefined : (query.get("item") ?? undefined)} selected={item} slides />
        {item && (
          <SlideOver label={t("panel.item")}>
            <ItemPage key={item} id={item} back="/" panel slide />
          </SlideOver>
        )}
      </Shell>
    );
  } else if (mid && page === "digest") {
    // 761 to 1023 px wide (web#350): the month and the day's rows are the page; what the row named in the address
    // holds is over it, slid in from the right, and with none named nothing is.
    const day = seg[1] ?? "latest";
    const base = digestBase(day);
    const picked = pickedOf(query.toString());
    body = (
      <Shell current="digest">
        <DigestDesk day={day} picked={picked} slides />
        {picked && (
          <SlideOver label={t("panel.digest")}>
            {picked.part === "item" ? <ItemPage key={picked.id} id={picked.id} back={base} panel slide above={<DigestSaid day={day} id={picked.id} />} /> : <DigestPanel key={day} day={day} part={picked.part} slide />}
          </SlideOver>
        )}
      </Shell>
    );
  } else if (page === "item" && seg[1]) body = <Shell current="today"><ItemPage key={seg[1]} id={seg[1]} /></Shell>;
  // A phone (ticket 904). The same address as on a wider screen names an item of a day's digest: here it is the item's
  // page, with that day's digest as the way back and, over the title, what the digest says of it.
  else if (page === "digest" && seg[1] && query.get("item")) body = <Shell current="digest"><ItemPage key={query.get("item")!} id={query.get("item")!} back={`/digest/${seg[1]}`} above={<DigestSaidRead day={seg[1]} id={query.get("item")!} />} /></Shell>;
  else if (page === "digest") body = <Shell current="digest"><DigestDesk day={seg[1] ?? "latest"} picked={null} phone /></Shell>;
  // The same address on a narrow screen: the item as its page, with the queue as the way back (its entry of the
  // queue, when it was opened from there).
  else if (page === "notes" && inQueue && query.get("item")) body = <Shell current="notes"><ItemPage key={query.get("item")!} id={query.get("item")!} back={queueItemBack(query.get("item")!, query.get("from"))} /></Shell>;
  // An entry of the queue as its own page (web#286), with the queue as the way back.
  else if (page === "notes" && inQueue && query.get("read")) body = <Shell current="notes"><QueueEntryView key={query.get("read")!} itemId={query.get("read")!} /></Shell>;
  else if (page === "notes" && inQueue) body = <Shell current="notes"><QueuePage /></Shell>;
  else if (page === "notes" && seg[1]) body = <Shell current="notes"><NotePage key={seg[1]} id={seg[1]} /></Shell>;
  else if (page === "notes") body = <Shell current="notes"><NotesPage /></Shell>;
  else body = <Shell current="today"><Today open={query.get("item") ?? undefined} /></Shell>;

  return (
    <div class="app" key={lang} onClick={onLinkClick}>
      {body}
      {/* Beside a list the sentence stands at the foot of the column beside it (`Split`), not at the top of the screen. */}
      {!beside && <Said />}
    </div>
  );
}
