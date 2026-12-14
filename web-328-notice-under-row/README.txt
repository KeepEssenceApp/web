web#328 (internal-qa#200): a notice at the top of the screen stands under the page's first row, not over it.
Pictures and readings of commit 8192e38d2e66a92e07cef4709a7ff1fcf00c12c5 (branch fix/notice-under-head-328,
= the one change ce7d861 + main aa40676, which has web#318, web#332 and web#334 in it). They replace the ones taken
on ce7d861 (this branch's commit 2b23198 has those); every number measured is the same as there.

Taken 2026-12-14 on a Mac with the browser Playwright 1.65.1 brings (no simulator, no real device):
/Users/cheney/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell
(Chromium 159.0.8154.6), as its phone (touch input, a Pixel 7's user agent), against the
fake core (dev/fake-core.mjs) and its seed: no real account and no real data is in them. zh/ in Chinese, en/ in
English. The clipboard in every page is a stand-in. Real devices were not looked at.

How it was before, on this same branch: web-283-plus-row/{zh,en}/7-notice-360x780-a-over-the-head.png and
10-s23-1-notice-and-top-360x780.png (the notice lies over Today's title, search and calendar), and
9-wider-768x1024-item-slid-in-notice-with-buttons.png, 9-wider-1023x768-... (it lies over the "Close" of the item
that slid in).

1-today-<size>-notice-up-under-the-row         Today at 360 x 780 and 390 x 844 with the notice of a save up: the
                                               title, the search and the calendar are clear, the notice begins 8
                                               under their row
2-today-<size>-search-pressed-notice-still-up  the search's middle tapped with that notice up: the search opened,
                                               the notice stayed, nothing else happened
3-<page>-<size>-notice-under-its-first-row     the other pages of a phone, each with a notice up: an item's page
                                               and the month (under the way back), the daily digest, Notes and the
                                               settings (under the page's name), the notes waiting (under the
                                               page's name, which is under the way back there)
4-slid-in-<size>-today-at-its-top              768 x 1024 and 1023 x 768, an item slid in from the right with the
                                               notice of a save up (made at 760 wide, the window then made wider):
                                               the notice is under Today's row and under the item's "Close"
4-slid-in-<size>-today-moved-up                the same with Today moved up by 240, its row off the screen: the
                                               notice is 8 under "Close"

boxes-and-frames-8192e38.log   what was measured, in CSS px:
  BOXES     where the first row, the title, the search, the calendar, the notice, its sentence and its buttons, the
            bottom row and the "+" lie in each picture; for the item slid in, where the words of "Close" lie and
            what is at their middle (it is "Close" itself), and that pressing there shut the item both times
  READINGS  frame by frame from the press on "+" to after a tap on the search's middle with the notice up: the
            notice's box, the line above which nothing of it is drawn while it comes down, what is at the middle of
            the title, of the search and of the calendar in that frame, and every touch and click with what it
            landed on. In all four (zh and en, 360 and 390) the three middles are the title, the search and the
            calendar in every frame, and the tap lands on the search.
evidence-328.spec.ts           the cases that took the pictures and the readings (not part of the repo's suite)
