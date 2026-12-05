import { useRef, useState } from "preact/hooks";
import {
  EXTENSION_DOWNLOAD,
  FIRST_RUN_KEY,
  deviceOf,
  firstRunUp,
  firstRunView,
  hasSteps,
  isChromium,
  readFirstRun,
  waysFor,
  writeFirstRun,
  type FirstRun as Kept,
  type FirstRunView,
  type StepWay,
  type Way,
} from "../first-run";
import { t, type Key } from "../i18n";
import { canManage, session } from "../session";
import { useStore } from "../store";
import { inboxControls, useBoxOpen } from "./Inbox";
import { AndroidWay } from "./InstallEntry";
import { Sheet } from "./ui";

// Kept in the browser's storage; where that is unavailable, for as long as the page is open.
let memory: string | null = null;
function load(): string | null {
  try {
    return localStorage.getItem(FIRST_RUN_KEY) ?? memory;
  } catch {
    return memory;
  }
}
function keep(text: string) {
  memory = text;
  try {
    localStorage.setItem(FIRST_RUN_KEY, text);
  } catch {
    /* storage unavailable */
  }
}

export interface Run {
  view: FirstRunView;
  /** The ways offered on this device. */
  offered: Way[];
  /** The layer has made way for the page's own save controls, for as long as this page is open. Nothing is kept. */
  aside: boolean;
  /**
   * The layer is on the page at this moment: there is one to show, it has not made way, and it did not have to wait for
   * the page's box to be shut. The page goes by this, not by `view`: what gives way to the layer (the install card)
   * is back as soon as the layer is not there.
   */
  up: boolean;
  pick(way: StepWay): void;
  back(): void;
  close(): void;
  stepAside(): void;
}

/** The first-run layer's state on this browser. `fresh`: the account has never saved anything, as this load found it. */
export function useFirstRun(fresh: boolean): Run {
  const user = useStore(session).user?.id ?? "";
  const [kept, setKept] = useState<{ user: string; state: Kept }>(() => ({ user, state: readFirstRun(user, load()) }));
  const state = kept.user === user ? kept.state : readFirstRun(user, load());
  const [aside, setAside] = useState(false);
  const put = (next: Kept) => {
    keep(writeFirstRun(user, next, load()));
    setKept({ user, state: next });
  };
  const offered = waysFor({ device: deviceOf(navigator.userAgent, navigator.maxTouchPoints), chromium: isChromium(navigator.userAgent), manage: canManage() });
  const view = firstRunView({ fresh, state, offered });
  // The layer does not come over the box the user has open on the page: it waits until the box is shut, and comes then
  // as it always does (`firstRunUp`). Decided at each drawing, from what is on the page then.
  const boxOpen = useBoxOpen();
  const up = useRef(false);
  up.current = firstRunUp({ due: view.view !== "none" && !aside, boxOpen, up: up.current });
  return {
    view,
    offered,
    aside,
    up: up.current,
    pick: (way) => put({ closed: false, way }),
    back: () => put({ closed: false, way: null }),
    close: () => put({ closed: true, way: state.way }),
    stepAside: () => setAside(true),
  };
}

const STEPS: Record<StepWay, Key[]> = {
  web: ["first.web.1", "first.web.2"],
  extension: ["first.extension.1", "first.extension.2", "first.extension.3", "first.extension.4"],
};

/**
 * The first-run layer: on an account that has never saved anything, one layer of its own over Today (centred on a wide
 * screen, a sheet from the bottom on a phone) that leads one way to the first save. It lists only the ways that are usable
 * on this device, shows the steps of the one that was picked and of no other, and is not shown again once it was closed
 * here or the account has its first item. On an Android phone the first way has no steps to show: it is the install
 * card's own button, in the list itself, and one press of it is the browser's install (UX final of 2026-12-05). The
 * layer opens by itself, so it holds no field and never takes the keyboard (B5); the save itself is done by the page's
 * own two controls, which this layer only presses. For the same reason it does not come while the user has the page's
 * box open: it waits for the box to be shut, and a save from the box ends it.
 */
export function FirstRun({ run }: { run: Run }) {
  // The user has pressed one of the two save controls in the layer. Where the focus was before the layer came no longer
  // counts: it is the box's, or the big button's once the clipboard has been saved, and the layer does not give it back.
  const pressed = useRef(false);
  if (run.view.view === "none" || !run.up) return null;
  const way = run.view.view === "way" ? run.view.way : null;
  const several = run.offered.length > 1;
  // Each press of a save control is the user's own, and is handed on within it: the browser gives the clipboard, and the
  // box the keyboard, only to that (B5). The layer then makes way, so the page's sentence and box are not behind it.
  const press = (control: "paste" | "open") => {
    pressed.current = true;
    inboxControls[control]?.();
    run.stepAside();
  };
  return (
    <Sheet key={way ?? "choose"} title={t("start.title")} onClose={run.close} madeWay={() => pressed.current}>
      <div class="first" data-testid="first-run" data-view={run.view.view} data-way={way ?? undefined}>
        {/* What it is for, said once: before the choice, or before the steps where there is nothing to choose. */}
        {(!way || !several) && <p>{t("first.lead")}</p>}
        {!way ? (
          <>
            <h3 class="label" id="first-pick">
              {t("first.pick")}
            </h3>
            <ul class="first-ways" aria-labelledby="first-pick">
              {run.offered.map((w) =>
                hasSteps(w) ? (
                  <li key={w}>
                    <button class="first-way" type="button" data-way={w} onClick={() => run.pick(w)}>
                      <b>{t(`first.way.${w}`)}</b>
                      <span class="quiet small">{t(`first.way.${w}.about`)}</span>
                    </button>
                  </li>
                ) : (
                  // The Android way is done here, in the list: the install card's own part, and nothing to go into.
                  <li key={w} class="first-install" data-way={w}>
                    <AndroidWay />
                  </li>
                ),
              )}
            </ul>
          </>
        ) : (
          <>
            <h3>{t(`first.way.${way}`)}</h3>
            <ol class="guide-steps first-steps">
              {STEPS[way].map((step) => (
                <li key={step}>
                  {t(step)}
                  {step === "first.extension.1" && (
                    <>
                      {" "}
                      <a class="link" href={EXTENSION_DOWNLOAD} target="_blank" rel="noopener noreferrer">
                        {t("start.way_extension_link")}
                      </a>
                    </>
                  )}
                  {step === "first.extension.3" && (
                    <>
                      {" "}
                      <a class="link" href="/assistants/devices">
                        {t("nav.assistants")} › {t("set.devices")}
                      </a>
                    </>
                  )}
                </li>
              ))}
            </ol>
            {way === "web" ? (
              <>
                <div class="first-actions">
                  <button class="btn" type="button" data-testid="first-paste" onClick={() => press("paste")}>
                    {t("inbox.paste")}
                  </button>
                  <button class="btn quiet" type="button" data-testid="first-type" onClick={() => press("open")}>
                    {t("inbox.type")}
                  </button>
                </div>
                <p class="quiet small">{t("first.web.after")}</p>
              </>
            ) : (
              <p class="quiet small" data-testid="first-wait">
                {t("first.wait")}
              </p>
            )}
            {several && (
              <p>
                <button class="link" type="button" data-testid="first-other" onClick={run.back}>
                  {t("first.other")}
                </button>
              </p>
            )}
          </>
        )}
        <p class="quiet small">
          {t("first.more")} <a class="link" href="/start">{t("start.link")}</a>
        </p>
      </div>
    </Sheet>
  );
}
