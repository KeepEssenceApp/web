web#434, first PR (web#525): "Settings › Devices", the block that connects an assistant with a key.

Taken on imac with Playwright's Chromium against dev/fake-core.mjs, at the branch head d72c3bc
(feat/keys-devices-434), through dev/e2e-lock.sh. Motion reduced, clock fixed at 2026-12-17 14:10 where
the user lives. Every key is made up by the fake core and says so; the page shows only its masked form
(ka_FAKE…MPLE). Names are made up. Nothing here was taken against a real core.

File names: <state>-<zh|en>-<phone|desktop>-<light|dark>.png
  phone 390 x 844 (2x), desktop 1440 x 900. Chinese: light and dark. English: light only.
  The picture is the screen, not the whole page: on a phone the note is long and the buttons are below.

States (numbers are the design's):
  01-main                        1  the usual look (the key used last is picked)
  01-main-delete-off             1  the same where an analyzer key cannot delete (the default)
  02-picked-save                 2  a Save key picked
  03-note-copied                 3  after "Copy this note"
  04-key-copied                  4  after "Copy key"
  05-new                         5  New key
  05-new-delete-off              5  the same where an analyzer key cannot delete
  05-new-same-name               5  a name a key already has
  06-created                     6  after Create
  07-empty                       7  no key yet
  12-old-key                     12 a device connected earlier, picked (the block's half)
  13-swap                        13 "Get a new one"
  18-key-not-had                 18 the key could not be had
  19-browser-refuses             19 the browser does not let the page copy
  20-not-made                    20 the key was not made
  22-page-unread                 22 the page could not be read
  copy-off-main                  the deployment keeps no copy of a key (key_copy off)
  copy-off-new                   New key there: the line above Create
  copy-off-created               made and copied once
  copy-off-refused-revoked       made, not copied, revoked for the user
  copy-off-refused-not-revoked   made, not copied, and the revoke failed too
  copied-once-key                a key made while no copy was kept, picked where copies are kept now

Not here (they belong to the second and third PR): 8 to 11, 14 to 17, 21, 23, and the list's half of 12 and 13.

deliberate-breaks.log: 24 changes that break one thing each, and how many cases went red for each.
