#!/usr/bin/env python3
"""Build the KeepEssence iPhone Shortcut (r7.6, internal-qa#155). No account information is an input.

Two shortcuts come out of the same save logic: 「存入 KeepEssence」 (the daily one) and
「存入 KeepEssence（显示每一步）」, which shows what each run did in a box at its end.

What a run does, in order (r7.6):
 1. It reads this phone's key (key.txt). A run that was started by this shortcut itself to save
    one of its files (the "entrance", see WRITE) saves that file, answers with a receipt and ends.
 2. With nothing handed over and the first line not 「剪贴板」, it takes the screen now, before
    anything of ours is on it.
 3. No key on this phone yet (first use): a menu. Nothing is written before 「好，继续」; the key
    is made after it. 「这次先不存」 ends the run with nothing written and nothing said.
 4. What was handed over (a link), the clipboard link or the screen becomes one record. Records
    wait in a queue on the phone (queue.txt, pictures in screen1.jpg … screen9.jpg): this run's
    record is written before the first request, and every run then saves the queue from the
    oldest on, so what an earlier run could not save goes in with the next one. The same address
    shared again adds no second record; the one already there counts as this run's.
 5. No permission on this phone (first use, or the server turned the credential back): this
    run's record is marked as waiting for a nod; the records so marked are noted under the
    approval code; the approval page is opened. With nothing to note, no page and no code.
    「拒绝」 on the page is learned at the next run (the code answers `denied`): the records
    noted under that code are taken out, and nothing else.
 6. At most one box at the end of a run, shown after everything is written. A run that saved and
    has no box shows one banner instead (a system notification, silent, one of four fixed
    sentences that name the kind of thing saved and nothing of it): the last thing the run does.
    iPhone asks once whether this shortcut may show notifications; after 「不允许」 none is sent
    again by this version (banner.txt).

The files (On My iPhone › KeepEssence): key.txt, queue.txt, approval.txt, device.txt, last.txt,
banner.txt, told-once-waiting.txt,
screen1.jpg … screen9.jpg; pending.txt and screen.jpg are what r7.5 left and are moved into the
queue at the first run."""
import argparse
from contextlib import contextmanager
import hashlib
import json
from pathlib import Path
import plistlib
import re
import sys
import uuid
from urllib.parse import quote, urlsplit

# Accept one HTTP(S) URL with a DNS hostname and reject userinfo, local names,
# IP literals, whitespace and ambiguous delimiters. This is not a DNS check.
WEB_LINK = (
    r"(?i)\Ahttps?://"
    r"(?!(?:[a-z0-9-]+\.)*(?:local|localhost|internal|test|invalid|example)(?=[:/?#]|\z))"
    r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+"
    r"(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})"
    r"(?::[0-9]{1,5})?(?:[/?#](?:[a-z0-9._~:/?#@!$&'()*+,;=\[\]-]|%[a-f0-9]{2})*)?\z"
)
INPUT = {"Type": "ExtensionInput"}


def attachment(reference):
    return {"Value": reference, "WFSerializationType": "WFTextTokenAttachment"}


def variable(name):
    return {"Type": "Variable", "VariableName": name}


PRODUCTION = "https://keepessence.app"
RELEASE_NAME = "存入 KeepEssence"
DEBUG_NAME = "存入 KeepEssence（显示每一步）"
# What a run without a URL from iOS saves: the Text action under the first comment (the preset).
# Edited in the Shortcuts app; a fresh import starts with 画面. Anything other than 剪贴板 or
# 询问 means 画面.
NO_URL_DEFAULT = "画面"
PRESETS = ("画面", "剪贴板", "询问")
# The first line may also be written in English, in any letter case (c7447155134). What is
# recorded and shown is always one of the three fixed Chinese words.
PRESET_WORDS = {"画面": "screen", "剪贴板": "clipboard", "询问": "ask"}
# The top of the editor (internal-qa#155 c7435500645): how to change the preset, the preset,
# what the shortcut does.
# The two comments are written into the shortcut and cannot follow the language: both lines are
# there, Chinese first (c7447155134; English: KE Market c7446899517).
HOW_TO_CHANGE = "改下面这一行的字：画面 / 剪贴板 / 询问"
HOW_TO_CHANGE_EN = "Change the word in the line below: Screen / Clipboard / Ask"
ABOUT = "把你分享的内容存进 KeepEssence。"
ABOUT_EN = "Saves what you share to KeepEssence."
ABOUT_DEBUG = "把你分享的内容存进 KeepEssence，每一趟结束时显示这一趟做了什么。"
# The menu of the first line 询问: r6.2's words, not one changed; English by KE Market (c7446899517).
ASK_TITLE = "存入 KeepEssence"
ASK_TITLE_EN = "Save to KeepEssence"
ASK_CLIP = "剪贴板链接："
ASK_CLIP_EN = "Clipboard link: "
MENU_LINK = "存剪贴板链接"
MENU_LINK_EN = "Save clipboard link"
MENU_SCREEN = "存当前画面"
MENU_SCREEN_EN = "Save a screenshot"
MENU_CANCEL = "取消"
MENU_CANCEL_EN = "Cancel"

# ---- What the shortcut says. Every sentence is 用户体验's; the comment gives where it was fixed.
# First use: the menu (c7441285813; cut off on a phone → the short one of the same comment, never
# shortened here).
MENU_TITLE = "第一次用，要先在这部手机上留一个小记号，KeepEssence 才认得是你。接下来 iPhone 会问几次：有「始终允许」就点它，没有就点「允许」。"
MENU_TITLE_EN = ("The first time, KeepEssence needs to leave a small mark on this phone so it knows it’s you. Next, your iPhone "
                 "will ask you a few times. If you see “Always Allow”, tap it. If not, tap “Allow”.")
MENU_GO = "好，继续"
MENU_GO_EN = "OK, continue"
MENU_SKIP = "这次先不存"
MENU_SKIP_EN = "Don’t save this time"
# The first line of key.txt: iOS shows the text in its own question about this one save
# (c7435500645; English c7446899517). One line.
KEY_NOTE = "请点「始终允许」。这是「存入 KeepEssence」自己用的记号，放着不用管。"
KEY_NOTE_EN = "Please tap “Always Allow”. This is a marker the shortcut keeps for its own use; you don’t need to do anything with it."
# The name the device gets in the account's device list, by the system language (c7435500645).
DEVICE_NAME = {"zh": "iPhone 的分享菜单", "en": "Share menu on iPhone"}
# ---- What the shortcut says in its boxes and writes into the two told-once files: every sentence
# in Chinese and in English, word for word as the comments of internal-qa#155 fix them (beside each:
# the comments where its Chinese and its English stand). {N}, {M}, {K}, {date} and {address} are
# filled in when it is said. GENERATED from the table that was checked against the ticket: a
# sentence is changed there and generated again, never here by hand.
SAY = {
    # This run's record is kept (「留着」)
    'kept_alone_no_network': ('现在没连上网。这条先替你留着了，下次存东西时会一起存进去。',
        'You’re not connected to the internet right now. This one has been kept for you, and it will go in with the next thing you save.'),  # zh c7435101243; en c7435101243
    'kept_alone_not_now': ('这会儿没存进去。这条先替你留着了，下次存东西时会一起存进去。',
        'Saving didn’t work just now. This one has been kept for you, and it will go in with the next thing you save.'),  # zh c7435151258 c7435101243; en c7435101243
    'kept_alone_waiting': ('这条先替你留着了，下次存东西时会一起存进去。',
        'This one has been kept for you, and it will go in with the next thing you save.'),  # zh c7435151258 c7446899517; en c7446899517
    'kept_alone_no_code': ('这条先替你留着了。下次存东西时点一下「允许」，就会一起存进去。',
        'This one has been kept for you. Next time you save something, tap “Allow”, and this one will go in with it.'),  # zh c7446899517; en c7446899517
    'kept_this_no_network': ('现在没连上网，这次的先替你留着了，下次存东西时会一起存进去。',
        'You’re not connected to the internet right now, so this one has been kept for you and will go in with the next thing you save.'),  # zh c7439282506; en c7439616421
    'kept_this_not_now': ('这次的这会儿没存进去，先替你留着了，下次存东西时会一起存进去。',
        'This one didn’t go in just now, so it has been kept for you and will go in with the next thing you save.'),  # zh c7438138568; en c7438517753
    'kept_this_waiting': ('这次的先替你留着了，下次存东西时会一起存进去。',
        'This one has been kept for you and will go in with the next thing you save.'),  # zh c7439282506 c7439857785; en c7439616421
    'kept_this_no_code': ('这次的先替你留着了。下次存东西时点一下「允许」，就会一起存进去。',
        'This one has been kept for you. Next time you save something, tap “Allow”, and this one will go in with it.'),  # zh c7439282506 c7439857785; en c7439616421
    # This run's record, or an earlier one, is over (「到此为止」)
    'over_refused_link': ('这个链接没能存进来：它的地址有问题，打不开。你存过的其他内容都还在。',
        'This link couldn’t be saved: there’s something wrong with its address, so it won’t open. Everything else you’ve saved is still there.'),  # zh c7434585888; en c7434585888
    'over_refused_screen': ('这张画面没能存进来，请再存一次。',
        'This screenshot couldn’t be saved. Please save it again.'),  # zh c7434585888 c7446937454; en c7434585888 c7448325104
    'over_no_screen': ('这张画面没能存进来，请再存一次。',
        'This screenshot couldn’t be saved. Please save it again.'),  # zh c7446937454 c7447197253; en c7448325104 c7434585888
    'over_too_large': ('这张画面太大了，没能存进来。',
        'This screenshot is too large, so it couldn’t be saved.'),  # zh c7447197253 c7448330432; en c7448325104
    'over_not_a_link': ('这一条没存上。只递一条网页链接，再试一次。',
        'This one wasn’t saved. Try again with just one web link.'),  # zh c7447197253 c7448330432; en c7448325104
    'over_clipboard_no_link': ('没在剪贴板里找到单独的一条链接。只拷贝链接本身，再试一次。',
        'Couldn’t find a link by itself on your clipboard. Copy just the link and try again.'),  # zh c7447197253 c7447183412; en c7448325104
    'over_fallback': ('没存进去：KeepEssence 没收下这一次。请再存一次。',
        'Not saved: KeepEssence didn’t accept it this time. Please save it again.'),  # zh c7435151258 c7434585888; en c7434585888
    'over_earlier_link_lead': ('这次的已经存好了。之前有一个链接没能存进来：它的地址有问题，打不开。',
        'This one has been saved. An earlier link couldn’t be saved: there’s something wrong with its address, so it won’t open.'),  # zh c7434585888; en c7434585888
    'over_earlier_link': ('之前有一个链接没能存进来：它的地址有问题，打不开。',
        'An earlier link couldn’t be saved: there’s something wrong with its address, so it won’t open.'),  # zh c7434585888; en c7434585888
    'over_earlier_screen_lead': ('这次的已经存好了。之前有一张画面没能存进来。如果还需要，回到原来的画面再存一次就好。',
        'This one has been saved. An earlier screenshot couldn’t be saved. If you still need it, just go back to the screen it came from and save it again.'),  # zh c7439282506; en c7439616421
    'over_earlier_screen': ('之前有一张画面没能存进来。如果还需要，回到原来的画面再存一次就好。',
        'An earlier screenshot couldn’t be saved. If you still need it, just go back to the screen it came from and save it again.'),  # zh c7439282506; en c7439616421
    'over_newcell_a_screen_many': ('这次的已经存好了。之前替你留着的，也存好了 {N} 条。另外有一张画面没能存进来。如果还需要，回到原来的画面再存一次就好。',
        'This one has been saved. Of the ones kept for you earlier, {N} are in too. Another one, a screenshot, couldn’t be saved. If you still need it, just go back to the screen it came from and save it again.'),  # zh c7439282506; en c7439616421
    'over_newcell_a_screen_one': ('这次的已经存好了。之前替你留着的，也存好了一条。另外有一张画面没能存进来。如果还需要，回到原来的画面再存一次就好。',
        'This one has been saved. Of the ones kept for you earlier, one is in too. Another one, a screenshot, couldn’t be saved. If you still need it, just go back to the screen it came from and save it again.'),  # zh c7439282506 c7437968689 c7436769762; en c7439616421 c7437998710
    'over_newcell_a_link_many': ('这次的已经存好了。之前替你留着的，也存好了 {N} 条。另外有一个链接没能存进来：它的地址有问题，打不开。',
        'This one has been saved. Of the ones kept for you earlier, {N} are in too. Another one, a link, couldn’t be saved: there’s something wrong with its address, so it won’t open.'),  # zh c7439282506 c7437968689 c7434585888; en c7437998710
    'over_newcell_a_link_one': ('这次的已经存好了。之前替你留着的，也存好了一条。另外有一个链接没能存进来：它的地址有问题，打不开。',
        'This one has been saved. Of the ones kept for you earlier, one is in too. Another one, a link, couldn’t be saved: there’s something wrong with its address, so it won’t open.'),  # zh c7439282506 c7437968689 c7434585888 c7436769762; en c7439616421 c7437998710
    'over_newcell_b_screen_many': ('这次的已经存好了。上次还在试的，也存好了 {N} 条。另外有一张画面没能存进来。如果还需要，回到原来的画面再存一次就好。',
        'This one has been saved. Of the ones we were still trying to save last time, {N} are in too. Another one, a screenshot, couldn’t be saved. If you still need it, just go back to the screen it came from and save it again.'),  # zh c7439282506; en c7439616421
    'over_newcell_b_screen_one': ('这次的已经存好了。上次还在试的，也存好了一条。另外有一张画面没能存进来。如果还需要，回到原来的画面再存一次就好。',
        'This one has been saved. Of the ones we were still trying to save last time, one is in too. Another one, a screenshot, couldn’t be saved. If you still need it, just go back to the screen it came from and save it again.'),  # zh c7439282506 c7437968689 c7436769762; en c7439616421 c7437998710
    'over_newcell_b_link_many': ('这次的已经存好了。上次还在试的，也存好了 {N} 条。另外有一个链接没能存进来：它的地址有问题，打不开。',
        'This one has been saved. Of the ones we were still trying to save last time, {N} are in too. Another one, a link, couldn’t be saved: there’s something wrong with its address, so it won’t open.'),  # zh c7439282506 c7437968689 c7434585888; en c7437998710
    'over_newcell_b_link_one': ('这次的已经存好了。上次还在试的，也存好了一条。另外有一个链接没能存进来：它的地址有问题，打不开。',
        'This one has been saved. Of the ones we were still trying to save last time, one is in too. Another one, a link, couldn’t be saved: there’s something wrong with its address, so it won’t open.'),  # zh c7439282506 c7437968689 c7434585888 c7436769762; en c7439616421 c7437998710
    # Storage full
    'quota_image': ('空间满了，这张图片没存进去。到 KeepEssence 网页上删掉几条不要的图片或文件，再照样存一次就行。',
        'Your storage is full, so this image wasn’t saved. On the KeepEssence website, delete a few images or files you don’t need, then just save it again the same way.'),  # zh c7433450676; en c7433450676
    # After 「拒绝」, when more than one record was taken out
    'refusal_count': ('上次你点了「拒绝」，等着的 {N} 条按你的意思都没存。还想存哪一条，回去再存一次就好。',
        'Last time you tapped “Refuse”, so the {N} that were waiting weren’t saved, as you wanted. If there’s one you still want saved, just go back and save it again.'),  # zh c7444357868 c7443749494; en c7445637651 c7444627736
    'refusal_count_tail_one': ('另有一条之前存的还在，没动。',
        'There’s also one kept for you from earlier, still there and untouched.'),  # zh c7444357868; en c7444627736
    'refusal_count_tail_many': ('另有 {M} 条之前存的还在，没动。',
        'There are also {M} kept for you from earlier, still there and untouched.'),  # zh c7444357868; en c7444627736
    # A: earlier kept ones went in
    'a_all_one': ('之前替你留着的那条，存好了。',
        'The one kept for you earlier has been saved.'),  # zh c7445406244 c7433027430; en c7433027430
    'a_all_many': ('之前替你留着的 {N} 条，都存好了。',
        'All {N} kept for you earlier have been saved.'),  # zh c7445406244 c7433027430; en c7433027430
    'a_part_many': ('之前替你留着的 {N} 条里，存好了 {M} 条，剩下的下次接着存。',
        'Of the {N} kept for you earlier, {M} have been saved; the rest will go in next time you save something.'),  # zh c7445406244 c7433027430; en c7433027430
    'a_part_one': ('之前替你留着的 {N} 条里，存好了一条，剩下的下次接着存。',
        'Of the {N} kept for you earlier, one has been saved; the rest will go in next time you save something.'),  # zh c7446899517 c7437222877; en c7446899517
    'after_kept_a_part_many': ('之前替你留着的 {N} 条里，存好了 {M} 条，剩下的下次接着存。',
        'Of the {N} kept for you earlier, {M} are in; the rest will go in next time you save something.'),  # zh c7445406244; en c7438517753
    'after_kept_a_part_one': ('之前替你留着的 {N} 条里，存好了一条，剩下的下次接着存。',
        'Of the {N} kept for you earlier, one is in; the rest will go in next time you save something.'),  # zh c7438138568; en c7438517753
    'a_lead_all_one': ('这次的已经存好了。之前替你留着的那条，也存好了。',
        'This one has been saved. The one kept for you earlier is in too.'),  # zh c7439282506 c7445406244; en c7439616421
    'a_lead_all_many': ('这次的已经存好了。之前替你留着的 {N} 条，也都存好了。',
        'This one has been saved. The {N} kept for you earlier are all in too.'),  # zh c7439282506 c7445406244; en c7439616421
    'a_lead_part_many': ('这次的已经存好了。之前替你留着的 {N} 条里，也存好了 {M} 条，剩下的下次接着存。',
        'This one has been saved. Of the {N} kept for you earlier, {M} are in too; the rest will go in next time you save something.'),  # zh c7437984428 c7445406244 c7439760294; en c7438119389
    'a_lead_part_one': ('这次的已经存好了。之前替你留着的 {N} 条里，也存好了一条，剩下的下次接着存。',
        'This one has been saved. Of the {N} kept for you earlier, one is in too; the rest will go in next time you save something.'),  # zh c7438051033; en c7438119389
    'over_tail_a_all_many': ('另外，之前替你留着的 {N} 条这次都存好了。',
        'Also, the {N} kept for you earlier are all in now.'),  # zh c7438138568; en c7438517753
    'over_tail_a_all_one': ('另外，之前替你留着的那一条这次存好了。',
        'Also, the one kept for you earlier is in now.'),  # zh c7438138568; en c7438517753
    'over_tail_a_part_many': ('另外，之前替你留着的 {N} 条里，这次存好了 {M} 条，剩下的下次接着存。',
        'Also, of the {N} kept for you earlier, {M} are in now; the rest will go in next time you save something.'),  # zh c7438138568; en c7438517753
    'over_tail_a_part_one': ('另外，之前替你留着的 {N} 条里，这次存好了一条，剩下的下次接着存。',
        'Also, of the {N} kept for you earlier, one is in now; the rest will go in next time you save something.'),  # zh c7438138568 c7436769762; en c7438517753
    'left_a_many': ('还有 {M} 条替你留着，下次接着存。',
        'There are {M} more kept for you, and they’ll go in next time you save something.'),  # zh c7440588954; en c7441004904
    'left_a_one': ('还有一条替你留着，下次接着存。',
        'There’s one more kept for you, and it’ll go in next time you save something.'),  # zh c7440588954; en c7441004904
    # B: ones that were "still being tried" went in
    'b_all_one': ('上次还在试的那条，存好了。',
        'The one we were still trying to save last time is in.'),  # zh c7436314738 c7436728217 c7445406244; en c7436595229 c7436740756
    'b_all_many': ('上次还在试的那几条，都存好了。',
        'The ones we were still trying to save last time are all in.'),  # zh c7436728217 c7445406244; en c7436740756
    'b_part_1_1': ('上次还在试的，存好了一条，还有一条在接着试。',
        'Of the ones we were still trying to save last time, one is in. There’s one more we’re still trying to save.'),  # zh c7437128990 c7436769762; en c7436740756
    'b_part_1_m': ('上次还在试的，存好了一条，还有 {M} 条在接着试。',
        'Of the ones we were still trying to save last time, one is in. There are {M} more we’re still trying to save.'),  # zh c7436769762; en c7436740756
    'b_part_n_1': ('上次还在试的，存好了 {N} 条，还有一条在接着试。',
        'Of the ones we were still trying to save last time, {N} are in. There’s one more we’re still trying to save.'),  # zh c7437128990 c7436769762 c7436728217 c7445406244; en c7436740756
    'b_part_n_m': ('上次还在试的，存好了 {N} 条，还有 {M} 条在接着试。',
        'Of the ones we were still trying to save last time, {N} are in. There are {M} more we’re still trying to save.'),  # zh c7436728217 c7445406244; en c7436740756
    'b_lead_all_one': ('这次的已经存好了。上次还在试的那条，也存好了。',
        'This one has been saved. The one we were still trying to save last time is in too.'),  # zh c7439282506 c7445406244; en c7439616421
    'b_lead_all_many': ('这次的已经存好了。上次还在试的那几条，也都存好了。',
        'This one has been saved. The ones we were still trying to save last time are all in too.'),  # zh c7439282506 c7445406244; en c7439616421
    'b_lead_part_1_1': ('这次的已经存好了。上次还在试的，也存好了一条，还有一条在接着试。',
        'This one has been saved. Of the ones we were still trying to save last time, one is in too. There’s one more we’re still trying to save.'),  # zh c7437984428 c7445406244 c7437128990 c7436769762; en c7438119389 c7437998710
    'b_lead_part_1_m': ('这次的已经存好了。上次还在试的，也存好了一条，还有 {M} 条在接着试。',
        'This one has been saved. Of the ones we were still trying to save last time, one is in too. There are {M} more we’re still trying to save.'),  # zh c7437984428 c7445406244 c7437128990 c7436769762; en c7438119389 c7437998710
    'b_lead_part_n_1': ('这次的已经存好了。上次还在试的，也存好了 {N} 条，还有一条在接着试。',
        'This one has been saved. Of the ones we were still trying to save last time, {N} are in too. There’s one more we’re still trying to save.'),  # zh c7437984428 c7445406244 c7437128990; en c7438119389 c7437998710
    'b_lead_part_n_m': ('这次的已经存好了。上次还在试的，也存好了 {N} 条，还有 {M} 条在接着试。',
        'This one has been saved. Of the ones we were still trying to save last time, {N} are in too. There are {M} more we’re still trying to save.'),  # zh c7437984428 c7445406244; en c7438119389
    'over_tail_b_all_many': ('另外，上次还在试的那几条这次都存好了。',
        'Also, the ones we were still trying to save last time are all in now.'),  # zh c7439857785; en c7440250266
    'over_tail_b_all_one': ('另外，上次还在试的那一条这次存好了。',
        'Also, the one we were still trying to save last time is in now.'),  # zh c7439857785; en c7440250266
    'over_tail_b_part_n_m': ('另外，上次还在试的，这次存好了 {N} 条，还有 {M} 条在接着试。',
        'Also, of the ones we were still trying to save last time, {N} are in now. There are {M} more we’re still trying to save.'),  # zh c7439857785; en c7440250266
    'over_tail_b_part_1_m': ('另外，上次还在试的，这次存好了一条，还有 {M} 条在接着试。',
        'Also, of the ones we were still trying to save last time, one is in now. There are {M} more we’re still trying to save.'),  # zh c7439857785 c7437128990 c7436769762; en c7440250266
    'over_tail_b_part_n_1': ('另外，上次还在试的，这次存好了 {N} 条，还有一条在接着试。',
        'Also, of the ones we were still trying to save last time, {N} are in now. There’s one more we’re still trying to save.'),  # zh c7439857785 c7437128990; en c7440250266
    'over_tail_b_part_1_1': ('另外，上次还在试的，这次存好了一条，还有一条在接着试。',
        'Also, of the ones we were still trying to save last time, one is in now. There’s one more we’re still trying to save.'),  # zh c7439857785 c7437128990 c7436769762; en c7440250266
    # C: still being tried
    'c_one': ('还有一条在接着试，存好了会告诉你。',
        'There’s one more we’re still trying to save. We’ll let you know when it’s in.'),  # zh c7436314738 c7445406244; en c7436595229
    'c_many': ('还有 {N} 条在接着试，存好了会告诉你。',
        'There are {N} more we’re still trying to save. We’ll let you know when they’re in.'),  # zh c7445406244 c7436314738; en c7436595229
    'c_lead_one': ('这次的已经存好了。还有一条在接着试，存好了会告诉你。',
        'This one has been saved. There’s one more we’re still trying to save. We’ll let you know when it’s in.'),  # zh c7438138568 c7436314738; en c7438517753
    'c_lead_many': ('这次的已经存好了。还有 {N} 条在接着试，存好了会告诉你。',
        'This one has been saved. There are {N} more we’re still trying to save. We’ll let you know when they’re in.'),  # zh c7438138568; en c7438517753
    'c_tail_one': ('还有一条在接着试。',
        'There’s one more we’re still trying to save.'),  # zh c7437254534 c7437307079 c7440588954; en c7437282821 c7441004904
    'c_tail_many': ('还有 {K} 条在接着试。',
        'There are {K} more we’re still trying to save.'),  # zh c7437254534 c7437307079 c7440588954; en c7437282821 c7441004904
    # D: the first save without a link
    'd_screen': ('已存入当前画面。以后没有链接时都这样存，可在这条指令的第一行改。',
        'A screenshot of your screen has been saved. From now on, that’s what gets saved when there’s no link. You can change this in the first line of this shortcut.'),  # zh c7431263710 c7445406244; en c7446899517
    'd_clipboard': ('已存入剪贴板里的链接。以后没有链接时都这样存，可在这条指令的第一行改。',
        'The link on your clipboard has been saved. From now on, that’s what gets saved when there’s no link. You can change this in the first line of this shortcut.'),  # zh c7431263710 c7445406244; en c7446899517
    # E: the run the approval page starts
    'e_saved': ('存好了。',
        'Saved.'),  # zh c7446131349 c7445406244 c7445532830; en c7446899517
    # F: the clipboard's link was saved before
    'f_clipboard_duplicate': ('剪贴板里还是之前存过的那条链接，这次没有再存。要存新的，先拷贝它，再来一次。',
        'Your clipboard still has the link you saved before, so it wasn’t saved again this time. To save a new one, copy it first, then try again.'),  # zh c7445532830; en c7445637651
    # The lead and the first lines
    'lead_this_one_saved': ('这次的已经存好了。',
        'This one has been saved.'),  # zh c7437984428 c7438138568; en c7438119389
    'first_line_together': ('连同之前的，一共存好了 {N} 条。',
        'Together with earlier ones, {N} have been saved in all.'),  # zh c7440588954; en c7440360721
    'first_line_late_many': ('之前没来得及告诉你：有 {N} 条已经存好了。',
        'We didn’t get to tell you earlier: {N} have already been saved.'),  # zh c7440323057 c7440588954; en c7440360721
    'first_line_late_one': ('之前没来得及告诉你：有一条已经存好了。',
        'We didn’t get to tell you earlier: one has already been saved.'),  # zh c7440331866; en c7440360721
    # An earlier record has reached its end (「到头」), alone or with ones that went in
    'end_single_link': ('之前替你留着的一个链接，试了好几次还是没能存进来，不再接着试了：{address}\u3000如果还需要，可以再存一次试试。',
        'A link kept for you earlier still couldn’t be saved after several tries, and it won’t be tried again: {address}\u3000If you still need it, you can try saving it again.'),  # zh c7435383709; en c7435383709 c7438517753
    'end_single_screen_dated': ('{date}存的这张画面没能存下来，图也没有留住。还需要的话，回到原来的画面，像当时那样再存一次就好。',
        'The screenshot from {date} couldn’t be saved, and the image wasn’t kept either. If you still need it, just go back to the screen it came from and save it again the way you did before.'),  # zh c7437241111; en c7437282821
    'end_single_screen_undated': ('之前存的这张画面没能存下来，图也没有留住。还需要的话，回到原来的画面再存一次就好。',
        'The screenshot from earlier couldn’t be saved, and the image wasn’t kept either. If you still need it, just go back to the screen it came from and save it again.'),  # zh c7439857785; en c7438517753
    'end_multi_open': ('之前替你留着的 {N} 条，试了好几次还是没能存进来，不再接着试了：',
        'The {N} kept for you earlier still couldn’t be saved after several tries, and they won’t be tried again:'),  # zh c7435383709; en c7435383709
    'end_row_link': ('· {address}',
        '· {address}'),  # zh c7435383709 c7437307079; en c7435383709
    'end_row_screen_dated': ('· {date}存的画面',
        '· Screenshot from {date}'),  # zh c7435383709 c7437307079; en c7435383709
    'end_row_screen_undated': ('· 之前存的画面',
        '· Screenshot from earlier'),  # zh c7437998710; en c7437998710
    'end_multi_close_links': ('如果还需要，请再存一次试试。',
        'If you still need any of them, please try saving them again.'),  # zh c7437289220; en c7437308506
    'end_multi_close_screens': ('这几张画面，图都没有留住。还需要的话，回到原来的画面再存一次就好。',
        'None of the images for these screenshots were kept. If you still need any of them, just go back to the screen each one came from and save it again.'),  # zh c7439282506; en c7439616421
    'end_multi_close_both': ('如果还需要，链接请再存一次试试。画面的图没有留住，回到原来的画面再存一次就好。',
        'If you still need any of them, please try saving links again. Screenshot images weren’t kept, so just go back to the screen each one came from and save it again.'),  # zh c7439282506; en c7439616421
    'merged_a_one': ('之前替你留着的，存好了一条。',
        'Of the ones kept for you earlier, one is in.'),  # zh c7437307079; en c7437629278
    'merged_a_many': ('之前替你留着的，存好了 {N} 条。',
        'Of the ones kept for you earlier, {N} are in.'),  # zh c7437307079; en c7437629278
    'merged_lead_a_one': ('这次的已经存好了。之前替你留着的，也存好了一条。',
        'This one has been saved. Of the ones kept for you earlier, one is in too.'),  # zh c7437968689 c7439282506 c7436769762; en c7439616421
    'merged_lead_a_many': ('这次的已经存好了。之前替你留着的，也存好了 {N} 条。',
        'This one has been saved. Of the ones kept for you earlier, {N} are in too.'),  # zh c7437968689 c7439282506; en c7439616421
    'merged_b_one': ('上次还在试的，存好了一条。',
        'Of the ones we were still trying to save last time, one is in.'),  # zh c7437307079; en c7437148202
    'merged_b_many': ('上次还在试的，存好了 {N} 条。',
        'Of the ones we were still trying to save last time, {N} are in.'),  # zh c7437307079 c7437128990; en c7437148202
    'merged_lead_b_one': ('这次的已经存好了。上次还在试的，也存好了一条。',
        'This one has been saved. Of the ones we were still trying to save last time, one is in too.'),  # zh c7437968689 c7439282506 c7436769762; en c7439616421
    'merged_lead_b_many': ('这次的已经存好了。上次还在试的，也存好了 {N} 条。',
        'This one has been saved. Of the ones we were still trying to save last time, {N} are in too.'),  # zh c7437968689 c7439282506; en c7439616421
    'merged_rest_open_many': ('剩下的 {M} 条，试了好几次还是没能存进来，不再接着试了：',
        'The other {M} still couldn’t be saved after several tries, and they won’t be tried again:'),  # zh c7437307079; en c7437148202
    'merged_rest_one_link': ('剩下的一条，试了好几次还是没能存进来，不再接着试了：{address}\u3000如果还需要，可以再存一次试试。',
        'The other one still couldn’t be saved after several tries, and it won’t be tried again: {address}\u3000If you still need it, you can try saving it again.'),  # zh c7437307079; en c7437148202
    'merged_rest_one_screen_dated': ('另外那张 {date} 的画面没能存下来，图也没有留住。还需要的话，回到原来的画面，像当时那样再存一次就好。',
        'The other one, the screenshot from {date}, couldn’t be saved, and the image wasn’t kept either. If you still need it, just go back to the screen it came from and save it again the way you did before.'),  # zh c7437241111 c7437307079; en c7437282821
    'merged_rest_one_screen_undated': ('另外那张之前存的画面没能存下来，图也没有留住。还需要的话，回到原来的画面再存一次就好。',
        'The other one, the screenshot from earlier, couldn’t be saved, and the image wasn’t kept either. If you still need it, just go back to the screen it came from and save it again.'),  # zh c7439857785; en c7438517753
    'merged_another_open_many': ('另外 {M} 条，试了好几次还是没能存进来，不再接着试了：',
        'Another {M} still couldn’t be saved after several tries, and they won’t be tried again:'),  # zh c7437307079; en c7437629278
    'merged_another_one_link': ('另外一条，试了好几次还是没能存进来，不再接着试了：{address}\u3000如果还需要，可以再存一次试试。',
        'Another one still couldn’t be saved after several tries, and it won’t be tried again: {address}\u3000If you still need it, you can try saving it again.'),  # zh c7437735999; en c7437629278
    'merged_another_one_screen_dated': ('另外那张 {date} 的画面没能存下来，图也没有留住。还需要的话，回到原来的画面，像当时那样再存一次就好。',
        'Another one, the screenshot from {date}, couldn’t be saved, and the image wasn’t kept either. If you still need it, just go back to the screen it came from and save it again the way you did before.'),  # zh c7437241111 c7437307079; en c7437629278
    'merged_another_one_screen_undated': ('另外那张之前存的画面没能存下来，图也没有留住。还需要的话，回到原来的画面再存一次就好。',
        'Another one, the screenshot from earlier, couldn’t be saved, and the image wasn’t kept either. If you still need it, just go back to the screen it came from and save it again.'),  # zh c7439857785; en c7438517753
    # The two lines of the told-once files
    'told_once_line1': ('点最下面的「始终允许」就好。',
        'Tap “Always Allow” at the bottom.'),  # zh c7446767990; en c7446921575
    # The banner after a run that saved (a system notification; internal-qa#152)
    'banner_shared': ('分享的链接已存入',
        'Shared link saved'),  # zh c7450091911 c7450259421; en c7450197963
    'banner_clipboard': ('剪贴板已存入',
        'Clipboard saved'),  # zh c7450091911; en c7450197963
    'banner_screen': ('截屏已存入',
        'Screenshot saved'),  # zh c7450091911; en c7450197963
    'banner_before': ('这个之前已经存过了',
        'This was already saved'),  # zh c7450259421; en c7450197963
    'told_once_line2': ('KeepEssence 用这个小文件记着：有一句提醒已经跟你说过一次了。这里面没有你存的东西。删掉它没关系，最多再说一遍。',
        'KeepEssence uses this small file to remember that it has already shown you a message once. Nothing you saved is in here. It’s fine to delete it: at most, you’d see that message once more.'),  # zh c7446767990; en c7446921575
}
# The names the simulation knows some of them by.
KEPT = SAY["kept_alone_not_now"][0]
KEPT_UNSURE = SAY["kept_alone_waiting"][0]
KEPT_NO_CODE = SAY["kept_alone_no_code"][0]
REFUSED_LINK = SAY["over_refused_link"][0]
FALLBACK = SAY["over_fallback"][0]
NO_LINK = SAY["over_not_a_link"][0]
NO_CLIP_LINK = SAY["over_clipboard_no_link"][0]
SAVED_AFTER_ALLOW = SAY["e_saved"][0]
REFUSED_COUNT = SAY["refusal_count"][0].replace("{N}", "￼")
# The banner (internal-qa#152 c7450091911, c7450259421): a run that saved and has no box to show
# ends with ONE system notification, silent, whose words are one of four fixed sentences. With
# BANNER off the whole set is gone and the four kinds of sentence below that became a banner are
# boxes again, as they were before it (c7450091911: 「推过一天：这一套整个关掉」).
BANNER = True
# The banner's title: a fixed text of the builder's, empty until 用户体验 has seen it on a phone
# (c7450259421). iPhone draws the shortcut's name above it either way.
BANNER_TITLE = ""
# banner.txt: "KE6B <this build's number> tried" before the first banner is sent, "… through" after
# it was. iPhone stops a run whose notification is not allowed, so "tried" without "through" means
# 「不允许」: this version sends none again. A later version tries once more.
BANNER_FILE, BANNER_MARK = "banner", "KE6B"
BANNER_KINDS = ("shared", "clipboard", "screen", "before")
# How a kind of sentence reaches the person: "box" (one button, iPhone's own 「好」), "banner" (the
# sentence itself is not said; the run's banner stands for it) or "silent". One switch per kind of
# sentence; the release shortcut has no other way to say anything (c7445532830).
SPEAK = {
    "kept": "box", "over": "box", "refused_count": "box", "made_up": "box", "still_trying": "box", "end": "box",
    # What says "it went in" and nothing else: 「存好了。」 after 「允许」, every earlier record made up
    # with none left, the first save without a link, the clipboard's link saved before.
    "after_allow": "banner", "made_up_all": "banner", "first_no_link": "banner", "clipboard_duplicate": "banner",
}
if not BANNER:
    SPEAK.update({kind: "box" for kind, way in SPEAK.items() if way == "banner"})
# Why this run's own record is over → its sentence; why it is kept (the sentence is kept_alone_<why>,
# or kept_this_<why> when the same box goes on about earlier records).
OVER = {"refused_link": "over_refused_link", "refused_screen": "over_refused_screen", "no_screen": "over_no_screen",
        "too_large": "over_too_large", "quota": "quota_image", "not_a_web_link": "over_not_a_link",
        "no_clipboard_link": "over_clipboard_no_link", "fallback": "over_fallback"}
KEPT_WHY = ("not_now", "waiting", "no_code")
# The sentence about earlier records that went in, by where it stands (plain, after 「这次的已经存好了。」,
# after this run's 「留着」 sentence, as the last row of a 「到此为止」 box), by family (a, b) and by whether
# all of them went in or part. B, part: by (one went in, one is left).


def _made_up(a_all, a_part, b_all, b_part):
    return {("a", "all"): a_all, ("a", "part"): a_part, ("b", "all"): b_all,
            ("b", "part"): {(True, True): f"{b_part}_1_1", (True, False): f"{b_part}_1_m", (False, True): f"{b_part}_n_1", (False, False): f"{b_part}_n_m"}}


MADE_UP = {
    "plain": _made_up(("a_all_one", "a_all_many"), ("a_part_one", "a_part_many"), ("b_all_one", "b_all_many"), "b_part"),
    "lead": _made_up(("a_lead_all_one", "a_lead_all_many"), ("a_lead_part_one", "a_lead_part_many"), ("b_lead_all_one", "b_lead_all_many"), "b_lead_part"),
    "after_kept": _made_up(("a_all_one", "a_all_many"), ("after_kept_a_part_one", "after_kept_a_part_many"), ("b_all_one", "b_all_many"), "b_part"),
    "over_tail": _made_up(("over_tail_a_all_one", "over_tail_a_all_many"), ("over_tail_a_part_one", "over_tail_a_part_many"),
                          ("over_tail_b_all_one", "over_tail_b_all_many"), "over_tail_b_part"),
}
# What is said of records that are over by their days: one link, one picture with a date, one without,
# the opening for several. end: nothing went in; rest: some went in and nothing is left; another:
# some went in and something is left.
END_PART = {
    "end": ("end_single_link", "end_single_screen_dated", "end_single_screen_undated", "end_multi_open"),
    "rest": ("merged_rest_one_link", "merged_rest_one_screen_dated", "merged_rest_one_screen_undated", "merged_rest_open_many"),
    "another": ("merged_another_one_link", "merged_another_one_screen_dated", "merged_another_one_screen_undated", "merged_another_open_many"),
}
# The two files that say a thing said once was said: 「还在接着试」 (C) and the first save without a
# link (D). Both hold the same two lines and nothing else (c7446767990); a file emptied to — is no mark.
MARK_WAITING, MARK_DEFAULT = "told-once-waiting", "told-once-default"
# How many a tally stands for (see `count_of`): ;0=0;0x=1;0xx=2;… A count never goes above this.
MOST = 129
COUNTS = ";" + ";".join(f"0{'x' * n}={n}" for n in range(MOST + 1)) + ";"
# English month names by their number: a date in an English sentence is English on any system (c7447155134).
MONTHS = "01January02February03March04April05May06June07July08August09September10October11November12December"
# The refuse side may never say that something was deleted or that nobody will be asked again
# (c7445532830). The build fails when one of these is in a sentence about a refusal.
FORBIDDEN_AFTER_REFUSAL = ("删", "清掉", "不会再问")
FORBIDDEN_AFTER_REFUSAL_EN = ("delete", "cleared", "remove", "gone", "won’t ask", "won't ask")

# ---- The files.
# Files' local storage ("On My iPhone") is on every iPhone; the Shortcuts folder is an iCloud
# Drive container and does not exist without iCloud (r7.5). Written as the Shortcuts editor
# writes a folder parameter; the subfolder is made by the first save.
LOCAL_FILES = {"fileLocation": {"WFFileLocationType": "LocalStorage",
                                "fileProviderDomainID": "com.apple.FileProvider.LocalStorage",
                                "relativeSubpath": ""},
               "filename": "File Provider Storage", "displayName": "On My iPhone"}
FOLDER = "KeepEssence"
TOKEN = r"kd_[A-Za-z0-9_-]{43}"
POLL_SECRET = r"kp_[A-Za-z0-9_-]{43}"
CODE = r"[A-HJ-NP-Z2-9]{3}-[A-HJ-NP-Z2-9]{3}"
OPERATION = r"[0-9]{27}"
LINK = WEB_LINK.removeprefix(r"(?i)\A").removesuffix(r"\z")
# Every text file is saved by ONE Save File action: iOS asks "Allow … to save … to a file?" for
# each Save File action on its own (r7.5). A save site runs this same shortcut with the order
# below as its input; the run that receives it saves the file, answers RECEIPT and ends. The
# order has to be an address for iOS to hand it over (the shortcut takes URLs only), so it is
# percent-encoded behind this scheme.
ENTRANCE = r"(?i)keepessence-write"
# The longest text one order may carry, and the longest input the entrance reads (an order
# percent-encodes to at most nine times its length). A queue that would not fit is full.
ORDER_TEXT = 12000
WRITE = rf"\Akeepessence-write:([\s\S]{{1,{ORDER_TEXT * 9 + 400}}})\z"
# The key keeps anything else from using that entrance (a web page can run a shortcut by name
# with a text of its choosing): 27 digits made on this phone at the first run, kept in key.txt.
# An order is carried out only if it starts with the key; a run that receives an order never
# makes or replaces the key.
KEY = rf"\A[^\n]*\nKE5K\n({OPERATION})\z"
# An order: the key, the file's name (one the shortcut keeps, nothing else), the text to put in it.
ORDER = (rf"\A({OPERATION})\n((?:queue|last|approval|device|pending|told-once-waiting|told-once-default|banner)\.txt|screen[1-9]?\.jpg)\n"
         rf"([\s\S]{{0,{ORDER_TEXT}}})\z")
# What the run that saved the file hands back to the run that asked. Only when Save File gave
# the saved file back: the action can end without a file and without an error (iOS 27.0
# simulator: the privacy box about the save was answered minutes later, the text's temporary
# copy was gone by then, "no such file" in the log only).
RECEIPT = "KE6W"
# "Run Shortcut" with isSelf runs the shortcut it is in, whatever it is called in the library
# (a second import is named 「… 2」); the identifier is not looked at then.
SELF = "00000000-0000-0000-0000-000000000000"

# ---- The queue (queue.txt): "KE6Q", one line about the queue as a whole, then one line a record.
# Where a save came from, as written into its record and shown in 显示每一步 and last.txt.
SOURCES = {"share": "分享或屏幕网页", "clipboard": "剪贴板", "ask_link": "询问→存剪贴板链接",
           "screen": "画面", "ask_screen": "询问→存当前画面", "legacy": "升级前留下的"}
SOURCE = "(" + "|".join(SOURCES) + ")"
# A record: the operation key (also the Idempotency-Key), where it came from, the mark "waits
# for a nod" (- or n + the permission's generation, see GENERATION), failed before (0 or 1; such
# records go after the others), when it was first kept (to the minute, or - for one r7.5 left),
# days used since (USED), the days a failure of it counted (COUNTED_DAYS), and the address or the
# picture's file.
RECORD = rf"\A({OPERATION}) {SOURCE} (-|na*) ([01]) (\S+) ([0-9]+) (\S+) (\S+)\z"
QUEUE = r"\AKE6Q\n([^\n]*)(?:\n([\s\S]*))?\z"
# The line about the queue as a whole. Its first word is the day of the last run that dealt with
# the queue (DAY, or - before any); the other three are places the first candidate of r7.6 left
# and nothing reads: they are written as they were read.
QUEUE_HEAD = "- - 0 0"
# A day, as the phone's own date in digits: the only thing ever done with one is to see whether
# two are the same text (c7435498263). Anything of another shape (another calendar's year, other
# digits) is not a day: nothing is counted on it and a record kept then carries no date.
DAY = r"20[0-9]{2}-[0-9]{2}-[0-9]{2}"
# "Days used since": on how many different days AFTER the one a record was kept the shortcut
# dealt with the queue. 0, then one more 1 a day: 01, 011, 0111, and no further (c7436005350).
USED = ("0", "01", "011", "0111")
# The days on which a failure of the record counted: - or the days, a comma between them. A
# failure counts only when the answer is Core's own error, its code is not one of the two that
# say "our side, try later", and a record of the same kind was saved earlier in the same run;
# once a day; on the third such day the record is over (c7435344353, c7435470457, c7435498263).
END_DAYS = 3
COUNTED = r'\A\s*\{\s*"error"\s*:\s*\{[\s\S]*?(?<!\\)"code"\s*:\s*"(?!server_error"|rate_limited")[a-z_]+"'
# More records than this, or a queue longer than one order can carry, and the queue is full.
QUEUE_RECORDS = 30
# How many times the loop that makes the requests may turn: each request is one turn, a record
# takes at most four (a screen), and the steps around them a handful.
STEPS = 12 + 4 * QUEUE_RECORDS
# Whether the approval page's address says what kind this run's record is (k=link / k=image).
# Off: iOS counts an address that DEPENDS on what was shared as shared content and asks "send 1
# item to keepessence.app?" before the page opens, once more than without it (iOS 27.0 simulator,
# internal-qa#155). The page takes a missing k as "not known".
ADDRESS_KIND = False
QUEUE_TEXT = ORDER_TEXT - 200
PICTURE = r"screen[1-9]?\.jpg"
# r7.5's one pending save (pending.txt), moved into the queue at the first run.
PENDING_SOURCED = rf"(?i)\AKE3Q\n({OPERATION})\n{SOURCE}\n({LINK})\z"
PENDING_IMAGE_SOURCED = rf"\AKE3J\n({OPERATION})\n{SOURCE}\z"
PENDING = rf"(?i)\AKE3P\n({OPERATION})\n({LINK})\z"
PENDING_IMAGE = rf"\AKE3I\n({OPERATION})\z"
SHA256 = r"\A[0-9a-f]{64}\z"
ASSET = r"fil_[A-Za-z0-9_-]+"
# approval.txt: the code this phone waits on, its poll secret and (r7.6) the records noted under
# it. r7.5's KE3A has no such list: nothing is under its code.
PAIR = rf"\AKE[36]A\n({CODE})\n({POLL_SECRET})(?:\n([0-9 ]*))?\z"
# device.txt: the credential and the permission's generation, a run of the letter a that grows
# by one each time a permission is received. A record waits for a nod only while its mark names
# the generation of the moment, so receiving a permission ends every mark in the same write that
# stores the credential. r7.5 wrote no generation: none.
CREDENTIAL = rf"\AKE3D\n({TOKEN})(?:\n(a*))?\z"
# device.txt after the server turned the credential back: this phone was allowed before.
LAPSED = r"\AKE6X\n(a*)\z"


def text(template, *refs):
    positions = [len(template[:i].encode("utf-16-le")) // 2 for i, c in enumerate(template) if c == "\ufffc"]
    return {"Value": {"string": template, "attachmentsByRange": {
        f"{{{p}, 1}}": ref for p, ref in zip(positions, refs, strict=True)
    }}, "WFSerializationType": "WFTextTokenString"}


class Number:
    """A JSON number field (Shortcuts dictionary item type 3), e.g. the byte count of an upload."""
    def __init__(self, value):
        self.value = value


def field(values):
    def item(key, value):
        if isinstance(value, Number):
            return {"WFItemType": 3, "WFKey": text(key), "WFValue": value.value}
        return {"WFItemType": 0, "WFKey": text(key), "WFValue": text(value) if isinstance(value, str) else value}
    return {"Value": {"WFDictionaryFieldValueItems": [item(k, v) for k, v in values.items()]},
            "WFSerializationType": "WFDictionaryFieldValue"}


def json_string(key, pattern):
    return rf'\A[\s\S]*?(?<!\\)"{key}"\s*:\s*"({pattern})"[\s\S]*\z'


def error(code):
    return rf'\A\s*\{{\s*"error"\s*:\s*\{{[\s\S]*?(?<!\\)"code"\s*:\s*"{code}"\s*[,}}]'


def result(status):
    return rf'\A\s*\{{[\s\S]*?(?<!\\)"status"\s*:\s*"{status}"\s*[,}}]'


class Shortcut:
    def __init__(self, seed):
        self.actions = []
        self.seed = seed

    def uid(self, key):
        return str(uuid.uuid5(uuid.NAMESPACE_URL, f"keepessence/capture-{self.seed}/{len(self.actions)}/{key}")).upper()

    def add(self, name, output=None, **parameters):
        uid = self.uid(name)
        self.actions.append({"WFWorkflowActionIdentifier": f"is.workflow.actions.{name}",
                             "WFWorkflowActionParameters": {"UUID": uid, **parameters}})
        return {"Type": "ActionOutput", "OutputUUID": uid, "OutputName": output}

    def val(self, value):
        return self.add("gettext", "Text", WFTextActionText=value)

    def set(self, name, ref):
        self.add("setvariable", WFVariableName=name, WFInput=attachment(ref))

    def assign(self, name, value):
        self.set(name, self.val(value))

    def match(self, ref, pattern):
        return self.add("text.match", "Matches", text=text("\ufffc", ref),
                        WFMatchTextPattern=pattern, WFMatchTextCaseSensitive=True)

    def replace(self, ref, pattern, replacement):
        return self.add("text.replace", "Updated Text", WFInput=text("\ufffc", ref),
                        WFReplaceTextFind=pattern, WFReplaceTextReplace=replacement,
                        WFReplaceTextRegularExpression=True, WFReplaceTextCaseSensitive=True)

    def swap(self, ref, find, value):
        """Replace Text without patterns: `find` as it is written, by `value` as it is (an address may hold $ or \\)."""
        return self.add("text.replace", "Updated Text", WFInput=text("\ufffc", ref), WFReplaceTextFind=find,
                        WFReplaceTextReplace=value, WFReplaceTextRegularExpression=False, WFReplaceTextCaseSensitive=True)

    def extract(self, name, ref, pattern, group=1):
        self.set(name, self.replace(ref, pattern, f"${group}"))

    @contextmanager
    def when(self, ref, condition=100, string=None):
        """If. 100: has any value, 101: has none, 4: is, 5: is not, 99: contains."""
        gid = self.uid("if")
        comparison = {} if string is None else {"WFConditionalActionString": string}
        self.add("conditional", GroupingIdentifier=gid, WFControlFlowMode=0, WFCondition=condition,
                 WFInput={"Type": "Variable", "Variable": attachment(ref)}, **comparison)
        yield lambda: self.add("conditional", GroupingIdentifier=gid, WFControlFlowMode=1)
        self.add("conditional", GroupingIdentifier=gid, WFControlFlowMode=2)

    @contextmanager
    def repeat(self, count):
        gid = self.uid("repeat")
        self.add("repeat.count", GroupingIdentifier=gid, WFControlFlowMode=0, WFRepeatCount=count)
        yield
        self.add("repeat.count", GroupingIdentifier=gid, WFControlFlowMode=2)

    @contextmanager
    def menu(self, prompt, items):
        """Choose from Menu. Yields case(title), to be called before each item's actions."""
        gid = self.uid("menu")
        self.add("choosefrommenu", GroupingIdentifier=gid, WFControlFlowMode=0, WFMenuPrompt=prompt, WFMenuItems=items)
        yield lambda title: self.add("choosefrommenu", GroupingIdentifier=gid, WFControlFlowMode=1, WFMenuItemTitle=title)
        self.add("choosefrommenu", GroupingIdentifier=gid, WFControlFlowMode=2)


def compose(*parts):
    """Literal strings and variable/action references, in order, as one text token string."""
    template, refs = "", []
    for part in parts:
        if isinstance(part, str):
            template += part.replace("￼", "")
        else:
            template += "￼"
            refs.append(part)
    return text(template, *refs)


REVISION = "r7.6"


def sequence(revision):
    """r7.4 → 704, r8 → 800 (major × 100 + minor). Newer and older are told apart by this number
    alone, so it only ever goes up; the minor part stays below 100 to keep it that way."""
    parts = re.fullmatch(r"r([1-9][0-9]*)(?:\.([0-9]{1,2}))?", revision)
    if not parts:
        raise ValueError(f"{revision!r} is not a revision like r7.4 or r8")
    return int(parts[1]) * 100 + int(parts[2] or 0)


# Between the Chinese and the English of one sentence where both are held in one text (see `pick`).
BOTH = "\u241f"


def build(origin=PRODUCTION, variant="release", revision=REVISION, pinned=None, banner_title=None):
    """`pinned` ("zh" or "en"): TEST ONLY. The build does not ask the phone for its language and
    takes this one. Such a build is never signed and never leaves this Mac; `check` refuses it
    unless told (c7449069713). `banner_title`: TEST ONLY, another title for the banner than
    BANNER_TITLE, for a picture of how iPhone draws it; `check` refuses it unless told."""
    debug = variant == "debug"
    name = DEBUG_NAME if debug else RELEASE_NAME
    # Percent-encoded once; the Web page only runs back names on its own allowlist.
    name_q = quote(name, safe="")
    b = Shortcut(f"{revision}-{variant}")
    base = origin
    # The Web approval page runs the shortcut back with this text.
    resume = rf"\Akeepessence-approve:({CODE})\z"
    # Our own approval page. The sign-in page before it and the page of a code that has run out
    # stand at the same address (web src/App.tsx shows them in its place).
    own_page = rf"(?i)\A\s*{re.escape(base)}/approve(?:[?#/]\S*)?\s*\z"
    # Core signs the upload address from the origin it was asked on; anything else is not ours.
    upload_url = rf"\A{re.escape(base)}/[^\s\"\\]+\z"
    max_link = WEB_LINK.replace(r"\A", r"\A(?=[\s\S]{1,2000}\z)", 1)

    # ------------------------------------------------------------------ small tools
    def open_file(file_name):
        """A file of ours, or nothing when it is not there (first run); the run goes on."""
        return b.add("documentpicker.open", "File", WFFile=LOCAL_FILES, WFGetFilePath=file_name,
                     WFShowFilePicker=False, WFFileErrorIfNotFound=False)

    def load(label, into=None):
        """A text file of ours as a variable: its text, or — when it is not there. `into` names
        the variable where the usual one must not be used (see held_queue)."""
        file = open_file(f"{FOLDER}/{label}.txt")
        held = into or f"file:{label}"
        b.assign(held, "—")
        with b.when(file):
            b.assign(held, text("￼", file))
        return variable(held)

    def persist(file_name, value):
        """One text file, written through this shortcut's own entrance (see ENTRANCE). Gives what
        the run that saved it answered: RECEIPT when the file is written."""
        def part(given):
            """A name or a text: words, a text with variables in it, or something an action gave."""
            return b.val(given) if isinstance(given, str) or "WFSerializationType" in given else given
        order = b.add("urlencode", "URL Encoded Text", WFInput=compose(variable("写钥"), "\n", part(file_name), "\n", part(value)), WFEncodeMode="Encode")
        ran = b.add("runworkflow", "Shortcut Result", WFWorkflow={"isSelf": True, "workflowIdentifier": SELF, "workflowName": name},
                    WFWorkflowName=name, WFInput=attachment(b.val(text("keepessence-write:￼", order))))
        return b.val(text("￼", ran))

    def written(receipt):
        """Use as `with b.when(written(receipt), 101):` for the branch where the file is not written."""
        return b.match(receipt, rf"\A{RECEIPT}\z")

    def request(url, method="GET", headers=None, body=None, file=None):
        params = {"WFURL": url, "WFHTTPMethod": method}
        if headers:
            params.update(WFHTTPHeaders=field(headers), ShowHeaders=True, Advanced=True)
        if body is not None:
            params.update(WFHTTPBodyType="JSON", WFJSONValues=field(body), Advanced=True)
        if file is not None:
            params.update(WFHTTPBodyType="File", WFRequestVariable=attachment(file), Advanced=True)
        return b.add("downloadurl", "Contents of URL", **params)

    def stage(*parts):
        """显示每一步 only: one more line of what this run did. Never a URL, a picture, the
        clipboard, a code, a credential or a request body; only fixed words and codes."""
        if debug:
            b.assign("过程", compose(variable("过程"), "\n", *parts))

    def source(code):
        """Where this save comes from: the code goes into its record, the words are shown."""
        b.assign("来源", SOURCES[code])
        b.assign("来源码", code)

    def record(code):
        """last.txt: what the last run was, readable after the fact. Codes and fixed words only;
        the one place outside the editor that names the revision."""
        persist("last.txt", compose(f"KE3L\n指令：{name} {revision}\n时间：", variable("时间"), "\n入口：", variable("入口"),
                                    "\n来源：", variable("来源"), "\n预设：", variable("预设显示"), "\n种类：",
                                    variable("种类"), "\n语言探针：", variable("探针"), "\n结果：", code))

    def box(body):
        """A box with one button (iPhone's own 「好」), nothing in the title. Always the last thing
        a run does about what it says: everything is written before."""
        b.add("alert", WFAlertActionTitle="", WFAlertActionMessage=body, WFAlertActionCancelButtonShown=False)

    def speaks(kind):
        """THE one place that decides how a kind of sentence reaches the person (SPEAK): in a box,
        or not in words of its own (the run's banner stands for it, or nothing does)."""
        return SPEAK[kind] == "box"

    def words(key, **fill):
        """A sentence of SAY in the phone's language, with what varies in it put in (a text, or a
        reference to one). Put in as it is: an address may hold $ or \\."""
        out = pick(*SAY[key])
        for name, value in fill.items():
            if "{" + name + "}" in SAY[key][0] + SAY[key][1]:
                out = b.swap(out, "{" + name + "}", value if isinstance(value, str) else text("￼", value))
        return out

    def own(state, why):
        """What became of what this run was handed: THE one judgement the box at the end of a run
        is built from (c7438051033). `state`: saved, kept or over; it stays none when the run was
        handed nothing new (the one the approval page starts). The first judgement stands. With
        it goes its sentence (本句), picked here; for a kept record also the form that stands
        before words about earlier records (留句)."""
        with b.when(variable("本态"), 4, "none"):
            b.assign("本态", state)
            b.assign("本因", why)
            if state == "over" and speaks("over"):
                b.set("本句", words(OVER[why]))
            if state == "kept" and speaks("kept"):
                b.set("本句", words(f"kept_alone_{why}"))
                b.set("留句", words(f"kept_this_{why}"))

    def one_or_more(into, tally, one, many, **fill):
        """`into` := the sentence for exactly one, or the one with the number in it: never one
        sentence filled with every number (c7436740756). A tally is 0 and one x for each."""
        with b.when(variable(tally), 4, "0x") as several:
            b.set(into, words(one, **fill))
            several()
            b.set(into, words(many, **fill))

    def count_of(tally):
        """How many a tally (0, and one x for each) stands for, in the digits 0–9: looked up in a
        list, so that no number is ever written the way the system's language writes numbers."""
        return b.replace(b.val(COUNTS), compose(r"\A[\s\S]*;", tally, r"=([0-9]+);[\s\S]*\z"), "$1")

    def in_digits(*tallies):
        """数<name> := how many, for each tally named."""
        for name in tallies:
            b.set("数" + name, count_of(variable(name)))

    def shown_date(stamp):
        """显日 := the day of a record as a sentence writes it, 12月5日 or December 5 by the
        language the sentence is in (never by the phone's region, c7447155134); empty when the
        record carries no date."""
        b.assign("显日", "")
        with b.when(b.match(stamp, rf"\A{DAY}T")):
            month = b.replace(stamp, r"\A[0-9]{4}-([0-9]{2})-[0-9]{2}[\s\S]*\z", "$1")
            day = b.replace(stamp, r"\A[0-9]{4}-[0-9]{2}-0?([0-9]{1,2})T[\s\S]*\z", "$1")
            with b.when(variable("语"), 4, "zh") as english:
                b.set("显日", b.val(text("￼月￼日", b.replace(month, r"\A0", ""), day)))
                english()
                name = b.replace(b.val(MONTHS), compose(r"\A[\s\S]*?", month, r"([A-Za-z]+)[\s\S]*\z"), "$1")
                b.set("显日", b.val(text("￼ ￼", name, day)))

    def shown_address(address):
        """显址 := an address as a box shows it; the record keeps the address itself. Chinese as
        Chinese (what cannot be decoded comes back as it was: iOS 26.0 simulator), no https://,
        http:// or www. in front, at most 100 characters with … at the cut, never cut inside
        one %XX. Never empty: with nothing decoded it is the address as it is."""
        decoded = b.val(text("￼", b.add("urlencode", "URL Encoded Text", WFInput=text("￼", address), WFEncodeMode="Decode")))
        b.set("显址", address)
        with b.when(b.match(decoded, r"\S")):
            b.set("显址", b.replace(decoded, r"\s+", " "))
        short = b.replace(variable("显址"), r"(?i)\A(?:https?://)?(?:www\.)?", "")
        cut = b.replace(short, r"\A([\s\S]{100})[\s\S]+\z", "$1…")
        b.set("显址", b.replace(cut, r"%[0-9A-Fa-f]?…\z", "…"))

    def made_up(into, form, got, left, total):
        """`into` := the sentence about earlier records that went in, in the family of the moment
        (族: a 「之前替你留着的」, b 「上次还在试的」): all of them when none is left (补全 = 1),
        else part of them. `got`, `left`, `total`: the tallies of those that went in, those still
        there, and both. A, part: the first number is the total, the second those that went in
        (c7437272760); B, part: those that went in, then those still there."""
        keys = MADE_UP[form]
        with b.when(variable(left), 4, "0") as part:
            b.assign("补全", "1")
            # (Where this run's own record went in and nothing else is to be said, the banner
            # stands for "all of them went in": the sentence is not made.)
            if speaks("made_up_all") or form in ("after_kept", "over_tail"):
                for family in "ab":
                    with b.when(variable("族"), 4, family):
                        one_or_more(into, got, *keys[family, "all"], N=variable("数" + got))
            part()
            b.assign("补全", "0")
            with b.when(variable("族"), 4, "a"):
                one_or_more(into, got, *keys["a", "part"], N=variable("数" + total), M=variable("数" + got))
            with b.when(variable("族"), 4, "b"):
                for got_one in (True, False):
                    for left_one in (True, False):
                        with b.when(variable(got), 4 if got_one else 5, "0x"):
                            with b.when(variable(left), 4 if left_one else 5, "0x"):
                                b.set(into, words(keys["b", "part"][got_one, left_one], N=variable("数" + got), M=variable("数" + left)))

    def still_trying(into, form):
        """`into` := 「还有…在接着试」 for the earlier records still there: tail (a box's last
        paragraph, without the promise), full (with it), lead (after 「这次的已经存好了。」)."""
        one, many = {"tail": ("c_tail_one", "c_tail_many"), "full": ("c_one", "c_many"), "lead": ("c_lead_one", "c_lead_many")}[form]
        one_or_more(into, "旧留", one, many, N=variable("数旧留"), K=variable("数旧留"))

    def family():
        """族 and 记号: which words speak of earlier records, by whether 「还在接着试」 (or a
        sentence that counts as it) was on the screen before and has not been cleared since
        (c7437201221). The mark is a file of its own, read only in a run that has something to
        say about earlier records (c7446546656); a file that holds nothing but — is no mark."""
        mark = load(MARK_WAITING)
        b.assign("记号", "1")
        with b.when(b.match(mark, r"\A\s*—?\s*\z")):
            b.assign("记号", "0")
        b.assign("族", "a")
        with b.when(variable("记号"), 4, "1"):
            b.assign("族", "b")

    def rows():
        """行: one row for each record that is over today (到头定), in the order the queue held
        them; 有链 / 有图: whether a link, a picture is among them; 显址 / 显日: of the last one,
        which is the only one when there is one."""
        b.assign("行", "")
        b.assign("有链", "0")
        b.assign("有图", "0")
        b.assign("筛", text("￼", variable("到头定")))
        with b.repeat(QUEUE_RECORDS + 1):
            line = pop("筛")
            with b.when(b.match(line, RECORD)):
                body = b.replace(line, RECORD, "$8")
                with b.when(b.match(body, rf"\A{PICTURE}\z")) as a_link:
                    b.assign("有图", "1")
                    shown_date(b.replace(line, RECORD, "$5"))
                    with b.when(b.match(variable("显日"), r"\S")) as no_date:
                        b.set("一行", words("end_row_screen_dated", date=variable("显日")))
                        no_date()
                        b.set("一行", words("end_row_screen_undated"))
                    a_link()
                    b.assign("有链", "1")
                    shown_address(body)
                    b.set("一行", words("end_row_link", address=variable("显址")))
                b.assign("行", compose(variable("行"), variable("一行"), "\n"))

    def end_part(into, kind):
        """`into` := what is said of the records that are over today. One: a whole sentence. More:
        the opening, a row for each, and ONE of three whole endings chosen by the rows: all links,
        all pictures, both (c7437289220). `kind`: end (nothing went in), rest (some went in and
        nothing is left), another (some went in and something is left)."""
        link, dated, undated, opening = END_PART[kind]
        with b.when(variable("到头数"), 4, "0x") as several:
            with b.when(variable("有链"), 4, "1") as a_picture:
                b.set(into, words(link, address=variable("显址")))
                a_picture()
                with b.when(b.match(variable("显日"), r"\S")) as no_date:
                    b.set(into, words(dated, date=variable("显日")))
                    no_date()
                    b.set(into, words(undated))
            several()
            b.set("收", words("end_multi_close_both"))
            with b.when(variable("有图"), 4, "0"):
                b.set("收", words("end_multi_close_links"))
            with b.when(variable("有链"), 4, "0"):
                b.set("收", words("end_multi_close_screens"))
            b.set(into, b.val(compose(words(opening, N=variable("数到头数"), M=variable("数到头数")), "\n", variable("行"), variable("收"))))

    def tail_if_due(form="tail"):
        """A box the run shows anyway takes 「还有…在接着试。」 as its last paragraph, on its own
        after an empty line, when it has not been said yet and an earlier record still there has
        seen three days of use (c7436005350, c7446131349). Then it counts as said."""
        if not speaks("still_trying"):
            return
        with b.when(variable("够日"), 4, "1"):
            with b.when(variable("记号"), 4, "0"):
                still_trying("尾", form)
                b.assign("框", compose(variable("框"), "\n\n", variable("尾")))
                b.assign("写记号", "1")

    def speak_of_the_pass():
        """After a pass over the queue that the server did not stop: 框, the one box of this run
        (empty: none), built in this one place from what became of this run's own record (本态)
        and of the earlier ones. Also: 旧已说 (what went in earlier has now been told: the count
        of the untold goes to 0 in the write that follows), 写记号 / 写D (after 「好」: the mark that
        a thing said once was said), 清记号 (nothing of earlier is left: the mark is emptied).
        Nothing is written here."""
        for name, value in (("框", ""), ("旧已说", "0"), ("写记号", "0"), ("写D", "0"), ("清记号", "0"), ("记号", "0"), ("族", "a")):
            b.assign(name, value)
        earlier = b.replace(b.val(compose(variable("U"), variable("旧留"), variable("到头数"), variable("旧拒类"))), "0", "")
        with b.when(b.match(earlier, r"\S")):
            family()
            in_digits("U", "旧留", "旧成", "未报", "总U", "总成", "到头数")
            with b.when(variable("到头数"), 5, "0"):
                rows()
        # ---- this run's own record is over: its sentence first, untouched (c7438138568)
        with b.when(variable("本态"), 4, "over"):
            b.set("框", variable("本句"))
            if speaks("made_up"):
                with b.when(variable("未报"), 5, "0") as nothing_untold:
                    # What went in earlier and was never told: a first line, the very first
                    # sentence of the box, and no 「另外，…」 row (c7440323057, c7440510711).
                    with b.when(variable("旧成"), 5, "0") as none_now:
                        b.set("首", words("first_line_together", N=variable("数U")))
                        none_now()
                        one_or_more("首", "未报", "first_line_late_one", "first_line_late_many", N=variable("数未报"))
                    b.assign("框", compose(variable("首"), "\n", variable("框")))
                    b.assign("旧已说", "1")
                    with b.when(variable("旧留"), 5, "0"):
                        with b.when(variable("族"), 4, "b") as family_a:
                            still_trying("尾", "tail")
                            family_a()
                            one_or_more("尾", "旧留", "left_a_one", "left_a_many", M=variable("数旧留"))
                        b.assign("框", compose(variable("框"), "\n\n", variable("尾")))
                        b.assign("写记号", "1")
                    nothing_untold()
                    with b.when(variable("旧成"), 5, "0") as nothing_went_in:
                        made_up("补", "over_tail", "旧成", "旧留", "总成")
                        b.assign("框", compose(variable("框"), "\n", variable("补")))
                        b.assign("旧已说", "1")
                        with b.when(variable("补全"), 4, "0"):
                            b.assign("写记号", "1")
                        nothing_went_in()
                        tail_if_due()
        # ---- this run's own record is kept: its sentence, what went in, the tail (c7438234024)
        with b.when(variable("本态"), 4, "kept"):
            b.set("框", variable("本句"))
            if speaks("made_up"):
                with b.when(variable("U"), 5, "0") as nothing_went_in:
                    made_up("补", "after_kept", "U", "旧留", "总U")
                    b.assign("框", compose(variable("留句"), variable("接"), variable("补")))
                    b.assign("旧已说", "1")
                    with b.when(variable("补全"), 4, "0"):
                        b.assign("写记号", "1")
                    nothing_went_in()
                    if speaks("still_trying"):
                        with b.when(variable("够日"), 4, "1"):
                            with b.when(variable("记号"), 4, "0"):
                                still_trying("尾", "tail")
                                b.assign("框", compose(variable("留句"), "\n\n", variable("尾")))
                                b.assign("写记号", "1")
        # ---- this run's own record went in
        with b.when(variable("本态"), 4, "saved"):
            def plain():
                """This run's own record went in and there is no D or F to say first."""
                with b.when(variable("到头数"), 5, "0") as none_over:
                    with b.when(variable("U"), 5, "0") as nothing_went_in:
                        # Some went in and some are over: the merged box (c7437128990, c7437307079).
                        for family_name in "ab":
                            with b.when(variable("族"), 4, family_name):
                                one_or_more("首", "U", f"merged_lead_{family_name}_one", f"merged_lead_{family_name}_many", N=variable("数U"))
                        b.assign("旧已说", "1")
                        with b.when(variable("旧留"), 4, "0") as something_left:
                            end_part("末", "rest")
                            b.assign("框", compose(variable("首"), "\n", variable("末")))
                            something_left()
                            end_part("末", "another")
                            still_trying("尾", "tail")
                            b.assign("框", compose(variable("首"), "\n", variable("末"), "\n\n", variable("尾")))
                            b.assign("写记号", "1")
                        nothing_went_in()
                        end_part("框", "end")
                        tail_if_due()
                    none_over()
                    with b.when(variable("旧拒类"), 5, "0") as none_refused:
                        # An earlier record the server refuses for good (c7434585888, c7437968689).
                        with b.when(variable("U"), 5, "0") as nothing_went_in:
                            for family_name in "ab":
                                for kind in ("link", "screen"):
                                    with b.when(variable("族"), 4, family_name):
                                        with b.when(variable("旧拒类"), 4, kind):
                                            one_or_more("框", "U", f"over_newcell_{family_name}_{kind}_one", f"over_newcell_{family_name}_{kind}_many", N=variable("数U"))
                            b.assign("旧已说", "1")
                            nothing_went_in()
                            for kind in ("link", "screen"):
                                with b.when(variable("旧拒类"), 4, kind):
                                    b.set("框", words(f"over_earlier_{kind}_lead"))
                        tail_if_due()
                        none_refused()
                        if speaks("made_up"):
                            with b.when(variable("U"), 5, "0") as nothing_went_in:
                                made_up("框", "lead", "U", "旧留", "总U")
                                b.assign("旧已说", "1")
                                with b.when(variable("补全"), 4, "0"):
                                    b.assign("写记号", "1")
                                if not speaks("made_up_all"):
                                    # All of them went in and none is left: the banner of this
                                    # run stands for it, and it counts as told (#152 c7450385763).
                                    with b.when(variable("补全"), 4, "1"):
                                        b.assign("框", "")
                                nothing_went_in()
                                if speaks("still_trying"):
                                    with b.when(variable("够日"), 4, "1"):
                                        with b.when(variable("记号"), 4, "0"):
                                            still_trying("框", "lead")
                                            b.assign("写记号", "1")
            if speaks("first_no_link") or speaks("clipboard_duplicate"):
                with b.when(variable("先说"), 5, "none") as no_first:
                    # D or F stands where 「这次的已经存好了。」 would; then A or B without it; then C
                    # (cto's default, c7445684529).
                    for key in ("d_screen", "d_clipboard", "f_clipboard_duplicate"):
                        with b.when(variable("先说"), 4, key):
                            b.set("框", words(key))
                    with b.when(variable("先说"), 5, "f_clipboard_duplicate"):
                        b.assign("写D", "1")
                    if speaks("made_up"):
                        with b.when(variable("U"), 5, "0") as nothing_went_in:
                            made_up("补", "plain", "U", "旧留", "总U")
                            b.assign("框", compose(variable("框"), variable("接"), variable("补")))
                            b.assign("旧已说", "1")
                            with b.when(variable("补全"), 4, "0"):
                                b.assign("写记号", "1")
                            nothing_went_in()
                            if speaks("still_trying"):
                                with b.when(variable("够日"), 4, "1"):
                                    with b.when(variable("记号"), 4, "0"):
                                        still_trying("尾", "full")
                                        b.assign("框", compose(variable("框"), variable("接"), variable("尾")))
                                        b.assign("写记号", "1")
                    no_first()
                    plain()
            else:
                plain()
        # ---- nothing new was handed over: the run the approval page starts (c7446131349)
        if speaks("after_allow"):
            with b.when(variable("本态"), 4, "none"):
                with b.when(variable("授权回跳"), 4, "1"):
                    with b.when(variable("存成过"), 4, "1"):
                        b.set("框", words("e_saved"))
        # Nothing of earlier is left: the mark is emptied, whatever was said (c7437201221).
        with b.when(variable("记号"), 4, "1"):
            with b.when(variable("旧留"), 4, "0"):
                b.assign("清记号", "1")
                b.assign("写记号", "0")

    def finish(code, marks=True, banner=False):
        """The end of a run: the record of it, then at most one box, then (only after a box that
        held one of the things said once) the file that says it was said. The file's words are
        picked before the box; after 「好」 there is the write and nothing else (c7446546656).
        `marks`: whether this end can have such a box at all. `banner`: the end of a pass over the
        queue, the one place where a run that saved and has no box shows its banner."""
        record(code)
        if marks:
            with b.when(b.match(b.val(compose(variable("写记号"), variable("写D"))), "1")):
                b.set("记号文", b.val(compose(words("told_once_line1"), "\n", words("told_once_line2"))))
        if debug:
            b.add("alert", WFAlertActionTitle=DEBUG_NAME, WFAlertActionCancelButtonShown=False,
                  WFAlertActionMessage=compose(variable("过程"), "\n结果：", code, "\n要说的：", variable("框"),
                                               "\n\n本次之前的上次结果\n", variable("上次")))
        with b.when(b.match(variable("框"), r"\S")):
            if not debug:
                box(text("￼", variable("框")))
            if marks:
                for flag, name in (("写记号", MARK_WAITING), ("写D", MARK_DEFAULT)):
                    if name == MARK_DEFAULT and not speaks("first_no_link"):
                        continue
                    with b.when(variable(flag), 4, "1"):
                        persist(f"{name}.txt", text("￼", variable("记号文")))
            if banner and BANNER:
                # A run with a box shows no banner (c7450091911): it ends here.
                b.add("exit")
        if banner and BANNER:
            with b.when(b.match(variable("横幅"), r"\S")):
                show_banner()
        b.add("exit")

    def show_banner():
        """THE one notification of the shortcut: after everything is written, the last thing a run
        does. Its words are one of the four fixed sentences, its title a fixed text; nothing the
        run was handed is in it. iPhone asks once whether this shortcut may show notifications,
        and stops the run at this action when the answer is no. So: "tried" is written before the
        first one is sent and "through" after it; a run that finds "tried" alone sends nothing,
        and so does one that could not write "tried" (c7450091911 硬线 2, c7450259421 第 3 行).
        After the notification there is that one write and nothing else."""
        seq = sequence(revision)
        held = load(BANNER_FILE)
        b.assign("横幅态", "tried")
        with b.when(b.match(held, rf"\A{BANNER_MARK} {seq} through\s*\z")):
            b.assign("横幅态", "through")
        with b.when(b.match(held, rf"\A{BANNER_MARK} {seq} "), 101):
            with b.when(written(persist(f"{BANNER_FILE}.txt", f"{BANNER_MARK} {seq} tried"))):
                b.assign("横幅态", "first")
        b.assign("横幅句", "")
        with b.when(variable("横幅态"), 5, "tried"):
            for kind in BANNER_KINDS:
                with b.when(variable("横幅"), 4, kind):
                    b.set("横幅句", words(f"banner_{kind}"))
        with b.when(b.match(variable("横幅句"), r"\S")):
            stage("横幅：", variable("横幅"))
            b.add("notification", WFNotificationActionTitle=BANNER_TITLE if banner_title is None else banner_title,
                  WFNotificationActionBody=text("￼", variable("横幅句")), WFNotificationActionSound=False)
            with b.when(variable("横幅态"), 4, "first"):
                persist(f"{BANNER_FILE}.txt", f"{BANNER_MARK} {seq} through")

    def end(code):
        """The end of a run that made no pass over the queue, or whose pass the server stopped
        (no permission on this phone): the box speaks of what this run was handed and of nothing
        else; "part of the earlier ones went in" and 「还在接着试」 are not said and no mark is
        touched (c7438167223)."""
        b.assign("框", "")
        with b.when(b.match(variable("本态"), r"\A(?:over|kept)\z")):
            b.set("框", variable("本句"))
        finish(code, marks=False)

    def stop_unwritten(code):
        """A file this run depends on was not written: stop here, visibly, before anything is sent."""
        stage("没写上：", code)
        if debug:
            b.add("alert", WFAlertActionTitle=DEBUG_NAME, WFAlertActionCancelButtonShown=False,
                  WFAlertActionMessage=compose(variable("过程"), "\n结果：", code))
        elif speaks("over"):
            box(text("￼", words("over_fallback")))
        b.add("exit")

    def pop(name):
        """The first line of the text in a variable; the variable keeps the rest."""
        line = b.replace(variable(name), r"\A([^\n]*)[\s\S]*\z", "$1")
        b.set(name, b.replace(variable(name), r"\A[^\n]*\n?", ""))
        return line

    def new_day(head, records):
        """The first dealing with the queue on a day that is not the day of the last one: every
        record the queue holds has been there one more day of use, and the queue's line takes
        today. Changes the two variables; the write that follows puts them on the phone."""
        with b.when(variable("今天"), 5, "-"):
            with b.when(b.replace(variable(head), r"\A(\S+)[\s\S]*\z", "$1"), 5, text("￼", variable("今天"))):
                b.set(records, b.replace(variable(records), rf"(?m)^({OPERATION} \S+ \S+ [01] \S+ )({'|'.join(USED[:-1])})( )", "$1$21$3"))
                b.set(head, b.replace(variable(head), r"\A\S+", text("￼", variable("今天"))))

    def write_queue(body_ref, code, head="队头"):
        """queue.txt as it is to be from now on. Not written (the receipt did not come, or the
        text is longer than one order carries): the run stops before anything is sent."""
        whole = b.val(compose("KE6Q\n", variable(head), "\n", body_ref))
        with b.when(b.match(whole, rf"\A[\s\S]{{1,{QUEUE_TEXT}}}\z"), 101):
            stop_unwritten(code)
        # Once more when no receipt came: the first save of all can end without a file when the
        # person takes long over iPhone's question about it (see RECEIPT); the second one is not
        # asked about any more.
        b.set("回执", persist("queue.txt", whole))
        with b.when(written(variable("回执")), 101):
            b.set("回执", persist("queue.txt", whole))
        with b.when(written(variable("回执")), 101):
            stop_unwritten(code)
        # Read back, and go on from what the phone holds: only a queue that reads as it was written
        # counts (the last line break aside), and what is sent later comes from the file, not from
        # what was handed over in this run.
        back = b.replace(b.val(text("￼", open_file(f"{FOLDER}/queue.txt"))), r"\s+\z", "")
        with b.when(back, 5, text("￼", b.replace(whole, r"\s+\z", ""))):
            stop_unwritten(code)
        b.assign("队", "")
        records = b.replace(back, QUEUE, "$2")
        with b.when(b.match(records, OPERATION)):
            b.assign("队", compose(records, "\n"))

    # ------------------------------------------------------------------ the top of the editor
    b.add("comment", WFCommentActionText=f"{HOW_TO_CHANGE}\n{HOW_TO_CHANGE_EN}")
    setting = b.val(NO_URL_DEFAULT)
    b.add("comment", WFCommentActionText=ABOUT_DEBUG if debug else f"{ABOUT}\n{ABOUT_EN}")

    # ------------------------------------------------------------------ 1. the key, the entrance
    # The key of this phone, read first. iOS asks once whether the shortcut may use the folder.
    kept = b.val(text("￼", open_file(f"{FOLDER}/key.txt")))
    b.assign("写钥", "—")
    with b.when(b.match(kept, KEY)):
        b.extract("写钥", kept, KEY)
    # The entrance of the save sites. Anything that names it, in any letter case, anywhere, ends
    # here: an order that carries this phone's key is carried out by the one Save File action and
    # answered with the receipt; everything else is dropped. A run that gets here never makes a key.
    asked = b.val(text("￼", INPUT))
    with b.when(b.match(asked, ENTRANCE)):
        with b.when(variable("写钥"), 5, "—"):
            with b.when(b.match(asked, WRITE)):
                order = b.val(text("￼", b.add("urlencode", "URL Encoded Text", WFInput=text("￼", b.replace(asked, WRITE, "$1")),
                                              WFEncodeMode="Decode")))
                with b.when(b.match(order, ORDER)):
                    with b.when(b.replace(order, ORDER, "$1"), 4, text("￼", variable("写钥"))):
                        named = b.add("setitemname", "Renamed Item", WFInput=attachment(b.val(text("￼", b.replace(order, ORDER, "$3")))),
                                      WFName=text("￼", b.replace(order, ORDER, "$2")))
                        saved = b.add("documentpicker.save", "Saved File", WFInput=attachment(named), WFAskWhereToSave=False, WFFolder=LOCAL_FILES,
                                      WFFileDestinationPath=text(f"{FOLDER}/￼", b.replace(order, ORDER, "$2")), WFSaveFileOverwrite=True)
                        with b.when(saved):
                            b.add("output", WFOutput=text(RECEIPT), WFNoOutputSurfaceBehavior="Do Nothing")
        b.add("exit")

    # ------------------------------------------------------------------ 2. what this run is
    b.set("预设", b.replace(setting, r"\A\s+|\s+\z", ""))
    b.assign("无网址时", "画面")
    b.assign("预设有效", "0")
    for preset in PRESETS:
        with b.when(b.match(variable("预设"), rf"(?i)\A(?:{preset}|{PRESET_WORDS[preset]})\z")):
            b.assign("无网址时", preset)
            b.assign("预设有效", "1")
    now = b.add("date", "Date", WFDateActionMode="Current Date")
    # The moment, asked for in ISO 8601 (2026-12-06T13:03:29+11:00): a writing that is not meant to
    # follow the phone's calendar, digits or language, where a custom format does (c7448305089).
    # Measured on the iOS 26.0 simulator for the shape only; the check below is what is relied on.
    moment = b.add("format.date", "Formatted Date", WFDate=text("￼", now), WFDateFormatStyle="ISO 8601", WFISO8601IncludeTime=True)
    b.set("时间", b.replace(moment, r"\A(\S{10})T(\S{8})\S*\z", "$1 $2"))
    # The system language, asked once, here: the name of the weekday as this phone writes it
    # (「星期…」 on a Chinese system). Kept as it came, for last.txt and 显示每一步. Everything the
    # shortcut says is picked by it: Chinese on a Chinese system, English on every other.
    if pinned:
        b.assign("探针", {"zh": "星期日", "en": "Sunday"}[pinned])
    else:
        b.set("探针", b.add("format.date", "Formatted Date", WFDate=text("￼", now), WFDateFormatStyle="Custom", WFDateFormat="EEEE"))
    b.assign("语", "en")
    b.assign("取", rf"\A[\s\S]*?{BOTH}([\s\S]*)\z")
    b.assign("接", " ")
    with b.when(b.match(variable("探针"), "星期")):
        b.assign("语", "zh")
        b.assign("取", rf"\A([\s\S]*?){BOTH}[\s\S]*\z")
        b.assign("接", "")

    def pick(zh, en):
        """One sentence in the phone's language."""
        return b.replace(b.val(zh + BOTH + en), text("￼", variable("取")), "$1")

    # The device's name in the account's list follows the system language.
    b.set("设备名", pick(DEVICE_NAME["zh"], DEVICE_NAME["en"]))
    # Today, and when a record is first kept (to the minute, no blank in it): only when the
    # phone wrote the date in the digits 0–9 and a year 20xx. Otherwise both are "-".
    b.assign("记时", "-")
    b.assign("今天", "-")
    with b.when(b.match(variable("时间"), rf"\A{DAY} [0-9]{{2}}:[0-9]{{2}}:[0-9]{{2}}\z")):
        b.set("记时", b.replace(variable("时间"), r"\A(\S+) ([0-9]{2}:[0-9]{2}):[0-9]{2}\z", "$1T$2"))
        b.set("今天", b.replace(variable("时间"), r"\A(\S+) [\s\S]*\z", "$1"))
    b.assign("入口", "无网址")
    b.assign("来源", "—")
    b.assign("来源码", "—")
    b.assign("种类", "—")
    b.assign("过程", f"{name} {revision}")
    # What the box at the end is built from. 本态 / 本因: what became of what this run was handed
    # (see `own`). Tallies (0, and one x for each): 未报, earlier records that went in and were not
    # told yet; 旧成, those that went in in this run; 旧留, those still there.
    for each, value in (("本态", "none"), ("本因", "—"), ("本句", ""), ("留句", ""), ("未报", "0"), ("旧成", "0"), ("旧留", "0"),
                        ("框", ""), ("写记号", "0"), ("写D", "0"), ("存成过", "0"), ("横幅", ""), ("本类", ""), ("补类", "")):
        b.assign(each, value)
    # Shown and recorded as fixed words only, never the typed text itself.
    b.set("预设显示", variable("无网址时"))
    with b.when(variable("预设有效"), 4, "0"):
        b.assign("预设显示", "预设无效，按画面")
    b.assign("上次", "没有记录")
    b.assign("授权回跳", "0")
    with b.when(INPUT):
        b.assign("入口", "分享或屏幕内容")
        with b.when(b.match(asked, resume)):
            b.assign("授权回跳", "1")
            b.assign("入口", "授权回跳")
            b.extract("回跳短码", asked, resume)
    # What was handed over is the address of our own approval page (someone shares again while it
    # is open, or taps the back of the phone on it): no link to save. This run keeps no record of
    # its own and goes on with what waits in the queue: no permission, the approval page; a
    # permission, what waits is sent. With nothing waiting it ends here: nothing is written,
    # nothing is sent, nothing is said, also on a phone that never used the shortcut
    # (cto 15:40, web#154 c7451699810).
    b.assign("自页", "0")
    with b.when(INPUT):
        with b.when(b.match(asked, own_page)):
            b.assign("自页", "1")
            b.assign("入口", "交来的是批准页")
            b.assign("有等", "0")
            with b.when(b.match(load("queue", "file:queue:自页"), rf"(?m)^{OPERATION} ")):
                b.assign("有等", "1")
            left = load("pending", "file:pending:自页")
            for pattern in (PENDING_SOURCED, PENDING_IMAGE_SOURCED, PENDING, PENDING_IMAGE):
                with b.when(b.match(left, pattern)):
                    b.assign("有等", "1")
            with b.when(variable("有等"), 4, "0"):
                b.add("exit")
    # The screen, taken now: nothing was handed over and the first line is not 剪贴板. Only file
    # reads come before it, so nothing of ours (a menu, a box, the approval page) is on the
    # picture, whatever the queue holds. The run the approval page starts takes nothing new.
    with b.when(INPUT) as nothing_given:
        nothing_given()
        with b.when(variable("无网址时"), 5, "剪贴板"):
            b.set("画面", b.add("takescreenshot", "Screenshot"))

    # ------------------------------------------------------------------ 3. first use: the menu
    # Only when the key cannot be read. Nothing has been written so far and nothing is until
    # 「好，继续」: tapping 「这次先不存」, tapping outside the menu or swiping it away leaves the
    # phone as it was (no folder of ours), and nothing is said.
    with b.when(variable("写钥"), 4, "—"):
        with b.when(variable("授权回跳"), 4, "1"):
            b.add("exit")
        # A menu's title can follow the language; its items are written into the action, so there
        # is one menu for each language and the two do the same.
        with b.when(variable("语"), 4, "zh") as other_language:
            with b.menu(MENU_TITLE, [MENU_GO, MENU_SKIP]) as case:
                case(MENU_GO)
                case(MENU_SKIP)
                b.add("exit")
            other_language()
            with b.menu(MENU_TITLE_EN, [MENU_GO_EN, MENU_SKIP_EN]) as case:
                case(MENU_GO_EN)
                case(MENU_SKIP_EN)
                b.add("exit")
        digits = [b.add("number.random", "Random Number", WFRandomNumberMinimum=100000000, WFRandomNumberMaximum=999999999)
                  for _ in range(3)]
        made = b.replace(b.val(text("￼￼￼", *digits)), r"[^0-9]", "")
        # Checked the way the operation key is: anything but 27 digits and nothing goes on.
        with b.when(b.match(made, rf"\A{OPERATION}\z"), 101):
            if speaks("over"):
                box(text("￼", words("over_fallback")))
            b.add("exit")
        b.set("写钥", made)
        # iOS asks once about this save and shows the text; with "Always Allow" there, the
        # saves through the entrance are not asked about.
        named = b.add("setitemname", "Renamed Item", WFInput=attachment(b.val(compose(pick(KEY_NOTE, KEY_NOTE_EN), "\nKE5K\n", made))), WFName="key.txt")
        saved = b.add("documentpicker.save", "Saved File", WFInput=attachment(named), WFAskWhereToSave=False, WFFolder=LOCAL_FILES,
                      WFFileDestinationPath=f"{FOLDER}/key.txt", WFSaveFileOverwrite=True)
        # No key on the phone, no way to write anything else: the run ends here, said.
        with b.when(saved, 101):
            if speaks("over"):
                box(text("￼", words("over_fallback")))
            b.add("exit")
    if debug:
        last = load("last")
        with b.when(b.match(last, r"\AKE3L\n")):
            b.set("上次", b.replace(last, r"\AKE3L\n", ""))
    stage("预设：", variable("预设显示"))
    stage("语言探针：", variable("探针"))
    stage("入口：", variable("入口"))

    # ------------------------------------------------------------------ 4. this run's content
    def clipboard_link():
        """Preset 剪贴板 only. No link: nothing of this run's goes into the queue, and not the screen instead."""
        source("clipboard")
        clip = b.replace(b.add("getclipboard", "Clipboard"), r"\A\s+|\s+\z", "")
        with b.when(b.match(clip, max_link), 101) as has_link:
            own("over", "no_clipboard_link")
            b.assign("本次结果", "no_clipboard_link")
            has_link()
            b.set("网页链接", clip)
            b.assign("种类", "link")
            stage("剪贴板：有网页链接")

    def ask():
        """Preset 询问 only: the choice of r6.2, word for word. 取消 ends the run, queue untouched."""
        b.assign("来源", "询问")
        clip = b.replace(b.add("getclipboard", "Clipboard"), r"\A\s+|\s+\z", "")
        b.assign("剪贴板链接", "—")
        with b.when(b.match(clip, max_link)):
            b.set("剪贴板链接", clip)
        # One menu for each language and for each of the two cases; all four set 询 and nothing else.
        b.assign("询", "screen")
        for chinese in (True, False):
            title, clip = (ASK_TITLE, ASK_CLIP) if chinese else (ASK_TITLE_EN, ASK_CLIP_EN)
            link, screen, cancel = (MENU_LINK, MENU_SCREEN, MENU_CANCEL) if chinese else (MENU_LINK_EN, MENU_SCREEN_EN, MENU_CANCEL_EN)
            with b.when(variable("语"), 4 if chinese else 5, "zh"):
                with b.when(variable("剪贴板链接"), 4, "—") as has_link:
                    with b.menu(title, [screen, cancel]) as case:
                        case(screen)
                        case(cancel)
                        b.add("exit")
                    has_link()
                    with b.menu(text(f"{title}\n{clip}\ufffc", variable("剪贴板链接")), [link, screen, cancel]) as case:
                        case(link)
                        b.assign("询", "link")
                        case(screen)
                        case(cancel)
                        b.add("exit")
        with b.when(variable("询"), 4, "link") as a_screen:
            b.assign("网页链接", text("\ufffc", variable("剪贴板链接")))
            b.assign("种类", "link")
            source("ask_link")
            a_screen()
            b.assign("种类", "image")
            source("ask_screen")

    b.assign("网页链接", "—")
    b.assign("本次结果", "nothing")
    # 取新: this run takes something new. Not the run the approval page starts, and not a run that
    # was handed our own approval page.
    b.assign("取新", "1")
    with b.when(variable("授权回跳"), 4, "1"):
        b.assign("取新", "0")
    with b.when(variable("自页"), 4, "1"):
        b.assign("取新", "0")
    with b.when(variable("取新"), 4, "1"):
        with b.when(INPUT) as nothing_shared:
            # iOS handed over a URL or Safari's page: saved as a link, without asking.
            link = b.replace(INPUT, r"\A\s+|\s+\z", "")
            with b.when(b.match(link, max_link), 101) as a_link:
                own("over", "not_a_web_link")
                b.assign("本次结果", "not_a_web_link")
                a_link()
                b.set("网页链接", link)
                b.assign("种类", "link")
                # Shortcuts cannot tell the share sheet from on-screen content: both are this input.
                source("share")
            nothing_shared()
            # No URL from iOS: the preset decides. Only 剪贴板 and 询问 read the clipboard; only
            # 询问 shows a menu.
            with b.when(variable("无网址时"), 4, "剪贴板") as not_clipboard:
                clipboard_link()
                not_clipboard()
                with b.when(variable("无网址时"), 4, "询问") as screen:
                    ask()
                    screen()
                    b.assign("种类", "image")
                    source("screen")
        with b.when(variable("种类"), 4, "image"):
            # A JPEG keeps a full-screen capture well under Core's 3 MB limit.
            # 有图 says whether there is one. The picture itself is never compared with a text: an If
            # that asks whether a picture "is" some words stops the run on the phone with "Please
            # choose a value for each parameter in this action." (iOS 27.0 simulator, 2026-12-06;
            # the first candidate of r7.6 did that, so no run of it could save the screen).
            b.assign("有图", "0")
            with b.when(variable("画面")):
                jpeg = b.add("image.convert", "Converted Image", WFInput=attachment(variable("画面")),
                             WFImageFormat="JPEG", WFImageCompressionQuality=0.7, WFImagePreserveMetadata=False)
                with b.when(jpeg):
                    b.set("图", jpeg)
                    b.assign("有图", "1")
            with b.when(variable("有图"), 4, "0"):
                own("over", "no_screen")
                b.assign("本次结果", "no_screen")
                b.assign("种类", "—")
    stage("来源：", variable("来源"), "；本次种类：", variable("种类"))

    # ------------------------------------------------------------------ 5. the queue
    queue = load("queue")
    b.assign("队头", QUEUE_HEAD)
    b.assign("队", "")
    b.assign("待迁", "0")
    with b.when(b.match(queue, QUEUE)) as no_queue:
        b.extract("队头", queue, QUEUE)
        # Every record ends with a line break, however the file came back.
        records = b.replace(b.replace(queue, QUEUE, "$2"), r"\s+\z", "")
        with b.when(b.match(records, OPERATION)):
            b.assign("队", compose(records, "\n"))
        no_queue()
        # No queue yet: what r7.5 left (one pending save at most) becomes its first record. It
        # carries no mark and no day; its picture stays in r7.5's file.
        pending = load("pending")
        for pattern, line in (
                (PENDING_SOURCED, ("$1 $2 - 0 - 0 - $3\n",)),
                (PENDING_IMAGE_SOURCED, ("$1 $2 - 0 - 0 - screen.jpg\n",)),
                (PENDING, ("$1 legacy - 0 - 0 - $2\n",)),
                (PENDING_IMAGE, ("$1 legacy - 0 - 0 - screen.jpg\n",))):
            with b.when(b.match(pending, pattern)):
                b.set("队", b.replace(pending, pattern, line[0]))
                b.assign("待迁", "1")
    # From the queue's own line: how many earlier records went in without being told (0, then
    # one 1 for each). And the records that are there now: all of them are earlier ones.
    b.set("未报", b.replace(b.replace(variable("队头"), r"\A\S+ \S+ (0)(1*)(?: [\s\S]*)?\z|\A[\s\S]*\z", "$1$2"), "1", "x"))
    with b.when(b.match(variable("未报"), r"\A0x*\z"), 101):
        b.assign("未报", "0")
    b.assign("旧留", compose("0", b.replace(variable("队"), r"(?m)^[^\n]+\n?", "x")))
    b.assign("本条键", "—")
    b.assign("新进", "0")
    # The same address shared again adds no second record: the one already there counts as this
    # run's from now on (c7444621198).
    with b.when(variable("种类"), 4, "link"):
        there = b.match(variable("队"), compose(rf"(?m)^{OPERATION} \S+ \S+ [01] \S+ [0-9]+ \S+ \Q", variable("网页链接"), r"\E$"))
        with b.when(there):
            b.set("本条键", b.replace(there, rf"\A({OPERATION}) [\s\S]*\z", "$1"))
            # That record is this run's own from now on, not an earlier one.
            b.set("旧留", b.replace(variable("旧留"), r"x\z", ""))
            stage("同一个网址已在队里：这一条算这一趟的")
    with b.when(variable("种类"), 5, "—"):
        with b.when(variable("本条键"), 4, "—"):
            raw = [b.add("number.random", "Random Number", WFRandomNumberMinimum=100000000,
                         WFRandomNumberMaximum=999999999) for _ in range(3)]
            # Numeric interpolation is locale-dependent; a unique text key only needs the digits.
            key = b.replace(b.val(text("￼￼￼", *raw)), r"[^0-9]", "")
            with b.when(b.match(key, rf"\A{OPERATION}\z"), 101) as keyed:
                own("over", "fallback")
                b.assign("本次结果", "key_failed")
                b.assign("种类", "—")
                keyed()
                b.assign("新进", "1")
                b.assign("新体", text("￼", variable("网页链接")))
                with b.when(variable("种类"), 4, "image"):
                    # The picture's file: the first of screen1.jpg … screen9.jpg no record uses.
                    used = b.replace(variable("队"), r"(?m)^.* screen([1-9])\.jpg$|^.*$\n?", "$1")
                    free = b.replace(b.val("123456789"), compose("[0", b.replace(used, r"[^1-9]", ""), "]"), "")
                    b.assign("新体", "—")
                    with b.when(b.match(free, r"\A[1-9]")):
                        b.set("新体", b.replace(free, r"\A([1-9])[\s\S]*\z", "screen$1.jpg"))
                # A new day counts for the records already there, not for the one kept now. In
                # variables of their own: this is under a look at what the run was handed, and
                # 队头 is read again where the requests are prepared.
                b.set("新头", variable("队头"))
                b.set("新队", variable("队"))
                new_day("新头", "新队")
                # Before the records that failed before, after every other one.
                ahead = b.replace(variable("新队"), rf"\A((?:{OPERATION} \S+ \S+ 0 [^\n]*\n)*)([\s\S]*)\z", "$1")
                behind = b.replace(variable("新队"), rf"\A((?:{OPERATION} \S+ \S+ 0 [^\n]*\n)*)([\s\S]*)\z", "$2")
                longer = b.val(compose(ahead, key, " ", variable("来源码"), " - 0 ", variable("记时"), " 0 - ", variable("新体"), "\n", behind))
                # Full: no file left for a picture, too many records, or more than one order carries.
                b.assign("满", "0")
                with b.when(variable("新体"), 4, "—"):
                    b.assign("满", "1")
                with b.when(b.match(variable("队"), rf"\A(?:[^\n]*\n){{{QUEUE_RECORDS}}}")):
                    b.assign("满", "1")
                with b.when(b.match(b.val(compose("KE6Q\n", variable("新头"), "\n", longer)), rf"\A[\s\S]{{1,{QUEUE_TEXT}}}\z"), 101):
                    b.assign("满", "1")
                with b.when(variable("满"), 4, "1") as room:
                    own("over", "fallback")
                    b.assign("本次结果", "queue_full")
                    b.assign("种类", "—")
                    b.assign("新进", "0")
                    room()
                    with b.when(variable("种类"), 4, "image"):
                        # The picture itself: saved here, it cannot travel as text.
                        named = b.add("setitemname", "Renamed Item", WFInput=attachment(variable("图")), WFName=text("￼", variable("新体")))
                        saved = b.add("documentpicker.save", "Saved File", WFInput=attachment(named), WFAskWhereToSave=False, WFFolder=LOCAL_FILES,
                                      WFFileDestinationPath=text(f"{FOLDER}/￼", variable("新体")), WFSaveFileOverwrite=True)
                        with b.when(saved, 101):
                            stop_unwritten("picture_not_written")
                    # This run's record is on the phone before the first request.
                    write_queue(longer, "queue_not_written", "新头")
                    b.set("本条键", key)
                    stage("已排进队里")
                    with b.when(variable("待迁"), 4, "1"):
                        persist("pending.txt", "—")
                        b.assign("待迁", "0")
    # What r7.5 left goes into the queue file in this run even when the run adds nothing of its
    # own: the pass below sends what the file holds, not what this run has in hand.
    with b.when(variable("待迁"), 4, "1"):
        write_queue(b.val(text("￼", variable("队"))), "queue_not_written")
        persist("pending.txt", "—")
        b.assign("待迁", "0")

    # ------------------------------------------------------------------ 6. the permission
    credential = load("device")
    b.assign("凭据", "—")
    b.assign("代", "")
    b.assign("以前允许过", "0")
    b.assign("刚领到", "0")
    with b.when(b.match(credential, CREDENTIAL)):
        b.extract("凭据", credential, CREDENTIAL)
        b.extract("代", credential, CREDENTIAL, 2)
        stage("许可：已有")
    with b.when(b.match(credential, LAPSED)):
        b.extract("代", credential, LAPSED)
        b.assign("以前允许过", "1")
        stage("许可：以前有过，已失效")

    def held_queue(into="列", head="队头"):
        """列: the records queue.txt holds now, read on the spot (and 队头, its first line). What
        reaches a request or the approval page's address is taken from here, never from what the
        run has in hand (see the step "save"). It is also read right before every write of the
        queue that comes after a request: the write changes the lines this run dealt with and
        leaves every other line as the file has it then (c7447009201).

        Read under a look at what this run was handed (the mark of this run's own record), it goes
        into variables of its own: for iOS everything made inside such a look comes from the app
        that shared, and 列 is what the requests are made from."""
        held = load("queue", None if into == "列" else f"file:queue:{into}")
        b.assign(into, "")
        with b.when(b.match(held, QUEUE)):
            b.extract(head, held, QUEUE)
            records = b.replace(b.replace(held, QUEUE, "$2"), r"\s+\z", "")
            with b.when(b.match(records, OPERATION)):
                b.assign(into, compose(records, "\n"))

    def waiting():
        """The operation keys of the records that wait for a nod now, one blank between them."""
        marked = b.replace(variable("队"), compose(rf"(?m)^({OPERATION}) \S+ n", variable("代"), r" [^\n]*\n?|^[^\n]*\n?"), "$1 ")
        return b.replace(b.replace(marked, r"\s+", " "), r"\A | \z", "")

    def kept_end(code, why):
        """This run cannot go on; what is in the queue stays for the next run. Said only when this
        run has a record of its own in it. `why`: waiting (for the nod), no_code (no code could be
        asked for)."""
        with b.when(variable("本条键"), 5, "—"):
            own("kept", why)
        end(code)

    def send(then, url, method="POST", body="", authorization="none", key="0", kind="application/json"):
        """What this turn of the loop sends, and the step that reads the answer."""
        b.assign("请求", "1")
        b.assign("址", url)
        b.assign("法", method)
        b.assign("权", authorization)
        b.assign("键", key)
        b.assign("型", kind)
        if isinstance(body, dict) and "Type" in body:
            b.set("体", body)
        else:
            b.assign("体", body)
        b.assign("阶段", then)

    def step(name):
        return b.when(variable("阶段"), 4, name)

    def answered(pattern):
        return b.match(variable("答"), pattern)

    def keep_failed(line):
        """A record the pass keeps after a failure: among those that had failed before, or
        behind them when this is its first failure."""
        with b.when(b.match(variable("条行"), rf"\A{OPERATION} \S+ \S+ 1 ")) as first_failure:
            b.assign("败旧", compose(variable("败旧"), line, "\n"))
            first_failure()
            b.assign("败新", compose(variable("败新"), line, "\n"))

    # ------------------------------------------------------------------ 7. one request at a time
    # Every request this shortcut makes goes through ONE Get Contents of URL action. iOS keeps its
    # answer to "may this shortcut send … to keepessence.app?" for each action and each kind of
    # content on its own, so seven request actions would ask up to seven times; one action asks
    # once for each kind of content (measured on the iOS 27.0 simulator, internal-qa#155). The
    # run is therefore a loop: each turn prepares at most one request (its address, method,
    # headers and body are variables), sends it, and reads the answer. 阶段 says where the run is.
    #   start → auth (no permission) → polled → code → coded → page (the approval page; the run ends)
    #   start → save → next → [asked → put → uploaded → complete → completed → item →] sent → settle → next … → wrap
    b.assign("阶段", "start")
    b.assign("轮", "1")
    b.assign("答", "")
    with b.repeat(STEPS):
        b.assign("请求", "0")
        with step("start"):
            b.assign("阶段", "save")
            with b.when(variable("凭据"), 4, "—"):
                b.assign("阶段", "auth")

        # ---------------------------------------------------------------- no permission
        with step("auth"):
            # THE one place where a record is marked "waits for a nod": this run's own (newly
            # kept, or the same address shared again), before the first request of this branch,
            # so a run cut off there has marked it too.
            with b.when(variable("本条键"), 5, "—"):
                with b.when(b.match(variable("队"), compose("(?m)^", variable("本条键"), " "))):
                    with b.when(b.match(variable("队"), compose("(?m)^", variable("本条键"), r" \S+ n", variable("代"), " ")), 101):
                        b.assign("标头", QUEUE_HEAD)
                        held_queue("标列", "标头")
                        write_queue(b.replace(variable("标列"), compose("(?m)^(", variable("本条键"), r" \S+) \S+ "),
                                              compose("$1 n", variable("代"), " ")), "mark_not_written", "标头")
                        stage("这一条记上：等点头")
            pair = load("approval")
            with b.when(variable("授权回跳"), 4, "1"):
                with b.when(b.match(pair, PAIR), 101):
                    b.add("exit")
            b.assign("重新申请", "1")
            b.assign("名下", "")
            b.assign("阶段", "code")
            with b.when(b.match(pair, PAIR)):
                b.extract("短码", pair, PAIR)
                b.extract("配对秘密", pair, PAIR, 2)
                b.extract("名下", pair, PAIR, 3)
                with b.when(variable("授权回跳"), 4, "1"):
                    with b.when(variable("短码"), 5, text("￼", variable("回跳短码"))):
                        b.add("exit")
                # This run's record leaves the code it was noted under: what happens to that code
                # no longer decides about it.
                with b.when(variable("本条键"), 5, "—"):
                    with b.when(variable("名下"), 99, text("￼", variable("本条键"))):
                        b.set("名下", b.replace(b.replace(variable("名下"), compose(variable("本条键")), ""), r"\A +| +\z|(?<= ) ", ""))
                        with b.when(written(persist("approval.txt", compose("KE6A\n", variable("短码"), "\n", variable("配对秘密"), "\n", variable("名下")))), 101):
                            stop_unwritten("approval_not_written")
                send("polled", text(f"{base}/v1/device-codes/￼", variable("短码")), "GET",
                     authorization=text("Bearer ￼", variable("配对秘密")))
        with step("code"):
            # THE one place that says which records are noted under the code when the approval
            # page is about to open: every record that waits for a nod now.
            b.set("待点头", waiting())
            # Nothing waits for a nod: no page is opened and no code is asked for.
            with b.when(b.match(variable("待点头"), OPERATION), 101):
                end(variable("本次结果"))
            # The run the approval page starts only saves what is kept; it opens no page.
            with b.when(variable("授权回跳"), 4, "1"):
                kept_end("pair_pending", "waiting")
            b.assign("阶段", "page")
            with b.when(variable("重新申请"), 4, "1") as same_code:
                # Fixed words only: while the phone holds no permission nothing of the queue is sent.
                send("coded", f"{base}/v1/device-codes",
                     body=compose('{"device_name":"', variable("设备名"), '","client":"shortcut","requested_tier":"save"}'))
                same_code()
                # The same code still waits: the list is written over as a whole.
                with b.when(variable("名下"), 5, text("￼", variable("待点头"))):
                    with b.when(written(persist("approval.txt", compose("KE6A\n", variable("短码"), "\n", variable("配对秘密"), "\n", variable("待点头")))), 101):
                        stop_unwritten("approval_not_written")
        with step("page"):
            # The address carries flags only: the build, "this phone was allowed before",
            # "something on this phone does not wait for this nod" (and, when ADDRESS_KIND is on,
            # the kind of this run's record).
            b.assign("页尾", f"&v={sequence(revision)}")
            if ADDRESS_KIND:
                for kind in ("link", "image"):
                    with b.when(variable("种类"), 4, kind):
                        b.assign("页尾", compose(variable("页尾"), f"&k={kind}"))
            with b.when(variable("以前允许过"), 4, "1"):
                b.assign("页尾", compose(variable("页尾"), "&again=1"))
            held_queue()
            with b.when(b.match(variable("列"), compose(rf"(?m)^{OPERATION} \S+ (?!n", variable("代"), " )"))):
                b.assign("页尾", compose(variable("页尾"), "&keep=1"))
            record("awaiting_approval")
            stage("许可：打开批准页")
            if debug:
                b.add("alert", WFAlertActionTitle=DEBUG_NAME, WFAlertActionCancelButtonShown=False,
                      WFAlertActionMessage=compose(variable("过程"), "\n结果：awaiting_approval\n批准页地址的尾巴：", variable("页尾")))
            # The only place a run leaves the app it was started in.
            b.add("openurl", WFInput=compose(f"{base}/approve?code=", variable("短码"), f"&from=shortcut&name={name_q}", variable("页尾")))
            b.add("exit")

        # ---------------------------------------------------------------- with a permission: the queue
        with step("save"):
            # What this pass sends is what the phone's file holds, read HERE and not taken from
            # above. For iOS a value made inside a look at what was shared carries "from Safari"
            # (or whichever app shared), and a request that carries such a value is asked about
            # once for each app: "Allow … to send … to keepessence.app?" (measured on the iOS
            # 27.0 simulator: with the records taken from above, the second share from Safari
            # showed that box). This step is reached by looks at the phone's own files only, so
            # the records read here come from the file alone.
            held_queue()
            new_day("队头", "列")
            b.assign("队", text("￼", variable("列")))
            b.assign("待办", text("￼", variable("列")))
            # The keys of the records this pass deals with, as the alternatives of a pattern.
            b.set("经手", b.replace(variable("列"), rf"(?m)^({OPERATION}) [^\n]*\n?", "|$1"))
            b.assign("留", "")
            b.assign("败", "")
            b.assign("盖图", "")
            b.assign("停", "0")
            b.assign("动", "0")
            b.assign("存成过", "0")
            b.assign("本类", "")
            b.assign("补类", "")
            # The earlier records this pass sends in (旧成), those it finds over: by their days
            # (到头列) or refused for good (旧拒列), and the records it keeps: those that had
            # failed before (败旧), in the order they stood, then those that fail now for the
            # first time (败新). So the failed ones stay in the order in which they first failed.
            for each, value in (("旧成", "0"), ("到头列", ""), ("旧拒列", ""), ("败旧", ""), ("败新", "")):
                b.assign(each, value)
            # What a failure is compared with: a link saved, a picture really uploaded and saved,
            # earlier in this pass. And the records that are over today, for the box at the end.
            b.assign("链存成", "0")
            b.assign("图传成", "0")
            b.assign("阶段", "next")
        with step("next"):
            b.assign("阶段", "wrap")
            with b.when(variable("停"), 4, "1") as go:
                # The credential was turned back: the records not reached stay as they are.
                b.assign("留", compose(variable("留"), variable("待办")))
                go()
                line = pop("待办")
                with b.when(b.match(line, RECORD)):
                    b.set("条行", line)
                    b.set("条键", b.replace(line, RECORD, "$1"))
                    b.set("条体", b.replace(line, RECORD, "$8"))
                    b.assign("结", "kept")
                    b.assign("因", "—")
                    b.assign("是本条", "0")
                    with b.when(variable("条键"), 4, text("￼", variable("本条键"))):
                        b.assign("是本条", "1")
                    b.assign("资产", "—")
                    b.assign("本图传了", "0")
                    b.assign("阶段", "settle")
                    with b.when(b.match(variable("条体"), rf"\A{PICTURE}\z")) as a_link:
                        # A screen goes through Core's asset upload first: announce size and
                        # SHA-256, PUT the bytes to the signed address, complete. The same bytes
                        # already stored: nothing is uploaded.
                        b.assign("结", "over")
                        b.assign("因", "no_screen")
                        screen = open_file(compose(f"{FOLDER}/", variable("条体")))
                        with b.when(screen):
                            b.set("画件", screen)
                            details = b.add("properties.files", "File Size", WFInput=attachment(screen),
                                            WFContentItemPropertyName="File Size")
                            size_text = b.add("format.filesize", "Formatted File Size", WFFileSize=attachment(details),
                                              WFFileSizeFormat="Bytes", WFFileSizeIncludeUnits=False)
                            size = b.replace(size_text, r"[^0-9]", "")
                            digest = b.add("hash", "Hash", WFInput=attachment(screen), WFHashType="SHA256")
                            # Core wants lower-case hex. Plain replacements, so no case-change action is involved.
                            sha = b.val(text("￼", digest))
                            for upper in "ABCDEF":
                                sha = b.replace(sha, upper, upper.lower())
                            # A picture that is gone or cannot be read (a "—" left where one was) is over.
                            with b.when(b.match(size, r"\A[1-9][0-9]{0,9}\z")):
                                with b.when(b.match(sha, SHA256)):
                                    b.assign("结", "kept")
                                    b.assign("因", "—")
                                    send("asked", f"{base}/v1/assets", authorization=text("Bearer ￼", variable("凭据")),
                                         body=compose('{"sha256":"', sha, '","bytes":', size, ',"content_type":"image/jpeg"}'))
                        a_link()
                        # The address is one WEB_LINK let through: nothing in it needs escaping in JSON.
                        send("sent", f"{base}/v1/items", authorization=text("Bearer ￼", variable("凭据")), key=text("￼", variable("条键")),
                             body=compose('{"kind":"link","url":"', variable("条体"), '","entry":"ios-shortcut"}'))
        with step("put"):
            send("uploaded", text("￼", variable("上传址")), "PUT", body=variable("画件"), kind="image/jpeg")
        with step("complete"):
            send("completed", compose(f"{base}/v1/assets/", variable("待定资产"), "/complete"), authorization=text("Bearer ￼", variable("凭据")))
        with step("item"):
            send("sent", f"{base}/v1/items", authorization=text("Bearer ￼", variable("凭据")), key=text("￼", variable("条键")),
                 body=compose('{"kind":"image","asset_id":"', variable("资产"), '","entry":"ios-shortcut"}'))

        # ---------------------------------------------------------------- THE request
        with b.when(variable("请求"), 4, "1"):
            reply = b.add("downloadurl", "Contents of URL", WFURL=text("￼", variable("址")), WFHTTPMethod=attachment(variable("法")),
                          WFHTTPHeaders=field({"Authorization": text("￼", variable("权")), "Idempotency-Key": text("￼", variable("键")),
                                               "Accept-Language": "zh", "Content-Type": text("￼", variable("型"))}),
                          ShowHeaders=True, Advanced=True, WFHTTPBodyType="File", WFRequestVariable=attachment(variable("体")))
            b.assign("答", text("￼", reply))

        # ---------------------------------------------------------------- the answers
        with step("polled"):
            with b.when(answered(json_string("credential", TOKEN))) as unapproved:
                # The permission has just been received. The credential and the next generation
                # go into one write: from it on no record waits for a nod.
                b.extract("凭据", variable("答"), json_string("credential", TOKEN))
                b.assign("刚领到", "1")
                stage("许可：刚批准，已领取")
                b.assign("代", compose(variable("代"), "a"))
                with b.when(written(persist("device.txt", compose("KE3D\n", variable("凭据"), "\n", variable("代")))), 101):
                    stage("device.txt 没写上：这一趟照常存，下次还要点一次「允许」")
                persist("approval.txt", "—")
                b.assign("阶段", "save")
                unapproved()
                with b.when(variable("授权回跳"), 4, "1"):
                    kept_end("pair_pending", "waiting")
                b.assign("阶段", "code")
                with b.when(answered(result("pending"))) as not_pending:
                    b.assign("重新申请", "0")
                    stage("许可：还在等点头")
                    not_pending()
                    with b.when(answered(result("denied"))) as not_denied:
                        # 「拒绝」. THE one place that says what a refusal takes out: the records
                        # noted under this code (a screen: its picture too), nothing else. A
                        # marked record that is not under this code stays.
                        stage("许可：这个码被拒绝了")
                        held_queue()
                        b.assign("筛", text("￼", variable("列")))
                        b.assign("留", "")
                        b.assign("清", "")
                        b.assign("剩", "")
                        b.assign("盖图", "")
                        with b.repeat(QUEUE_RECORDS + 1):
                            line = pop("筛")
                            with b.when(b.match(line, RECORD)):
                                with b.when(variable("名下"), 99, text("￼", b.replace(line, RECORD, "$1"))) as stays:
                                    b.assign("清", compose(variable("清"), "x"))
                                    with b.when(b.match(line, rf" {PICTURE}\z")):
                                        b.assign("盖图", compose(variable("盖图"), b.replace(line, RECORD, "$8"), "\n"))
                                    stays()
                                    b.assign("留", compose(variable("留"), line, "\n"))
                                    with b.when(b.replace(line, RECORD, "$1"), 5, text("￼", variable("本条键"))):
                                        b.assign("剩", compose(variable("剩"), "x"))
                        with b.when(b.match(variable("清"), "x")):
                            # Written, then read back: only a queue that reads as it was written
                            # counts. Otherwise nothing is said and no new code is asked for.
                            write_queue(b.val(text("￼", variable("留"))), "refusal_not_written")
                            with b.repeat(10):
                                picture = pop("盖图")
                                with b.when(b.match(picture, rf"\A{PICTURE}\z")):
                                    persist(text("￼", picture), "—")
                            # More than one taken out: said now, in a box of its own, before the
                            # new code is asked for (c7443725207).
                            with b.when(b.match(variable("清"), r"\Axx")):
                                b.assign("尾句", "")
                                with b.when(variable("剩"), 4, "x"):
                                    b.assign("尾句", compose(variable("接"), words("refusal_count_tail_one")))
                                with b.when(b.match(variable("剩"), r"\Axx")):
                                    b.assign("尾句", compose(variable("接"), words("refusal_count_tail_many", M=count_of(b.val(compose("0", variable("剩")))))))
                                if speaks("refused_count"):
                                    box(compose(words("refusal_count", N=count_of(b.val(compose("0", variable("清"))))), variable("尾句")))
                        b.assign("名下", "")
                        not_denied()
                        # A code that is gone is replaced and takes nothing with it. Anything
                        # else (the service or the connection failed): nothing is taken out
                        # and no new code is asked for.
                        with b.when(answered(error("gone")), 101):
                            kept_end("pair_pending", "waiting")
                        b.assign("名下", "")
        with step("coded"):
            code = json_string("code", CODE)
            secret = json_string("poll_secret", POLL_SECRET)
            with b.when(answered(code), 101):
                kept_end("pair_unavailable", "no_code")
            with b.when(answered(secret), 101):
                kept_end("pair_unavailable", "no_code")
            b.extract("短码", variable("答"), code)
            b.extract("配对秘密", variable("答"), secret)
            with b.when(written(persist("approval.txt", compose("KE6A\n", variable("短码"), "\n", variable("配对秘密"), "\n", variable("待点头")))), 101):
                stop_unwritten("approval_not_written")
            b.assign("阶段", "page")
        with step("asked"):
            b.assign("阶段", "settle")
            with b.when(answered(error("unauthorized"))) as authorized:
                b.assign("结", "stop")
                authorized()
                with b.when(answered(error("too_large"))):
                    b.assign("结", "over")
                    b.assign("因", "too_large")
                with b.when(answered(json_string("asset_id", ASSET))):
                    with b.when(answered(result("over_quota"))):
                        b.assign("结", "over")
                        b.assign("因", "quota")
                    with b.when(answered(result("stored"))):
                        b.extract("资产", variable("答"), json_string("asset_id", ASSET))
                        b.assign("阶段", "item")
                    with b.when(answered(result("upload"))):
                        # Read the address as JSON, not as text: "https:\/\/…" is the same
                        # address as "https://…". It has to be on our own origin.
                        answer = b.add("detect.dictionary", "Dictionary", WFInput=attachment(variable("答")))
                        found = b.add("getvalueforkey", "Dictionary Value", WFInput=attachment(answer),
                                      WFGetDictionaryValueType="Value", WFDictionaryKey="upload_url")
                        address = b.val(text("￼", found))
                        with b.when(b.match(address, upload_url)):
                            b.set("上传址", address)
                            b.extract("待定资产", variable("答"), json_string("asset_id", ASSET))
                            b.assign("阶段", "put")
        with step("uploaded"):
            # Only an empty answer is a success (an answer of nothing still "has a value" in
            # Shortcuts, so it is its text that is looked at). Core's own no: too large is for
            # good; anything else is kept.
            b.assign("阶段", "complete")
            with b.when(answered(r"\S")):
                b.assign("阶段", "settle")
                with b.when(answered(error("too_large"))):
                    b.assign("结", "over")
                    b.assign("因", "too_large")
        with step("completed"):
            b.set("资产", variable("待定资产"))
            b.assign("阶段", "item")
            # The picture went up in this run and Core checked it.
            b.assign("本图传了", "1")
            with b.when(answered(r"\S")):
                b.assign("资产", "—")
                b.assign("本图传了", "0")
                b.assign("阶段", "settle")
                with b.when(answered(error("too_large"))):
                    b.assign("结", "over")
                    b.assign("因", "too_large")
                with b.when(answered(error("unsupported_type"))):
                    b.assign("结", "over")
                    b.assign("因", "refused_screen")
        with step("sent"):
            b.assign("阶段", "settle")
            with b.when(answered(error("unauthorized"))) as other:
                b.assign("结", "stop")
                other()
                # A link Core refuses is over: a replay gets the same answer. A screen is kept
                # (its refusals are "not uploaded yet" kinds).
                with b.when(answered(error("bad_request"))):
                    with b.when(variable("资产"), 4, "—"):
                        b.assign("结", "over")
                        b.assign("因", "refused_link")
                # Require both an outcome and a real item ID: HTTP status alone cannot tell a
                # proxy page from a Core result in Shortcuts. A replay of a lost receipt (same
                # key) returns the first answer.
                with b.when(answered(json_string("item_id", r"itm_[A-Za-z0-9_-]+"))):
                    for status in ("saved", "duplicate"):
                        with b.when(answered(result(status))):
                            b.assign("结", "done")
                            b.assign("因", status)
        with step("settle"):
            # What became of this record.
            stage("一条：", variable("结"), " ", variable("因"))
            with b.when(variable("结"), 5, "stop"):
                b.assign("动", "1")
            with b.when(variable("结"), 4, "stop"):
                # The credential was turned back: this record and the rest stay as they are.
                b.assign("停", "1")
                b.assign("留", compose(variable("留"), variable("条行"), "\n"))
            # An earlier record whose picture Core finds too large, or for which the storage is
            # full: only this run's own record has a sentence for that. An earlier one is kept
            # like any other failure and ends by its days (listed back, c7449803005).
            # (果: what the record came to for the queue. 结 itself steers the loop and is never
            # set under a look at whether the record is this run's own.)
            b.set("果", variable("结"))
            with b.when(variable("结"), 4, "over"):
                with b.when(variable("是本条"), 4, "0"):
                    for why in ("too_large", "quota"):
                        with b.when(variable("因"), 4, why):
                            b.assign("果", "kept")
            with b.when(variable("果"), 4, "kept"):
                # Kept, and from now on behind the records that have not failed.
                b.set("旧行", b.replace(variable("条行"), rf"\A({OPERATION} \S+ \S+) [01] ", "$1 1 "))
                b.set("新行", variable("旧行"))
                # Does this failure count today? Core's own no, and a record of the same kind
                # went in before it in this pass. Not sure: not counted. The record this run
                # handed in is never over by its days in that same run.
                b.assign("同类成", text("￼", variable("链存成")))
                with b.when(b.match(variable("条体"), rf"\A{PICTURE}\z")):
                    b.assign("同类成", text("￼", variable("图传成")))
                b.assign("到头", "0")
                with b.when(variable("是本条"), 4, "0"):
                    with b.when(variable("同类成"), 4, "1"):
                        with b.when(variable("今天"), 5, "-"):
                            with b.when(answered(COUNTED)):
                                b.set("旧日", b.replace(variable("新行"), RECORD, "$7"))
                                with b.when(variable("旧日"), 99, text("￼", variable("今天"))) as not_today_yet:
                                    not_today_yet()
                                    b.assign("新日", compose(variable("旧日"), ",", variable("今天")))
                                    with b.when(variable("旧日"), 4, "-"):
                                        b.assign("新日", text("￼", variable("今天")))
                                    b.set("新行", b.replace(variable("新行"), rf"\A({OPERATION} \S+ \S+ [01] \S+ [0-9]+) \S+ ", compose("$1 ", variable("新日"), " ")))
                                    with b.when(b.match(variable("新日"), rf"\A(?:{DAY},){{{END_DAYS - 1}}}{DAY}\z")):
                                        b.assign("到头", "1")
                with b.when(variable("到头"), 4, "1") as stays:
                    # The third day. Whether it leaves the queue in this run is decided at the
                    # end of the pass, by what the box can say. Until then it stands among the
                    # kept ones as it was, without today.
                    stage("这一条到了第三天")
                    b.assign("到头列", compose(variable("到头列"), variable("新行"), "\n"))
                    b.set("新行", variable("旧行"))
                    stays()
                    with b.when(variable("是本条"), 4, "1"):
                        own("kept", "not_now")
                        b.assign("本次结果", "kept")
                keep_failed(variable("新行"))
            with b.when(variable("结"), 4, "done"):
                b.assign("存成过", "1")
                with b.when(b.match(variable("条体"), rf"\A{PICTURE}\z")) as a_link:
                    b.assign("盖图", compose(variable("盖图"), variable("条体"), "\n"))
                    with b.when(variable("本图传了"), 4, "1"):
                        b.assign("图传成", "1")
                    a_link()
                    b.assign("链存成", "1")
                if BANNER:
                    # The banner names the kind of what went in: a link that was handed over (or
                    # one r7.5 left), the clipboard's link, a picture of the screen; or that the
                    # server had it already.
                    b.assign("类", "shared")
                    with b.when(b.match(variable("条行"), rf"\A{OPERATION} (?:clipboard|ask_link) ")):
                        b.assign("类", "clipboard")
                    with b.when(b.match(variable("条体"), rf"\A{PICTURE}\z")):
                        b.assign("类", "screen")
                    with b.when(variable("因"), 4, "duplicate"):
                        b.assign("类", "before")
                with b.when(variable("是本条"), 4, "1") as earlier:
                    own("saved", text("￼", variable("因")))
                    b.set("本次结果", variable("因"))
                    if BANNER:
                        b.set("本类", variable("类"))
                    earlier()
                    # An earlier record went in. In a run that takes nothing new (the one the
                    # approval page starts, one that was handed our own approval page) it is not
                    # counted: that run's banner stands for it, and no later box tells it again.
                    with b.when(variable("取新"), 4, "1"):
                        b.assign("旧成", compose(variable("旧成"), "x"))
                    if BANNER:
                        # 补类: the kind of the newest earlier record that went in. The pass goes
                        # from the oldest on and takes those that failed before last, so: the
                        # last one among those that had not failed; with none of them, the last.
                        with b.when(b.match(variable("条行"), rf"\A{OPERATION} \S+ \S+ 0 ")) as failed_before:
                            b.set("补类", variable("类"))
                            failed_before()
                            with b.when(b.match(variable("补类"), r"\S"), 101):
                                b.set("补类", variable("类"))
            with b.when(variable("果"), 4, "over"):
                with b.when(variable("是本条"), 4, "1") as earlier:
                    b.set("本次结果", variable("因"))
                    for why in ("refused_link", "refused_screen", "too_large", "quota", "no_screen"):
                        with b.when(variable("因"), 4, why):
                            own("over", why)
                    with b.when(b.match(variable("条体"), rf"\A{PICTURE}\z")):
                        b.assign("盖图", compose(variable("盖图"), variable("条体"), "\n"))
                    earlier()
                    # An earlier record Core will not take whatever is tried (a link refused, a
                    # picture refused or gone). It leaves the queue only in a run whose box can
                    # say so; otherwise it stays as a kept one and is met again.
                    b.assign("旧拒列", compose(variable("旧拒列"), variable("条行"), "\n"))
                    keep_failed(b.replace(variable("条行"), rf"\A({OPERATION} \S+ \S+) [01] ", "$1 1 "))
            b.assign("阶段", "next")
        with step("wrap"):
            # ---- 1. What the box at the end can say decides what leaves the queue for good.
            # Words exist for an earlier record that is over (by its days, or refused for good)
            # only beside a record of this run that went in, with nothing else to say first; in
            # every other run such a record stays, uncounted today (listed back, c7449803005).
            for each, value in (("到头定", ""), ("旧拒类", "0"), ("先说", "none"), ("可说", "0"), ("框", ""), ("旧已说", "0"),
                                ("写记号", "0"), ("写D", "0"), ("清记号", "0"), ("够日", "0")):
                b.assign(each, value)
            with b.when(variable("停"), 4, "0"):
                with b.when(variable("本态"), 4, "saved"):
                    def first_no_link(key):
                        """D: once on a phone, in the first run that saved the screen or the
                        clipboard's link because no link was handed over (c7431263710)."""
                        if speaks("first_no_link"):
                            with b.when(b.match(load(MARK_DEFAULT), r"\A\s*—?\s*\z")):
                                b.assign("先说", key)
                    if speaks("first_no_link") or speaks("clipboard_duplicate"):
                        with b.when(variable("来源码"), 4, "screen"):
                            first_no_link("d_screen")
                        with b.when(variable("来源码"), 4, "clipboard"):
                            with b.when(variable("本因"), 4, "duplicate") as newly_saved:
                                # F: the clipboard still holds a link saved before; nothing was saved.
                                if speaks("clipboard_duplicate"):
                                    b.assign("先说", "f_clipboard_duplicate")
                                newly_saved()
                                first_no_link("d_clipboard")
                    with b.when(variable("先说"), 4, "none"):
                        b.assign("可说", "1")
            b.assign("败", compose(variable("败旧"), variable("败新")))
            b.assign("定键", "")
            with b.when(variable("可说"), 4, "1"):
                b.set("到头定", variable("到头列"))
                with b.when(b.match(variable("到头列"), OPERATION)) as none_over:
                    # Some are over by their days: a refused one waits for another run.
                    none_over()
                    # The first refused one is said; any more wait.
                    first = pop("旧拒列")
                    with b.when(b.match(first, RECORD)):
                        b.assign("旧拒类", "link")
                        b.assign("定键", compose("|", b.replace(first, RECORD, "$1")))
                        with b.when(b.match(first, rf" {PICTURE}\z")):
                            b.assign("旧拒类", "screen")
                            b.assign("盖图", compose(variable("盖图"), b.replace(first, RECORD, "$8"), "\n"))
                b.assign("定键", compose(variable("定键"), b.replace(variable("到头定"), rf"(?m)^({OPERATION}) [^\n]*\n?", "|$1")))
            # The records that leave for good now are taken out of the kept ones.
            b.set("败", b.replace(variable("败"), compose("(?m)^(?:x", variable("定键"), r") [^\n]*\n?"), ""))
            # The pictures of the records that are over by their days.
            ended_pictures = b.replace(b.replace(variable("到头定"), rf"(?m)^(?:.* ({PICTURE})|.*)$\n?", "$1\n"), r"(?m)^\n", "")
            b.assign("盖图", compose(variable("盖图"), ended_pictures))
            # ---- 2. How many: the earlier records that went in and were not told yet (未报 from
            # before, 旧成 in this pass), those still there, those over today. A tally is 0 and
            # one x for each. This run's own record is in none of them (c7437201221).
            b.assign("U", compose(variable("未报"), b.replace(variable("旧成"), r"\A0", "")))
            there = b.replace(b.val(compose(variable("留"), variable("败"))), compose("(?m)^", variable("本条键"), r" [^\n]*\n?"), "")
            b.assign("旧留", compose("0", b.replace(there, r"(?m)^[^\n]+\n?", "x")))
            b.assign("到头数", compose("0", b.replace(variable("到头定"), r"(?m)^[^\n]+\n?", "x")))
            b.assign("总U", compose(variable("U"), b.replace(variable("旧留"), r"\A0", "")))
            b.assign("总成", compose(variable("旧成"), b.replace(variable("旧留"), r"\A0", "")))
            # An earlier record still there has seen three days of use since it was kept.
            with b.when(b.match(there, rf"(?m)^{OPERATION} \S+ \S+ [01] \S+ {USED[-1]} ")):
                b.assign("够日", "1")
            with b.when(variable("停"), 4, "0"):
                speak_of_the_pass()
                if BANNER:
                    # No box: the banner. Of what this run was handed when that went in; in a run
                    # that was handed nothing new (the one the approval page starts), of the
                    # newest earlier record that went in (c7450091911, 十条 1).
                    with b.when(b.match(variable("框"), r"\S"), 101):
                        with b.when(variable("本态"), 4, "saved"):
                            b.set("横幅", variable("本类"))
                        with b.when(variable("本态"), 4, "none"):
                            b.set("横幅", variable("补类"))
            # ---- 3. Everything this pass decided goes into one write: the records, today, and
            # how many that went in are still untold (0 once the box says them).
            b.set("新未报", b.replace(variable("U"), rf"\A(0x{{{MOST - QUEUE_RECORDS}}})x+\z", "$1"))
            b.assign("要写", text("￼", variable("动")))
            with b.when(variable("旧已说"), 4, "1"):
                b.assign("新未报", "0")
                b.assign("要写", "1")
            with b.when(variable("要写"), 4, "1"):
                # Read again right before the write. A line this pass did not deal with (another
                # run of the shortcut put it there meanwhile) stays as it is, behind what is kept
                # and before what failed.
                # (In variables of its own: whether this write is made hangs on what the run was
                # handed, and 列 is what the requests are made from.)
                b.assign("末头", QUEUE_HEAD)
                held_queue("末列", "末头")
                b.set("写头", variable("末头"))
                with b.when(variable("今天"), 5, "-"):
                    b.set("写头", b.replace(variable("写头"), r"\A\S+", text("￼", variable("今天"))))
                b.set("写头", b.replace(variable("写头"), r"\A(\S+ \S+) \S+", compose("$1 ", b.replace(variable("新未报"), "x", "1"))))
                others = b.replace(variable("末列"), compose("(?m)^(?:x", variable("经手"), r") [^\n]*\n?"), "")
                write_queue(b.val(compose(variable("留"), others, variable("败"))), "queue_not_written", "写头")
            b.set("未报", variable("新未报"))
            # Then the pictures that are done with.
            with b.repeat(10):
                picture = pop("盖图")
                with b.when(b.match(picture, rf"\A{PICTURE}\z")):
                    persist(text("￼", picture), "—")
            with b.when(variable("停"), 4, "1") as finished:
                # The server turned the credential back: device.txt says "allowed before", and
                # the run goes round once more, as one that holds no permission.
                persist("device.txt", compose("KE6X\n", variable("代")))
                b.assign("凭据", "—")
                b.assign("以前允许过", "1")
                stage("许可：被服务器收回")
                with b.when(variable("轮"), 4, "2"):
                    kept_end("pair_pending", "waiting")
                b.assign("轮", "2")
                b.assign("阶段", "auth")
                finished()
                # Nothing of earlier is left: the mark that 「还在接着试」 was said is emptied,
                # before the box (c7437201221; a file cannot be taken away, so it holds —).
                with b.when(variable("清记号"), 4, "1"):
                    persist(f"{MARK_WAITING}.txt", "—")
                with b.when(variable("存成过"), 4, "1"):
                    with b.when(variable("本次结果"), 4, "nothing"):
                        b.assign("本次结果", "saved_earlier")
                finish(variable("本次结果"), banner=True)
    kept_end("pair_pending", "waiting")
    b.add("nothing")
    icon = 4282601983 if debug else 4292093695
    return {
        "WFWorkflowClientVersion": "2607.1.3",
        "WFWorkflowMinimumClientVersion": 900,
        "WFWorkflowMinimumClientVersionString": "900",
        "WFWorkflowIcon": {"WFWorkflowIconStartColor": icon, "WFWorkflowIconGlyphNumber": 59511},
        "WFWorkflowImportQuestions": [],
        "WFWorkflowTypes": ["ActionExtension", "ReceivesOnScreenContent"],
        "WFWorkflowInputContentItemClasses": ["WFURLContentItem", "WFSafariWebPageContentItem"],
        "WFWorkflowHasShortcutInputVariables": True,
        # The run that saves a file answers the run that asked with RECEIPT.
        "WFWorkflowOutputContentItemClasses": ["WFStringContentItem"],
        "WFWorkflowHasOutputFallback": False,
        "WFWorkflowActions": b.actions,
    }


# ---------------------------------------------------------------------- the builder's own checks
def strings(value):
    """Every string in an action's parameters."""
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for inner in value.values():
            yield from strings(inner)
    elif isinstance(value, (list, tuple)):
        for inner in value:
            yield from strings(inner)


def strings_and_names(value):
    """The name of every variable an action's parameters name."""
    if isinstance(value, dict):
        if value.get("Type") == "Variable" and "VariableName" in value:
            yield value["VariableName"]
        for inner in value.values():
            yield from strings_and_names(inner)
    elif isinstance(value, (list, tuple)):
        for inner in value:
            yield from strings_and_names(inner)


def blocks(actions):
    """The flat action list as it nests: ("action", action, None), or (kind, opener, parts) for If,
    Repeat and Choose from Menu, where each part is (None, its actions, the action that closes it):
    Otherwise or a menu item's title opens the next part, End closes the last one."""
    def block(index, group):
        nodes = []
        while index < len(actions):
            action = actions[index]
            params = action["WFWorkflowActionParameters"]
            kind = action["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.")
            mode = params.get("WFControlFlowMode")
            if kind in ("conditional", "repeat.count", "choosefrommenu") and mode is not None:
                if mode == 0:
                    parts, index = [], index + 1
                    while True:
                        inner, index = block(index, params["GroupingIdentifier"])
                        closer = actions[index]["WFWorkflowActionParameters"]
                        parts.append((None, inner, closer))
                        index += 1
                        if closer["WFControlFlowMode"] == 2:
                            break
                    nodes.append((kind, action, parts))
                    continue
                assert params["GroupingIdentifier"] == group, "blocks do not nest"
                return nodes, index
            nodes.append(("action", action, None))
            index += 1
        return nodes, index
    nodes, index = block(0, None)
    assert index == len(actions)
    return nodes


def queue_windows(actions):
    """For every place that writes queue.txt: on the worst way from the last read of queue.txt to
    that write (every turn of the loop, the second round too), how many actions wait for a tap (a
    box, a menu) and how many requests are made. A list of (index of the action, waits, net).

    The actions are followed along every branch. What is known on a branch is what the loop is
    steered by, all of it set to plain words: the step the run is at (阶段), whether this turn sends
    a request (请求), whether the run holds a credential (凭据 is "—" or not), what became of the
    record in hand (结), whether the credential was turned back (停) and whether the pass changed
    the queue (动). Ways that meet in the same six are followed as one, with the larger counts."""
    literal, sites = {}, {}
    steered = ("阶段", "请求", "凭据", "结", "停", "动")

    def merged(states):
        out = {}
        for known, (waits, net) in states:
            old = out.get(known, (0, 0))
            out[known] = (max(old[0], waits), max(old[1], net))
        return out

    def after(nodes, states):
        """`states`: {(阶段, 请求, 凭据, 结, 停, 动): (waits, net)}; an unknown value is None."""
        for kind, action, parts in nodes:
            if not states:
                return states
            p = action["WFWorkflowActionParameters"]
            if kind == "action":
                name = action["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.")
                if name in ("exit", "output"):
                    return {}
                if name == "alert":
                    states = {known: (waits + 1, net) for known, (waits, net) in states.items()}
                elif name == "downloadurl":
                    states = {known: (waits, net + 1) for known, (waits, net) in states.items()}
                elif name == "documentpicker.open" and p.get("WFGetFilePath") == f"{FOLDER}/queue.txt":
                    states = {known: (0, 0) for known in states}
                elif name == "gettext":
                    literal[p["UUID"]] = p["WFTextActionText"] if isinstance(p["WFTextActionText"], str) else None
                    if p["WFTextActionText"] == "queue.txt":
                        old = sites.get(p["UUID"], (0, 0))
                        sites[p["UUID"]] = (max([old[0]] + [w for w, _ in states.values()]), max([old[1]] + [n for _, n in states.values()]))
                elif name == "setvariable" and p["WFVariableName"] in steered:
                    word = literal.get(p["WFInput"]["Value"].get("OutputUUID"))
                    if p["WFVariableName"] == "凭据":
                        word = "no" if word == "—" else "yes"
                    at = steered.index(p["WFVariableName"])
                    states = merged((known[:at] + (word,) + known[at + 1:], counts) for known, counts in states.items())
            elif kind == "conditional":
                tested = p["WFInput"]["Variable"]["Value"].get("VariableName")
                wanted = p.get("WFConditionalActionString")
                then, other = {}, {}
                for known, counts in states.items():
                    holds = None
                    if tested in steered and p["WFCondition"] in (4, 5) and isinstance(wanted, str):
                        value = known[steered.index(tested)]
                        if tested == "凭据" and wanted == "—" and value is not None:
                            holds = (value == "no") == (p["WFCondition"] == 4)
                        elif tested != "凭据" and value is not None:
                            holds = (value == wanted) == (p["WFCondition"] == 4)
                    if holds is not False:
                        then[known] = counts
                    if holds is not True:
                        other[known] = counts
                rest = after(parts[1][1], other) if len(parts) > 1 else other
                states = merged(list(after(parts[0][1], then).items()) + list(rest.items()))
            elif kind == "repeat.count":
                for _ in range(p["WFRepeatCount"]):
                    turned = after(parts[0][1], states)
                    if turned == states:
                        break
                    states = turned
            elif kind == "choosefrommenu":
                asked = {known: (waits + 1, net) for known, (waits, net) in states.items()}
                states = merged(item for _, inner, _ in parts[1:] for item in after(inner, dict(asked)).items())
        return states

    after(blocks(actions), {(None,) * len(steered): (0, 0)})
    order = {action["WFWorkflowActionParameters"]["UUID"]: index for index, action in enumerate(actions)}
    return sorted((order[uid], waits, net) for uid, (waits, net) in sites.items())


def handed(actions):
    """Where what a run is handed can get to: what was shared, the clipboard, a picture of the
    screen. Followed the way iOS follows it when it decides whether to ask "Allow … to send … to
    keepessence.app?" (measured on the iOS 27.0 simulator, internal-qa#155): a result made from
    such a value holds it, a variable set to such a result holds it, and so does EVERYTHING made
    inside an If that looks at such a value, a file read there included. A variable that holds
    it anywhere counts as holding it everywhere (the order of the actions is not followed), so
    this says "can" for more than what really happens, never for less.

    Returns (the names of the variables, the UUIDs of the actions) that can hold it; an action
    that stands inside such an If is among them."""
    def named(value):
        if isinstance(value, dict):
            if value.get("Type") == "Variable" and "VariableName" in value:
                yield "variable", value["VariableName"]
            elif value.get("Type") == "ActionOutput":
                yield "result", value["OutputUUID"]
            elif value.get("Type") == "ExtensionInput":
                yield "input", None
            for inner in value.values():
                yield from named(inner)
        elif isinstance(value, (list, tuple)):
            for inner in value:
                yield from named(inner)

    names, results = set(), set()

    def holds(params):
        return any(kind == "input" or (kind == "variable" and name in names) or (kind == "result" and name in results)
                   for kind, name in named(params))

    def follow(nodes, inside):
        for kind, action, parts in nodes:
            params = action["WFWorkflowActionParameters"]
            name = action["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.")
            if kind == "action":
                if inside or name in ("getclipboard", "takescreenshot") or holds(params):
                    if name == "setvariable":
                        names.add(params["WFVariableName"])
                    else:
                        results.add(params["UUID"])
            else:
                looks = inside or (kind == "conditional" and holds(params))
                for _, inner, _ in parts:
                    follow(inner, looks)

    nodes, before = blocks(actions), None
    while before != (len(names), len(results)):
        before = (len(names), len(results))
        follow(nodes, False)
    return names, results


# A Chinese character, or a mark only Chinese writing uses. (U+3000, the wide blank after an address,
# is none: both languages have it there.)
CHINESE = re.compile("[\u3400-\u4dbf\u4e00-\u9fff「」『』，。：；！？、《》（）]")
# What a person can read that follows the phone's language: everything in SAY, and these pairs.
PAIRS = {
    "menu_title": (MENU_TITLE, MENU_TITLE_EN), "menu_continue": (MENU_GO, MENU_GO_EN), "menu_skip": (MENU_SKIP, MENU_SKIP_EN),
    "key_note": (KEY_NOTE, KEY_NOTE_EN), "device_name": (DEVICE_NAME["zh"], DEVICE_NAME["en"]),
    "ask_title": (ASK_TITLE, ASK_TITLE_EN), "ask_clipboard_line": (ASK_CLIP, ASK_CLIP_EN), "ask_option_clipboard_link": (MENU_LINK, MENU_LINK_EN),
    "ask_option_screen": (MENU_SCREEN, MENU_SCREEN_EN), "ask_option_cancel": (MENU_CANCEL, MENU_CANCEL_EN),
}
# What is written into the shortcut and cannot follow the language: both lines together, Chinese first.
TOGETHER = {"comment_how_to_change": (HOW_TO_CHANGE, HOW_TO_CHANGE_EN), "description": (ABOUT, ABOUT_EN)}


def spoken(actions):
    """The keys of SAY and PAIRS a build can show: found by their Chinese and English standing together as `pick`
    writes them, or (menus) each in its own menu."""
    texts = {text for action in actions for text in strings(action["WFWorkflowActionParameters"])}
    used = [key for key, (zh, en) in SAY.items() if zh + BOTH + en in texts]
    used += [key for key, (zh, en) in PAIRS.items() if zh + BOTH + en in texts or any(zh in text for text in texts) and any(en in text for text in texts)]
    return used


def box_table(variant="release"):
    """Every sentence this build can show, in both languages, as a table for the tester to tick (c7446734014)."""
    used = spoken(build(variant=variant)["WFWorkflowActions"])
    rows = ["| key | 中文 | English |", "| --- | --- | --- |"]
    for key in used:
        zh, en = SAY.get(key) or PAIRS[key]
        rows.append("| `" + key + "` | " + zh.replace("\n", "<br>") + " | " + en.replace("\n", "<br>") + " |")
    for key, (zh, en) in TOGETHER.items():
        rows.append("| `" + key + "` (both lines together) | " + zh + " | " + en + " |")
    return rows


def check(workflow, variant, pinned=None, banner_title=None):
    """What must hold for a build to be written. Returns the lines of the report; raises on a failure."""
    actions = workflow["WFWorkflowActions"]
    kinds = {}
    for action in actions:
        kind = action["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.")
        kinds[kind] = kinds.get(kind, 0) + 1
    problems = []
    # Exactly one "Show Notification" in either shortcut, the banner (internal-qa#152 c7450091911);
    # none at all when the banner is switched off.
    if kinds.get("notification", 0) != (1 if BANNER else 0):
        problems.append(f"notification = {kinds.get('notification', 0)}, must be {1 if BANNER else 0}")
    by_uuid = {action["WFWorkflowActionParameters"].get("UUID"): action for action in actions}
    fixed = {zh + BOTH + en for key, (zh, en) in SAY.items() if key.startswith("banner_")}
    for index, action in enumerate(actions):
        if not action["WFWorkflowActionIdentifier"].endswith(".notification"):
            continue
        params = action["WFWorkflowActionParameters"]
        # Silent, and a title that is a fixed text of the builder's.
        if params.get("WFNotificationActionSound") is not False:
            problems.append("the banner is not silent")
        if params.get("WFNotificationActionTitle") != (BANNER_TITLE if banner_title is None else banner_title):
            problems.append(f"the banner's title is not the builder's fixed text: {params.get('WFNotificationActionTitle')!r}")
        # Its words are one variable, and everything that variable is ever set to is nothing or one
        # of the fixed sentences in the phone's language. This asks for more than iPhone does (it
        # asked nothing even for a shared address shown in a notification, 27.0 simulator,
        # internal-qa#152 c7450911156): no word of what a run was handed, of a file or of an
        # answer can be the banner's.
        if params.get("WFNotificationActionBody") != text("\ufffc", variable("横幅句")):
            problems.append("the banner's words are not the one variable 横幅句")
        for setter in actions:
            inner = setter["WFWorkflowActionParameters"]
            if not setter["WFWorkflowActionIdentifier"].endswith(".setvariable") or inner.get("WFVariableName") != "横幅句":
                continue
            made = by_uuid.get(inner["WFInput"]["Value"].get("OutputUUID"))
            kind = made["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.") if made else None
            given = made["WFWorkflowActionParameters"] if made else {}
            if kind == "gettext" and given.get("WFTextActionText") == "":
                continue
            source = by_uuid.get((given.get("WFInput") or {}).get("Value", {}).get("attachmentsByRange", {}).get("{0, 1}", {}).get("OutputUUID")) if kind == "text.replace" else None
            if not (source and source["WFWorkflowActionIdentifier"].endswith(".gettext")
                    and source["WFWorkflowActionParameters"].get("WFTextActionText") in fixed
                    and given.get("WFReplaceTextFind") == text("\ufffc", variable("取")) and given.get("WFReplaceTextReplace") == "$1"):
                problems.append("横幅句 is set to something else than one of the banner's fixed sentences")
        # After it: the one write that says the first banner went through, and the end of the run.
        # No read, no request, no box, no write of the queue (c7450091911, 十条 6).
        after = []
        for later in actions[index + 1:]:
            after.append(later)
            if later["WFWorkflowActionIdentifier"].endswith(".exit"):
                break
        kinds_after = {later["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.") for later in after}
        names_after = {word for later in after for word in strings(later["WFWorkflowActionParameters"]) if word.endswith((".txt", ".jpg"))}
        if not after or not after[-1]["WFWorkflowActionIdentifier"].endswith(".exit"):
            problems.append("the run does not end after the banner")
        if kinds_after - {"conditional", "gettext", "urlencode", "runworkflow", "exit"} or names_after - {f"{BANNER_FILE}.txt"}:
            problems.append(f"after the banner something else than its own mark follows: {sorted(kinds_after)} {sorted(names_after)}")
        # "tried" is written before the banner and nowhere else, "through" after it and nowhere else.
        marks = {word: [at for at, other in enumerate(actions) if other["WFWorkflowActionIdentifier"].endswith(".gettext")
                        and other["WFWorkflowActionParameters"].get("WFTextActionText") == f"{BANNER_MARK} {sequence(REVISION)} {word}"]
                 for word in ("tried", "through")}
        if len(marks["tried"]) != 1 or len(marks["through"]) != 1 or not marks["tried"][0] < index < marks["through"][0]:
            problems.append(f"the banner's mark is not written as tried, banner, through: {marks} around action {index}")
    # One action makes every request: iOS asks about sending once for each action and kind of content.
    if kinds.get("downloadurl", 0) != 1:
        problems.append(f"downloadurl = {kinds.get('downloadurl', 0)}, must be 1")
    # Where the shortcut is offered and what it takes (internal-qa#155 c7447155134).
    if "ActionExtension" not in workflow["WFWorkflowTypes"]:
        problems.append(f"WFWorkflowTypes = {workflow['WFWorkflowTypes']}, ActionExtension is missing")
    if workflow["WFWorkflowInputContentItemClasses"] != ["WFURLContentItem", "WFSafariWebPageContentItem"]:
        problems.append(f"WFWorkflowInputContentItemClasses = {workflow['WFWorkflowInputContentItemClasses']}")
    # Save File: the key, the entrance, the picture. Each one is a question iOS asks.
    if kinds.get("documentpicker.save", 0) != 3:
        problems.append(f"documentpicker.save = {kinds.get('documentpicker.save', 0)}, must be 3")
    # The refuse side never says that something was deleted or that nobody will be asked again.
    for key in ("refusal_count", "refusal_count_tail_one", "refusal_count_tail_many"):
        for sentence, forbidden in zip(SAY[key], (FORBIDDEN_AFTER_REFUSAL, FORBIDDEN_AFTER_REFUSAL_EN)):
            for word in forbidden:
                if word in sentence.lower():
                    problems.append(f"a sentence about a refusal says {word!r}: {sentence}")
    # The approval page's address carries flags only.
    opened = [action for action in actions if action["WFWorkflowActionIdentifier"].endswith(".openurl")]
    if len(opened) != 1:
        problems.append(f"openurl = {len(opened)}, must be 1")
    else:
        address = opened[0]["WFWorkflowActionParameters"]["WFInput"]["Value"]["string"]
        if not re.fullmatch(r"https?://[^/?#]+/approve\?code=￼&from=shortcut&name=[%0-9A-F.a-zA-Z_-]+￼", address):
            problems.append(f"the approval address is not code + from + name + flags: {address}")
    # Between the last read of queue.txt and each write of it nothing waits for a tap: what was
    # read is still what the phone holds when it is written over (internal-qa#155 c7447009201).
    windows = queue_windows(actions)
    for index, waits, net in windows:
        if waits:
            problems.append(f"the write of queue.txt at action {index} can come {waits} tap(s) after the last read")
    # Nothing a run is handed gets to the one request, and (with ADDRESS_KIND off) nothing of
    # it gets to the approval page's address: iOS asks about each of those once for every app
    # that shares, so the second share would not be silent (measured, see `handed`).
    names, results = handed(actions)
    reached = {}
    for kind, allowed in (("downloadurl", False), ("openurl", ADDRESS_KIND)):
        for action in actions:
            if action["WFWorkflowActionIdentifier"].endswith("." + kind):
                params = action["WFWorkflowActionParameters"]
                used = sorted({name for value in strings_and_names(params) for name in [value] if name in names})
                reached[kind] = params["UUID"] in results
                if reached[kind] and not allowed:
                    problems.append(f"what the run is handed can get to {kind}" + (f" through {', '.join(used)}" if used else " (it stands inside a look at it)"))
    # An If that compares ("is", "is not", "contains") compares texts. Its input is a variable that
    # is only ever set to a text, or the result of an action that gives text. A file, a picture,
    # what was handed over: iPhone stops the run there with "Please choose a value for each
    # parameter in this action." Whether such a thing is there is asked with "has any value".
    texts = ("gettext", "text.replace", "urlencode")
    def gives_text(reference, names):
        if reference.get("Type") == "ActionOutput":
            made = by_uuid.get(reference.get("OutputUUID"))
            return bool(made) and made["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.") in texts
        return reference.get("Type") == "Variable" and reference.get("VariableName") in names
    setters = [(action["WFWorkflowActionParameters"]["WFVariableName"], action["WFWorkflowActionParameters"]["WFInput"]["Value"])
               for action in actions if action["WFWorkflowActionIdentifier"].endswith(".setvariable")]
    text_names = {name for name, _ in setters}
    while True:
        not_text = {name for name, reference in setters if not gives_text(reference, text_names)}
        if not not_text & text_names:
            break
        text_names -= not_text
    for index, action in enumerate(actions):
        params = action["WFWorkflowActionParameters"]
        if action["WFWorkflowActionIdentifier"].endswith(".conditional") and params.get("WFControlFlowMode") == 0 and params.get("WFCondition") not in (100, 101):
            reference = params["WFInput"]["Variable"]["Value"]
            if not gives_text(reference, text_names):
                problems.append(f"the If at action {index} compares something that is not always a text: {reference.get('VariableName') or reference.get('OutputName')}")
    # What a run takes as its own (种类 becomes link or image) it takes only where 取新 is 1, and
    # 取新 is put to 0 where the run was handed our own approval page: such a run keeps no record
    # of its own (web#154 c7451699810).
    def kind_set(nodes, inside):
        for kind, action, parts in nodes:
            params = action["WFWorkflowActionParameters"]
            if kind == "action":
                made = by_uuid.get(params.get("WFInput", {}).get("Value", {}).get("OutputUUID")) if isinstance(params.get("WFInput"), dict) else None
                if (action["WFWorkflowActionIdentifier"].endswith(".setvariable") and params.get("WFVariableName") == "种类" and made
                        and made["WFWorkflowActionParameters"].get("WFTextActionText") in ("link", "image") and not inside):
                    problems.append("种类 is set to link or image outside the look at 取新")
                continue
            taking = (kind == "conditional" and params.get("WFCondition") == 4 and params.get("WFConditionalActionString") == "1"
                      and params.get("WFInput", {}).get("Variable", {}).get("Value") == variable("取新"))
            for at, (_, inner, _) in enumerate(parts):
                kind_set(inner, inside or (taking and at == 0))
    kind_set(blocks(actions), False)
    stops = [at for at, action in enumerate(actions) if action["WFWorkflowActionIdentifier"].endswith(".setvariable")
             and action["WFWorkflowActionParameters"].get("WFVariableName") == "取新"
             and (by_uuid.get(action["WFWorkflowActionParameters"]["WFInput"]["Value"].get("OutputUUID")) or {}).get("WFWorkflowActionParameters", {}).get("WFTextActionText") == "0"]
    if len(stops) != 2:
        problems.append(f"取新 is put to 0 in {len(stops)} place(s), must be 2 (the run the page starts, our own approval page)")
    # Two languages, no exception (c7446734014, c7447155134). Class 甲, what follows the phone's
    # language: each sentence has its Chinese and its English, and the English holds no Chinese.
    for key, (zh, en) in {**SAY, **PAIRS}.items():
        if not zh.strip() or not en.strip():
            problems.append(f"{key}: a language is missing")
        if CHINESE.search(en):
            problems.append(f"{key}: the English holds Chinese: {en}")
        if not CHINESE.search(zh) and key not in ("end_row_link",):
            problems.append(f"{key}: the Chinese holds no Chinese: {zh}")
        if sorted(re.findall(r"\{[A-Za-z]+\}", zh)) != sorted(re.findall(r"\{[A-Za-z]+\}", en)):
            problems.append(f"{key}: the two languages do not hold the same things to fill in")
    # Class 乙, written into the shortcut: both lines in one action, Chinese first, no Chinese in the English line.
    comments = [action["WFWorkflowActionParameters"]["WFCommentActionText"] for action in actions if action["WFWorkflowActionIdentifier"].endswith(".comment")]
    for key, (zh, en) in TOGETHER.items():
        if variant == "debug" and key == "description":
            continue
        if f"{zh}\n{en}" not in comments or CHINESE.search(en):
            problems.append(f"{key}: the Chinese line and the English line are not together in one comment")
    # The language is asked of the phone, once. A build that is told it is for tests only.
    probes = [action for action in actions if action["WFWorkflowActionIdentifier"].endswith(".format.date")
              and action["WFWorkflowActionParameters"].get("WFDateFormat") == "EEEE"]
    if len(probes) != (0 if pinned else 1):
        problems.append(f"the language is asked {len(probes)} time(s)" + (" in a build that is told its language" if pinned else ", must be once"))
    # After a box that ends a run only the files that say "this was said once" are written: nothing
    # is read, queue.txt is not written (c7446546656). The one box that does not end its run is the
    # count after 「拒绝」, which stands before the new code is asked for.
    for index, action in enumerate(actions):
        # (显示每一步 shows its own box of what the run did, also before the approval page opens: not checked.)
        if variant == "debug" or not action["WFWorkflowActionIdentifier"].endswith(".alert"):
            continue
        after = []
        for later in actions[index + 1:]:
            after.append(later)
            if later["WFWorkflowActionIdentifier"].endswith(".exit"):
                break
        names = {text for later in after for text in strings(later["WFWorkflowActionParameters"]) if text.endswith((".txt", ".jpg"))}
        kinds_after = {later["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.") for later in after}
        if any(SAY["refusal_count"][0] + BOTH in text for k in range(1, 14) for text in strings(actions[index - k]["WFWorkflowActionParameters"])):
            continue
        if kinds_after & {"documentpicker.open", "downloadurl", "openurl", "alert", "choosefrommenu"} or names - {f"{MARK_WAITING}.txt", f"{MARK_DEFAULT}.txt"}:
            problems.append(f"after the box at action {index} something else than the said-once files follows: {sorted(kinds_after)} {sorted(names)}")
    report = [f"{variant}: {len(actions)} actions; notification = {kinds.get('notification', 0)}; "
              f"documentpicker.save = {kinds.get('documentpicker.save', 0)}; openurl = {len(opened)}; "
              f"downloadurl = {kinds.get('downloadurl', 0)}; alert = {kinds.get('alert', 0)}; choosefrommenu (menus) = "
              f"{sum(1 for a in actions if a['WFWorkflowActionIdentifier'].endswith('choosefrommenu') and a['WFWorkflowActionParameters'].get('WFControlFlowMode') == 0)}"]
    report += [f"{variant}: queue.txt written at action {index}: waits={waits} net={net}" for index, waits, net in windows]
    report.append(f"{variant}: what the run is handed can get to the request: {'yes' if reached.get('downloadurl') else 'no'}; "
                  f"to the approval page's address: {'yes' if reached.get('openurl') else 'no'}")
    report.append(f"{variant}: WFWorkflowTypes = {workflow['WFWorkflowTypes']}; WFWorkflowInputContentItemClasses = {workflow['WFWorkflowInputContentItemClasses']}")
    used = spoken(actions)
    unused = [key for key in SAY if key not in used]
    report.append(f"{variant}: sentences in two languages: {len(SAY) + len(PAIRS)} checked, {len(used)} can be shown by this build, "
                  f"{len(TOGETHER) - (variant == 'debug')} written with both lines together; in the table and not built: {', '.join(unused) or 'none'}")
    if pinned:
        report.append(f"{variant}: TEST ONLY: this build does not ask the phone for its language, it is told {pinned}. Never signed, never leaves this Mac.")
    if banner_title is not None:
        report.append(f"{variant}: TEST ONLY: the banner's title is {banner_title!r}, not the builder's {BANNER_TITLE!r}. For a picture on this Mac's simulator only.")
    if problems:
        raise ValueError(f"{variant}: " + "; ".join(problems))
    return report


def differences(a, b, path=""):
    """Where two builds differ: (place, the first one's value, the second one's value). A text with
    variables in it is compared as its words and its variables in order, not by where in the text
    each variable stands (a longer host moves them all)."""
    def tokens(value):
        return isinstance(value, dict) and set(value) == {"string", "attachmentsByRange"}
    if tokens(a) and tokens(b):
        def in_order(value):
            return [ref for _, ref in sorted(value["attachmentsByRange"].items(), key=lambda item: int(item[0][1:].split(",")[0]))]
        yield from differences(a["string"], b["string"], f"{path}/string")
        yield from differences(in_order(a), in_order(b), f"{path}/variables")
    elif isinstance(a, dict) and isinstance(b, dict):
        for key in sorted(set(a) | set(b)):
            yield from differences(a.get(key), b.get(key), f"{path}/{key}")
    elif isinstance(a, list) and isinstance(b, list) and len(a) == len(b):
        for index, (one, other) in enumerate(zip(a, b)):
            yield from differences(one, other, f"{path}[{index}]")
    elif a != b:
        yield path, a, b


# https://keepessence.app/ios/latest.json says which signed pair is in public/ios. The install page
# reads it, and from r8 the shortcut's own update check. The date and the notes are written here by
# hand with each revision; the sizes and SHA-256 are always read from the signed files themselves.
# The iCloud share link is the one thing nothing here can work out: a person copies it in Shortcuts
# ("Copy iCloud Link") and puts it in ios/icloud-link.txt; with no such file latest.json has no `icloud`.
LATEST_SCHEMA = 1
ICLOUD_LINK = Path(__file__).with_name("icloud-link.txt")
ICLOUD = r"https://www\.icloud\.com/shortcuts/[0-9A-Za-z]+"
RELEASED = "2026-12-06"
NOTES = {
    "zh": ["没存完的会自己补上：下次存东西时一起存进去。"],
    "en": ["Anything that could not be saved goes in with the next thing you save."],
}


def icloud_link(file=ICLOUD_LINK, revision=REVISION):
    """The iCloud share link of 「存入 KeepEssence」 as `file` gives it, or None when there is no such
    file. The file is one line, the revision the link was made from and the link: `r7.4 https://www.icloud.com/shortcuts/…`.
    A link shares the shortcut as it was when the link was made, so each revision needs a new one;
    the revision in the file is how a link left over from the revision before is caught."""
    if not file.is_file():
        return None
    words = file.read_text(encoding="utf-8").split()
    if len(words) != 2 or not re.fullmatch(ICLOUD, words[1]):
        raise ValueError(f"{file} must be one line, the revision and the link: "
                         f"{revision} https://www.icloud.com/shortcuts/… (delete the file when there is no link)")
    if words[0] != revision:
        raise ValueError(f"{file} holds the link made from {words[0]}, not from {revision}: "
                         f"copy a new iCloud link from Shortcuts, or delete the file")
    return words[1]


def latest(folder, revision=REVISION, link_file=ICLOUD_LINK):
    """What latest.json says about the two signed files in `folder` (public/ios)."""
    def signed(name):
        file = folder / f"{name}.shortcut"
        data = file.read_bytes()
        # A signed shortcut is an Apple Encrypted Archive; the unsigned build is a binary plist.
        if data[:4] != b"AEA1":
            raise ValueError(f"{file} is not a signed shortcut (sign it first, see ios/README.md)")
        return {"path": f"/ios/{name}.shortcut", "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
    link = icloud_link(link_file, revision)
    return {
        "schema": LATEST_SCHEMA,
        "revision": revision,
        "seq": sequence(revision),
        "released": RELEASED,
        "release": signed(RELEASE_NAME),
        "debug": signed(DEBUG_NAME),
        # Optional, and written exactly as given: without it the install button downloads the file.
        **({"icloud": link} if link else {}),
        "notes": NOTES,
    }


def latest_text(folder, revision=REVISION, link_file=ICLOUD_LINK):
    """latest.json as it is written: UTF-8, names not escaped, the same bytes for the same files."""
    return json.dumps(latest(folder, revision, link_file), ensure_ascii=False, indent=2) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("output", type=Path)
    parser.add_argument("--revision", choices=(REVISION,), default=REVISION)
    parser.add_argument("--variant", choices=("release", "silent", "debug"), default="release",
                        help=f"release (silent is the same): 「{RELEASE_NAME}」, the daily one; debug: 「{DEBUG_NAME}」")
    parser.add_argument("--origin", default=PRODUCTION, help="HTTPS origin of the approved KeepEssence environment")
    parser.add_argument("--test-host", metavar="ORIGIN",
                        help="TEST ONLY, never for a user: build for a stand-in on this Mac (http://127.0.0.1:<port>) and print "
                             "every place where this build differs from the one for --origin")
    parser.add_argument("--pin-language", choices=("zh", "en"),
                        help="TEST ONLY, never for a user: the build does not ask the phone for its language and takes this one")
    parser.add_argument("--banner-title", metavar="TEXT",
                        help="TEST ONLY, with --test-host: another title for the banner than the builder's fixed one, for a picture")
    parser.add_argument("--box-table", action="store_true",
                        help="Build nothing: print every sentence the build can show, Chinese and English, as a table")
    parser.add_argument("--latest", action="store_true",
                        help="Build nothing: write latest.json (the output) for the two signed files in the same folder")
    parser.add_argument("--check", action="store_true",
                        help="With --latest, write nothing: fail unless latest.json already says what the signed files are")
    parser.add_argument("--icloud-link", type=Path, default=ICLOUD_LINK, metavar="FILE",
                        help="With --latest: the file that gives the iCloud share link (default ios/icloud-link.txt; "
                             "no such file, no `icloud` in latest.json)")
    args = parser.parse_args()
    if args.check and not args.latest:
        parser.error("--check goes with --latest")
    if args.icloud_link != ICLOUD_LINK and not args.latest:
        parser.error("--icloud-link goes with --latest")
    if args.latest:
        if args.variant != "release" or args.origin != PRODUCTION or args.test_host:
            parser.error("--latest describes the signed pair as it is; it takes no --variant, --origin or --test-host")
        try:
            wanted = latest_text(args.output.parent, args.revision, args.icloud_link)
        except (OSError, ValueError) as problem:
            sys.exit(f"latest.json not written: {problem}")
        if not args.check:
            args.output.write_text(wanted, encoding="utf-8")
        elif not args.output.is_file() or args.output.read_text(encoding="utf-8") != wanted:
            sys.exit(f"{args.output} does not say what the signed files in {args.output.parent} are; "
                     f"run: python3.11 ios/build.py --latest {args.output}")
        sys.exit(0)
    parsed = urlsplit(args.origin)
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username is not None or parsed.password is not None or
            parsed.path not in ("", "/") or parsed.query or parsed.fragment or any(c.isspace() for c in args.origin)):
        parser.error("--origin must be an HTTPS origin with no account information, path, query or fragment")
    if args.test_host and not re.fullmatch(r"http://127\.0\.0\.1:[0-9]{2,5}", args.test_host):
        parser.error("--test-host is a stand-in on this Mac only: http://127.0.0.1:<port>")
    if args.pin_language and not args.test_host:
        parser.error("--pin-language goes with --test-host: a build that is told its language is for a stand-in on this Mac only")
    if args.banner_title is not None and not args.test_host:
        parser.error("--banner-title goes with --test-host: a build with another banner title is for a stand-in on this Mac only")
    variant = "release" if args.variant == "silent" else args.variant
    if args.box_table:
        print("\n".join(box_table(variant)))
        sys.exit(0)
    formal = build(args.origin.rstrip("/"), variant, args.revision)
    try:
        print("\n".join(check(formal, variant)))
    except ValueError as problem:
        sys.exit(f"not built: {problem}")
    workflow = formal
    if args.test_host:
        workflow = build(args.test_host, variant, args.revision, args.pin_language, args.banner_title)
        special = bool(args.pin_language) + (args.banner_title is not None)
        print("\n".join(check(workflow, variant, args.pin_language, args.banner_title)[-1 - special if special else len(formal["WFWorkflowActions"]):]))
        print(f"TEST ONLY build for {args.test_host}. Places where it differs from the build for {args.origin}:")
        seen = 0
        # A build that is told its language is compared with the formal build told the same: the host is still the only difference.
        reference = build(args.origin.rstrip("/"), variant, args.revision, args.pin_language, args.banner_title) if special else formal
        for place, formal_value, test_value in differences(reference, workflow):
            seen += 1
            print(f"  {place}\n    formal: {formal_value!r}\n    test:   {test_value!r}")
            # The only difference allowed is the origin itself, wherever it is written.
            same = isinstance(formal_value, str) and isinstance(test_value, str) and (
                formal_value.replace(args.origin.rstrip("/"), "￼") == test_value.replace(args.test_host, "￼")
                or formal_value.replace(re.escape(args.origin.rstrip("/")), "￼") == test_value.replace(re.escape(args.test_host), "￼"))
            if not same:
                sys.exit("not built: the test build differs from the formal one in more than the host")
        print(f"  {seen} places, each one the host and nothing else.")
    args.output.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
