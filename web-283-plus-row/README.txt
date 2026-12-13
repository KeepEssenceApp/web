web#283 / PR #318, head 0b865902455a85dca48c8737582f301db13d805a: the pictures KE v2 用户体验 asked for (c7677262456).

Taken 2026-12-14 on a Mac, Chromium (Playwright 1.65.1), against the fake core (dev/fake-core.mjs) and its seed:
no real account and no real data is in them. zh/ in Chinese, en/ in English; 390 x 844 unless the name says 360x600.
The clipboard in every page is a stand-in; an iPhone, an iPad and an iPod touch are Chromium with that device's
user agent. Real devices were not looked at.

1-today-*            Today at 390 x 844 and 360 x 600: an ordinary day; and the trouble's row with the sentence that
                     the last save was saved before. On a Mac the trouble's row takes two lines.
2-saved-*            the five notices of a save: a link, a text, a picture, saved before, no connection
3-undo-a..d          before (the card is first in the list); undone within ten seconds (the card is gone);
                     undone after ten seconds; an undo that did not go through
4-nothing-to-save-*  nothing on the clipboard, and a clipboard that may not be read: the same quiet sentence
4-paste-wait-*       the sentence about the system's Paste with the gold ring: iPhone, iPad, and an iPod touch
                     (no device is named)
5-settings-foot      the three rows at the foot of the settings
5-getting-started-phone  Getting started's first step on a phone (taken again on head 16513c8, see below)
6-signed-out-a/b     a notice up on the account page; signed out: the sign-in page has none


Added 2026-12-14 on head 16513c80f8f5f1d6e99ee3bf295b9a4cad14691c, after the words of KE v2 用户体验 in web#318 c7679009817 (same Mac, same
Chromium, fake core, 390 x 844, an empty stand-in for the clipboard). The other pictures are as they were taken on
0b86590; of those, the notices of a save still show the button's old Chinese word 另写一段, which is 写一段 now.

5-getting-started-phone            taken again: the first step now tells of "Choose files" in the layer
5-getting-started-phone-ways       new: the same page lower down, the ways to save ("on this page" as a phone
                                   says it, and the iPhone's sentence)
5-write-layer-phone-choose-files   new: the layer that "Write something" opens on a phone, with "Choose files"


Added 2026-12-14 on head 124ff7bce29213146ded7d283e74699c386dd1ab (= 16513c8 + the trouble's row + the notice taken
away by hand; web#318 c7679381038). Same Mac, same Chromium, fake core, a stand-in for the clipboard; a finger is
Chromium's touch input. Real devices were not looked at. The pictures numbered 1 to 6 are as they were taken before:
of those, 1-today-*-trouble-row-and-saved-before show the trouble's row as it was before this head.

7-notice-360x780-a..c              the notice at the top of Today at 360 wide, lying over the search and the
                                   calendar; tapped away, and the search under it opened by the next tap; Undo
                                   pressed in it
7-notice-360x780-*.webm            recordings: a tap on the notice, then the search; a finger moved up on it, then
                                   the search; with Undo in it, a tap beside the buttons and a tap on Undo
7-notice-frames-124ff7b.log        the same, frame by frame, with where each button lies (Chinese and English)
8-trouble-row-<size>-alone         the trouble's row by itself at 360 x 600, 360 x 780 and 390 x 844
8-trouble-row-<size>-duplicate     with the sentence that the last save was saved before
8-trouble-row-<size>-attached      with the sentence that a picture was added to it
8-trouble-row-measured-124ff7b.log what each of those eighteen measured: the row's height, the sentence's lines,
                                   whether the words that lead on are on its last line, whole cards


Added 2026-12-14 on head a992eab6bf30c278e71a8620775f84cfed7b937b (= 124ff7b + main ebe26a3, which brought web#325,
the two columns from 1024 px and the item that slides in from 761 to 1023 px, and web#327). Same Mac, same Chromium,
a desktop's viewport, fake core, a stand-in for the clipboard. Real devices were not looked at. A notice with "Undo"
and "Write something" is made by a phone's "+" alone: it is made at 760 px wide and the window is then made wider,
the way a phone turned on its side crosses 760 px.

9-wider-1024x768-two-columns-notice-with-buttons   two columns; no bottom row and no "+"; the notice stands at the
                                                   foot of the column beside the list, above the item's buttons
9-wider-1023x768-item-slid-in-notice-with-buttons  one column, the item slid in from the right; the notice is at
                                                   the top of the screen and lies over the item's "Close"
9-wider-768x1024-item-slid-in-notice-with-buttons  the same at 768 wide
9-wider-<size>-after-undo                          "Undo" pressed there: the second sentence
9-wider-<size>-mains-own-sentence-over-the-item    (zh only) a sentence main makes itself, "seen" with its way back,
                                                   over the item's "Close" in the same way; nothing of this PR's
9-wider-measured-a992eab.log                       where each of those lies

10-s23-1-notice-and-top-<size>             the notice of a save ("+", a link) at the top of Today at 360 x 780 and
                                           390 x 844: it lies over the title, the search and the calendar. Not
                                           changed by this head (web#318 c7681475118, point 1)
10-s23-2-last-card-and-bottom-row-<size>   Today scrolled to its end, the card that offers to install closed: the
                                           last card ends 24.1 px above the bottom row (point 2)
10-s23-two-points-a992eab.log              where each of those lies
