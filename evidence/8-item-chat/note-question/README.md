# A note's line says which question it was kept from (project#8 c7582325838, c7583067201)

`01` and `02` were taken again on the web commit `4d84bae` after the layout was changed (project#8 c7585961519): on the
item's page the moment is now on a line of its own under the main words, which have the whole width; `02` has one more
picture, English at 360 wide (the width of a small Android phone's page). `03` and `04` are the earlier ones, on `945b761`:
`04` (the Notes page) did not change; in `03` the lines are laid out the old way (moment beside the words) and, with the
fake's excerpt now made as the core makes it, each line would open with `> 问：` / `> Question:`.

Taken on the web commit `945b761` (branch `feat/note-question-on-lists-8`, holding `main` `2b66309`), from the local fake
core (made-up content), Chromium with a phone's viewport, 390 wide, at 2x. Not a real phone. The clock on the pictures is the
fake account's time zone.

The notes made for the pictures, oldest first: a pasted note with a title of its own; an answer kept from the conversation;
a pasted note that carries the item's title (it has no question); two more kept answers, the first of them with a long question.

| file | what |
|---|---|
| `01-item-notes-three-newest-{zh,en}-390.png` | The item's page, "这一条的笔记 / Notes on this item", as it opens: the three newest. Line 1 and 2 are kept answers and say their question; the long one is cut after two lines. Line 3 is the pasted note without a question: its excerpt stands there (its title is the item's, which says nothing on this page). Each line has the day and the clock. |
| `02-item-notes-all-five-{zh,en}-390.png`, `02-item-notes-all-five-en-360.png` | The same after "看全部 5 篇 / See all 5": the third kept answer, and last the pasted note with a title of its own, shown by that title. |
| `03-item-notes-core-names-no-question-{zh,en}-390.png` | The fallback when the core names no question at all (the fake's `no_question`): three kept answers, each shown by its excerpt exactly as the core gave it (`问：…` / `Question: …`). The page does not cut the question out of it. |
| `04-notes-page-{zh,en}-390.png` | The "笔记 / Notes" page, scrolled to the list. A kept answer: the item's title, then the question in the place of the excerpt (two lines at most), then the day with the clock. Row 3 and 5 have no question and keep their excerpt. No row has a line more than before. |

Measured on the new `01` / `02`: every line's main words are as wide as the line (358 of 358 at 390, 328 of 328 at 360),
and the moment starts 6px under them.

Seen while taking the first set (before the layout change): in English the moment (`10 December at 20:21`) is wide, so on the item's page at 390 a question has
about 60% of the line and most questions take two lines; in Chinese (`12月10日 20:21`) a short question stays on one.
