// "Settings › Devices", under the keys (design `static-key-1217`): the devices signed in to the account, and the
// assistants connected the old way.
//
// Signed-in devices are rows as the core gives them: the sign-ins of one kind and one name together, the row of this
// device first. Opened, a row can be renamed and its sign-ins revoked, all but the one this page is signed in with.
// Revoking a row is done at the press and said in the notice: what it costs is signing in again. The rows not used
// for long stand as a group of their own, which can be revoked together, and that is asked first, in a card.
//
// An assistant connected the old way is removed after a card asks: it cannot come back by itself. The same assistant
// connected several times from this machine is one row, and removing it removes each connection.
import { useEffect, useRef, useState } from "preact/hooks";
import { api } from "../api";
import { DEVICE_NAME_MAX, EARLIER_SHOWN, earlierAssistants, lastUsedOf, othersOf, signInsOf, splitGroups, type EarlierRow } from "../devices";
import { t } from "../i18n";
import { notice, refusedIn, unsayError, useLoad } from "../lib";
import { nameUnusable } from "../keys";
import { meta } from "../session";
import type { DeviceGroup } from "../types";
import { KeyPicture, whenSaid } from "./KeysBlock";
import { dateSaid } from "./KeysList";
import { Loading, Sheet } from "./ui";

const done = (text: string) => void notice({ text, whole: true });
/** What went wrong stays until it is pressed away or something else is said. */
const wrong = (text: string) => void notice({ text, bad: true, whole: true, tap: true }, null);
/** A sentence that counts, said of one: English has words of its own for it ("this row", "the other one"). */
const counted = (key: "rows.stale.title" | "rows.revoke_others" | "rows.revoked_others_said" | "rows.revoke_others_failed" | "rows.stale.more" | "rows.stale.do" | "rows.stale.keep", n: number) => t(n === 1 ? `${key}_one` : key, { n });
const staleDays = () => {
  const v = meta.get()?.limits?.device_stale_days;
  return typeof v === "number" ? v : 30;
};

/** Under a row's name: when it was last used, and with more than one sign-in how many there are. */
function usedLine(g: DeviceGroup): string {
  const when = whenSaid(lastUsedOf(g));
  const one = g.group_count <= 1;
  if (g.stale) return one ? t("rows.stale_last", { when }) : t("rows.stale_last_n", { when, n: g.group_count });
  return one ? t("rows.last", { when }) : t("rows.last_n", { when, n: g.group_count });
}

function RenameRow({ g, onSaved, onClose }: { g: DeviceGroup; onSaved: (row: DeviceGroup) => void; onClose: () => void }) {
  const [name, setName] = useState(g.name);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);
  const save = () => {
    const to = name.trim();
    if (busy || !to) return;
    if (to === g.name) return onClose();
    // A name the core would refuse for a character in it is not sent: the same sentence, at once (web#572).
    if (nameUnusable(to)) return wrong(t("keys.rename.unusable_said"));
    setBusy(true);
    api.renameDeviceGroup(g.id, to).then(onSaved, (err) => {
      setBusy(false);
      // The core refused the name in words of its own: those are said. Anything else is the page's sentence.
      const refused = refusedIn(err);
      if (refused) return wrong(refused);
      wrong(t("keys.rename.failed_said"));
    });
  };
  return (
    <form
      class="key-rename"
      data-testid="row-rename"
      onSubmit={(ev) => {
        ev.preventDefault();
        save();
      }}
    >
      <input type="text" value={name} maxLength={DEVICE_NAME_MAX} aria-label={t("keys.rename")} autocomplete="off" ref={field}
        onInput={(ev) => {
          setName(ev.currentTarget.value);
          // The name is being corrected: what was said of the one that was not saved goes (QA #33).
          unsayError();
        }}
      />
      <button class="btn small" type="submit" disabled={busy || !name.trim()} aria-busy={busy} data-testid="row-rename-save">
        {t("keys.rename.save")}
      </button>
      <button class="btn quiet small" type="button" onClick={onClose}>
        {t("keys.rename.cancel")}
      </button>
    </form>
  );
}

/** The card that asks before every row not used for long is revoked: which rows, how many sign-ins, when each was last used. */
function RevokeStale({ rows, onDone, onClose }: { rows: DeviceGroup[]; onDone: (revoked: number) => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [shaken, setShaken] = useState(0);
  const revoke = () => {
    if (busy) return;
    setBusy(true);
    api.revokeStaleDeviceGroups(rows.map((g) => g.id)).then(
      (answer) => onDone(answer.revoked),
      () => {
        setBusy(false);
        setFailed(true);
        setShaken((n) => n + 1);
      },
    );
  };
  return (
    <Sheet title={counted("rows.stale.title", rows.length)} onClose={onClose} testid="stale-revoke" shaken={shaken}>
      <p class="key-sheet-words">{t(signInsOf(rows) === 1 ? "rows.stale.lead_one" : "rows.stale.lead", { n: signInsOf(rows), days: staleDays() })}</p>
      <ul class="row-which" data-testid="stale-which">
        {rows.map((g) => (
          <li key={g.id}>
            <KeyPicture name="device" />
            <span>{g.name}</span>
            <small>{g.group_count <= 1 ? whenSaid(lastUsedOf(g)) : t("rows.which_n", { when: whenSaid(lastUsedOf(g)), n: g.group_count })}</small>
          </li>
        ))}
      </ul>
      <p class="key-sheet-words">{counted("rows.stale.more", rows.length)}</p>
      {failed && (
        <p class="key-sheet-words bad" role="alert" data-testid="stale-revoke-failed">
          {t("rows.revoke_failed")}
        </p>
      )}
      <div class="key-acts ends">
        <button class="btn quiet" type="button" onClick={onClose}>
          {counted("rows.stale.keep", rows.length)}
        </button>
        <button class="btn danger" type="button" disabled={busy} aria-busy={busy} data-testid="stale-revoke-do" onClick={revoke}>
          {counted("rows.stale.do", rows.length)}
        </button>
      </div>
    </Sheet>
  );
}

export function SignedInDevices() {
  const list = useLoad(api.deviceGroups, []);
  const [open, setOpen] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const groups = list.data?.groups;
  const revoke = (g: DeviceGroup) => {
    if (revoking) return;
    setRevoking(g.id);
    api.revokeDeviceGroup(g.id).then(
      (answer) => {
        setRevoking(null);
        if (!g.this_device) setOpen(null);
        done(g.this_device ? counted("rows.revoked_others_said", answer.revoked) : t("rows.revoked_said", { name: g.name }));
        list.poll();
      },
      () => {
        setRevoking(null);
        // "This row" is said of a row that goes whole; of this device's, whose own sign-in stays, how many others.
        wrong(g.this_device ? counted("rows.revoke_others_failed", othersOf(g)) : t("rows.revoke_row_failed"));
        // What the core has now: a row that went anyway is not left standing.
        list.poll();
      },
    );
  };
  const row = (g: DeviceGroup) => {
    const isOpen = open === g.id;
    const others = othersOf(g);
    return (
      <li key={g.id} class="key-row" data-row={g.id} data-stale={g.stale ? "" : undefined} data-open={isOpen ? "" : undefined}>
        <button
          class="key-row-head"
          type="button"
          aria-expanded={isOpen}
          onClick={() => {
            setOpen(isOpen ? null : g.id);
            setRenaming(false);
          }}
        >
          <span class="key-mark">
            <KeyPicture name="device" size={20} />
          </span>
          <span class="key-row-mid">
            <span class="key-row-name">
              <b>{g.name}</b>
              {g.this_device && (
                <span class="key-chip" data-here="">
                  {t("rows.here")}
                </span>
              )}
              {g.expired && (
                <span class="key-chip" data-standing="expired">
                  {t("keys.mark.expired")}
                </span>
              )}
            </span>
            <span class="key-row-last">{usedLine(g)}</span>
          </span>
          <KeyPicture name={isOpen ? "up" : "down"} size={20} />
        </button>
        {isOpen && (
          <div class="key-row-open">
            {renaming && (
              <RenameRow
                g={g}
                onClose={() => setRenaming(false)}
                onSaved={(now) => {
                  setRenaming(false);
                  // A new name is a new id, and the row may have gone into another: the row it is in now stays open.
                  setOpen(now.id);
                  list.poll();
                }}
              />
            )}
            {g.expired && (
              <p class="key-row-say" data-testid="row-say">
                {t("rows.expired_lead")}
              </p>
            )}
            <p class="key-facts">
              <span>{t("rows.first", { date: dateSaid(Date.parse(g.created_at)) })}</span>
              <span>{t("rows.merged")}</span>
            </p>
            <div class="key-acts row">
              {!g.expired && (
                <button class="btn quiet small" type="button" data-testid="row-rename-open" onClick={() => setRenaming(true)}>
                  <KeyPicture name="pen" />
                  {t("keys.rename")}
                </button>
              )}
              {others > 0 && (
                <button class="btn quiet small key-danger" type="button" data-testid="row-revoke" disabled={revoking !== null} aria-busy={revoking === g.id} onClick={() => revoke(g)}>
                  <KeyPicture name="off" />
                  {g.this_device ? counted("rows.revoke_others", others) : t("rows.revoke")}
                </button>
              )}
            </div>
            {g.this_device && others > 0 && (
              <p class="key-never" data-testid="row-stays">
                <KeyPicture name="info" />
                <span>{t("rows.stays")}</span>
              </p>
            )}
          </div>
        )}
      </li>
    );
  };
  const { fresh, stale } = splitGroups(groups ?? []);
  return (
    <section class="key-list" data-testid="device-rows">
      <h2 class="key-list-title">{t("rows.title")}</h2>
      {/* With no row left there is nothing that could be put together, and the sentence does not speak of it. */}
      <p class="key-list-lead">{t(groups && groups.length === 0 ? "rows.lead_none" : "rows.lead")}</p>
      {!groups ? (
        <Loading error={list.error} />
      ) : groups.length === 0 ? null : (
        <ul class="card key-rows">
          {fresh.map(row)}
          {stale.length > 0 && (
            <li class="row-group" data-testid="stale-head">
              <KeyPicture name="clock" />
              <span>{t("rows.stale", { days: staleDays() })}</span>
              <button class="btn quiet small key-danger" type="button" data-testid="stale-revoke-open" onClick={() => setAsking(true)}>
                <KeyPicture name="off" />
                {t("rows.stale.all")}
              </button>
            </li>
          )}
          {stale.map(row)}
        </ul>
      )}
      {asking && (
        <RevokeStale
          rows={stale}
          onClose={() => setAsking(false)}
          onDone={(revoked) => {
            setAsking(false);
            // A row in use that was open stays open; one of those that went is not.
            if (stale.some((g) => g.id === open)) setOpen(null);
            done(t("rows.stale.done_said", { n: revoked }));
            list.poll();
          }}
        />
      )}
    </section>
  );
}

/**
 * The card that asks before an assistant is removed. A row of several connections removes each, one request for each,
 * and then reads what the core still lists: what is said is what the core has, not what the requests answered.
 */
function RemoveEarlier({ row, onDone, onLeft, onClose }: { row: EarlierRow; onDone: () => void; onLeft: (left: string[]) => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  // How many connections the last press removed and how many it left.
  const [failed, setFailed] = useState<{ removed: number; left: number } | null>(null);
  const [shaken, setShaken] = useState(0);
  const remove = async () => {
    if (busy) return;
    setBusy(true);
    const gone: boolean[] = [];
    for (const id of row.ids)
      gone.push(
        await api.revokeAssistant(id).then(
          () => true,
          () => false,
        ),
      );
    const now = await api.assistants().catch(() => null);
    const left = now ? row.ids.filter((id) => now.assistants.some((a) => a.id === id)) : row.ids.filter((_, i) => !gone[i]);
    if (left.length === 0) return onDone();
    setBusy(false);
    setFailed({ removed: row.ids.length - left.length, left: left.length });
    setShaken((n) => n + 1);
    // The row keeps the connections that are still there.
    onLeft(left);
  };
  return (
    <Sheet title={t("earlier.remove.title", { name: row.name })} onClose={onClose} testid="earlier-remove" shaken={shaken}>
      <p class="key-sheet-words">{t("earlier.remove.lead")}</p>
      {failed && (
        <p class="key-sheet-words bad" role="alert" data-testid="earlier-remove-failed">
          {failed.removed > 0 ? t("earlier.remove.some_failed", { a: failed.removed, b: failed.left }) : t("earlier.remove.failed")}
        </p>
      )}
      <div class="key-acts ends">
        <button class="btn quiet" type="button" onClick={onClose}>
          {t("earlier.remove.keep")}
        </button>
        <button class="btn danger" type="button" disabled={busy} aria-busy={busy} data-testid="earlier-remove-do" onClick={() => void remove()}>
          {t("earlier.remove")}
        </button>
      </div>
    </Sheet>
  );
}

export function EarlierAssistants() {
  const list = useLoad(api.assistants, []);
  const [all, setAll] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  if (!list.data) return null;
  const rows = earlierAssistants(list.data.assistants);
  if (!rows.length) return null;
  const shown = all ? rows : rows.slice(0, EARLIER_SHOWN);
  // A row is known by its first connection; when that one went and others did not, by the first that is left.
  const asked = removing ? (rows.find((r) => r.id === removing) ?? rows.find((r) => r.ids.includes(removing))) : undefined;
  return (
    <section class="key-list" data-testid="earlier">
      <h2 class="key-list-title">{t("earlier.title")}</h2>
      <p class="key-list-lead">{t("earlier.lead")}</p>
      <ul class="card key-rows">
        {shown.map((r) => (
          <li key={r.id} class="key-row earlier-row" data-earlier={r.id} data-status={r.status}>
            <span class="key-mark">
              <KeyPicture name="bot" size={20} />
            </span>
            <span class="key-row-mid">
              <span class="key-row-name">
                <b>{r.name}</b>
                <span class="key-chip" data-status={r.status}>
                  {t(`earlier.status.${r.status}`)}
                </span>
              </span>
              {r.ids.length > 1 ? (
                <span class="key-row-last">{r.last_seen_at ? t("earlier.last_n", { when: whenSaid(r.last_seen_at), n: r.ids.length }) : t("earlier.n", { n: r.ids.length })}</span>
              ) : (
                <span class="key-row-last">{r.last_seen_at ? t("earlier.seen", { when: whenSaid(r.last_seen_at) }) : t("earlier.never")}</span>
              )}
            </span>
            <button class="btn quiet small key-danger" type="button" data-testid="earlier-remove-open" onClick={() => setRemoving(r.id)}>
              <KeyPicture name="off" />
              {t("earlier.remove")}
            </button>
          </li>
        ))}
        {rows.length > shown.length && (
          <li class="row-more">
            <button type="button" data-testid="earlier-more" onClick={() => setAll(true)}>
              <KeyPicture name="down" />
              {t("earlier.more", { n: rows.length - shown.length })}
            </button>
          </li>
        )}
      </ul>
      {asked && (
        <RemoveEarlier
          row={asked}
          onClose={() => setRemoving(null)}
          onLeft={(left) => {
            setRemoving(left[0]);
            list.poll();
          }}
          onDone={() => {
            setRemoving(null);
            done(t("earlier.removed_said", { name: asked.name }));
            list.poll();
          }}
        />
      )}
    </section>
  );
}
