# web#531: words and layout on the keys and devices page

Pictures taken on imac with Playwright's Chromium against the fake core (`dev/fake-core.mjs`); not a real phone, not
the real core. Every key and name is made up. `before-…` is `main` at `6c6bcdc`, `after-…` is the change.

Names: `<before|after>-<state>-<zh|en>-<phone 390x844|desktop 1440x900>-<light|dark>.png`.

| state | what to look at |
|---|---|
| `01-first-screen` | English "for an Analyze key"; on a phone the note's box and the two buttons to copy on the first screen |
| `02-notice-try-again` | the red "!" of the notice beside "Try again" (desktop: at the middle of the line of words) |
| `03-revoke-failed`, `04-swap-failed`, `05-new-failed`, `10-stale-failed` | what did not go through, said in the card in red after a "!"; `04` also has the new sentence |
| `06-record-lines` | English: what was done stands small after the name |
| `07-record-unread` | the sentence for a record that could not be read |
| `08-this-device-others-failed`, `08-this-device-one-other-failed` | the sentence when this device's other sign-ins could not be signed out |
| `09-stale-one-row` | one row not used for long, in English |
| `11-no-rows` | no signed-in device left: no empty card, no line |
