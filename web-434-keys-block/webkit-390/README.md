# The key picked, in WebKit on a phone 390 wide

Taken in CI by `e2e/web-434-webkit.spec.ts` (project `webkit-phone`: Playwright's WebKit, build 2388, on Ubuntu,
with the size of an iPhone 14). Made-up names; the characters that stand for a key are the fake core's.

- `zh-webkit-390-long-name-own-list.png`: as that WebKit draws the select. It takes `appearance: base-select`, so the
  key picked is written by the select's own `selectedcontent`: one line, "…" before the arrow.
- `zh-webkit-390-long-name-system-select.png`: the same with that part of the style sheet taken away by the case
  (`appearance: none`, the select a block, its own part not drawn): the select left to the system. One line, "…"
  before the arrow. The two files are the same to the byte: both ways draw the same.

Not an iPhone: Playwright's WebKit on Linux is not Safari on an iPhone, and whether today's iPhones take
`appearance: base-select` was not tried.
