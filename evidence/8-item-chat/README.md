# project#8 web half: pictures

Taken with the fake core and made-up data (the answers say so themselves), in Chromium at 390 × 844 (and three at 360), not on a real phone. `zh` and `en` are the interface's language; the item is the fake's Chinese one in both.

**`v2/` is the set to look at** (web#260 after c7562173968: the way in says "Chat about this item" / "Continue chatting", the gone page, an empty line before "New conversation", 「这段对话的前几轮」). The files beside this one are the first set, head `398b8a1`, kept for comparison. New or changed in `v2/`: `01b`, `09`, `10`, `16`.

| file | what |
|---|---|
| `01-item-entry` | the item's page, the way in under the reading (`v2/`: nothing asked yet, "Chat about this item") |
| `01b-item-entry-continue` | `v2/` only: back on the item once there is a conversation, "Continue chatting" |
| `02-chat-empty` | the conversation before the first question |
| `03-chat-one-answer` | one answer; the line under the box |
| `04-chat-waiting` | a question waiting for its answer |
| `05-chat-three-answers` | three rounds, at the newest |
| `06-chat-kept-as-note` | an answer kept as a note |
| `07-chat-new-confirm` | "New conversation" pressed once: it asks first |
| `08-chat-no-answer` | no answer came: the core's sentence, and "Ask again" |
| `09-chat-409-read-again` | refused with 409: read again, the core's sentence above the box (`v2/`: a new question refused, back in the box; the first set showed "Ask again" refused, which has nothing to put back) |
| `10-chat-item-gone` | the item is gone (404) (`v2/`: the page's own sentence in the ordinary colour, and the way to Today) |
| `11-account-data-out`, `12-account-delete-what` | the account page's two sentences (`-switch-0`: with the conversation switched off) |
| `13-item-switch-0-no-entry`, `14-chat-address-switch-0` | switched off: no way in; the address says so |
| `15-chat-one-answer-dark` | dark |
| `16-chat-left-today` | `v2/` only: few questions left today, said under the turns; an empty line before "New conversation" |

In `03-chat-one-answer-zh-360` the line under the box takes two lines (the last holds 「聊。」): it is one line at 390, not at 360.
