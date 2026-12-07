# web#215 (PR web#221): with no network, the Notifications column stays — pictures

Taken 2026-12-08 07:07–07:10 AEDT on ms, on `5773b6e9baf4d014f77cd498fddee5b11d027de7` (the head of PR web#221): Playwright's Chromium at phone width (Pixel 7, 412 px), the
fake core (`dev/fake-core.mjs`) and a stand-in for the browser's push layer. **Not a real phone, not a real flight
mode, and no real core.**

"No network" in these pictures is the browser offline as a whole: the press's own calls do not get out, and neither
does the read of this device that follows it (`GET /v1/devices/me`). Each case checks that this read was among what
was lost. A stand-in that cut only the subscription or the hand-in would leave that read working, and would not show
what the ticket is about.

| What is shown | 中文 | English |
|---|---|---|
| 1. **The ticket's picture: no network, 「通知我」 in Notifications, Allow in the browser's box.** ① just pressed: 「连不上，请稍后再试。」 once, at the top; the column as it was (heading, switch, 「这台设备还没开通知。」, 「通知我」, which can be pressed), and the sentence is not in the column; ② seconds later: the sentence is nowhere, the column still as it was; ③ the network back, the page not left, 「通知我」 again: connected | `no-network-zh-phone.png` | `no-network-en-phone.png` |
| 2. Notifications entered with no network and never read, the one time the column has nothing from before to keep, **in user experience's words** (web#215 comment 7493014909). ① one sentence, 「暂时没连上。你存的东西都还在。」, in the quiet colour and not in red, and one button under it, 「再试一次」; ② the network back and the button pressed, while it reads: 「正在重试…」 on a button that cannot be pressed; ③ the column | `entered-no-network-zh-phone.png` | `entered-no-network-en-phone.png` |
| 3. The look at the front with no network: 「通知我」, "do not allow" in the browser's box, then allowed in the browser's settings, and no network at the moment the page is back at the front (nothing pressed). The "one more step" cell of web#187 is there with its button; the column is not the error sentence and nothing is said | `look-no-network-zh-phone.png` | `look-no-network-en-phone.png` |
| 4. Devices: ① the core refuses to lower the last device with the manage tier, and the read of the list that follows is lost: the list is there and the row says why; ② the whole network gone and another device's permission changed: the list is there, and that row says no connection | `devices-zh-phone.png` | `devices-en-phone.png` |

Before the change, the first of these is `no-network-{zh,en}-phone.png` on branch `evidence/199-look-first-press-told`
(`bafef26d`): the column is the red sentence, and there is no button.

Each picture is the frames of one scene side by side, each under a line that says which moment it is; nothing is
drawn on the frames themselves. The frames are taken by the pull request's own cases (`e2e/web-215.spec.ts`, with
`KE_SHOTS` set): 1 ①② are case 1 and ③ is case 2 (the same steps, then the network back and the button pressed
again); 2 is case 4; 3 is case 3b; 4 is case 5. Case 4c (the core answers the first read with a failure: the page-wide
sentence and the same button) has no picture. Beside each frame the case wrote down what the page read at that
moment (`frames/*.json`: the sentence at the top, any error sentence in the page, the sentence of the column that
was never read, the headings, the line about this
device, every button with whether it can be pressed, the rows of Devices and the reasons said in them), and the script
that makes a picture stops when a caption is not borne out by that record (`src/compose.py`).

In this folder:

- `frames/`: the frames as they were taken (`215-<scene>-<lang>-<letter>-phone.png`) and the record of each (`.json`).
- `src/`: `compose.py`, and `run.sh`, which builds, starts a fake core on its own port and runs the case file.

How it was run (through the shared lock script on ms, port 8915, `KE_SHOTS` set, desktop and phone; only the phone frames are kept here): 36 passed (nine cases, Chinese and English, two screens), 07:07:40–07:09:54 AEDT; the Mac's clipboard change count was 335 before and after.
