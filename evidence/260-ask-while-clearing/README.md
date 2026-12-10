# The moment "new conversation" is deleting the old one (web#260 c7570236616, user experience c7570253856)

Taken on commit `307ea7d` (branch `fix/item-chat-ask-waits-for-new-conversation`), fake core, 390 wide, light. The delete is held by the browser test hook so the moment can be seen.

- `01-clearing-zh.png`, `01-clearing-en.png`: the delete is not back: the send button is disabled, the sentence above the box, words typed in the box.
- `02-cleared-zh.png`, `02-cleared-en.png`: the delete is back: an empty new conversation, the words still in the box, the button can be pressed.

Not here: "the delete failed". That sentence and the time limit are not in this change (see the PR).
