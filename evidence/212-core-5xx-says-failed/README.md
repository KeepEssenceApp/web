# web#212 (PR web#217): the core answers 500 with its sentence, the page says its own — pictures

Taken 2026-12-08 06:06 AEDT on ms, on `1b0146d3f38c1b17a3bbd5ead52bb87d8c85c4d9` (the head of PR web#217): Playwright's Chromium at phone width (Pixel 7, 412 px), the
fake core (`dev/fake-core.mjs`), and for the first one a stand-in for the browser's push layer. **Not a real phone, and
no real core.**

What the core answers in both: **500 with its own sentence**, as the real core does when it fails itself
(`{"error":{"code":"server_error","message":"核心出了问题。"}}`, in English `"Something went wrong in the core."`; core
`src/errors.ts`). Not a 500 without a sentence. The answer that came is written down, word for word, in the record of
each picture (`*.json`) and in the line at the foot of the picture.

| What user experience asked to see | 中文 | English |
|---|---|---|
| 1. Notifications, "the core answers wrong" (the third picture PR web#199 owed, beside "no network" and "ten seconds, then connected"): a device that never had notifications on, 「通知我」, Allow in the browser's box, and the hand-in is answered 500 with the core's sentence. ① the page says 「出错了，请稍后再试。」 once, the device's line and the button are as before the press, and the button can be pressed; ② seconds later: nothing more is said, nothing is handed in again | `core-answers-wrong-zh-phone.png` | `core-answers-wrong-en-phone.png` |
| 2. A save that fails: something typed into the box on Today, 「存入」, and the save is answered 500 with the core's sentence. ① the line under the box reads 「没存入：出错了，请稍后再试。」, what was typed is still in the box and 「存入」 can be pressed; ② pressed again without typing anything, the core answering: 「已存入。」 | `save-failed-zh-phone.png` | `save-failed-en-phone.png` |

Each picture is the case's frames side by side, each under a line that says which moment it is; nothing is drawn on
the frames themselves. The line at the foot is made from the case's own record, and the script that makes the picture
stops when a caption is not borne out by the record (`src/compose.py`).

In this folder:

- `frames/`: the frames as they were taken (`<name>-<lang>-phone-a.png`, `-b.png`) and each case's record
  (`<name>-<lang>-phone.json`): what the core answered, what the page said and for how long, how the button stood, how
  many entries the account held.
- `src/`: the two picture-only cases as they were run (kept with `.txt` at the end of their names, so that no tool takes
  them for cases of this checkout), and the scripts. They are **not part of the pull request**:
  `apply.py` puts them into a scratch checkout of its head (`core-answers-wrong.cases.ts` goes into
  `e2e/notify-stopped.spec.ts`, beside 67; `pictures-212-save-failed.spec.ts` is a file of its own), `run.sh` builds,
  starts a fake core on its own port and runs them, `compose.py` makes the four pictures.

The first picture is the route of case 67 of `e2e/notify-stopped.spec.ts` (the browser's box answered with allow, and
the page reads that before the question gives back). In that case the stand-in answers the Chinese sentence whatever
the interface's language; the picture case answers in the language the page asked for, as the real core does.

How it was run (through the shared lock on ms, 06:06:28–06:06:51 AEDT; the Mac's clipboard change count was 335 before and after): 4 cases passed (the two cases, each in Chinese and in English), at phone width only.
