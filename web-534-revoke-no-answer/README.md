# web#534: revoking a key when the request gets no answer

Pictures taken on imac with Playwright's Chromium against the fake core (`dev/fake-core.mjs`). Every key and name is
made up. The request to revoke is held in the browser and never answered; the page's clock is moved 12 seconds on.

- `before-…`: `main` at `1849ee1`. Twelve seconds after the press the card is still waiting and says nothing.
- `after-not-known-…`: this change, the list could not be read either: the sentence and the two buttons.
- `after-list-has-it-not-revoked-…`: this change, the list still has the key: the card says it was not revoked.
- `after-list-has-it-revoked-…`: this change, the list has the key as revoked: the card is closed and it is said.

Names: `<state>-<zh|en>-<phone 390|desktop 1440>-<light|dark>.png`.
