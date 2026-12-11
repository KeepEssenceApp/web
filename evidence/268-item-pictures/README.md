# web#268: the item's page shows the pictures a link or a text carries

Pictures of commit `d91a553`, taken with the fake core and made-up data (not a real phone, not a real account), light
scheme, 844 high. The pictures inside are made up too: two colours meeting on a slant, going round wide (480×320), tall
(300×450) and square (360×360), so that a cut shows.

Names: `<nn>-<state>-<language>-<width>.png` is the screen with the pictures in the middle; `…-whole-page.png` is the
same page from top to bottom.

- `00-link-original-shut`: the page as it opens. "Original" is shut and no picture has been asked for.
- `01-link-one-picture`: a link with one picture. It keeps its own shape across the width.
- `02-link-nine-pictures`: a link with nine. Three to a row, each cut to a square.
- `03-link-one-cannot-be-had`: nine, and the file of the fifth is gone: its frame stays, with the mark of a picture.
- `04-text-with-pictures`: a text with two pictures ("Original" is open by itself: the text has no reading yet).

zh and en at 390 wide; en at 360 wide as well. No new words on the page.

## Added 2026-12-11: pictures the shape of a phone's screen

Asked for by 用户体验 (web#271 c7605042109): what is really saved is a thin, tall screen of a phone, which the made-up
pictures above are not. Same commit `d91a553`, no code changed; zh at 390 wide, 844 high. The made-up picture is
1179×2556: a dark edge all round, a band in the colour at the top, a dark band at the bottom, the slant between, so that
it shows at a glance whether the top, the bottom and the sides are there.

- `05-link-one-phone-screen`: a link with one. The whole picture is there, edge and both bands, in its own shape
  (drawn 272×591 inside a frame 312×593; the screen is 844 high, so the frame is 0.70 of it).
- `06-link-three-phone-screens`: a link with three. Three to a row, each frame 100×100 and the picture **cut to the
  square**: the middle 46% of its height shows, the band at the top and the band at the bottom do not. Not distorted.
  The whole picture is one press away (it opens the file).
