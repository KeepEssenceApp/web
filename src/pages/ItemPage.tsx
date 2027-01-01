import type { ComponentChildren } from "preact";
import { sameRead, stamped, useLeft } from "../leaving-queue";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { api, ApiError, DELETE_WITHIN_MS } from "../api";
import { AutoLookup } from "../components/AutoLookup";
import { DeepDive } from "../components/DeepDive";
import { Actions, AnalysisFields, itemActions, type Change, type ItemActions } from "../components/Cards";
import { ItemPictures } from "../components/ItemPictures";
import { reasonOf, reasonWords } from "../unavailable-reason";
import { SavedFile } from "../components/SavedFile";
import { usePanelFoot } from "../components/Split";
import { Icon, KindIcon, Loading, Said, Select, State, VerdictMark } from "../components/ui";
import { ASIDE, TIGHT, columnFailedStays, columnStays, columnTurned, focusColumnFailed, focusColumnTitle, leaveColumnFailed, takeColumnTurn, takeFailedTurn, todayNav, type DeskNav } from "../desk";
import { dateTime, dayName, endDay, shared, t } from "../i18n";
import { assistantName } from "../assistant-name";
import { leadOfItemNote } from "../note-line";
import { refusedIn, said, say, sayErrorOf, useBusy, useLoad, useMedia, useWatch } from "../lib";
import { lifeOf, queueIdleDays } from "../item-life";
import { QUEUE_PATH } from "../notes-list";
import { go } from "../router";
import { canManage, deletedHere, meta, refresh, session } from "../session";
import { createStore, useStore } from "../store";
import { backToToday, closeSlide } from "../today-back";
import { isStandInTitle, titleAddressOf, untitledKey } from "../today-list";
import { entryWord } from "../thread-turns";
import type { ItemDetail, NoteSummary } from "../types";

const DAY = 86400000;
/** How many of an item's notes are listed before the line that shows them all. */
const NOTES_FIRST = 3;

/** One sentence that says exactly how long the item is kept now. */
export function retentionSentence(it: ItemDetail, timeZone?: string): string {
  if (it.pinned) return t("item.now_never");
  // The core says when it ends; an older core only says how many days are left.
  const end = it.expires_at ?? new Date(Date.now() + (it.days_left ?? 0) * DAY).toISOString();
  return t("item.now_days", { n: it.expiry_days ?? it.days_left ?? 0, date: endDay(end, timeZone) });
}

const FAILED_ID = "item-read-failed";
/**
 * One item: the original, the analysis, and the two things the user can decide (who analyses it,
 * how long it is kept). Tags are never shown (rule A6). On its own page it leads back to Today; on a
 * wide screen the same thing sits in the panel beside the list it was opened from (`panel`),
 * and `back` is that list.
 */
/**
 * The question that Delete asks comes where the Delete was, the last thing of the item, and is taller than it. Where
 * the item is in a layer or a column that scrolls, the row that stays at its foot is in front of what is under it,
 * and the question's two buttons came up under that row: a pointer on Cancel pressed "Open original" (web#821).
 * The keyboard given to Cancel does not help: the browser brings Cancel into the place that scrolls, and does not
 * know that the foot is in front of it. So the place goes down by what is under the foot, and no more; a question
 * that is whole already moves nothing, and nothing is put back when it goes. With less motion asked for it is
 * there at once.
 */
function wholeOverTheFoot(question: HTMLElement) {
  let scrolls: HTMLElement | null = question.parentElement;
  while (scrolls && !(/auto|scroll/.test(getComputedStyle(scrolls).overflowY) && scrolls.scrollHeight > scrolls.clientHeight)) scrolls = scrolls.parentElement;
  if (!scrolls) return;
  const foot = [...scrolls.querySelectorAll<HTMLElement>(".panel-foot")].find((el) => getComputedStyle(el).position === "sticky" && el.offsetParent !== null);
  const ends = Math.min(scrolls.getBoundingClientRect().bottom, foot ? foot.getBoundingClientRect().top : Infinity);
  const under = Math.ceil(question.getBoundingClientRect().bottom - ends);
  if (under <= 0) return;
  const less = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  scrolls.scrollBy({ top: under, behavior: less ? "auto" : "smooth" });
}

/** The items the core has been asked to delete and has not answered for yet, whichever page asked (web#849). */
const beingDeleted = createStore<readonly string[]>([]);
/**
 * Of the items being deleted, those whose read the core itself has answered with "there is no such item": the core
 * has deleted them, though its answer to the deletion has not come. When that answer is given up (`DELETE_WITHIN_MS`)
 * such an item is deleted, and any other is not (ticket 902).
 */
const goneAtCore = new Set<string>();
/**
 * The items a person is on now: each one in a column, a layer or a page of its own, from the moment it is asked for,
 * read or not (web#856). What the page shows does not say it: an item that is being read shows nothing yet.
 * Of each, the list it is beside or over (`back`), the last come to last (web#857).
 */
const onNow = new Map<string, readonly string[]>();

export function ItemPage({ id, back = "/", panel = false, slide = false, nav, above }: { id: string; back?: string; panel?: boolean; slide?: boolean; nav?: DeskNav; above?: ComponentChildren }) {
  const about = useStore(meta);
  const rules = about?.shared_rules;
  const tick = useStore(refresh);
  // Beside a list, what is done in the list shows here too.
  const item = useLoad(() => stamped(api.item(id)), panel ? [id, tick] : [id]);
  // Not analysed yet: the page asks again quietly until the analysis is there (QA #26), and it
  // appears in place. The lists and the status bar are told, so they follow.
  const landed = (next: ItemDetail, prev: ItemDetail | undefined) => {
    if (prev && ((!prev.analysis && next.analysis) || prev.stage !== next.stage)) refresh.set((n) => n + 1);
  };
  useWatch(!!item.data && !item.data.analysis, () => item.poll(landed));
  // The analysis can also arrive with an ordinary load (one started just before it was handed
  // in, while the list's own load came back just too early). However this page learns of it,
  // the lists are told once, so they never show the item as waiting beside its analysis (QA #92).
  const known = useRef<{ id: string; analysed: boolean } | null>(null);
  const analysedNow = item.data ? !!item.data.analysis : null;
  useEffect(() => {
    if (analysedNow === null) return;
    const was = known.current;
    known.current = { id, analysed: analysedNow };
    if (was && was.id === id && !was.analysed && analysedNow) refresh.set((n) => n + 1);
  }, [id, analysedNow]);
  // A notification that arrived while the page is open says "refresh". Beside a list the load
  // above follows it already; the item's own page asks again quietly.
  const seenTick = useRef(tick);
  useEffect(() => {
    if (seenTick.current === tick) return;
    seenTick.current = tick;
    if (!panel) item.poll();
  }, [tick]);
  // Sorted while the page is open (QA #32): the days appear where there were none, so one
  // sentence says what happened. However the answer came (asked again, or reloaded beside a list).
  const seen = useRef<{ id: string; stage: ItemDetail["stage"] } | null>(null);
  useEffect(() => {
    const now = item.data;
    if (!now) return;
    const before = seen.current;
    seen.current = { id: now.id, stage: now.stage };
    if (before?.id !== now.id || before.stage !== "saved" || now.stage === "saved") return;
    say(now.pinned ? t("item.sorted_now_kept") : t("item.sorted_now", { n: now.expiry_days ?? now.days_left ?? 0 }));
  }, [item.data]);
  // What this page itself has chosen for this item, since it was opened. The core does not say
  // who set a value, so this is all the page knows for certain about an item that is sorted.
  // The original is shut when there is a reading to start from and open when there is none yet; it keeps what the user chose
  // when the reading arrives in place (QA #26), and is decided again for another item.
  const original = useRef({ id, decided: false, open: true });
  const originalBox = useRef<HTMLDetailsElement>(null);
  // The actions at the foot of a phone's page float over what is read. The page is told how high they are, with the
  // 12 px over them, so that what it brings into view by itself comes to rest above them (web#479; `--bar-h`).
  const barBox = useRef<HTMLDivElement>(null);
  const barOn = !panel && !!item.data?.analysis;
  useEffect(() => {
    const bar = barBox.current;
    if (!bar) return;
    const root = document.documentElement;
    const tell = () => root.style.setProperty("--bar-h", `${bar.getBoundingClientRect().height + 12}px`);
    tell();
    const seenBar = new ResizeObserver(tell);
    seenBar.observe(bar);
    return () => {
      seenBar.disconnect();
      root.style.removeProperty("--bar-h");
    };
  }, [barOn, id]);
  const mine = useRef({ id, retention: false, assistant: false });
  if (mine.current.id !== id) mine.current = { id, retention: false, assistant: false };
  const manage = canManage();
  const extra = useLoad(async () => (manage ? Promise.all([api.assistants(), api.settings()]) : null), [manage]);
  const asset = useLoad(async () => (item.data?.asset_id ? api.asset(item.data.asset_id) : null), [item.data?.asset_id]);
  // Whether this item has a conversation already: it only decides the word on the way in ("continue" or the word for a
  // first time), so it is read only where the way in is shown, and a read that fails leaves the word for a first time.
  const chatOn = item.data?.can_chat === true;
  const chatted = useLoad(async () => (chatOn ? api.itemThread(id).catch(() => null) : null), [id, chatOn]);
  // The notes that came out of this item (project#8 c7571761863): read when the page opens and again whenever the lists are
  // told to look again (`tick`: the moment the item beside a list is read again, and a notification on the item's own page).
  // Coming back from the conversation the page opens anew, so a note kept there is in this read. A read that fails says
  // nothing: the first time there is no block (the rest of the page does not depend on it), and once the notes have been
  // listed a later read that fails leaves the lines that are there (a block that went away would look like notes lost).
  // What was read last is kept with the item it was read for, so one item's lines never stand under another.
  const notes = useLoad(async () => ({ of: id, notes: (await api.notesOfItem(id)).notes }), [id, tick]);
  const listed = useRef<{ of: string; notes: NoteSummary[] } | null>(null);
  if (notes.data) listed.current = notes.data;
  const [everyNote, setEveryNote] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // Going to another assistant with this item, from the item itself and without putting it in the queue first (cto,
  // web#286 c8105686554: the queue would have it read ahead, which nobody asked for). Offered where the entry's page
  // offers it: with an assistant that can deep dive. A device that may not manage reads who can on its own.
  const others = useLoad(async () => (manage ? null : Promise.all([api.assistants(), api.settings()]).catch(() => null)), [manage]);
  const who = extra.data ?? others.data;
  const divers = (who?.[0].assistants ?? []).filter((a) => a.steps.includes("deep_dive"));
  const [elsewhere, setElsewhere] = useState(false);
  const [busyHere, run] = useBusy();
  // Being deleted goes with the item (web#849): whoever comes back to it before the core has answered finds it
  // as whoever stayed has it, busy with that, though this page is not the one that asked.
  useLayoutEffect(() => {
    onNow.set(id, [...(onNow.get(id) ?? []), back]);
    return () => {
      const at = onNow.get(id) ?? [];
      const mine = at.lastIndexOf(back);
      onNow.set(id, at.filter((_, n) => n !== mine));
    };
  }, [id, back]);
  const goingAway = useStore(beingDeleted).includes(id);
  const busy = busyHere ?? (goingAway ? "delete" : null);
  const deleting = busy === "delete";
  // What was just chosen in one of the two controls, from the moment it is chosen until the core has answered (`busy` names
  // the control): the control shows this, with "Saving…" under it, and not the value the item had (QA #121: the control went
  // back to the old value for as long as the core took, so a choice looked as if it had not been taken). When the core has
  // answered the control shows what the item has: the new value, or after a refusal the old one, and the refusal is said.
  const picked = useRef("");
  // An action shows at once here too: the state line changes before the core has answered.
  const plain = itemActions(item.reload, (_, change) => {
    if (item.data) item.set(sameRead({ ...item.data, ...change }, item.data));
  });
  // Beside Today's list (a wide screen, web#285): after "seen", "not interested" or "Deep dive" the column moves on
  // to the next item that was not dealt with, and with none left it says that today is done. The card that was dealt
  // with stays in the list, fainter, with its mark. The sentence about it stands above the buttons, and taking it
  // back there ("Undo") brings the column back to the item it was made on, as a mark the core refuses does. "Deep
  // dive" goes the same way as the two marks (web#650), whichever address the item is open at: its own
  // (`/item/<id>`), or Today's with no item named (`/`).
  // Beside a daily digest's rows (`nav`, web#350) it is the same, with the row under the item as the next one (the
  // digest's question, after its last item).
  const way = nav ?? (panel && back === "/" && !slide ? todayNav : null);
  const desk = !!way;
  const moveOn = (mark: (itemId: string, was?: Change) => Promise<boolean>) => (itemId: string, was?: Change) => {
    if (!way) return mark(itemId, was);
    const next = way.next(itemId);
    const sent = mark(itemId, was);
    const s = said.get();
    const undo = s?.action;
    // The column turns to another item, or to none: the keyboard goes to the title of what comes up (web#666).
    const backTo = () => {
      const href = way.href(itemId);
      const same = location.pathname + location.search === href;
      columnTurned(href);
      go(href, true);
      if (same) columnStays();
      if (same) columnFailedStays();
    };
    if (s && undo) said.set({ ...s, action: { label: undo.label, run: () => (undo.run(), backTo()) } });
    const to = next ?? way.rest;
    columnTurned(to);
    go(to, true);
    // The core refused the mark: the card says what it said before, the reason is said, and the column goes back to
    // the item the reason is about, unless something else was opened meanwhile.
    const refused = () => void (location.pathname + location.search === to && backTo());
    void sent.then((ok) => ok || refused());
    return sent;
  };
  // Slid in over Today (761 to 1023 px wide): a mark closes it, as it closes the card of a phone. The list under it
  // shows the mark, and the sentence at the top of the screen has the way back.
  const shut = (mark: (itemId: string, was?: Change) => Promise<boolean>) => (itemId: string, was?: Change) => {
    const sent = mark(itemId, was);
    closeSlide();
    return sent;
  };
  const act: ItemActions = desk
    ? { ...plain, notInterested: moveOn(plain.notInterested), seen: moveOn(plain.seen), dive: moveOn(plain.dive) }
    : slide
      ? { ...plain, notInterested: shut(plain.notInterested), seen: shut(plain.seen) }
      : plain;
  // In the column the sentence about what just happened stands at this item's foot, above its buttons. Slid in over
  // Today it is said at the top of the screen, as on a phone.
  usePanelFoot(panel && !slide);
  // From 1680 wide the column has a narrow one beside the reading: where from, when, how long, verdict, key fact.
  const roomy = useMedia(ASIDE);
  const tight = useMedia(TIGHT);
  // An item that is leaving the deep-dive queue is shown as out of it, whatever a read says meanwhile (web#717).
  const it = useLeft(item.data);
  // The column turned to this item under a press: its title takes the keyboard once it is there (web#666).
  const here = !!it;
  useEffect(() => {
    if (panel && here && takeColumnTurn()) focusColumnTitle();
  }, [panel, id, here]);
  // It could not be read: the sentence that says so takes the keyboard instead, and gives it on to the title when
  // the item is read after all (web#727).
  // Not while the item is being deleted and its read says there is no such item (web#866): the core has deleted
  // it and has not answered the deletion yet. The page waits for that answer and says nothing of the item
  // meanwhile; deleted, the person goes back to the list, and "there is no such thing" was never in front of them.
  // Only the core's own answer says that: a 404 from anything else (a gateway's page) is a read that failed, and
  // is said as one (web#872).
  const going = goingAway && !it && item.status === 404 && item.stated;
  if (going) goneAtCore.add(id);
  const failed = !it && !!item.error && !going;
  // Not every press in the column turns it: a mark beside the queue, the way out of the queue and the undoing of a
  // mark beside any list leave the column on the item, which is read again where it stands. When that read fails
  // the column holds the one sentence, and the control that had the keyboard has lost it: taken off the page with
  // the item, or already at the press, when the buttons were put in another order. The keyboard goes to the
  // sentence then, and is not left on `<body>`.
  //
  // What is kept is where the person last put the keyboard: in the column or not. The keyboard says so when it
  // goes somewhere (`focusin`), and a press of the pointer says so when it is let go, by where the keyboard is
  // then: on what was pressed, or on nothing when that was a place that takes none. A control that is taken off
  // the page or moved while it has the keyboard is not heard here, in no browser the same way, and need not be: the
  // keyboard on nothing while the person last put it in the column is that.
  //
  // It is kept wherever the column has the sentence: beside the queue, Today's list and a digest's rows alike.
  // What a control of the item does, where it says so: a mark (`data-act`), or the one control of the state line,
  // which is the same node when it undoes a mark and when it is the way out of the queue (`data-does`).
  const doesOf = (control: HTMLElement) => control.dataset.act ?? control.dataset.does;
  const STATE_LINE = '[data-testid="item-state"] button';
  const MARKS = `[data-act], ${STATE_LINE}`;
  const inAColumn = panel && !slide;
  const heldIn = useRef(false);
  const pressedIn = useRef(false);
  const pressedOn = useRef<{ control: HTMLElement; does: string | undefined; stateLine: boolean } | null>(null);
  const heldOn = useRef<{ control: HTMLElement; does: string | undefined; marks: boolean } | null>(null);
  useEffect(() => {
    if (!inAColumn) return;
    const inColumn = (at: EventTarget | null) => at instanceof Element && at !== document.body && !!at.closest('[data-testid="panel"]');
    // And which control that was, by what it does: a control that is drawn anew as another one is not the one the
    // person put the keyboard on.
    const put = (at: EventTarget | null) => {
      heldIn.current = inColumn(at);
      heldOn.current = heldIn.current && at instanceof HTMLElement ? { control: at, does: doesOf(at), marks: at.matches(MARKS) } : null;
    };
    const went = (e: FocusEvent) => put(e.target);
    const pressed = () => put(document.activeElement);
    // Where the person's last press landed, of the pointer or of a key: a pointer does not give the keyboard to a
    // button everywhere (not on a Mac), and a press on a button of the column is a press in the column all the same.
    // And which control of the item it landed on, of those that change how the item stands, by what it does.
    const landed = (e: Event) => {
      pressedIn.current = inColumn(e.target);
      const control = pressedIn.current && e.target instanceof Element ? e.target.closest<HTMLElement>(MARKS) : null;
      pressedOn.current = control && { control, does: doesOf(control), stateLine: control.matches(STATE_LINE) };
    };
    pressed();
    document.addEventListener("focusin", went);
    document.addEventListener("mouseup", pressed, true);
    document.addEventListener("pointerdown", landed, true);
    document.addEventListener("keydown", landed, true);
    return () => {
      heldIn.current = false;
      heldOn.current = null;
      pressedIn.current = false;
      pressedOn.current = null;
      document.removeEventListener("focusin", went);
      document.removeEventListener("mouseup", pressed, true);
      document.removeEventListener("pointerdown", landed, true);
      document.removeEventListener("keydown", landed, true);
    };
  }, [inAColumn]);
  /** The person last put the keyboard in the column, and it is on nothing now. */
  const lostIn = () => heldIn.current && (!document.activeElement || document.activeElement === document.body);
  /** The person's last press landed in the column, and the keyboard is on nothing now (web#795). */
  const pressedInAndOnNothing = () => pressedIn.current && (!document.activeElement || document.activeElement === document.body);
  useEffect(() => {
    if (!panel) return;
    if (here) takeFailedTurn() && focusColumnTitle();
    else if (failed && [takeColumnTurn(), takeFailedTurn()].some(Boolean)) focusColumnFailed();
    else if (failed && (lostIn() || pressedInAndOnNothing())) focusColumnFailed();
  }, [panel, id, here, failed]);
  useEffect(() => leaveColumnFailed, [id]);
  // Beside the queue a press on the item leaves the column on it and draws it anew, and the control that was pressed
  // may not be there any more: "Not interested" on an item that is marked so, "Seen" on one that is seen. The
  // keyboard it had is not left on `<body>`, and not on another control either, which is where it is when what is
  // drawn in the pressed button's place is another button ("Deep dive", pressed next by a hand that goes on): it
  // goes to the item's title. Looked at after every drawing, and
  // nothing is done unless the person last put the keyboard in the column and it is on nothing now.
  // An item that was not there at the drawing before (it could not be read, and now is) is not this: there the
  // sentence had the keyboard, and gives it on to the title by its own rule, above. What that rule left on nothing
  // is left there: the keyboard is no longer held in the column.
  const besideTheQueue = inAColumn && !nav && back.startsWith(QUEUE_PATH);
  const drawn = useRef(false);
  /** The keyboard is still on the control the person put it on, and that control is another one now: the one they pressed is gone. */
  /**
   * The control the person last put the keyboard on changes how the item stands: one of its marks, or the one control
   * of its state line. Those are the ones that are there no more once they are pressed. Any other control that goes
   * with the keyboard on it (Delete when its question comes, Cancel in that question, a choice that cannot be made
   * while it is saved) leaves the keyboard where the browser leaves it, and the title does not take it.
   */
  const wasOnAMark = () => !!heldOn.current?.marks;
  /** The control the person's last press landed on is off the page, or is another one now. */
  const pressedIsGone = () => !!pressedOn.current && (!pressedOn.current.control.isConnected || doesOf(pressedOn.current.control) !== pressedOn.current.does);
  const becameAnother = () => !!heldOn.current && heldOn.current.control === document.activeElement && doesOf(heldOn.current.control) !== heldOn.current.does;
  useEffect(() => {
    // An item that was not there at the drawing before is not looked at for a press from before it went, as it is
    // not for where the keyboard was held, below: the sentence had the keyboard, and has its own rule.
    if (here && !drawn.current) pressedOn.current = null;
    if (besideTheQueue && here && lostIn() && (!drawn.current || wasOnAMark())) {
      if (drawn.current) focusColumnTitle();
      else heldIn.current = false;
    } else if (besideTheQueue && here && drawn.current && becameAnother()) focusColumnTitle();
    // Where the pointer gives the keyboard to no button (a Mac) it was never on the control that was pressed, and
    // neither of the two above sees the press. So the press itself is looked at: the person's last press landed in
    // the column, on a control that is there no more, and the keyboard is on nothing. One rule for a key and for a
    // pointer (user experience, web#808), as the sentence of an item that cannot be read has it (web#795).
    // Beside the queue that control is any of the marks or the one of the state line. Beside Today's list and a
    // digest's rows it is the one of the state line alone, whose whole line goes with what it said ("Undo" on a
    // mark, the way out of the queue; web#805): a mark turns the column there, and the title of what comes up has
    // the keyboard by that rule.
    else if (here && drawn.current && pressedInAndOnNothing() && pressedIsGone() && (besideTheQueue || (inAColumn && pressedOn.current?.stateLine))) {
      pressedOn.current = null;
      focusColumnTitle();
    }
    drawn.current = here;
  });
  // The question that Delete asks takes the keyboard when it comes, on Cancel: what is deleted cannot be had back,
  // and the press of a hand that goes on is not to be the one that deletes. When it goes with nothing deleted (Cancel,
  // or Escape) the keyboard is back on the Delete that asked. While it is there Tab goes round its own controls
  // and not on into the page behind (web#799). The same wherever the item is shown, and however Delete was pressed.
  const question = useRef<HTMLDivElement>(null);
  const cancels = useRef<HTMLButtonElement>(null);
  const asks = useRef<HTMLButtonElement>(null);
  const asked = useRef(false);
  // In the same drawing, not after it: there is no moment at which the question is seen and a key goes to the page
  // behind it (Escape would close the item, Enter would do nothing).
  useLayoutEffect(() => {
    if (confirming) cancels.current?.focus();
    else if (asked.current) asks.current?.focus();
    if (confirming && question.current) wholeOverTheFoot(question.current);
    asked.current = confirming;
  }, [confirming]);
  // While the item is being deleted Escape closes nothing, wherever the keyboard is (web#820): the column beside a
  // list and the layer that slid in hear the key on the page, and would close the item with the question in it,
  // while what was asked for is on its way. The key is taken before they hear it; they leave a key alone that
  // somebody has taken. In the question it is taken already, below.
  useLayoutEffect(() => {
    if (!deleting) return;
    const taken = (ev: KeyboardEvent) => void (ev.key === "Escape" && ev.preventDefault());
    document.addEventListener("keydown", taken, true);
    return () => document.removeEventListener("keydown", taken, true);
  }, [deleting]);
  // Escape held down from while the item was being deleted, and held still when the core has answered that it is
  // not deleted (web#827): the keys that the holding repeats close nothing either, neither the item nor the
  // question. They would have, the moment the answer came, under a finger that had not moved. Let go and pressed
  // again, the key is what it was. Only that one holding: Escape held down at any other time repeats as before.
  const held = useRef(false);
  const deletingNow = useRef(false);
  deletingNow.current = deleting;
  useLayoutEffect(() => {
    const down = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      if (deletingNow.current) held.current = true;
      else if (held.current && ev.repeat) ev.preventDefault();
      else held.current = false;
    };
    const up = (ev: KeyboardEvent) => void (ev.key === "Escape" && (held.current = false));
    document.addEventListener("keydown", down, true);
    document.addEventListener("keyup", up, true);
    return () => (document.removeEventListener("keydown", down, true), document.removeEventListener("keyup", up, true));
  }, []);
  const inQuestion = (ev: KeyboardEvent) => {
    if (ev.key === "Escape") {
      // Before the column hears it, which would close the item. While the item is being deleted the question
      // stays: what was asked for is on its way and is not taken back by this (web#814).
      const repeated = held.current && ev.repeat;
      ev.preventDefault();
      if (repeated) return;
      if (!deleting) setConfirming(false);
    } else if (ev.key === "Tab") {
      const stops = [...(question.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
      if (stops.length === 0) return;
      const at = stops.indexOf(document.activeElement as HTMLButtonElement);
      ev.preventDefault();
      stops[(Math.max(at, 0) + (ev.shiftKey ? stops.length - 1 : 1)) % stops.length].focus();
    }
  };
  if (original.current.id !== id) original.current = { id, decided: false, open: true };
  if (it && !original.current.decided) original.current = { id, decided: true, open: !it.analysis };
  // Beside the queue (the item opened from its entry there, or from a card of it): "Close" is the small button at the
  // top right, where the entry's own page has it, and not a line of words at the top left (web#652). It is that
  // button while the item is still being read too, in the same place, so that it does not jump when the item
  // arrives (web#688).
  const shuts = panel && !slide && !desk && back.startsWith(QUEUE_PATH);
  const closing = shuts && (
    <a class="btn quiet small item-shut" href={back} data-testid="panel-close">
      {t("common.close")}
    </a>
  );
  if (!it)
    return (
      // Beside the queue on a very wide screen the head with "Close" is as wide as the reading already (`data-aside`,
      // as the page has it once the item is there, when a narrow column stands beside the reading): "Close" is where
      // it will be, and does not move when the item arrives (web#708).
      <div class={`page reading${panel ? " beside" : ""}`} data-aside={shuts && roomy ? "" : undefined}>
        {!desk && !shuts && <Top to={back} panel={panel} slide={slide} />}
        {shuts && <header class="stack tight item-head item-head-shut">{closing}</header>}
        {failed && panel && !slide ? (
          // The block that holds the sentence can be given the keyboard, and is no stop of Tab (web#727).
          <div class="read-failed" role="group" aria-labelledby={FAILED_ID} tabIndex={-1} data-read-failed="">
            <p class="sentence bad" role="alert" id={FAILED_ID}>{item.error}</p>
          </div>
        ) : (
          <Loading error={going ? null : item.error} />
        )}
        {panel && (
          <div class="panel-foot">
            {!slide && <Said at="panel" />}
          </div>
        )}
      </div>
    );
  const zone = session.get().user?.timezone;

  /** After any change the core's answer replaces what is shown, and one sentence says what is true now. */
  const changed = (next: ItemDetail, sentence: string) => {
    item.set(next);
    refresh.set((n) => n + 1);
    say(sentence);
  };
  // An assistant's name as this page says it, in every place that says one (tickets 976 and 982). The assistants are
  // read for this page, and the one among them with this id says whether it is the built-in one: that one has the
  // page's own word, and any other its own name. An assistant that is not among them (it was taken away, or they are
  // not read yet, or could not be) has nothing but the name the item gives, and is told by that name, as everywhere
  // else.
  const nameHere = (a: { id: string; name: string }) => {
    const listed = who?.[0].assistants.find((x) => x.id === a.id);
    return listed ? (listed.built_in ? t("assistant.built_in") : a.name) : assistantName(a.name);
  };
  const setAssistant = (assistant: string) => {
    picked.current = assistant;
    return run("assistant", async () => {
      const next = await api.updateItem(id, { dispatch_to: assistant });
      mine.current.assistant = true;
      changed(next, `${t("item.now_assistant", { name: next.dispatch_to ? nameHere(next.dispatch_to) : "" })} ${retentionSentence(next, zone)}`);
    });
  };
  /** The one retention control: a number of days, or never. Days on a kept item give it an end date again. */
  const setRetention = (value: string) => {
    picked.current = value;
    return run("retention", async () => {
      if (value === "never") await api.pin(id, true);
      const next = value === "never" ? await api.item(id) : await api.updateItem(id, { expiry_days: Number(value) });
      mine.current.retention = true;
      changed(next, retentionSentence(next, zone));
    });
  };
  /** Without the manage tier there are no days to choose from: keeping without expiry, and the way back. */
  const pin = (on: boolean) =>
    run("retention", async () => {
      await api.pin(id, on);
      const next = await api.item(id);
      mine.current.retention = true;
      changed(next, retentionSentence(next, zone));
    });
  const remove = () => {
    const pressedAt = location.pathname + location.search;
    // What the item's card shows on its first line at this moment, which is what the person finds it by in the
    // list: its title; for one that has none, the address of a link whose card says "received", "analysing" or
    // "couldn't analyse", and otherwise what a card calls such an item.
    const name = (it && (titleAddressOf(it, rules?.content_unavailable) ?? ((isStandInTitle(it, rules?.content_unavailable) && shared(rules?.notifications[untitledKey(it.kind)])) || it.title))) || t("queue.untitled");
    beingDeleted.set((ids) => [...ids, id]);
    return run("delete", async () => {
      try {
        await api.deleteItem(id, DELETE_WITHIN_MS);
      } catch (err) {
        // The answer did not come in the time it is given, and is not waited for any longer (ticket 902). What is
        // known by now decides. The item's read has said, in the core's own words, that there is no such item: it
        // is deleted. Otherwise it is not, and the sentence names it, also for whoever still has the question in
        // front of them: the item, its row and Delete are there, and Delete can be pressed again.
        const late = err instanceof ApiError && err.late;
        if (late && goneAtCore.has(id)) return deleted(pressedAt);
        // The core's own answer that there is no such item: it was deleted before this came, in another window
        // or on another device. That is what was asked for, and it is said as a deletion (web#849).
        if (err instanceof ApiError && err.stated && err.status === 404) return deleted(pressedAt);
        // Not deleted, and the question is not in front of the person: they went elsewhere meanwhile, and may be
        // back on the item, at the same address or another, where nothing is asked any more. The sentence says
        // which item it is about (web#828, web#854). With the question in front of them it is said as before.
        if (!late && document.querySelector(`[data-open-item="${CSS.escape(id)}"] [role="alertdialog"]`)) throw err;
        // Why, where it is known: no connection, or the core's own sentence for what it refused, as it would be
        // shown to a person who stayed.
        const offline = err instanceof ApiError && err.status === 0;
        const reason = refusedIn(err);
        sayErrorOf(name, (title) => (offline ? t("item.not_deleted_offline", { title }) : reason ? t("item.not_deleted_because", { title, reason }) : t("item.not_deleted", { title })), !!reason);
        return;
      } finally {
        beingDeleted.set((ids) => ids.filter((other) => other !== id));
        goneAtCore.delete(id);
      }
      deleted(pressedAt);
    });
  };
  const deleted = (pressedAt: string) => {
    // Today, with this item's card open on a phone, closes the card for it (web#857).
    deletedHere.add(id);
    refresh.set((n) => n + 1);
    say(t("item.deleted"));
    // The person went elsewhere while the core was deleting it (another item of the list, the layer closed and
    // another opened, the browser's Back): they stay where they are, and the sentence is said there (web#827).
    // Whoever is on this item now is not elsewhere, at whatever address: they may have left and come back to it
    // by another way than the one they came by first, as by its row beside Today's list when the page itself had
    // put the item in the column (web#840). They are on it from the moment they asked for it, though it is still
    // being read and nothing of it shows (web#856).
    const onIt = (onNow.get(id) ?? []).length > 0;
    if (location.pathname + location.search !== pressedAt && !onIt) return;
    // The list they go back to is the one the item is beside now, not the one it was beside when Delete was
    // pressed: asked beside Today's list and come to beside the queue meanwhile, the queue it is (web#857).
    const list = onNow.get(id)?.at(-1) ?? back;
    // Opened from its entry of the queue, the entry went with it: the queue is the way back.
    go(list.startsWith(QUEUE_PATH) ? QUEUE_PATH : list, true);
  };

  // Everyone who can analyse, and whoever has the item now even if they no longer can.
  const analysers = (extra.data?.[0].assistants ?? []).filter((a) => a.kind !== "chat" && a.steps.includes("analysis")).map((a) => ({ id: a.id, name: nameHere(a) }));
  if (it.dispatch_to && !analysers.some((a) => a.id === it.dispatch_to!.id)) analysers.unshift({ id: it.dispatch_to.id, name: nameHere(it.dispatch_to) });
  // Until the item is sorted the core only holds a placeholder for how long it is kept: the
  // dispatch step decides that when it sorts the item (QA #32). The placeholder is not shown as
  // a decision. A value the user chose is one: before sorting, the core lists an `expiry:` tag
  // (and names an assistant) only when the user set it.
  const sorted = it.stage !== "saved";
  if (!sorted && (it.tags ?? []).some((tag) => tag.startsWith("expiry:"))) mine.current.retention = true;
  if (!sorted && it.dispatch_to) mine.current.assistant = true;
  const decided = sorted || !!it.pinned || mine.current.retention;
  const days = it.pinned || !decided ? null : (it.expiry_days ?? null);
  const options = [...new Set([...(extra.data?.[1].expiry_options ?? []), ...(days === null ? [] : [days])])].sort((a, b) => a - b);
  // No days left and in the deep-dive queue: the line says what the queue does for the item, and no longer "0 days left" (web#79).
  const lifeIs = lifeOf(it, decided, queueIdleDays(about));
  const life = lifeIs && t(lifeIs.key, lifeIs.vars);
  // After sorting, a value the user has not chosen says who set it.
  // The core says who decided each value; an older core does not, and then the note shows unless
  // this page changed the value itself.
  const retentionBySorting = sorted && !it.pinned && !mine.current.retention && (it.retention_set_by ?? "triage") !== "user";
  const assistantBySorting = sorted && !!it.dispatch_to && !mine.current.assistant && (it.assistant_set_by ?? "triage") !== "user";
  const defaultDays = Number(about?.limits?.item_expiry_default_days) || 30;
  const state = it.in_queue ? t("digest.in_queue") : it.signal === "not_interested" ? t("action.not_interested") : it.signal === "seen" ? t("action.seen") : null;
  const was = { signal: it.signal ?? null, in_queue: !!it.in_queue };
  // The video of the item (#103): while it is read the analysis waits and the page says so; a video that was not read is said once, beside the
  // author's words, and the rest of the page is as it was. A video that was read is the block of recognized text.
  const video = rules?.video;
  const reading = it.video_state === "reading" ? shared(video?.reading) || null : null;
  const videoLine =
    it.video_state === "no_speech" ? shared(video?.no_speech)
    : it.video_state === "too_long" ? shared(video?.too_long, { minutes: Number(about?.limits?.video_max_minutes) || 15 })
    // Where the page already says why nothing of the item was had, "what is said in the video could not be fetched"
    // would say the same thing once more, and of a page that may be no video at all (web#421). The other states stay.
    : it.video_state === "unavailable" && !reasonOf(it) ? shared(video?.unavailable)
    : null;
  // The analysis itself says that the content could not be read.
  const unreadSaid = !!it.analysis?.unavailable;
  const written = listed.current?.of === id ? listed.current.notes : [];
  const aside = panel && roomy;
  // Only an item that was read has something to take to an assistant (the three buttons stand on the same ground).
  // An item whose content could not be read has a reading that says only that: there is nothing to take anywhere, as
  // on its entry's page in the queue (web#652).
  const goesElsewhere = divers.length > 0 && !!it.analysis && !it.analysis.unavailable;
  const savedAt = t("item.saved_at", { when: dateTime(it.created_at, zone) });
  // `bar`: in the row at a phone's foot. There an item in the queue has the button "In the deep-dive queue" right under
  // this line: the line does not show the same words a second time, and what is seen of it is the way out of the
  // queue (web#652). The words stay for a screen reader, which is told the state before the way out of it.
  const stateLineOf = (bar: boolean) => state && (
    <p class="item-state" data-testid="item-state" aria-label={t("item.state")}>
      {bar && it.in_queue ? <span class="visually-hidden">{state}</span> : <State dot="solid">{state}</State>}
      <button
        class="link"
        type="button"
        data-does={it.in_queue ? "leave_queue" : "restore"}
        onClick={() => act.restore(id, was)}
        title={it.in_queue ? undefined : t("action.restore_hint", { what: state })}
      >
        {it.in_queue ? t("queue.remove") : t("action.restore")}
      </button>
    </p>
  );
  // An item with no page to go to (words, a picture, a file): its original is further down this column.
  const showOriginal = () => {
    const box = originalBox.current;
    if (!box) return;
    box.open = true;
    original.current.open = true;
    box.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  // Why nothing of it was had, where the core says so and this page knows the value (web#415): that reason's two
  // sentences, in the place of the two that fit every case. Any other value, null, or no key at all: both as they always were.
  const reason = reasonOf(it);
  const notHad = reason ? { reason, said: t(reasonWords[reason].said) } : undefined;
  const unavailableHint = it.content_unavailable && it.kind === "link" && (
    <p class="quiet small" data-testid="unavailable-hint" data-reason={reason ?? undefined}>
      {t(reason ? reasonWords[reason].hint : "item.unavailable_hint")}
    </p>
  );
  // The pictures of a link stand above its reading, out of "Original" (web#415): the cover the core kept for a post is one
  // of them, and nothing says which. A text's pictures stay under its words, inside "Original" (web#268).
  const picturesUp = it.kind === "link" && !!it.attachment_ids?.length;
  return (
    <div class={`page reading${panel ? " beside" : ""}`} data-open-item={id} data-aside={aside ? "" : undefined}>
      {/* Beside Today's list there is always an item open, so there is nothing to close. */}
      {!desk && !shuts && <Top to={back} panel={panel} slide={slide} />}
      {/* What the list it was opened from says of it (a daily digest's sentence, web#352), over the title. */}
      {above}
      <article class="stack">
        <header class={`stack tight item-head${shuts ? " item-head-shut" : ""}`}>
          <h1 class="item-title">
            <KindIcon kind={it.kind} /> {it.title}
          </h1>
          {!aside && (
            <p class="quiet small" data-testid="item-meta">
              {[it.site, savedAt, life].filter(Boolean).join(" · ")}
            </p>
          )}
          {closing}
        </header>

        {/* From 1680 wide, beside a list: the narrow column beside the reading. */}
        {aside && (
          <aside class="item-aside" data-testid="item-aside">
            <dl>
              <div>
                <dt>{t("desk.source")}</dt>
                <dd class="break">{it.site || t(`kind.${it.kind}`)}</dd>
              </div>
              <div>
                <dt>{t("desk.saved")}</dt>
                <dd>{dateTime(it.created_at, zone)}</dd>
              </div>
              {life && (
                <div>
                  <dt>{t("desk.life")}</dt>
                  <dd>{life}</dd>
                </div>
              )}
              {it.analysis?.verdict && !it.analysis.unavailable && (
                <div>
                  <dt>{t("field.verdict")}</dt>
                  <dd>
                    <VerdictMark verdict={it.analysis.verdict} />
                  </dd>
                </div>
              )}
              {it.analysis?.key_fact && !it.analysis.unavailable && (
                <div>
                  <dt>{t("field.key_fact")}</dt>
                  <dd>{it.analysis.key_fact}</dd>
                </div>
              )}
            </dl>
          </aside>
        )}

        {/* A link's pictures: under the title and its line, above the reading. Their frames are there with the page, so the
            reading does not move down when a picture arrives. No picture: no block, and no room kept for one. */}
        {picturesUp && <ItemPictures ids={it.attachment_ids!} title={it.title} above />}

        {/* The reading comes first (the analysis, then what it rests on). What the page could not give is said here, where the
            reading would be, and never as a fragment of the page (A13). */}
        <section class="read" aria-label={t("item.analysis")}>
          <h2 class="label">{t("item.analysis")}</h2>
          {/* That the content could not be read is said once: here while nobody has analysed the item yet; after that by the
              analysis, which says only that (`AnalysisFields`). The two used to stand one above the other. */}
          {it.content_unavailable && !it.analysis && (
            <p class="sentence" data-testid="unavailable-said" data-reason={notHad?.reason}>
              {notHad?.said ?? shared(rules?.content_unavailable)}
            </p>
          )}
          {/* What to do instead, said once where the user looks for the content (QA #85): below that sentence, whichever of the two says it. */}
          {!unreadSaid && unavailableHint}
          {it.analysis ? (
            <>
              <AnalysisFields a={it.analysis} beside={aside} notHad={notHad} />
              {unreadSaid && unavailableHint}
              {/* Who analysed it. Not under a reason's sentences: those are the page's words, not the assistant's (web#415). */}
              {!(notHad && unreadSaid) && <p class="quiet small" data-testid="analysis-signed">{t("today.signed", { name: nameHere(it.analysis.assistant) })}</p>}
            </>
          ) : (
            <>
              <p class="sentence quiet" data-testid={reading ? "video-reading" : undefined}>
                {reading ?? t("item.not_analysed")}
              </p>
              {/* Where the item really is: not sorted yet, or with the assistant that will read it. */}
              <p class="quiet small" data-testid="item-stage">
                {it.dispatch_to ? t("today.given_to", { name: nameHere(it.dispatch_to) }) : t(it.stage === "saved" ? "today.received_working" : "today.received_reading")}
              </p>
            </>
          )}
          {/* A video that was not read is said once, beside the reading (#103). */}
          {videoLine && <p class="quiet small" data-testid="video-state">{videoLine}</p>}
        </section>

        {/* What an automatic lookup found (web#358): under the reading and above the way into the conversation, a card of its
            own, and never inside "Original": it is not the post's. Shown whether or not the item has a reading. */}
        <AutoLookup found={it.auto_lookup} rules={rules?.auto_lookup} />

        {/* The conversation about this item, under its reading: it opens on its own full screen and is found again there. Only
            when the core says the conversation is on (`can_chat` true; false or absent: no way in, and nothing in its place). */}
        {((it.can_chat === true && !panel) || goesElsewhere) && (
          <div class="item-ways">
            {it.can_chat === true && !panel && (
              <a class="btn" href={`/item/${encodeURIComponent(id)}/chat`} data-testid="chat-open">
                <Icon name="chat" />
                {t(entryWord(chatted.data))}
              </a>
            )}
            {/* The second way, as on the entry's page: the opening line for another assistant. Two presses from here,
                and the item is not put in the queue. Beside a list the conversation is in the row at the foot. */}
            {goesElsewhere && (
              <button class="btn quiet" type="button" data-testid="item-elsewhere" onClick={() => setElsewhere(true)}>
                <Icon name="out" />
                {t("dive.elsewhere")}
              </button>
            )}
          </div>
        )}
        {elsewhere && <DeepDive itemId={id} able={divers} preferred={who?.[1].roles.deep_dive ?? null} onClose={() => setElsewhere(false)} onWent={() => refresh.set((n) => n + 1)} />}

        {/* The notes of this item, newest first: each line opens its note. Three at first, and one line that shows them all.
            With no note, or when they could not be read at all, there is no block and nothing in its place. */}
        {written.length > 0 && (
          <section class="stack tight" aria-label={t("item.notes")} data-testid="item-notes">
            <h2 class="label">{t("item.notes")}</h2>
            <ul class="item-notes">
              {(everyNote ? written : written.slice(0, NOTES_FIRST)).map((n) => {
                // What tells this note from the others of the item: the question it was kept from, when the core names one;
                // the item's own title says nothing here (src/note-line.ts). Two lines at most, on the whole width; the moment, to the
                // minute, on a line of its own under it, as on the Notes page (project#8 c7585961519).
                const lead = leadOfItemNote(n, it, rules?.content_unavailable);
                return (
                  <li key={n.id}>
                    <a class="item-note" href={`/notes/${encodeURIComponent(n.id)}`} data-note={n.id}>
                      <span class="title-clip" title={lead.text} data-lead={lead.from}>{lead.text}</span>
                      <span class="quiet small">{dateTime(n.created_at, zone)}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
            {!everyNote && written.length > NOTES_FIRST && (
              <div>
                <button class="link small" type="button" data-testid="item-notes-all" onClick={() => setEveryNote(true)}>
                  {t("item.notes_all", { n: written.length })}
                </button>
              </div>
            )}
          </section>
        )}

        {/* The original, on request: shut when there is a reading to start from, open when there is nothing else to read yet. */}
        <details class="original" ref={originalBox} open={original.current.open} aria-label={t("action.original")}>
          <summary>{t("action.original")}</summary>
          <div class="stack tight">
            {it.url && (
              <a class="link break original-link" href={it.url} target="_blank" rel="noopener noreferrer" data-testid="original-link">
                {it.site || t("action.original")}
                <Icon name="out" />
              </a>
            )}
            {asset.data?.content_type.startsWith("image/") && <img class="original-image" src={asset.data.download_url} alt={it.title} />}
            {it.body && <div class="original-body">{it.body}</div>}
            {/* The pictures a text carries, after its words (web#268). A link's are above the reading, and not here again. */}
            {!picturesUp && !!it.attachment_ids?.length && <ItemPictures ids={it.attachment_ids} title={it.title} />}
            {/* What is said in the video is read apart from the page's words, and shown apart from them (#103). */}
            {it.recognized_text && (
              <div class="stack tight recognized" data-testid="recognized-text">
                <h3 class="label">{shared(rules?.video?.recognized_text_label)}</h3>
                <div class="original-body">{it.recognized_text}</div>
                <p class="quiet small" data-testid="recognized-note">{shared(rules?.video?.recognized_text_note)}</p>
              </div>
            )}
            {/* The file itself: an image or a PDF opens in a tab; a text file, whose text is above, is downloaded (QA #31). */}
            {asset.data && it.asset_id && (
              <p>
                <SavedFile assetId={it.asset_id} type={asset.data.content_type} name={it.title} />
              </p>
            )}
          </div>
        </details>

        <section class="stack" aria-label={t("item.kept_for")}>
          {manage && (
            <>
              <div class="form-grid">
                <label>
                  <span class="label">{t("item.analysed_by")}</span>
                  <Select
                    data-testid="analysed-by"
                    value={busy === "assistant" ? picked.current : (it.dispatch_to?.id ?? "")}
                    disabled={busy !== null || !extra.data}
                    aria-busy={busy === "assistant"}
                    onChange={(ev) => ev.currentTarget.value && setAssistant(ev.currentTarget.value)}
                  >
                    {/* Before dispatch nobody has it yet. That is a state, not something to choose. */}
                    {!it.dispatch_to && (
                      <option value="" disabled>
                        {t("item.not_assigned")}
                      </option>
                    )}
                    {analysers.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                  {busy === "assistant" ? (
                    <span class="quiet small" role="status" data-testid="assistant-saving">{t("item.saving")}</span>
                  ) : (
                    assistantBySorting && <span class="quiet small" data-testid="assistant-note">{t("item.set_by_sorting")}</span>
                  )}
                </label>
                <label>
                  <span class="label">{t("item.kept_for")}</span>
                  <Select
                    data-testid="kept-for"
                    value={busy === "retention" ? picked.current : it.pinned ? "never" : String(days ?? "")}
                    disabled={busy !== null || !extra.data}
                    aria-busy={busy === "retention"}
                    onChange={(ev) => setRetention(ev.currentTarget.value)}
                  >
                    {/* Not sorted yet and not chosen: nothing is decided. That is a state, not something to choose. */}
                    {!decided && (
                      <option value="" disabled>
                        {t("item.decided_when_sorted")}
                      </option>
                    )}
                    {options.map((d) => (
                      <option key={d} value={String(d)}>
                        {t("item.days", { n: d })}
                      </option>
                    ))}
                    <option value="never">{t("item.keep")}</option>
                  </Select>
                  {busy === "retention" ? (
                    <span class="quiet small" role="status" data-testid="retention-saving">{t("item.saving")}</span>
                  ) : (
                    retentionBySorting && <span class="quiet small" data-testid="retention-note">{t("item.set_by_sorting")}</span>
                  )}
                </label>
              </div>
              {!decided && <p class="quiet small" data-testid="retention-undecided">{t("item.undecided_hint", { n: defaultDays })}</p>}
            </>
          )}
          <div class="row">
            {!manage && (
              <button class="btn quiet" type="button" disabled={busy !== null} aria-busy={busy === "retention"} onClick={() => pin(!it.pinned)}>
                {it.pinned ? t("item.unkeep") : t("item.keep")}
              </button>
            )}
            {manage && !confirming && (
              <button ref={asks} class="btn quiet danger" type="button" disabled={busy !== null} aria-busy={deleting || undefined} onClick={() => setConfirming(true)}>
                <Icon name="trash" />
                {t("item.delete")}
              </button>
            )}
          </div>
          {confirming && (
            <div ref={question} class="confirm" role="alertdialog" aria-label={t("item.delete")} onKeyDown={inQuestion}>
              <p class="bad">{t("item.delete_confirm")}</p>
              <div class="row">
                {/* While the item is being deleted this button is not to be pressed again, and it says so (`aria-disabled`,
                    and a press does nothing), but it is not taken out of the keyboard's way (`disabled`): Chromium lets
                    the keyboard go from a button that is, so it was on nothing, outside the question, where Escape
                    closes the item and Tab goes into the page behind (web#807). */}
                <button
                  class="btn danger"
                  type="button"
                  disabled={busy !== null && busy !== "delete"}
                  aria-disabled={busy === "delete" || undefined}
                  aria-busy={busy === "delete"}
                  onClick={() => void (busy === null && remove())}
                >
                  {t("item.delete")}
                </button>
                {/* While the item is being deleted the question stays, and neither Cancel nor Escape takes it away:
                    the item would be deleted all the same, and "Cancel" would have said what is not so. Cancel says
                    that it is not to be pressed and looks it (`.confirm .btn[aria-disabled="true"]`), and keeps the
                    keyboard, as the Delete beside it. When the item is not deleted it can be pressed again (web#814). */}
                <button ref={cancels} class="btn quiet" type="button" aria-disabled={deleting || undefined} onClick={() => void (deleting || setConfirming(false))}>
                  {t("common.cancel")}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* What the user can do now, at the foot where a thumb is, and only what is true of this item: an item nobody has read yet has
            nothing to decide; one that was dealt with shows how and the way back. */}
        {!panel && it.analysis && (
          <div class="actionbar" role="group" aria-label={t("item.state")} ref={barBox}>
            {stateLineOf(true)}
            <Actions itemId={id} act={act} was={was} />
          </div>
        )}
        {/* Beside a list (web#285): the foot of the column, which stays while the reading scrolls. The sentence about
            what just happened, with its way back, and under it one row: at the left the way to the original and to the
            conversation, at the right the three actions, "Deep dive" last. */}
        {panel && (
          <div class="panel-foot" data-testid="panel-foot">
            {!slide && <Said at="panel" />}
            {it.analysis && stateLineOf(false)}
            <div class="panel-row" role="group" aria-label={t("item.state")}>
              {it.url ? (
                <a class="btn quiet plain" href={it.url} target="_blank" rel="noopener noreferrer" data-testid="open-page">
                  <Icon name="out" />
                  {t("action.open_page")}
                </a>
              ) : (
                <button class="btn quiet plain" type="button" data-testid="read-original" onClick={showOriginal}>
                  {t("action.read_original")}
                </button>
              )}
              {it.can_chat === true && (
                <a class="btn quiet plain panel-chat" href={`/item/${encodeURIComponent(id)}/chat`} data-testid="chat-open">
                  <Icon name="chat" />
                  {t(tight ? `${entryWord(chatted.data)}_short` : entryWord(chatted.data))}
                </a>
              )}
              {it.analysis && <Actions itemId={id} act={act} was={was} />}
            </div>
          </div>
        )}
      </article>
    </div>
  );
}

/**
 * The top of the page: the way back. No page has a status bar (web#282, web#285): the mark on the settings' entry
 * says when the assistants are in trouble.
 */
function Top({ to, panel, slide = false }: { to: string; panel: boolean; slide?: boolean }) {
  if (panel) return <BackLink to={to} panel slide={slide} />;
  return (
    <div class="item-top">
      <BackLink to={to} panel={false} />
    </div>
  );
}

/**
 * Back to the list: a way back on the item's own page, "Close" when the list is beside it. The way back to Today goes
 * back to the Today the item was entered from, when it was entered from one (`today-back.ts`, web#233).
 */
function BackLink({ to, panel, slide = false }: { to: string; panel: boolean; slide?: boolean }) {
  // Slid in over Today, "Close" goes back to the Today that is under it and leaves it where it stands.
  const shut = (ev: MouseEvent) => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    ev.preventDefault();
    closeSlide();
  };
  // The way back to a day's digest says which day (ticket 904). Entered from that digest, it goes one entry back,
  // to the digest as it stood; come to any other way, it goes to the digest's address.
  const ofDay = /^\/digest\/(\d{4}-\d{2}-\d{2})$/.exec(to)?.[1];
  const backToDigest = (ev: MouseEvent) => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    if (!(history.state as { fromDigest?: boolean } | null)?.fromDigest) return;
    ev.preventDefault();
    history.back();
  };
  return (
    <a class="link back" href={to} data-testid={panel ? "panel-close" : undefined} onClick={slide ? shut : !panel && to === "/" ? backToToday : !panel && ofDay ? backToDigest : undefined}>
      {panel ? t("common.close") : `‹ ${ofDay ? t("digest.title_day", { day: dayName(ofDay) }) : t(to.startsWith("/digest") ? "nav.digest" : to.startsWith(QUEUE_PATH) ? "notes.waiting" : to.startsWith("/notes") ? "nav.notes" : "nav.today")}`}
    </a>
  );
}
