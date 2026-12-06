# r7.6: the box with and without a title (internal-qa#155)

Asked for by 用户体验 (internal-qa#155 c7446937454): before signing, one frame each of a 「好」 box with an empty title and
with the title 「KeepEssence」, on a Chinese and an English system.

Taken 2026-12-06 on KE coder's own iOS 27.0 (24A434) simulator, iPhone 17e, from a small two-action trial shortcut
(「KE 小试 标题」, made by script, signed, run from Safari's share sheet). Nothing here is from a real phone.

| | short sentence | longest sentence |
| --- | --- | --- |
| English system, title empty | `27.0-en-empty-short.png` | `27.0-en-empty-long.png` |
| English system, title 「KeepEssence」 | `27.0-en-titled-short.png` | `27.0-en-titled-long.png` |
| Chinese system, title empty | `27.0-zh-empty-short.png` | `27.0-zh-empty-long.png` |
| Chinese system, title 「KeepEssence」 | `27.0-zh-titled-short.png` | `27.0-zh-titled-long.png` |

What these frames cannot show: the button. On a simulator the part of iOS that runs a shortcut's actions reads the
language `en-001` whatever the system language is, so the button is `OK` on both systems; on a phone set to Chinese it
is 「好」. The words inside the box are ours and are drawn as written.
