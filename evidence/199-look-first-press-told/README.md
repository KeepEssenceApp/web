# web#187 (PR web#199), third commit: allow chosen in the browser's box and read by the page first — pictures

Asked for by KE v2 cto (PR comment 7491860570, point 5) for user experience: **no network**, and **ten seconds without
an answer and then connected**, in Chinese and English at phone width, so that one can see that it is said once and
that the button can be pressed again. "The core answers wrong" is **not** here: it comes with web#212.

Taken 2026-12-08 05:40:22–05:41:03 AEDT on ms, on the PR's head `9a0b3e849c1689df9b0df0df0aa35136f4e64cea`. This
branch is that head with the files of this folder added and nothing else. Playwright's Chromium, a stand-in for the
browser's push layer, the fake core; `phone` = Pixel 7's width (412 px). **Not a real phone.**

The pictures were taken by three picture-only cases, put into a scratch checkout of that head for the run and not
committed to the PR's branch (their text is `picture-cases.ts.txt` here; they use the helpers of cases 67 to 67c). All
six passed (three cases, Chinese and English).

The route is that of cases 67 to 67c: a device that never had notifications on, in Notifications; 「通知我」 is pressed
and nothing of the press is on the screen yet; allow is chosen in the browser's box; the page reads that from its look
at the front before the browser's question gives back.

| | 中文 | English |
|---|---|---|
| 1. No network: the whole network is gone when allow is chosen | `no-network-zh-phone.png` | `no-network-en-phone.png` |
| 1b. Beside it: only the hand-in does not get out (the network drops that one request), the page's other reads are answered | `hand-in-alone-cut-off-zh-phone.png` | `hand-in-alone-cut-off-en-phone.png` |
| 2. Ten seconds without an answer, and connected afterwards | `ten-seconds-then-connected-zh-phone.png` | `ten-seconds-then-connected-en-phone.png` |

Each picture is the case's frames side by side, in order, each under a line that says which moment it is; the line at
the foot is from the case's own record: every sentence the page said from the moment allow was chosen to the last
frame, where, and (where the clock was not moved) for how long; how often the browser was asked, subscribed, and the
hand-in started; the requests that did not get out. Nothing is drawn onto the frames. The frames as taken and the
records are in `frames/` (`<name>-phone-<a…d>.png`, `<name>-phone.json`). The script that put the pictures together
checks every caption against the record and stops when the record does not bear one out.

## What they show

**2. Ten seconds, then connected.** Eight seconds after allow the button waits and nothing is said. At ten seconds
「连不上，请稍后再试。」 is said once, at the top of the page, and 「通知我」 can be pressed again. The hand-in gets
through afterwards: 「通知接上了。」 once, in Notifications; at that moment the device reads 「这台设备收得到通知。」
and there is no button. A few seconds on, nothing more is said. Two sentences in all; asked once, subscribed once,
handed in once. In this case the page's clock is moved by the case: nobody waited ten seconds.

**1. No network: said once, but the button does not come back.** With the whole network gone:

- 「连不上，请稍后再试。」 is said once, at the top of the page, for five seconds. One sentence in all.
- At the same moment the Notifications column itself can no longer be read: in place of the line about this device and
  its button it shows the same sentence in red, and it stays. **There is no button to press.** After every press the
  page reads this device again from the core; with no network that read fails, and a read that failed keeps nothing of
  what was shown before. The requests that did not get out are in the record: the core's key once, this device twice.
  Nothing was subscribed and no hand-in was started (the key could not be read).
- The network back, and the page away and back at the front with nothing pressed: still the red sentence, no button.
- The Notifications page left and entered again (Account, then Notifications): 「这台设备还没开通知。」 with
  「通知我」, which can be pressed.

By reading, not run: this is not from this PR and not from this route. `main` `0cab28c6` reads the device again after
every press in the same lines (`src/pages/AssistantsPage.tsx` L774–780, `src/lib.ts` L50: "nothing from before it is
kept"), and it is the same whichever of the two reports the answer first. Nothing of it is changed here; it is told
to KE 排期中枢 with this branch.

**1b. Only the hand-in cut off.** This is the nearest state in which "said once, and the button can be pressed again"
can be seen with a failure of the network: the one request that hands the subscription in is dropped by the network,
and what the page reads afterwards is answered. 「连不上，请稍后再试。」 once, at the top; the device still reads
「这台设备还没开通知。」; 「通知我」 can be pressed again; seconds later the sentence is gone, there is no second one,
and nothing is handed in a second time. It is a staged state (a connection that fails for one request and works for
the next), not what a phone with no network at all shows: that is picture 1.

## Not in these pictures

- A real phone, a simulator: not run.
- The other order (the browser's question gives back before the page's look): not taken; unit group n and browser
  cases 67 to 67c hold that both orders say the same.
- The 12 pictures of cases 67, 67b, 67c that were taken before the third commit was made (on an uncommitted tree) are
  not published; two of the three show the fake core's 「核心出了问题。」, which goes with web#212.
- The line at the top standing over the page title is web#189 / web#209, not this PR.
