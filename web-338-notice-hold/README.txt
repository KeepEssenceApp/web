web#338: a notice at the top of a phone went while a finger was held on it (Galaxy S23, v1.49.1,
internal-qa#200 c7684200699). What was read here, 2026-12-14, and how.

Nothing here is from a real phone. The S23 was not touched.

WHERE
  An Android emulator: Pixel (AVD pixel_api35), Android 15 (API 35), 1080 x 2400, Chrome 124.0.6367.219,
  412 x 784 CSS px, in a Chrome tab (not installed). The S23 has Chrome 158 and Android 17.
  The finger is Android's own touch input: `adb shell input swipe x y x y <ms>`, start and end at the same
  point, as in internal-qa#200.

1. THE CAUSE, ON A PAGE OF ITS OWN  (probe/)
  probe/index.html is one box with `touch-action: none`, as the notice has on a phone, filled with words;
  it reports every event to how/serve.py. Four ways, a finger held 3 s at the middle of the screen each time:

    A  as the notice was           B  `contextmenu` kept back (preventDefault)
    C  `user-select: none`         D  both

  With English words (probe/as-main-english.log, probe/three-ways-english.log; ms since the finger came down):
    A  500 contextmenu, the word under the finger selected, 517-543 pointercancel + touchcancel.
       Nothing when the finger lifts.
    B  500 contextmenu (kept back), the word selected all the same, 514 pointercancel + touchcancel.
       Nothing when the finger lifts.
    C  500 contextmenu, nothing selected, no cancel; 2999 pointerup + touchend. No click.
    D  as C.
  So it is the selection that makes Chrome take the finger, and keeping the menu back does not stop it.

  With the Chinese sentence (probe/chinese.log; probe/chinese-as-main-caret.log is A three more times and
  records what the selection became: a caret) the long press on this emulator selected no word and nothing
  was cancelled, in any of the four. On the S23 the Chinese notice
  was selected and cancelled. A Chinese sentence that does not reproduce it on one device says nothing.

2. THE PAGE ITSELF  (emulator/)
  The built page behind the repository's fake core (`adb reverse`), driven over Chrome's debugging socket
  (how/emu-app.mjs, how/emu-run.sh); a stand-in is put in the clipboard's place, as in e2e/web-283.spec.ts.
  Signed in, "+" pressed, the notice "Saved: link mp.example.org" with Undo and Write something; once it has
  come down, a finger is put on the word "Saved" and held 9.9 s.
  "before": main 73906ff (asset index-BLRjyuGd.js). "after": the fix, 78e3334 (asset index-BWeOgTwu.js).

                              before (emulator/main.json)       after (emulator/fix.json)
    user-select of the notice auto                              none
    contextmenu               501 ms into the hold              500 ms
    word selected             "Saved"                           nothing
    pointercancel/touchcancel 7 ms after contextmenu            none
    when the finger lifts     nothing                           pointerup + touchend, no click
    notice 2 s into the hold  there                             there
    notice 8.3 s into it      GONE                              there
    at the lift (9.9 s)       gone                              there
    3 s after the lift        gone                              there
    7.5 s after the lift      gone                              gone (six seconds from the lift)

  The same with the finger on "Undo", held 4 s (emulator/main-undo.json, fix-undo.json): before, the word
  "Undo" selected, cancelled 23 ms after contextmenu, the notice gone 3 s after the lift (six seconds from
  the cancel, not from the lift); after, no cancel, no click, no DELETE sent, the notice there 3 s after
  the lift and gone 7.5 s after it.

  Pictures (the emulator's screen): emulator/main-1-before-hold.png, main-2-still-held.png (8.3 s: no
  notice), fix-1-before-hold.png, fix-2-still-held.png (8.3 s: the notice), fix-3-after-lift-3s.png,
  fix-4-after-lift-7s.png.

  Not read on the emulator: a tap, a finger moved up, Undo pressed. The browser cases hold those.

3. WHY THE BROWSER CASES CANNOT SEE THE HOLD  (how/headless-hold-probe.spec.ts)
  Headless Chromium 159 (Playwright 1.65.1, the phone project), a touch held 3 s on the notice of main
  through `Input.dispatchTouchEvent`:
      28 pointerdown, 28 touchstart, 3099 pointerup, 3099 touchend, 3101 click
  No contextmenu, no word selected, no cancel, and a click at the lift. So a held touch passes there with
  the cause or without it. The cases hold the cause instead (nothing of the notice is selected; the
  system's menu for a long press is kept back) and the clock under a held touch.

4. DELIBERATE BREAKS  (deliberate-breaks.log, how/mutants.mjs)
  Twelve, one at a time, on the fix, in mcr.microsoft.com/playwright:v1.65.1-noble: five cases of
  e2e/web-283.spec.ts (phone) and tests/web-283.test.ts after each. Every one turns at least one case red:
     1 both user-select lines gone            the "held, nothing ... is selected" case + the unit test
     2 only -webkit-user-select gone          the unit test only (Chromium does not need the prefix)
     3 -webkit-touch-callout gone             the unit test only (an iPhone's; no case runs on one)
     4 not selected at any width              the "wider than a phone" case + the unit test
     5 the menu shown again                   "held, nothing ... is selected"
     6 the mouse's button loses its menu      "held, nothing ... is selected"
     7 the menu kept back at any width        "wider than a phone"
     8 an event without pointerType keeps it  "held, nothing ... is selected"
     9 a finger down does not stop the clock  "stays six seconds", "held ... through the browser's touch input", unit
    10 let go, it does not count again        the same three
    11 let go, it counts one second           the same three
    12 a held finger lifted is a tap          "held and let go is not a tap", "held, nothing ...", "held ... touch input", unit
