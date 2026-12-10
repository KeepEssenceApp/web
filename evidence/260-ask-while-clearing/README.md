# "New conversation": the moment the old one is being deleted, and a delete that fails or gets no answer (web#260 c7570236616, c7570360585; user experience c7570253856, c7570384961)

Taken on commit `97823ac` (branch `fix/item-chat-ask-waits-for-new-conversation`), fake core, 390 wide, light. The requests are held or answered by the browser's test hook so each moment can be seen; the ten seconds are run by the browser's clock.

- `01-clearing-zh.png`, `01-clearing-en.png`: the delete is not back: the send button is disabled, the sentence above the box, words typed in the box. The same picture holds for the whole wait (at most ten seconds for the delete, ten for the read after it).
- `02-cleared-zh.png`, `02-cleared-en.png`: the delete is back: an empty new conversation, the words still in the box, the button can be pressed.
- `03-not-cleared-zh.png`, `03-not-cleared-en.png`: the delete was answered 500 and the conversation read again still has its turns.
- `04-could-not-read-zh.png`, `04-could-not-read-en.png`: neither the delete nor the read after it got an answer: the turns stay on the screen, the confirmation can be pressed again.
