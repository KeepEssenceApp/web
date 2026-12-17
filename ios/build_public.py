#!/usr/bin/env python3
"""Build 「存入 KeepEssence」 as the shortcut that saves where the person is, one file for everybody (r8.4,
mark `in-place`; internal-qa#196). NOT published: public/ios holds the one that saves through the page
(ios/build_web.py, r7.8), and this script does not write latest.json.

The build before this one (r8.2) took the save code by an import question, was published for parts of one
day (2026-12-14, web#302) and taken back: iOS 27.0 does not add a shortcut that has an import question. Its
signed file is kept beside this script as in-place-r8.2.signed.shortcut, and its builder is this script as
it was at web `2cb46dc`; see ios/README.md. This build asks nothing when it is added.

The build before this one (r8.3) was in public/ios once, for one test window (2026-12-15, web#349,
v1.57.0, about ten minutes on the site), and was taken back: on the 12 Pro (iOS 27.0) it was added, but
its first run in the Shortcuts app did not end and nothing was connected (internal-qa#196 c7716419589).
The signed file that was out is kept beside this script as in-place-r8.3.signed.shortcut, and its builder is
this script as it was at web `d0b0622`. The half of this script that writes latest.json was taken out with
it (web `132837d`), was back for r8.4 as it was in web `26c3ff1` (web `0859516`) and is out again; see
ios/README.md.

This build (r8.4) is the one after r8.3, for the sixth test window (KE v2 cto, internal-qa#196
c7767817641). It is r8.3, action for action, but for the two changes said of r8.4 further down, 甲 and 乙:
each is against one of the two things the first run of r8.3 may not have come back from. Both are in it,
because nothing that was read on a phone tells the two apart: the four one-action pieces 「KE 诊 2a–2d」
that were to say which one it is were never added to a phone. Neither was this build before it was signed.

It was in public/ios for that window and the one after it (2026-12-17, web#402, v1.61.0, on the site for
about ten and about twenty minutes; v1.62.0 holds it too) and was taken back (web `fb30772`). On the 12 Pro
(iOS 27.0) it was added from the Files app and its first run connected the phone; what did not work was
the install page, which ran it by a name the library did not have (internal-qa#196 c7787813767). The
signed file that was out is kept beside this script as in-place-r8.4.signed.shortcut.

It is the personal piece of web `59b5d4f3` (r8.0, ios/build_inplace.py as it was at that commit), whole:
what is looked at, what is saved, the requests, the one notification and every sentence of that piece,
action for action. The things below are not that piece's, and nothing else is:

  1. Where the credential is. The personal piece was built for one person, with that person's credential
     written into its first action. This file is the same for everybody and holds none: each run reads
     the save code of the person's own account from one small file in the Shortcuts folder of iCloud
     Drive (no location is named, which is that folder: the way r5 to r7.4 read and wrote there).
     The file is this device's own: its name is FILE_STEM, the device's name and FILE_END. That folder
     is one for all the devices of an Apple account, and two of them may be signed in to two
     KeepEssence accounts: with one file for all, the second device would save into the first one's
     account (KE v2 cto, 2026-12-14). So each device is connected once, and a device that has no file
     of its own is not connected: no other device's file is read. (r5 to r7.4 named their files after
     the device for the same reason, with the same two actions.)
     A shortcut that is run where the person is reads a file in that folder without coming to the front
     (12 Pro, iOS 27.0, twice: internal-qa#196 c7689053810; a file whose name was written out, not one
     named after the device); a file in "On My iPhone" it does not (internal-qa#132 c7458356677).
     Blanks and line ends at the two ends of what the file holds are taken off. The code goes to one
     place only, the Authorization header of the requests to this site.
  2. How the code gets there. The install page puts the save code on the clipboard. A run that was handed
     nothing reads the clipboard, as the old piece does; when what was copied is a save code by its
     shape, and not the one the file holds, the run writes it to this device's file and says so (r8.4,
     change 乙: in an alert, see below; r8.3: in the one notification), and does nothing else: nothing is sent,
     and the screen is not taken. That is the run
     the page asks for after the shortcut was added (a tap on it in the Shortcuts app, where nothing is
     handed over). A save code on the clipboard is never saved as a text: when it is the one the file
     holds already, it is passed over as the old piece passes over what looks like a password, and the
     screen is taken.
  3. Without a credential (no file, or a file that does not hold a save code by its shape). The piece says
     so in the one notification, and what to do. It does not read what was handed over, does not take the
     screen, sends nothing, saves nothing, opens no page. When nothing was handed over it reads the
     clipboard, for the save code of point 2 and nothing else.
  4. One sentence. When the credential no longer works, the old piece asked the person to tell us. Whoever
     got this file from the site has nowhere to tell: this piece says to go back to the install page.
  5. What it is offered for (r8.4, change 甲; r8.3 was as the old piece here). The old piece is offered in the
     share sheet and is set to "Receive What's On Screen". This one is offered in the share sheet only
     (RECEIVES). A shortcut with that setting that is started with nothing handed over, as a tap on it in
     the Shortcuts app starts it, asks the system for what is on the screen before its first action runs
     (WorkflowKit of iOS 27.0, 24A434: -[WFWorkflowController _run], resolveWorkflowInputWithCompletion:,
     getOnScreenContentForInputContentClasses:completionHandler:, and no time limit was seen there). The
     run that connects the device is such a run. Whether that question is what does not come back on the
     12 Pro was to be said by 「KE 诊 2b」 against 「2a」 (internal-qa#196 c7718975768), which were never
     run: the change is in the piece without that reading, and nothing read on a phone says it is needed.
     What it costs: at a direct press (Back Tap, the Action Button) with a web page in front, the old
     piece and r8.3 are handed that page and save its address. This one is handed nothing there, as in
     any other app: it goes by the clipboard, and with nothing copied it saves the screen. A link sent
     through the share sheet is saved as before. KE v2 用户体验 took that cost on one condition, which is
     why the sentences of SAVED are as they were: the sentence after the save says which of them was saved
     (internal-qa#196 c7770326788).

And one thing for a phone that has no iCloud Drive. There the first action that names the file ends the
run with a box of the system's own ("Location Doesn't Exist", iOS 27.0 simulator: internal-qa#132
c7457807604; not yet seen on a phone), and the piece cannot say anything. For such a phone the first action
of the piece is a Text that is empty in the file (the box): when a save code was put into it by hand, in
the editor, the piece goes by that code and touches no file at all, neither to read nor to write. Nothing
asks for that when the shortcut is added, and the install page does not ask for it either.

And one thing for the run that connects (r8.4, change 乙; r8.3 said every sentence in the notification).
That run is started in the Shortcuts app, by a tap on the piece there. (The install page does not run the
piece: its "Connect" puts the save code on the clipboard again and opens the Shortcuts app, naming no
piece, and the person taps the piece there. Until web#417 it ran the piece by its name, which a library
does not have: the name there follows the name of the file that was downloaded, internal-qa#196
c7787813767.) The question 「KE 诊 2c」 against 「2a」 was to answer is whether Show Notification comes back at
all in a run that is started there on iOS 27.0 (internal-qa#196 c7718975768). They were never run: the
change is in the piece without that reading, and nothing read on a phone says it is needed. Here the run
that keeps a save code says its sentence in an alert (Show Alert, a box of the system's: the piece's name above it, the
sentence, one button and no Cancel; ALERT), right after the file was written and the clipboard emptied, or
after the file was not written, and the notification at the end is not run in that run (说 is "1"). Every
other run says its sentence in the notification, as r8.3 does. Show Alert is the action r5 to r7.4
showed their alerts with (ios/build.py), parameter for parameter; it was never run in this piece on a phone.
Known, and left: a run that is started in the Shortcuts app for anything else (to try the piece once it
is connected, or without a save code on the clipboard) still ends in the notification.

The clipboard, read again: two drafts of r8.5 beside r8.4, behind one switch (`--clipboard`). r8.4 was in
public/ios once more, for the eighth test window (2026-12-17, web#420, v1.63.0, on the site from 16:47 to
17:03 AEDT; taken back from main by web#431). On the 12 Pro (iOS 27.0) the phone was connected; the first
save did not go the link's way. A link was copied in Safari's share sheet, the piece was run in the
Shortcuts app, and it took the screen (internal-qa#196 c7796649168: the box of the system's said
"2 text items and 1 image", and was not allowed). The piece reads the clipboard with two actions, Get
Clipboard and the Replace Text that takes the blanks off its two ends, and asks everything of that one
text: where it holds no character, the piece takes it that nothing was copied (c7797348408). What Get
Clipboard gave in that run was not read on the phone, so why the text was empty is not known. KE v2 cto's
ruling (2026-12-17): r8.5 reads the clipboard another way; which of the two below it is, is chosen once
the phone has been read; until then this script builds r8.4 unless it is told otherwise.

    --clipboard r8.4   The default. r8.4 as it was signed, byte for byte (R84_UNSIGNED).
    --clipboard urls   Draft (i). Where what was copied gives no text, Get URLs from Input is asked once
                       more, handed the clipboard itself. Exactly one public web address is saved as the
                       link that was copied, with that sentence (an address of this site's own pages is not
                       saved, as everywhere); anything else is as in r8.4, the screen. 20 actions more,
                       550: r8.4's If on whether what was copied holds any character had no Otherwise, and
                       they are that Otherwise. No action of r8.4 is another. It is for a phone that gives
                       no text for what was copied, and gives its address to an action that asks for one.
    --clipboard text   Draft (ii). A Text that holds the clipboard, and nothing beside it, stands between
                       Get Clipboard and that Replace Text, as the piece reads the device's file and the
                       picture's hash. 1 action more, 531; r8.4's Replace Text is handed that Text. It is
                       for a phone that gives no text where an action is handed the clipboard as it is, and
                       gives it where a Text holds it.

Both call themselves r8.5 in the comment (its first line; not a word of it is another), and nothing else
of the piece is another: the sentences, the run that connects, the alert, the requests. Neither was run on
a phone or a simulator, neither is signed, and neither is the build this script signs unless it is told
(`--clipboard`). The self-test runs each of the three builds through every case, and through clipboards
that hold several things of several kinds, on stand-in phones that read an address that has no text beside
it each way (Clipboard): on the phone that gives nothing for it where r8.4 asks, r8.4 takes the screen, as
the 12 Pro did. Not known, and settled only on a phone: which of those phones an iPhone is; what Get URLs
from Input does when it is handed a clipboard that holds nothing (draft (i) asks it there, in front of the
screen); what a Text makes of a picture or a file that was copied (draft (ii) asks it there). For a page
that the share sheet hands over, Get URLs from Input found nothing when it was handed the input itself and
not a text of it (docs/pitfalls.md; ios/build_web.py hands it a text): draft (i) hands it the clipboard
itself all the same, because a text of the clipboard is what gave nothing.

What the piece does, top to bottom:

  1. The box, and what is left of it without the blanks at its two ends. A save code there: that is the
     credential. Else: the device's name is asked for, the file named after it is read, and what it
     holds, its two ends trimmed, is the credential (or is not one). The old piece's first action, a
     Text, holds it; nothing else in the piece does.
  2. What is saved. Something was handed over (the share sheet; r8.4 change 甲: no longer the page on the
     screen at a direct press): that address, and nothing else is looked at. Nothing was handed over: the
     clipboard, when it is one web address, or one web address with at most BESIDE_MAX characters around it (the
     address is saved, the words around it are not sent); else the clipboard as text, whole; else, with
     an empty clipboard, the screen. An address of this site's own pages is not saved. A clipboard that
     looks like a password or a code is passed over as if nothing had been copied: the screen is taken
     instead and the notification says both.
  3. The save: POST /v1/items (`link`, `text` or `image`), with a new Idempotency-Key for each run. The
     screen goes through POST /v1/assets, PUT to the address that came back and POST …/complete first.
     Every request is made by ONE Get Contents of URL action, so the run is a loop of at most four turns.
     The picture is never written to a file.
  4. One notification, the last action but for the End of the If it stands in: which kind was saved, or
     that nothing was saved and why. The run that kept a save code, or tried to, has said its sentence in
     the alert and does not come here.

It reads one file and writes that one file, the device's own, never runs itself, opens no page and no
other app, and shows no menu and one alert of its own, in the run that connects. Every operation it
calls is `x-tier: save` in the contract.

    python3.11 ios/build_public.py --self-test          # the old piece and this one, case by case: all three builds
    python3.11 ios/build_public.py <folder>             # the unsigned build, to read: it holds no credential
    python3.11 ios/build_public.py --sign <folder>      # signed for anyone, by Apple (macOS, `shortcuts sign`)
    python3.11 ios/build_public.py --read <file>        # what an unsigned build asks on import, and holds; which build it is
    … --clipboard r8.4 | urls | text                    # with <folder> or --sign: which of the three is built (r8.4 when not said)

The old piece is in this folder as its builder wrote it with a placeholder where the credential went
(OLD_PIECE; `git archive 59b5d4f3 ios contract`, then `ios/build_inplace.py --template`): the self-test
holds this build against it action by action and runs both through every case of the old self-test."""
import argparse
from contextlib import contextmanager
import copy
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import secrets
import subprocess
import sys
import unicodedata

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
# One copy of each. From the earlier builder: the way a text with references is written, the reading of the
# core's answers, and the action list builder.
from build import Shortcut, attachment, compose, error, field, json_string, result, text, variable  # noqa: E402
# From the personal piece's builder, each as it was at `59b5d4f3` and is today: the patterns for what is
# looked at, the limits, the reading of the contract, and the two walks through a parameter. A change to
# one of them there changes this piece, and the self-test says so (the old piece no longer stands in it).
from build_inplace import (  # noqa: E402
    AROUND, ASSET, BESIDE_MAX, CREDENTIAL, ENTRY, IN_TEXT, INPUT, INPUT_CLASSES, ITEM, LONG_EDGE, MORE, NEAR, ONE_LINK, OVER, QUALITY, SHA256,
    TEXT_MAX, TRIM, TYPES, UPLOAD_URL, Picture, grouped, literals, over, own_pages, picture_limit, references, secret_rules, starts_of)
from signature import certificates, for_anyone, signed_how  # noqa: E402

PRODUCTION = "https://keepessence.app"
# The name the published file is imported under, as the site's download address is written for it.
NAME = "存入 KeepEssence"
MARK = "in-place"
# Named by KE v2 cto (internal-qa#196 c7767817641): r8.4, which latest.json said as 804 while it was out.
REVISION = "r8.4"
# How the piece reads the clipboard: the build switch (`--clipboard`), and what the piece is called under
# each. Two drafts of r8.5 stand beside r8.4 until one of them is chosen (KE v2 cto, 2026-12-17, after the
# eighth test window; see "The clipboard, read again" at the head of this script):
#   AS_IT_WAS   r8.4, action for action and byte for byte: Get Clipboard is handed, as it is, to the Replace
#               Text that takes the blanks off its two ends, and everything is asked of that one text.
#   BY_URLS     r8.5 draft (i): r8.4, and where that text holds no character, Get URLs from Input is asked
#               for what was copied; exactly one public web address goes the way of a link that was copied.
#   IN_A_TEXT   r8.5 draft (ii): r8.4, with a Text that holds the clipboard between Get Clipboard and that
#               Replace Text.
AS_IT_WAS, BY_URLS, IN_A_TEXT = "r8.4", "urls", "text"
# r8.4's unsigned build, as it was signed (web `a5870af`): its bytes and their sha256. The build that reads the
# clipboard AS_IT_WAS is that file, and the self-test says so.
R84_UNSIGNED = (60163, "4e6166777d72949bbf0d3426921996b8fe54b2fc9180a1ca355db236857a7a7b")
REVISIONS = {AS_IT_WAS: REVISION, BY_URLS: "r8.5", IN_A_TEXT: "r8.5"}
# The actions a draft adds to r8.4 take UUIDs under a name of the draft's own (as ADDED is r8.3's and SPOKEN
# is r8.4's), so that every action of r8.4 is in the draft under the UUID it has in r8.4.
AGAIN = {BY_URLS: "clipboard-urls", IN_A_TEXT: "clipboard-text"}
# The piece whose actions these are. Every action of that piece is here under the UUID it had there: the
# ones this piece adds (ADDED) take UUIDs of their own and do not count as positions (Shortcut.added()).
FROM_REVISION, FROM_COMMIT = "r8.0", "59b5d4f3b62e2bddc89fa030c1bd9ed8ee3ea7bd"
OLD_PIECE = Path(__file__).with_name("in-place-r8.0.template.shortcut")
OLD_PIECE_SHA256 = "fd5420d9a49798f3df2db646c0b0caa9ac7e64a6668b6fcbdd285916ed02ad34"
# What stood in the old piece's first action when it was built to be looked at.
OLD_PLACEHOLDER = "【这里不是凭据：出件时由 build_inplace.py 填入】"
ADDED = "cloud"
# What the piece is offered for (WFWorkflowTypes). The old piece's and r8.3's: the share sheet, and what is
# on the screen (TYPES). This piece's (r8.4, change 甲): the old piece's without ON_SCREEN, which is the
# share sheet alone. See point 5 at the head of this script for why, and for what it costs.
ON_SCREEN = "ReceivesOnScreenContent"
RECEIVES = [kind for kind in TYPES if kind != ON_SCREEN]
# Where a reference stands in a text, as the Shortcuts editor writes one.
OBJ = chr(0xFFFC)

# The one file the piece reads and writes: the save code, alone, as text. No location goes with the name in
# either action, which is the Shortcuts folder of iCloud Drive (as r5 to r7.4 read and wrote there, web
# `35aa221c`, and as the measuring piece 「KE 量 3」 was read on the 12 Pro). The person can see it in the
# Files app.
# One file for each device, never one for all (KE v2 cto, 2026-12-14, internal-qa#196 c7691041691): that
# folder is the same folder on every device of one Apple account, and the 12 Pro that is tested with and
# its owner's own phone are two such devices signed in to two KeepEssence accounts. The file's name is
# FILE_STEM, the name of the device as the system gives it (Get Device Details, "Device Name"), and
# FILE_END. In the device's name every character that is not a letter, a digit, ".", "_" or "-" becomes
# "_" (NOT_IN_A_NAME): a "/" would name a folder. Both, the action and the pattern, are the ones r5 to r7.4
# named their files with, on phones (web `35aa221c`, ios/build.py). The name is put together once, into
# the variable 档, and the three actions that name the file (reading it, naming what is written, writing
# it) are handed 档 and nothing else. Known, and left: two devices of one Apple account that have the
# same name share the file; a device that is given another name has no file under it and is connected
# again (the file under the old name stays where it is).
FILE_STEM, FILE_END = "KeepEssence-save-code-", ".txt"
NOT_IN_A_NAME, IN_ITS_PLACE = r"[^\p{L}\p{N}._-]", "_"
# What the piece asks the system for: one detail, the name. Parameter for parameter as r5 to r7.4 wrote it.
DEVICE = {"WFDeviceDetail": "Device Name"}


def file_of(device):
    """The name of the file of the device that is called `device`, as the piece puts it together. (Python's
    `re` does not know the pattern's classes: the same is asked here of each character's category.)"""
    kept = "".join(c if unicodedata.category(c)[0] in "LN" or c in "._-" else IN_ITS_PLACE for c in device)
    return f"{FILE_STEM}{kept}{FILE_END}"


# A device credential and nothing else: what the piece must hold, once the blanks and line ends at the two
# ends are off (TRIM), to go on; and what the clipboard must be to be written to the file. A blank inside it, a
# second line, a web address, an empty text: not a credential, nothing of it is sent, and it is not kept.
CREDENTIAL_WHOLE = rf"\A{CREDENTIAL}\z"
# Asked of one text that is the credential the piece holds, a line end, and what was copied: the two are
# the same save code. (One fixed pattern: what an If compares a text with is never a reference here.)
SAME = rf"\A({CREDENTIAL})\n\1\z"
# Asked for the asset, the upload, the completion, the item: the most one run sends.
TURNS = 4

# What the one notification can say. KE v2 cto's and 用户体验's words (2026-12-07): the four "saved"
# sentences, and the table of the ones for a save that did not go through. An answer that is none of the
# cases named here falls to "failed": the piece does not guess.
SAVED = {"page": "网页链接已存入", "copied-link": "剪贴板里的链接已存入", "copied-text": "剪贴板里的文字已存入",
         "screen": "截屏已存入",
         # The screen, taken because what was copied looks like a password or a code: one notification says both.
         "screen-not-secret": "剪贴板里的像是密码或验证码，没有存它。截屏已存入"}
# The three sentences below are KE v2 用户体验's, final (internal-qa#196 c7691112777), word for word. They
# name no button of the site, only where to go: 「设置」 and 「账户」 are names in the site's navigation, and
# a change to either of those two names is a new signature of this file first (用户体验, the same comment).
# No page of the product is called "the install page", which is what the draft before said.
# Chinese only, as every sentence of the old piece.
# A run without a credential.
NOT_CONNECTED = "还没接上 KeepEssence，这次没存上。你要存的东西还在原处。打开 KeepEssence，在「设置」的「账户」里接一次，再存就行。"
# The save code was written to this device's file. "这部手机": the file is this device's own, and the
# shortcut reaches the person's other devices by itself, not connected.
CONNECTED = "接上了。这部手机以后在哪儿都能直接存。"
SAY = {
    "duplicate": "这个之前已经存过了。",
    # The credential no longer works: the device was removed, or it was not used for 90 days. Not the old
    # piece's sentence (WAS). From "你要存的东西" on it is NOT_CONNECTED's, word for word (用户体验, the same
    # comment): the one before named a button and "add it again", which this piece does not need.
    "unauthorized": "和 KeepEssence 的连接断开了，这次没存上。你要存的东西还在原处。打开 KeepEssence，在「设置」的「账户」里接一次，再存就行。",
    # `over_quota`: the same wording as the site's `install.no_room`.
    "no-room": "空间满了，这次没存上。删掉一些带图片或文件的条目，再存一次。",
    # 400 `bad_request`: the core's final no to this one thing.
    "refused": "这个内容存不了，其他内容可以照常存。",
    # 413 `too_large`, or a picture that is over the limit even after it was made smaller here.
    "too-large": "这个画面太大，没存上。",
    # Anything else, and every answer this piece cannot read.
    "failed": "这次没存上，再按一次试试。",
    # 用户体验's words (KE v2 cto, 2026-12-07 01:43 AEDT).
    # What was handed over is not one public web address.
    "not-a-link": "分享来的不是网页链接，这次没有存。",
    "own-page": "这是 KeepEssence 自己的页面，这次没有存。",
    # More than TEXT_MAX characters. Not cut: a text is saved whole or not at all.
    "too-long": "剪贴板里的文字太长，这次没有存。",
    # Not the old piece's: the run holds no credential; the save code was kept.
    "not-connected": NOT_CONNECTED,
    "connected": CONNECTED,
}
# What the old piece says where this one says otherwise, by the key in SAY. One sentence: the old one asks
# the person to tell us ("…告诉我们一声，我们帮你重新接上。"), and whoever got the file from the site has
# nowhere to tell.
WAS = {"unauthorized": "和 KeepEssence 的连接断开了，这次没存上。告诉我们一声，我们帮你重新接上。"}
# The old piece's sentences for a build without the screen ("nothing", "secret") are not here: this piece
# is always built with the screen.
SENTENCES = tuple(SAVED.values()) + tuple(SAY.values())
# The comment at the head of the piece, which does nothing: what someone who opens it in the editor reads.
# The old piece's said that it touches no file and that its first line is the credential; neither is so here.
# r8.3's began its list of what is saved with 「屏幕上的网页、」: this piece is not handed the page on the screen
# (RECEIVES), so those six characters are left out and nothing is put in their place: so set by KE v2
# 用户体验 (internal-qa#196 c7770326788). A change to the comment's words is a new signature of the file.
COMMENT = (f"KeepEssence {MARK} {REVISION}\n"
           "在哪儿按就在哪儿存，存完只在屏幕顶上说一句。分享来的链接 → 剪贴板里的链接 → 剪贴板里的文字 → 都没有就截屏，取到第一样就停。"
           f"不打开网页、不切 App。存入码放在 iCloud 云盘「快捷指令」文件夹里，一台设备一个文件：{FILE_STEM}（这台设备的名字）{FILE_END}。"
           "只读写这一个文件；不要改它、不要给别人。最上面那一格平时是空的。")


def comment_of(way):
    """The comment of the build that reads the clipboard that way: COMMENT, under that build's name. Not a
    word of it is another (what it says of the piece holds for the two drafts as it holds for r8.4)."""
    return COMMENT.replace(f"{MARK} {REVISION}\n", f"{MARK} {REVISIONS[way]}\n", 1)


# The actions a piece that opens nothing and asks nothing while it runs is made of. The five at the end
# are this piece's own: one asks for the device's name, one reads the device's file, two name a text as
# that file and write it there, and one empties the clipboard once the save code that was on it is kept.
ALLOWED = {"comment", "gettext", "setvariable", "conditional", "repeat.count", "text.match", "text.replace",
           "getclipboard", "takescreenshot", "image.resize", "image.convert", "properties.files", "format.filesize", "hash",
           "number.random", "detect.dictionary", "getvalueforkey", "downloadurl", "notification",
           "getdevicedetails", "documentpicker.open", "setitemname", "documentpicker.save", "setclipboard",
           # r8.4, change 乙: the one alert, in the run that keeps a save code.
           "alert",
           # r8.5 draft (i), BY_URLS, and no other build: Get URLs from Input, once, asked for what was copied.
           "detect.link"}
# Whether a text holds any character at all: the old piece's question of what was copied, and the pattern
# it asks it with (see where the builder asks it for why it is asked of a match, and of the text's start).
ANY_CHARACTER = r"\A[\s\S]"
# The file's name where an action is handed it: 档, and nothing beside it.
NAMED = text(OBJ, variable("档"))
# What the two file actions are, parameter for parameter (but for what the second is handed): as the
# measuring piece wrote them, with 档 where that piece wrote a name out (as r5 to r7.4 handed theirs a
# name put together from the device's). No picker, no error when the file is not there yet, no question
# where to save.
READS = {"WFGetFilePath": NAMED, "WFShowFilePicker": False, "WFFileErrorIfNotFound": False}
# The alert the run that keeps a save code says its sentence in (r8.4, change 乙), parameter for parameter:
# the piece's name above it, 话 and nothing beside it, and one button (no Cancel, which would end the run:
# there is nothing to cancel). The three names are the ones r5 to r7.4 wrote their alerts with (ios/build.py)
# and the ones ActionKit of iOS 27.0 (24A434) holds for is.workflow.actions.alert.
ALERT = {"WFAlertActionTitle": NAME, "WFAlertActionMessage": text(OBJ, variable("话")), "WFAlertActionCancelButtonShown": False}
# The actions r8.4 (change 乙) adds to r8.3 take UUIDs under a name of their own (as ADDED is r8.3's), so
# that every action of r8.3, the old piece's and its own alike, is here under the UUID it had there.
SPOKEN = "alert"
WRITES = {"WFFileDestinationPath": NAMED, "WFAskWhereToSave": False, "WFSaveFileOverwrite": True}


def secret_patterns():
    """The contract's `secret_like` rule as the two patterns the old piece holds, character for character:
    one for a text of any length, one for a text of at most `max_length_checked` characters. At `59b5d4f3`
    three of the contract's eight patterns were not in the contract yet and were the piece's own (four to
    six digits; a Chinese label and its value; 验证码 and digits), and the piece joined them to the
    contract's five in its own way. They are the contract's now (spec#44), and are taken from it; what is
    kept is the old joining, so that the piece is the old piece. ValueError when the contract's patterns
    are not the ones the builders were last read against (ios/build_inplace.py, SECRET_LIKE_READ)."""
    limit, rules = secret_rules()
    by_name = {rule["name"]: rule for rule in rules}
    then_own = ("short_digits_only", "labelled_secret_zh", "verification_code_zh")
    anywhere = "|".join(grouped(rule) for rule in rules if rule["any_length"])
    labelled = "(?:" + by_name["labelled_secret_zh"]["body"] + "|" + by_name["verification_code_zh"]["body"] + ")"
    short = "|".join([grouped(rule) for rule in rules if not rule["any_length"] and rule["name"] not in then_own] + [labelled])
    return anywhere, rf"(?s)\A(?=.{{1,{limit}}}\z)(?:.*?(?:{short}))|" + by_name["short_digits_only"]["body"]


def build(way=AS_IT_WAS):
    """The piece. `way`: how it reads the clipboard (AS_IT_WAS, which is r8.4; BY_URLS or IN_A_TEXT, the two
    drafts of r8.5). Everything else is the same in the three."""
    if way not in REVISIONS:
        raise ValueError(f"the clipboard is read as one of {', '.join(REVISIONS)}, not as {way!r}")
    b = Shortcut(f"{MARK}-{FROM_REVISION}")
    base = PRODUCTION
    anywhere, short = secret_patterns()
    too_many = over(picture_limit())
    # 1. The credential. The first action, a Text, is the box: empty in the file, and nothing asks for it
    # when the file is added. Only where a save code was put into it by hand (a phone without iCloud Drive)
    # does it hold one, and then the piece goes by it and touches no file: 盒 is "1", and the actions that
    # name and read the file stand in the Otherwise of that If. Everywhere else the device's name is asked
    # for, the file's name is put together from it into 档 (FILE_STEM, the name without what does not go
    # into a file's name, FILE_END), and that file is read (no error when it is not there yet: the action
    # then gives nothing): what it holds, without the blanks and line ends at its two ends, is the
    # credential. No other file is read: a device without a file of its own is not connected. The Text
    # after the End If is the old piece's first action, under its UUID: it is named below where its shape
    # is asked, for the Authorization header, and beside what was copied where the two are asked to be the
    # same.
    with b.added(ADDED):
        box = b.val("")
        boxed = b.replace(box, TRIM, "")
        b.assign("盒", "0")
        with b.when(b.match(boxed, CREDENTIAL_WHOLE)) as no_code_in_it:
            b.assign("盒", "1")
            b.set("凭", boxed)
            no_code_in_it()
            device = b.add("getdevicedetails", "Device Details", **DEVICE)
            b.set("档", b.val(text(FILE_STEM + OBJ + FILE_END, b.replace(device, NOT_IN_A_NAME, IN_ITS_PLACE))))
            kept = b.add("documentpicker.open", "File", **READS)
            b.set("凭", b.replace(b.val(text(OBJ, kept)), TRIM, ""))
    held = b.val(text(OBJ, variable("凭")))
    b.add("comment", WFCommentActionText=comment_of(way))

    def say(key):
        b.assign("话", SAVED[key] if key in SAVED else SAY[key])

    @contextmanager
    def connected():
        """The actions of the block run only in a run that holds a credential (通 is "1"). Any other run
        says that it is not connected: 种类 stays "—", so nothing is sent either. The If, its Otherwise and
        the sentence there are this piece's own (ADDED)."""
        with b.added(ADDED):
            holds = b.when(variable("通"), 4, "1")
            otherwise = holds.__enter__()
        yield
        with b.added(ADDED):
            otherwise()
            say("not-connected")
            holds.__exit__(None, None, None)

    @contextmanager
    def unless_a_code_to_keep(copied):
        """What was copied is a save code by its shape (码 is "1"), and one to keep (新 is "1"): the piece does
        not go by the box, and the code is not the one it holds already. Then it is written to the device's
        file (档: the piece does not go by the box, so the name was put together), the run says that it is
        connected, the clipboard is emptied, and that is all the run does. The sentence is the one for a run
        that is not connected until the action that writes has given the file back, and only then is the
        clipboard emptied (KE v2 cto, internal-qa#196 c7691126385): the save code does not stay on it, and
        a press right after this one does not find it there. Emptied: a Text that holds nothing is copied.
        r8.4, change 乙: this run says its sentence, whichever of the two it is, in the alert (ALERT), and 说 is
        "1" from there on: the notification at the end of the piece is not run.
        The actions of the block run in every other run. All of it is this piece's own (ADDED)."""
        with b.added(ADDED):
            b.assign("码", "0")
            b.assign("新", "0")
            with b.when(b.match(copied, CREDENTIAL_WHOLE)):
                b.assign("码", "1")
                with b.when(variable("盒"), 5, "1"):
                    with b.when(b.match(b.val(text(OBJ + "\n" + OBJ, held, copied)), SAME)) as another:
                        another()
                        b.assign("新", "1")
            keeps = b.when(variable("新"), 4, "1")
            otherwise = keeps.__enter__()
            say("not-connected")
            named = b.add("setitemname", "Renamed Item", WFInput=attachment(b.val(text(OBJ, copied))), WFName=NAMED)
            written = b.add("documentpicker.save", "Saved File", WFInput=attachment(named), **WRITES)
            with b.when(written):
                say("connected")
                b.add("setclipboard", WFInput=attachment(b.val("")))
        with b.added(SPOKEN):
            b.add("alert", **ALERT)
            b.assign("说", "1")
        with b.added(ADDED):
            otherwise()
        yield
        with b.added(ADDED):
            keeps.__exit__(None, None, None)

    @contextmanager
    def unless_a_code():
        """What was copied is a save code by its shape and was not kept (it is the one the piece holds, or
        the piece goes by the box): it is passed over as what looks like a password is, 像密码 is "1" and 无物
        stays "1", and the old piece's look at what was copied (the block) does not run. A save code is so
        never saved as a text, whatever characters it happens to be made of. This piece's own (ADDED)."""
        with b.added(ADDED):
            is_one = b.when(variable("码"), 4, "1")
            otherwise = is_one.__enter__()
            b.assign("像密码", "1")
            otherwise()
        yield
        with b.added(ADDED):
            is_one.__exit__(None, None, None)

    b.assign("话", "—")
    b.assign("种类", "—")
    b.assign("来源", "—")
    with b.added(ADDED):
        b.assign("通", "0")
        with b.when(b.match(held, CREDENTIAL_WHOLE)):
            b.assign("通", "1")
    with b.added(SPOKEN):
        # "1": the run has said its sentence in the alert (r8.4, change 乙).
        b.assign("说", "0")
    # 2. What is saved. The clipboard is read, and the screen taken, only in the Otherwise of the If on
    # what was handed over: a run that was handed something looks at nothing else. Without a credential
    # what was handed over is not read, and of what was copied only whether it is a save code.
    with b.when(INPUT) as nothing_handed:
        with connected():
            handed = b.replace(INPUT, TRIM, "")
            with b.when(b.match(handed, ONE_LINK)) as not_a_link:
                with b.when(b.match(handed, own_pages())) as not_ours:
                    say("own-page")
                    not_ours()
                    b.set("链接", handed)
                    b.assign("种类", "link")
                    b.assign("来源", "page")
                not_a_link()
                say("not-a-link")
        nothing_handed()
        clip = b.add("getclipboard", "Clipboard")
        whole = clip
        if way == IN_A_TEXT:
            # r8.5 draft (ii): a Text that holds the clipboard and nothing beside it, so that the Replace Text
            # after it is handed a text, and not whatever was copied as it is. It is the way the piece reads
            # the device's file (a Text of it, then its two ends trimmed) and the picture's hash. Everything
            # after it is r8.4's: the Replace Text is r8.4's, under its UUID, handed this Text where r8.4's
            # is handed the clipboard.
            with b.added(AGAIN[way]):
                whole = b.val(text(OBJ, clip))
        copied = b.replace(whole, TRIM, "")
        with unless_a_code_to_keep(copied):
            with connected():
                # "1": nothing was copied that this run may save. The screen is next.
                b.assign("无物", "1")
                b.assign("像密码", "0")
                with unless_a_code():
                    with b.when(b.match(copied, ONE_LINK)) as not_an_address:
                        b.assign("无物", "0")
                        with b.when(b.match(copied, own_pages())) as not_ours:
                            say("own-page")
                            not_ours()
                            b.set("链接", copied)
                            b.assign("种类", "link")
                            b.assign("来源", "copied-link")
                        not_an_address()
                        # Whether anything was copied is asked of a match: for an If an empty text is still "a value"
                        # (iOS 27.0 simulator: with nothing copied the first build took this branch). Of the text's
                        # start only: Match Text gives every match, and one for each of an article's 20,000 characters
                        # ends in "Could not run Match Text. The operation took too long to complete." (the same simulator).
                        with b.when(b.match(copied, ANY_CHARACTER)) as no_text:
                            # A title and its link: one address, little beside it. Only the address is sent.
                            b.assign("夹链接", "0")
                            with b.when(b.match(copied, NEAR)):
                                with b.when(b.match(copied, IN_TEXT)):
                                    b.extract("候选", copied, AROUND, group=2)
                                    beside = b.replace(b.replace(copied, AROUND, "$1$3"), TRIM, "")
                                    with b.when(b.match(variable("候选"), ONE_LINK)):
                                        with b.when(b.match(beside, MORE)) as alone:
                                            alone()
                                            b.assign("夹链接", "1")
                            with b.when(variable("夹链接"), 4, "1") as whole:
                                b.assign("无物", "0")
                                with b.when(b.match(variable("候选"), own_pages())) as not_ours:
                                    say("own-page")
                                    not_ours()
                                    b.set("链接", variable("候选"))
                                    b.assign("种类", "link")
                                    b.assign("来源", "copied-link")
                                whole()
                                # All of it would be saved, as text: does it look like a password or a code?
                                with b.when(b.match(copied, anywhere)):
                                    b.assign("像密码", "1")
                                with b.when(b.match(copied, short)):
                                    b.assign("像密码", "1")
                                # What does is passed over: 无物 stays "1".
                                with b.when(variable("像密码"), 5, "1"):
                                    b.assign("无物", "0")
                                    with b.when(b.match(copied, OVER)) as fits:
                                        say("too-long")
                                        fits()
                                        # As a JSON string: the backslash first, then the quote and the line ends; any
                                        # other control character becomes a blank.
                                        escaped = copied
                                        for find, put in ((r"\\", r"\\\\"), ('"', r'\\"'), (r"\r", r"\\r"), (r"\n", r"\\n"), (r"\t", r"\\t"),
                                                          (r"[\x00-\x1f\x7f\u2028\u2029]", " ")):
                                            escaped = b.replace(escaped, find, put)
                                        b.set("文字", escaped)
                                        b.assign("种类", "text")
                                        b.assign("来源", "copied-text")
                            if way == BY_URLS:
                                # r8.5 draft (i): what was copied holds no character as a text (r8.4 does nothing
                                # here, 无物 stays "1" and the screen is next). Get URLs from Input is asked for
                                # what was copied, handed the clipboard itself and not a text of it: it is asked
                                # for what the clipboard holds as an address, where it gave nothing as a text.
                                # What it gives is read through a Text (a line for each address), its two ends
                                # trimmed, and is asked the question a link that was copied alone is asked:
                                # exactly one public web address goes that way, to the same sentence. Anything
                                # else (nothing, two addresses, an address that is not a public web address) is
                                # as in r8.4: 无物 stays "1". The Otherwise is the draft's own; the If it belongs
                                # to and its End are r8.4's.
                                with b.added(AGAIN[way]):
                                    no_text()
                                    found = b.replace(b.val(text(OBJ, b.add("detect.link", "URLs", WFInput=attachment(clip)))), TRIM, "")
                                    with b.when(b.match(found, ONE_LINK)):
                                        b.assign("无物", "0")
                                        with b.when(b.match(found, own_pages())) as not_ours:
                                            say("own-page")
                                            not_ours()
                                            b.set("链接", found)
                                            b.assign("种类", "link")
                                            b.assign("来源", "copied-link")
                with b.when(variable("无物"), 4, "1"):
                    # Nothing on the screen to hand over and nothing copied that may be saved: the screen itself.
                    shot = b.add("takescreenshot", "Screenshot")

                    # The person cannot make the screen smaller: the piece does, before anything is sent.
                    smaller = b.add("image.resize", "Resized Image", WFImage=attachment(shot), WFImageResizeKey="Longest Edge",
                                    WFImageResizeLength=LONG_EDGE)
                    jpeg = b.add("image.convert", "Converted Image", WFInput=attachment(smaller), WFImageFormat="JPEG",
                                 WFImageCompressionQuality=QUALITY, WFImagePreserveMetadata=False)
                    # No picture, or one that cannot be measured: nothing is sent.
                    say("failed")
                    with b.when(jpeg):
                        b.set("图", jpeg)
                        details = b.add("properties.files", "File Size", WFInput=attachment(variable("图")),
                                        WFContentItemPropertyName="File Size")
                        size_text = b.add("format.filesize", "Formatted File Size", WFFileSize=attachment(details),
                                          WFFileSizeFormat="Bytes", WFFileSizeIncludeUnits=False)
                        b.set("字节", b.replace(size_text, r"[^0-9]", ""))
                        digest = b.add("hash", "Hash", WFInput=attachment(variable("图")), WFHashType="SHA256")
                        # The core wants lower-case hex. Plain replacements: no case-change action is involved.
                        sha = b.val(text("\ufffc", digest))
                        for upper in "ABCDEF":
                            sha = b.replace(sha, upper, upper.lower())
                        b.set("指纹", sha)
                        with b.when(b.match(variable("字节"), r"\A[1-9][0-9]{0,9}\z")):
                            with b.when(b.match(variable("指纹"), SHA256)):
                                with b.when(b.match(variable("字节"), too_many)) as fits:
                                    say("too-large")
                                    fits()
                                    b.assign("话", "—")
                                    b.assign("种类", "image")
                                    b.assign("来源", "screen")
                                    with b.when(variable("像密码"), 4, "1"):
                                        b.assign("来源", "screen-not-secret")

    # 3. The save: at most TURNS requests, all through the one Get Contents of URL below.
    def send(then, url, body, method="POST", authorized=True, kind="application/json"):
        b.assign("请求", "1")
        b.assign("址", url)
        b.assign("法", method)
        # The credential goes to this origin's own operations only, never to the address a picture is put to.
        b.assign("权", text("Bearer \ufffc", held) if authorized else "none")
        b.assign("型", kind)
        if isinstance(body, dict) and body.get("Type") == "Variable":
            b.set("体", body)
        else:
            b.assign("体", body)
        b.assign("阶段", then)

    def step(name):
        return b.when(variable("阶段"), 4, name)

    def answered(pattern):
        return b.match(variable("答"), pattern)

    def refusal():
        """An answer that is not the one hoped for: one of the core's own that has a sentence, or
        anything else (the core is busy, or what answered was not the core), which is "failed"."""
        say("failed")
        for code, key in (("unauthorized", "unauthorized"), ("too_large", "too-large")):
            with b.when(answered(error(code))):
                say(key)
        # 400 `bad_request` is the core's final no to a link or a text. For the screen it also stands for "the
        # picture is not there yet", which the next press may get past: there it stays "failed".
        with b.when(answered(error("bad_request"))):
            with b.when(variable("种类"), 5, "image"):
                say("refused")
        b.assign("阶段", "over")

    b.assign("阶段", "over")
    with b.when(variable("种类"), 5, "—"):
        raw = [b.add("number.random", "Random Number", WFRandomNumberMinimum=100000000, WFRandomNumberMaximum=999999999)
               for _ in range(3)]
        # Writing a number follows the phone's language; only its digits make the key.
        b.set("键", b.replace(b.val(text("\ufffc\ufffc\ufffc", *raw)), r"[^0-9]", ""))
        b.assign("阶段", "item")
        with b.when(variable("种类"), 4, "image"):
            b.assign("阶段", "asset")
    b.assign("答", "")
    with b.repeat(TURNS):
        b.assign("请求", "0")
        with step("asset"):
            send("asked", f"{base}/v1/assets",
                 compose('{"sha256":"', variable("指纹"), '","bytes":', variable("字节"), ',"content_type":"image/jpeg"}'))
        with step("put"):
            send("put-answered", text("\ufffc", variable("上传址")), variable("图"), method="PUT", authorized=False, kind="image/jpeg")
        with step("complete"):
            send("completed", compose(f"{base}/v1/assets/", variable("资产"), "/complete"), "")
        with step("item"):
            b.assign("体文", compose('{"kind":"image","asset_id":"', variable("资产"), f'","entry":"{ENTRY}"}}'))
            # The address is one ONE_LINK let through: nothing in it needs escaping in JSON.
            with b.when(variable("种类"), 4, "link"):
                b.assign("体文", compose('{"kind":"link","url":"', variable("链接"), f'","entry":"{ENTRY}"}}'))
            with b.when(variable("种类"), 4, "text"):
                b.assign("体文", compose('{"kind":"text","text":"', variable("文字"), f'","entry":"{ENTRY}"}}'))
            send("sent", f"{base}/v1/items", variable("体文"))

        # THE request.
        with b.when(variable("请求"), 4, "1"):
            reply = b.add("downloadurl", "Contents of URL", WFURL=text("\ufffc", variable("址")), WFHTTPMethod=attachment(variable("法")),
                          WFHTTPHeaders=field({"Authorization": text("\ufffc", variable("权")), "Idempotency-Key": text("\ufffc", variable("键")),
                                               "Accept-Language": "zh", "Content-Type": text("\ufffc", variable("型"))}),
                          ShowHeaders=True, Advanced=True, WFHTTPBodyType="File", WFRequestVariable=attachment(variable("体")))
            b.assign("答", text("\ufffc", reply))

            # The answers.
            with step("asked"):
                with b.when(answered(json_string("asset_id", ASSET))) as no_asset:
                    b.extract("资产", variable("答"), json_string("asset_id", ASSET))
                    # An answer this piece does not know: not saved, the next press may go through.
                    say("failed")
                    b.assign("阶段", "over")
                    with b.when(answered(result("over_quota"))):
                        # No room left for the picture.
                        say("no-room")
                    with b.when(answered(result("stored"))):
                        # The same bytes are there already: nothing is uploaded.
                        b.assign("话", "—")
                        b.assign("阶段", "item")
                    with b.when(answered(result("upload"))):
                        # Read as JSON, not as text: "https:\/\/…" is the same address as "https://…".
                        found = b.add("getvalueforkey", "Dictionary Value", WFGetDictionaryValueType="Value", WFDictionaryKey="upload_url",
                                      WFInput=attachment(b.add("detect.dictionary", "Dictionary", WFInput=attachment(variable("答")))))
                        b.set("上传址", b.val(text("\ufffc", found)))
                        say("failed")
                        with b.when(b.match(variable("上传址"), UPLOAD_URL)):
                            b.assign("话", "—")
                            b.assign("阶段", "put")
                    no_asset()
                    refusal()
            # Putting the picture and completing it answer with nothing at all when they went through.
            for name, then in (("put-answered", "complete"), ("completed", "item")):
                with step(name):
                    # (Asked once, at the start: what answered may be a long page of somebody else's.)
                    with b.when(answered(r"\A\s*\S")) as went_through:
                        refusal()
                        went_through()
                        b.assign("阶段", then)
            with step("sent"):
                with b.when(answered(json_string("item_id", ITEM))) as no_item:
                    say("failed")
                    with b.when(answered(result("duplicate"))):
                        say("duplicate")
                    with b.when(answered(result("saved"))):
                        for key in SAVED:
                            with b.when(variable("来源"), 4, key):
                                say(key)
                    b.assign("阶段", "over")
                    no_item()
                    refusal()
    # A run that used up its turns without an end has not saved.
    with b.when(variable("阶段"), 5, "over"):
        say("failed")
    # 4. The one notification: the last action but for the End of the If on 说 around it (this piece's own:
    # the notification is the old piece's, under its UUID). 话 holds one of SENTENCES here on every path.
    with b.added(SPOKEN):
        unsaid = b.when(variable("说"), 5, "1")
        unsaid.__enter__()
    b.add("notification", WFNotificationActionBody=text("\ufffc", variable("话")), WFNotificationActionSound=False)
    with b.added(SPOKEN):
        unsaid.__exit__(None, None, None)
    return {
        "WFWorkflowClientVersion": "2607.1.3",
        "WFWorkflowMinimumClientVersion": 900,
        "WFWorkflowMinimumClientVersionString": "900",
        "WFWorkflowIcon": {"WFWorkflowIconStartColor": 4292093695, "WFWorkflowIconGlyphNumber": 59511},
        "WFWorkflowImportQuestions": [],
        "WFWorkflowTypes": RECEIVES,
        "WFWorkflowInputContentItemClasses": INPUT_CLASSES,
        "WFWorkflowHasShortcutInputVariables": True,
        "WFWorkflowOutputContentItemClasses": [],
        "WFWorkflowHasOutputFallback": False,
        "WFWorkflowActions": b.actions,
    }


# ------------------------------------------------------------------------------------------------- check
def _kinds(workflow):
    return [a["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.") for a in workflow["WFWorkflowActions"]]


def _rest(parameters):
    return {key: value for key, value in parameters.items() if key != "UUID"}


def _ifs(kinds, parameters):
    """Every If of a piece, by where it stands: where its Otherwise and its End are. And for every action
    the Ifs it stands in, outermost first, each with the part it stands in ("then" or "otherwise"); an If,
    its Otherwise and its End stand in the Ifs around them. ValueError when they do not close as they open."""
    opened, ifs, around, inside = {}, {}, [], []
    for index, (kind, p) in enumerate(zip(kinds, parameters)):
        if kind != "conditional":
            around.append(tuple(inside))
            continue
        mode, group = p.get("WFControlFlowMode"), p.get("GroupingIdentifier")
        if mode == 0:
            around.append(tuple(inside))
            opened[group] = index
            ifs[index] = {"if": index}
            inside.append((index, "then"))
        elif not inside or opened.get(group) != inside[-1][0] or (mode == 1 and inside[-1][1] != "then"):
            raise ValueError("the Ifs do not close as they open")
        else:
            start, _ = inside.pop()
            around.append(tuple(inside))
            ifs[start]["otherwise" if mode == 1 else "end"] = index
            if mode == 1:
                inside.append((start, "otherwise"))
    if inside:
        raise ValueError("the Ifs do not close as they open")
    return ifs, around


def reads_clipboard(workflow):
    """Which of the three builds a piece is, by how it reads the clipboard, read from its actions and not
    from what it calls itself: BY_URLS when it holds a Get URLs from Input, IN_A_TEXT when the action after
    Get Clipboard is a Text, AS_IT_WAS else. check() holds a piece to the rules of the build it is."""
    kinds = _kinds(workflow)
    if "detect.link" in kinds:
        return BY_URLS
    clip = kinds.index("getclipboard") if "getclipboard" in kinds else -1
    return IN_A_TEXT if clip >= 0 and kinds[clip + 1:clip + 2] == ["gettext"] else AS_IT_WAS


# What stands in the Otherwise of the If on whether what was copied holds any character, in the build that
# asks Get URLs from Input there (BY_URLS), kind by kind: the action itself; a Text of what it gave; its two
# ends trimmed; is it one public web address, and the If on that (无物 "0"; is it this site's own page, and
# the If on that: the sentence; Otherwise 链接, 种类, 来源; its End); its End.
ASKED_AGAIN = ["detect.link", "gettext", "text.replace", "text.match", "conditional", "gettext", "setvariable", "text.match", "conditional",
               "gettext", "setvariable", "conditional", "setvariable", "gettext", "setvariable", "gettext", "setvariable", "conditional", "conditional"]


def check(workflow):
    """Refuse a build that holds a credential, asks anything when it is added, touches a file other than
    the device's own, or that one in another way than this script says, opens anything, sends anything
    without a credential, keeps as the save code anything that is not one by its shape, puts anything on
    the clipboard but nothing, or lets the credential, what was copied or what was handed over go anywhere
    but where this script says. How the clipboard is read is one of the three ways this script builds
    (reads_clipboard()), whole, and what Get URLs from Input gives goes one way. Raises ValueError with
    what is wrong."""
    wrong = []
    origin = PRODUCTION
    actions = workflow["WFWorkflowActions"]
    kinds = _kinds(workflow)
    parameters = [a["WFWorkflowActionParameters"] for a in actions]
    way = reads_clipboard(workflow)
    for kind in sorted(set(kinds) - ALLOWED):
        wrong.append(f"action {kind} is not one this piece may hold")
    for kind, count in (("downloadurl", 1), ("notification", 1), ("getclipboard", 1), ("takescreenshot", 1),
                        ("image.resize", 1), ("image.convert", 1), ("hash", 1), ("getdevicedetails", 1),
                        ("documentpicker.open", 1), ("setitemname", 1), ("documentpicker.save", 1), ("setclipboard", 1), ("alert", 1),
                        ("detect.link", 1 if way == BY_URLS else 0)):
        if kinds.count(kind) != count:
            wrong.append(f"{kind} = {kinds.count(kind)}, must be {count}")
    if kinds[-2:] != ["notification", "conditional"]:
        wrong.append("the notification must be the last action but for the End of the If it stands in")
    # It asks nothing when it is added (iOS 27.0 does not add a shortcut that does), and the box is empty in the file.
    if workflow["WFWorkflowImportQuestions"] != []:
        wrong.append("it must ask nothing on import")
    if "WFWorkflowNoInputBehavior" in workflow:
        wrong.append("it sets what the system does when nothing is handed over")
    if ON_SCREEN in workflow["WFWorkflowTypes"]:
        wrong.append("it is set to receive what is on the screen: a run that is handed nothing would ask the system for it before its first action")
    if workflow["WFWorkflowTypes"] != RECEIVES or workflow["WFWorkflowInputContentItemClasses"] != INPUT_CLASSES:
        wrong.append("it does not receive what was agreed (the share sheet, and not the screen; addresses and Safari pages)")
    if kinds[0] != "gettext" or parameters[0].get("WFTextActionText") != "":
        wrong.append("the first action must be a Text, and empty: the file holds no credential")
    # Nothing in the file is a credential by its shape.
    for index, p in enumerate(parameters):
        if any(re.search(CREDENTIAL, words) for words in literals(p)):
            wrong.append(f"action {index} ({kinds[index]}) holds what is a credential by its shape")
    try:
        ifs, around = _ifs(kinds, parameters)
    except ValueError as problem:
        raise ValueError("; ".join(dict.fromkeys(wrong + [str(problem)]))) from None

    def named_by(uuid):
        return [index for index, p in enumerate(parameters) if uuid and any(ref.get("OutputUUID") == uuid for ref in references(_rest(p)))]

    def only(parameter):
        """The one reference a text is, when it is one reference and nothing else."""
        inner = parameter.get("Value", {}) if isinstance(parameter, dict) else {}
        return list(inner.get("attachmentsByRange", {}).values())[0] if inner.get("string") == OBJ else None

    def is_only(parameter, uuid):
        return bool(uuid) and (only(parameter) or {}).get("OutputUUID") == uuid

    def handed_to(parameter, uuid):
        """The parameter is the output of the action `uuid`, itself and not a text of it."""
        return bool(uuid) and isinstance(parameter, dict) and parameter.get("WFSerializationType") == "WFTextTokenAttachment" \
            and parameter["Value"].get("OutputUUID") == uuid

    def one(found, words):
        """The one index in `found`; -1, and what is wrong, when there is not exactly one."""
        if len(found) != 1:
            wrong.append(words)
            return -1
        return found[0]

    def uuid_of(index):
        return parameters[index]["UUID"] if index >= 0 else None

    def trims(index, uuid):
        """Action `index` takes the blanks and line ends off the two ends of the output of `uuid`, and nothing else."""
        p = parameters[index] if index >= 0 else {}
        return index >= 0 and kinds[index] == "text.replace" and is_only(p.get("WFInput"), uuid) \
            and (p.get("WFReplaceTextFind"), p.get("WFReplaceTextReplace"), p.get("WFReplaceTextRegularExpression")) == (TRIM, "", True)

    def shape_of(uuid, pattern=CREDENTIAL_WHOLE):
        """The Match Texts that ask `pattern` of the output of `uuid`, and of that alone."""
        return [index for index, (kind, p) in enumerate(zip(kinds, parameters)) if kind == "text.match" and is_only(p.get("text"), uuid)
                and p.get("WFMatchTextPattern") == pattern and p.get("WFMatchTextCaseSensitive") is True]

    def if_on_output(uuid):
        """The Ifs that ask whether the output of `uuid` is anything."""
        return [index for index in ifs if parameters[index].get("WFCondition") == 100
                and parameters[index]["WFInput"]["Variable"]["Value"].get("OutputUUID") == uuid and uuid]

    def if_on_variable(name, condition):
        """The Ifs that ask whether the variable `name` is "1" (condition 4) or is not (5)."""
        return [index for index in ifs if parameters[index].get("WFCondition") == condition and parameters[index].get("WFConditionalActionString") == "1"
                and parameters[index]["WFInput"]["Variable"]["Value"] == variable(name)]

    def assigned(index):
        """What the Set Variable at `index` is given, when that is the Text right in front of it, written out."""
        if index < 1 or kinds[index - 1] != "gettext" or not handed_to(parameters[index].get("WFInput"), parameters[index - 1]["UUID"]):
            return None
        words = parameters[index - 1].get("WFTextActionText")
        return words if isinstance(words, str) else None

    def sets(name):
        return [index for index, (kind, p) in enumerate(zip(kinds, parameters)) if kind == "setvariable" and p.get("WFVariableName") == name]

    def part(start, which):
        """The actions of one part of the If at `start`, as (kind, parameters)."""
        there = ifs.get(start, {})
        first, last = (start, there.get("otherwise", there.get("end"))) if which == "then" else (there.get("otherwise"), there.get("end"))
        return list(zip(kinds, parameters))[first + 1:last] if first is not None and last is not None else None

    def says(found, sentence):
        """The actions are the two that take `sentence` for the notification, and nothing else."""
        return found is not None and [kind for kind, _ in found] == ["gettext", "setvariable"] and found[0][1].get("WFTextActionText") == sentence \
            and found[1][1].get("WFVariableName") == "话" and handed_to(found[1][1].get("WFInput"), found[0][1]["UUID"])

    # ---- The box goes one way. The first action is named by one action, the second: a Replace Text that
    # takes the blanks and line ends off its two ends. That one is asked for a credential's shape by one
    # Match Text, of which one If asks; and it is put into 凭 in the first part of that If, nowhere else.
    box, boxed = parameters[0]["UUID"], (parameters[1]["UUID"] if len(parameters) > 1 else None)
    box_shape = one(shape_of(boxed), "what is in the box must be asked for a credential's shape once")
    box_if = one(if_on_output(uuid_of(box_shape)), "one If must ask whether the box holds a credential")
    box_kept = [index for index in sets("凭") if handed_to(parameters[index].get("WFInput"), boxed)]
    if named_by(box) != [1] or not trims(1, box) or len(box_kept) != 1 or sorted(named_by(boxed)) != sorted([box_shape] + box_kept) \
            or named_by(uuid_of(box_shape)) != [box_if] or around[box_kept[0]] != ((box_if, "then"),):
        wrong.append("what is in the box must go one way: the second action takes the blanks off its two ends and nothing else, "
                     "one Match Text asks its shape, and where it is a credential it is what the piece goes by")
    # ---- The file is the device's own. The device's name is asked for once, in the Otherwise of that If,
    # and goes one way: every character that does not go into a file's name becomes "_", the file's name is
    # FILE_STEM, that, FILE_END, and it is put into 档 there and nowhere else. 档 is read by the three
    # actions that name the file, each handed 档 and nothing beside it, and by no other action. So no run
    # names a file that is not this device's, and none names one written out for all.
    asks = kinds.index("getdevicedetails") if "getdevicedetails" in kinds else -1
    if asks >= 0:
        cleaned = one(named_by(uuid_of(asks)), "the device's name must be read by one action")
        p = parameters[cleaned] if cleaned >= 0 else {}
        put = one(named_by(uuid_of(cleaned)), "the device's name, made fit for a file's name, must be read by one action")
        words = parameters[put].get("WFTextActionText", {}) if put >= 0 and kinds[put] == "gettext" else {}
        whole = words.get("Value", {}) if isinstance(words, dict) else {}
        filed = sets("档")
        if _rest(parameters[asks]) != DEVICE or around[asks] != ((box_if, "otherwise"),) or cleaned < 0 or kinds[cleaned] != "text.replace" \
                or not is_only(p.get("WFInput"), uuid_of(asks)) \
                or (p.get("WFReplaceTextFind"), p.get("WFReplaceTextReplace"), p.get("WFReplaceTextRegularExpression")) != (NOT_IN_A_NAME, IN_ITS_PLACE, True) \
                or whole.get("string") != FILE_STEM + OBJ + FILE_END \
                or [ref.get("OutputUUID") for ref in whole.get("attachmentsByRange", {}).values()] != [uuid_of(cleaned)] \
                or len(filed) != 1 or named_by(uuid_of(put)) != filed or not handed_to(parameters[filed[0]].get("WFInput"), uuid_of(put)) \
                or around[filed[0]] != ((box_if, "otherwise"),) or not asks < cleaned < put < filed[0]:
            wrong.append(f"the file's name must be {FILE_STEM}, the device's name with every character that does not go into a file's name as "
                         f"{IN_ITS_PLACE!r}, and {FILE_END}: put together once, where the box holds no credential, into 档")
        name_read = sorted(index for index, q in enumerate(parameters) if any(ref == variable("档") for ref in references(_rest(q))))
        if name_read != sorted(index for index, kind in enumerate(kinds) if kind in ("documentpicker.open", "setitemname", "documentpicker.save")):
            wrong.append("档 must be read by the three actions that name the file, and by no other")
    opens = kinds.index("documentpicker.open") if "documentpicker.open" in kinds else -1
    if opens >= 0:
        as_text = one([index for index in named_by(uuid_of(opens)) if kinds[index] == "gettext" and is_only(parameters[index].get("WFTextActionText"), uuid_of(opens))],
                      "what the file holds must be read as one text")
        trimmed = one([index for index in named_by(uuid_of(as_text)) if trims(index, uuid_of(as_text))], "what the file holds must have its two ends trimmed")
        file_kept = [index for index in sets("凭") if handed_to(parameters[index].get("WFInput"), uuid_of(trimmed))]
        if _rest(parameters[opens]) != READS:
            wrong.append("the file must be read by its name alone (档, in the Shortcuts folder), with no picker and no error when it is not there")
        if around[opens] != ((box_if, "otherwise"),) or not (sets("档") and sets("档")[0] < opens):
            wrong.append("the file must be read only where the box holds no credential, after its name was put together")
        if named_by(uuid_of(opens)) != [as_text] or named_by(uuid_of(as_text)) != [trimmed] or named_by(uuid_of(trimmed)) != file_kept or len(file_kept) != 1 \
                or around[file_kept[0]] != ((box_if, "otherwise"),):
            wrong.append("what the file holds must go one way: a text of it, the blanks off its two ends, and that is what the piece goes by")
        if sorted(sets("凭")) != sorted(box_kept + file_kept):
            wrong.append("凭 is given something that is neither the box nor the file")
    # 凭 is read by one action, a Text that is it and nothing more: the credential as the piece uses it (the
    # old piece's first action).
    readers = [index for index, p in enumerate(parameters) if any(ref == variable("凭") for ref in references(_rest(p)))]
    holder = one(readers, "凭 must be read by one action")
    held = uuid_of(holder)
    if holder >= 0 and (kinds[holder] != "gettext" or only(parameters[holder].get("WFTextActionText")) != variable("凭")
                        or holder < ifs.get(box_if, {}).get("end", len(kinds)) or around[holder] != ()):
        wrong.append("the credential must be one Text that is 凭 and nothing more, after the box and the file")
    # ---- What was handed over, the clipboard, the screen. One If asks whether anything was handed over.
    handed_if = one([index for index in ifs if parameters[index]["WFInput"]["Variable"]["Value"] == INPUT and parameters[index].get("WFCondition") == 100],
                    "one If must ask whether anything was handed over")
    # The clipboard itself is handed to one action, the one right after it: the Replace Text that takes the
    # blanks off its two ends (AS_IT_WAS), or a Text that is the clipboard and nothing beside it, which that
    # Replace Text, right after it, is handed, and no other action (IN_A_TEXT). In the build that asks Get
    # URLs from Input (BY_URLS) that action is handed the clipboard as well, and no other. What the Replace
    # Text gives is "what was copied" from here on.
    clip = kinds.index("getclipboard") if "getclipboard" in kinds else -1
    asks = kinds.index("detect.link") if way == BY_URLS else -1
    between, trimmed = (clip + 1, clip + 2) if way == IN_A_TEXT else (-1, clip + 1)
    if clip < 0 or trimmed >= len(kinds):
        copied = None
    elif way == IN_A_TEXT:
        copied = uuid_of(trimmed) if _rest(parameters[between]).keys() == {"WFTextActionText"} and is_only(parameters[between]["WFTextActionText"], uuid_of(clip)) \
            and named_by(uuid_of(clip)) == [between] and named_by(uuid_of(between)) == [trimmed] and trims(trimmed, uuid_of(between)) else None
    else:
        copied = uuid_of(trimmed) if trims(trimmed, uuid_of(clip)) and named_by(uuid_of(clip)) == sorted([trimmed] + [asks] * (way == BY_URLS)) else None
    if clip >= 0 and (copied is None or any(around[index] != ((handed_if, "otherwise"),) for index in range(clip, trimmed + 1))):
        wrong.append("the clipboard must be read once, in the Otherwise of the If on what was handed over, and its two ends trimmed"
                     + {AS_IT_WAS: "", IN_A_TEXT: ": through one Text that holds it and nothing beside it",
                        BY_URLS: "; beside that, only Get URLs from Input is handed it"}[way])
    # ---- The credential is named in three kinds of place only: the Match Text that asks its shape, a Text
    # that is "Bearer " and the credential, put into 权, and the Text that is the credential, a line end
    # and what was copied, of which one Match Text asks whether the two are the same code.
    beside = OBJ + "\n" + OBJ
    bearers, shapes, sames = set(), [], []
    for index, (kind, p) in enumerate(zip(kinds, parameters)):
        named = [ref for ref in references(_rest(p)) if held and ref.get("OutputUUID") == held]
        if not named:
            continue
        words = p.get("WFTextActionText", {}).get("Value", {}) if kind == "gettext" and isinstance(p.get("WFTextActionText"), dict) else {}
        if kind == "text.match" and index in shape_of(held):
            shapes.append(index)
        elif words.get("string") == beside and [ref.get("OutputUUID") for ref in words["attachmentsByRange"].values()] == [held, copied] and copied:
            sames.append(index)
        elif words.get("string") != "Bearer " + OBJ:
            wrong.append(f"action {index} ({kind}) names the credential outside \"Bearer …\", outside the question of its shape and outside the one comparison")
        else:
            bearers.add(p["UUID"])
            follower = parameters[index + 1] if index + 1 < len(actions) else {}
            if kinds[index + 1] != "setvariable" or follower.get("WFVariableName") != "权" or follower["WFInput"]["Value"].get("OutputUUID") != p["UUID"]:
                wrong.append(f"the \"Bearer …\" text of action {index} does not go straight into 权")
    for index, (kind, p) in enumerate(zip(kinds, parameters)):
        for ref in references(_rest(p)):
            if ref.get("OutputUUID") in bearers and not (kind == "setvariable" and p.get("WFVariableName") == "权"):
                wrong.append(f"action {index} ({kind}) reads a \"Bearer …\" text")
            if ref.get("Type") == "Variable" and ref.get("VariableName") == "权" and kind != "downloadurl":
                wrong.append(f"action {index} ({kind}) reads 权")
    # The request: this origin's operations, or the address the core gave for the picture; the credential
    # only in the Authorization header; and 权 is "none" in the turn that puts the picture.
    request = parameters[kinds.index("downloadurl")] if "downloadurl" in kinds else {}
    headers = {item["WFKey"]["Value"]["string"]: item["WFValue"] for item in request.get("WFHTTPHeaders", {}).get("Value", {}).get("WFDictionaryFieldValueItems", [])}
    for key, value in request.items():
        if key != "WFHTTPHeaders" and any(ref.get("VariableName") == "权" for ref in references(value)):
            wrong.append(f"the request carries 权 in {key}")
    if any(ref.get("VariableName") == "权" for name, value in headers.items() if name != "Authorization" for ref in references(value)):
        wrong.append("the request carries 权 outside the Authorization header")
    addresses = []
    for index, (kind, p) in enumerate(zip(kinds, parameters)):
        if kind == "setvariable" and p.get("WFVariableName") == "址":
            source = parameters[index - 1]["WFTextActionText"]
            words = source if isinstance(source, str) else source["Value"]["string"]
            addresses.append(words)
            follows = [q for q in parameters[index + 1:index + 6] if q.get("WFVariableName") == "权"]
            authority = parameters[parameters.index(follows[0]) - 1]["WFTextActionText"] if follows else None
            if words == OBJ:
                if authority != "none":
                    wrong.append("the turn that puts the picture carries the credential")
            elif not words.startswith(f"{origin}/v1/") or isinstance(authority, str):
                wrong.append(f"a request goes to {words!r}, or goes to this origin without the credential")
    if sorted(addresses) != sorted([f"{origin}/v1/assets", OBJ, f"{origin}/v1/assets/{OBJ}/complete", f"{origin}/v1/items"]):
        wrong.append(f"the requests are not the four this piece makes: {addresses}")
    # What the notification says is one of SENTENCES: every value put into 话 is written here, in full.
    for index in sets("话"):
        words = parameters[index - 1].get("WFTextActionText")
        if words != "—" and words not in SENTENCES:
            wrong.append(f"话 is given something that is not one of the sentences: {words!r}")
    tells = kinds.index("notification") if "notification" in kinds else -1
    body = (parameters[tells] if tells >= 0 else {}).get("WFNotificationActionBody", {}).get("Value", {})
    if body.get("string") != OBJ or [ref.get("VariableName") for ref in body.get("attachmentsByRange", {}).values()] != ["话"]:
        wrong.append("the notification must say 话 and nothing else")
    # ---- The five marks, each "0" once and "1" once and nothing else, and read by Ifs only.
    #   盒  the piece goes by the box            "1" in the first part of the If on the box's shape
    #   通  the run holds a credential           "1" in the If on the shape of the credential
    #   码  what was copied is a save code       "1" in the If on the shape of what was copied
    #   新  … and one to keep                    "1" there, where the piece does not go by the box, in the
    #                                            Otherwise of the If on "the same as the one held"
    #   说  the run said its sentence in the alert "1" in the first part of the If on 新, after the alert
    connected_if = one(if_on_output(uuid_of(one(shapes, "the shape of the credential must be asked once"))), "one If must ask whether the run holds a credential")
    code_if = one(if_on_output(uuid_of(one(shape_of(copied), "what was copied must be asked for a save code's shape once"))),
                  "one If must ask whether what was copied is a save code")
    no_box_if = one(if_on_variable("盒", 5), "one If must ask whether the piece goes by the box")
    same = one(sames, "the credential and what was copied must be put side by side once")
    same_shape = one(shape_of(uuid_of(same), SAME), "one Match Text must ask whether what was copied is the code the piece holds")
    same_if = one(if_on_output(uuid_of(same_shape)), "one If must ask whether what was copied is the code the piece holds")
    if named_by(uuid_of(same)) != [same_shape] or named_by(uuid_of(same_shape)) != [same_if]:
        wrong.append("the comparison of the credential with what was copied is read outside the one If")
    keep_if = one(if_on_variable("新", 4), "one If must ask whether what was copied is a save code to keep")
    a_code_if = one(if_on_variable("码", 4), "one If must ask whether what was copied is a save code that was not kept")
    unsaid_if = one(if_on_variable("说", 5), "one If must ask whether the run has said its sentence in the alert")
    gates = sorted(if_on_variable("通", 4))
    in_otherwise = ((handed_if, "otherwise"),)
    marks = {"盒": ((), ((box_if, "then"),)), "通": ((), ((connected_if, "then"),)),
             "码": (in_otherwise, in_otherwise + ((code_if, "then"),)),
             "新": (in_otherwise, in_otherwise + ((code_if, "then"), (no_box_if, "then"), (same_if, "otherwise"))),
             "说": ((), in_otherwise + ((keep_if, "then"),))}
    for name, (off, on) in marks.items():
        given = [(assigned(index), around[index]) for index in sets(name)]
        if given != [("0", off), ("1", on)]:
            wrong.append(f"{name} must be \"0\" once and \"1\" once, the \"1\" only where it is true")
        for index, (kind, p) in enumerate(zip(kinds, parameters)):
            if any(ref == variable(name) for ref in references(_rest(p))) and not (kind == "conditional" and p.get("WFConditionalActionString") == "1"
                                                                                  and p.get("WFCondition") in (4, 5)):
                wrong.append(f"action {index} ({kind}) reads {name} and is not an If that asks whether it is \"1\"")
    if len(if_on_variable("盒", 4)) + len(if_on_variable("通", 5)) + len(if_on_variable("码", 5)) + len(if_on_variable("新", 5)) + len(if_on_variable("说", 4)):
        wrong.append("a mark is asked the other way round")
    # ---- A run says its sentence once. The notification stands alone in the If that asks whether the run
    # has not said its sentence in the alert yet: that If is the last but two of all actions, at the top of
    # the piece, has no Otherwise, and its End is the last action of all.
    last = ifs.get(unsaid_if, {})
    if unsaid_if < 0 or unsaid_if != len(kinds) - 3 or tells != len(kinds) - 2 or last.get("end") != len(kinds) - 1 or "otherwise" in last or around[unsaid_if] != ():
        wrong.append("the notification must stand alone in the If that asks whether the run has said its sentence in the alert, at the end of the piece")
    # ---- Without a credential nothing is read of what was handed over, nothing is sent and the screen is
    # not taken: all of that stands in the first part of an If on 通. There are two, one in each part of the
    # If on what was handed over; the Otherwise of each is the one sentence, and its End follows.
    there = ifs.get(handed_if, {})
    keeps = ifs.get(keep_if, {})
    first, second = gates if len(gates) == 2 else (-1, -1)
    if len(gates) != 2 or first != handed_if + 1 or ifs[first].get("end") != there.get("otherwise", -1) - 1 \
            or around[second] != in_otherwise + ((keep_if, "otherwise"),) or second != keeps.get("otherwise", -2) + 1 \
            or ifs[second].get("end") != keeps.get("end", -1) - 1 or keeps.get("end") != there.get("end", -1) - 1 \
            or not says(part(first, "otherwise"), NOT_CONNECTED) or not says(part(second, "otherwise"), NOT_CONNECTED):
        wrong.append("without a credential the piece must do one thing in each part of the If on what was handed over: take the sentence that says so")
    else:
        holds = (in_otherwise + ((keep_if, "otherwise"), (second, "then")), ((handed_if, "then"), (first, "then")))
        for index, (kind, p) in enumerate(zip(kinds, parameters)):
            inside = any(around[index][:len(chain)] == chain for chain in holds)
            if kind == "takescreenshot" and not inside:
                wrong.append("takescreenshot is not where the run holds a credential and was handed nothing")
            if kind == "setvariable" and p.get("WFVariableName") == "种类" and assigned(index) != "—" and not inside:
                wrong.append(f"action {index} says what kind is saved where the run may hold no credential")
            if index != handed_if and any(ref.get("Type") == "ExtensionInput" for ref in references(_rest(p))) and around[index][:2] != holds[1]:
                wrong.append(f"action {index} ({kind}) looks at what was handed over without a credential, or outside the first part of that If")
    # ---- What was copied is written to the file only where it is a save code to keep, as it is, under the
    # file's name, by the name alone; and the run says that it is connected only where the action that
    # writes gave the file back, and there, right after the sentence, empties the clipboard: a Text that
    # holds nothing is copied. Nothing else is ever put on the clipboard. That part of the If holds nothing else.
    writes = kinds.index("documentpicker.save") if "documentpicker.save" in kinds else -1
    names = kinds.index("setitemname") if "setitemname" in kinds else -1
    if writes >= 0 and names >= 0:
        source = uuid_of(names - 1) if kinds[names - 1] == "gettext" and is_only(parameters[names - 1].get("WFTextActionText"), copied) else None
        if _rest(parameters[names]) != {"WFInput": attachment({"Type": "ActionOutput", "OutputUUID": source, "OutputName": "Text"}), "WFName": NAMED} \
                or _rest(parameters[writes]) != {"WFInput": attachment({"Type": "ActionOutput", "OutputUUID": uuid_of(names), "OutputName": "Renamed Item"}), **WRITES} \
                or named_by(source) != [names] or named_by(uuid_of(names)) != [writes]:
            wrong.append("what is written must be what was copied, as it is, under the file's name (档), by that name alone and without a question")
        written_if = one(if_on_output(uuid_of(writes)), "one If must ask whether the file was written")
        kept = part(keep_if, "then")
        done = part(written_if, "then")
        if kept is None or [kind for kind, _ in kept] != ["gettext", "setvariable", "gettext", "setitemname", "documentpicker.save", "conditional", "gettext",
                                                         "setvariable", "gettext", "setclipboard", "conditional", "alert", "gettext", "setvariable"] \
                or not says(kept[:2], NOT_CONNECTED) or done is None or not says(done[:2], CONNECTED) or "otherwise" in ifs.get(written_if, {}) \
                or named_by(uuid_of(writes)) != [written_if] or around[writes] != in_otherwise + ((keep_if, "then"),):
            wrong.append("the file must be written only where what was copied is a save code to keep, and the run must say that it is connected only when it was written")
        if [index for index in sets("话") if parameters[index - 1].get("WFTextActionText") == CONNECTED] != [ifs.get(written_if, {}).get("end", 0) - 3]:
            wrong.append("the run says that it is connected somewhere else than after the file was written")
        # The clipboard is emptied there, and only there: the one action that puts anything on the clipboard
        # is handed a Text that holds nothing, the action right in front of it, which no other action reads.
        clears = kinds.index("setclipboard") if "setclipboard" in kinds else -1
        if clears >= 0 and (clears != ifs.get(written_if, {}).get("end", 0) - 1 or kinds[clears - 1] != "gettext" or parameters[clears - 1].get("WFTextActionText") != ""
                            or _rest(parameters[clears]) != {"WFInput": attachment({"Type": "ActionOutput", "OutputUUID": uuid_of(clears - 1), "OutputName": "Text"})}
                            or named_by(uuid_of(clears - 1)) != [clears] or named_by(uuid_of(clears))):
            wrong.append("the clipboard must be emptied, and nothing else put on it, in one place: right after the run says that it is connected")
    # ---- The alert. One, in the run that keeps a save code and nowhere else: right after the End of the If
    # on whether the file was written, so that it says whichever of the two sentences that run was given,
    # and right in front of the two actions that give 说 its "1". It is ALERT, parameter for parameter: the
    # piece's name, 话 and nothing beside it, no Cancel. 话 is read by the alert and by the notification, and
    # by nothing else.
    shows = kinds.index("alert") if "alert" in kinds else -1
    if shows >= 0:
        written_end = ifs.get(one(if_on_output(uuid_of(writes)), "one If must ask whether the file was written"), {}).get("end", -2) if writes >= 0 else -2
        if _rest(parameters[shows]) != ALERT or shows != written_end + 1 or around[shows] != in_otherwise + ((keep_if, "then"),) \
                or sets("说")[-1:] != [shows + 2] or named_by(uuid_of(shows)):
            wrong.append("the alert must be the piece's name and 话, with no Cancel, shown once: where a save code is kept, after the file was or was not written, "
                         "and 说 must be \"1\" right after it")
    heard = sorted(index for index, p in enumerate(parameters) if any(ref == variable("话") for ref in references(_rest(p))))
    if heard != sorted(index for index in (shows, tells) if index >= 0):
        wrong.append("话 must be read by the alert and by the notification, and by nothing else")
    # ---- A save code that was copied goes nowhere else. What was copied is named by three actions of this
    # piece's own (the question of its shape, the comparison, the text that is written), and by the old
    # piece's look at what was copied, which stands in the Otherwise of the If on 码: there a save code is
    # passed over as a password is (像密码), and nothing else is done with it.
    if copied:
        own = sorted(shape_of(copied) + sames + ([names - 1] if names > 0 else []))
        for index in named_by(copied):
            if index not in own and (a_code_if, "otherwise") not in around[index]:
                wrong.append(f"action {index} ({kinds[index]}) reads what was copied where it may be a save code")
        passed = part(a_code_if, "then")
        if passed is None or [kind for kind, _ in passed] != ["gettext", "setvariable"] or passed[0][1].get("WFTextActionText") != "1" \
                or passed[1][1].get("WFVariableName") != "像密码" or around[a_code_if] != in_otherwise + ((keep_if, "otherwise"), (second, "then")):
            wrong.append("a save code that was copied and not kept must be passed over as what looks like a password is, and nothing else")
    # ---- Where what was copied holds no character. One Match Text asks it, of which one If asks. In r8.4
    # and in the draft that reads the clipboard through a Text that If has no Otherwise: nothing is done, and
    # the screen is next. In the draft that asks Get URLs from Input (BY_URLS) the Otherwise is ASKED_AGAIN
    # and nothing else: the action is handed the clipboard itself, as it is, and nothing beside it; what it
    # gives goes one way, a Text of it, the blanks off its two ends, and that is asked whether it is one
    # public web address and whether it is this site's own page, and is put into 链接 where it is the first
    # and not the second. No other action reads it. So Get URLs from Input never runs where what was copied
    # is a text (a save code is one), never without a credential, and never in a run that was handed something.
    if copied:
        any_if = one(if_on_output(uuid_of(one(shape_of(copied, ANY_CHARACTER), "what was copied must be asked once whether it holds any character"))),
                     "one If must ask whether what was copied holds any character")
        again = part(any_if, "otherwise")
        if way != BY_URLS:
            if again is not None:
                wrong.append("where what was copied holds no character, this build does nothing: that If has no Otherwise")
        elif again is None or [kind for kind, _ in again] != ASKED_AGAIN or asks != ifs[any_if]["otherwise"] + 1:
            wrong.append("Get URLs from Input must be asked once, where what was copied holds no character and nowhere else, and what it gives must go one way")
        else:
            as_text, found, one_link, link_if, ours, ours_if, kept = (asks + more for more in (1, 2, 3, 4, 7, 8, 12))
            if _rest(parameters[asks]) != {"WFInput": attachment({"Type": "ActionOutput", "OutputUUID": uuid_of(clip), "OutputName": "Clipboard"})}:
                wrong.append("Get URLs from Input must be handed the clipboard itself, as it is, and nothing else")
            if named_by(uuid_of(asks)) != [as_text] or not is_only(parameters[as_text].get("WFTextActionText"), uuid_of(asks)) \
                    or named_by(uuid_of(as_text)) != [found] or not trims(found, uuid_of(as_text)) or sorted(named_by(uuid_of(found))) != [one_link, ours, kept] \
                    or shape_of(uuid_of(found), ONE_LINK) != [one_link] or named_by(uuid_of(one_link)) != [link_if] or if_on_output(uuid_of(one_link)) != [link_if] \
                    or shape_of(uuid_of(found), own_pages()) != [ours] or named_by(uuid_of(ours)) != [ours_if] or if_on_output(uuid_of(ours)) != [ours_if] \
                    or "otherwise" in ifs[link_if] or not says(part(ours_if, "then"), SAY["own-page"]) \
                    or parameters[kept].get("WFVariableName") != "链接" or not handed_to(parameters[kept].get("WFInput"), uuid_of(found)) \
                    or around[kept][-3:] != ((any_if, "otherwise"), (link_if, "then"), (ours_if, "otherwise")) \
                    or [(parameters[index].get("WFVariableName"), assigned(index)) for index in (asks + 6, asks + 14, asks + 16)] \
                    != [("无物", "0"), ("种类", "link"), ("来源", "copied-link")]:
                wrong.append("what Get URLs from Input gives must go one way: a Text of it, the blanks off its two ends, and that is saved as the link that was copied "
                             "only where it is one public web address and not this site's own page")
    if wrong:
        raise ValueError("; ".join(dict.fromkeys(wrong)))
    return {kind: kinds.count(kind) for kind in sorted(set(kinds))}


def _written_out(workflow, handed):
    """The text an action is handed, when what it is handed is the output of a Text that is written out; else None."""
    if not isinstance(handed, dict) or handed.get("WFSerializationType") != "WFTextTokenAttachment":
        return None
    for action in workflow["WFWorkflowActions"]:
        p = action["WFWorkflowActionParameters"]
        if p.get("UUID") == handed["Value"].get("OutputUUID") and action["WFWorkflowActionIdentifier"].endswith(".gettext"):
            return p.get("WFTextActionText") if isinstance(p.get("WFTextActionText"), str) else None
    return None


def _name_in(workflow, named):
    """How a file action names its file, read from the build: a name that is written out, in quotes; or,
    where the action is handed one variable, what that variable is given, with ‹…› where the name of the
    device stands (and what is done to it). Anything else: as it is, in capitals."""
    if isinstance(named, str):
        return repr(named) + " (WRITTEN OUT: one file for every device)"
    actions = workflow["WFWorkflowActions"]
    parameters = [a["WFWorkflowActionParameters"] for a in actions]
    by_uuid = {p.get("UUID"): (a["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions."), p) for a, p in zip(actions, parameters)}

    def one_reference(value):
        inner = value.get("Value", {}) if isinstance(value, dict) else {}
        refs = list(inner.get("attachmentsByRange", {}).values())
        return (inner.get("string"), refs[0]) if len(refs) == 1 else (None, None)

    template, ref = one_reference(named)
    if template != OBJ or ref.get("Type") != "Variable":
        return "NOT ONE VARIABLE"
    given = [p for p in parameters if p.get("WFVariableName") == ref.get("VariableName") and "WFInput" in p and "WFCondition" not in p]
    if len(given) != 1:
        return f"THE VARIABLE {ref.get('VariableName')} IS GIVEN {len(given)} TIMES"
    kind, source = by_uuid.get(given[0]["WFInput"]["Value"].get("OutputUUID"), (None, {}))
    words, part = one_reference(source.get("WFTextActionText")) if kind == "gettext" else (None, None)
    kind, cleaned = by_uuid.get((part or {}).get("OutputUUID"), (None, {}))
    _, asked = one_reference(cleaned.get("WFInput")) if kind == "text.replace" else (None, None)
    kind, device = by_uuid.get((asked or {}).get("OutputUUID"), (None, {}))
    if words is None or kind != "getdevicedetails":
        return "NOT A NAME MADE OF THE DEVICE'S"
    how = f"{cleaned.get('WFReplaceTextFind')} as {cleaned.get('WFReplaceTextReplace')!r}"
    return "'" + words.replace(OBJ, f"‹{device.get('WFDeviceDetail')}; {how}›") + "'"


def _title(alert):
    """What stands above an alert, in quotes when it is written out."""
    title = alert.get("WFAlertActionTitle")
    return repr(title) if isinstance(title, str) else "A TITLE THAT IS NOT WRITTEN OUT"


def describe(workflow):
    """What a build asks when it is added, what it holds where a credential could be, and which file it
    reads and writes, read from the build itself and not from this script: one line each."""
    actions = workflow["WFWorkflowActions"]
    kinds = _kinds(workflow)
    parameters = [a["WFWorkflowActionParameters"] for a in actions]
    lines = [f"{len(actions)} actions", f"import questions: {len(workflow['WFWorkflowImportQuestions'])}"]
    offered = workflow.get("WFWorkflowTypes", [])
    lines.append("offered for: " + (", ".join(kind for kind in offered if kind != ON_SCREEN) or "nothing")
                 + "; what is on the screen: " + ("RECEIVED (asked for before the first action of a run that is handed nothing)" if ON_SCREEN in offered else "not received"))
    first = parameters[0].get("WFTextActionText") if kinds and kinds[0] == "gettext" else None
    lines.append("the first action, a Text (the box): " + ("not there" if first is None else "empty (0 characters)" if first == "" else "NOT EMPTY"))
    for kind, key, does in (("documentpicker.open", "WFGetFilePath", "reads"), ("documentpicker.save", "WFFileDestinationPath", "writes")):
        for p in (p for k, p in zip(kinds, parameters) if k == kind):
            where = "A PLACE IS NAMED" if any(name in p for name in ("WFFile", "WFFolder")) else "no place named (the Shortcuts folder of iCloud Drive)"
            asks = "ASKS" if p.get("WFShowFilePicker") or p.get("WFAskWhereToSave") else "asks nothing"
            lines.append(f"{does} a file: {_name_in(workflow, p.get(key))}; {where}; {asks}")
    clip = kinds.index("getclipboard") if "getclipboard" in kinds else -1
    after = kinds[clip + 1:clip + 2]
    lines.append("the clipboard is read: " + ("NOT AT ALL" if clip < 0 else "handed to Replace Text as it is" if after == ["text.replace"]
                                               else "through a Text that holds it" if after == ["gettext"] else "IN ANOTHER WAY")
                 + ("; and Get URLs from Input is asked for it" if "detect.link" in kinds else ""))
    put = [p.get("WFInput") for k, p in zip(kinds, parameters) if k == "setclipboard"]
    lines.append("puts on the clipboard: " + ("nothing, ever" if not put else ", ".join(
        "an empty text (the clipboard is emptied)" if _written_out(workflow, handed) == "" else "SOMETHING" for handed in put)))
    alerts = [p for k, p in zip(kinds, parameters) if k == "alert"]
    lines.append("alerts of its own: " + ("none" if not alerts else ", ".join(
        f"{_title(p)}, " + ("WITH A CANCEL BUTTON" if p.get("WFAlertActionCancelButtonShown") is not False else "one button") for p in alerts)))
    shaped = sum(bool(re.search(CREDENTIAL, words)) for words in literals(workflow))
    lines.append(f"texts in the file that are a credential by their shape: {shaped}")
    return lines


# --------------------------------------------------------------------------------------------- self-test
# The action list is run here one action at a time, with a phone and a core that exist only in this
# script (the old builder's, as they were, and a folder of files beside them). It is not an iPhone:
# iPhone's own boxes, what the system hands over, how a picture is written, what "Get Clipboard" gives for
# something that was copied and is not a text (Clipboard: the stand-in is told, and is run each way), and
# above all what iPhone does with a file in iCloud Drive (whether it is read where the person is, what is
# on the screen when there is no iCloud Drive) are settled on a phone. What is checked here is the piece's
# own logic, and that it is the old piece's.
def _python(pattern):
    return pattern.replace(r"\z", r"\Z")


class Core:
    """A stand-in for the core: what it was sent, and what it answers."""

    def __init__(self, origin, credential, mode="ok"):
        self.origin, self.credential, self.mode = origin, credential, mode
        self.requests, self.saved, self.assets = [], [], {}

    def __call__(self, url, method, headers, body):
        self.requests.append({"method": method, "url": url, "headers": dict(headers), "body": body})
        if self.mode == "down":
            return "<html>502 Bad Gateway</html>"
        path = url.removeprefix(self.origin)
        if method == "PUT" and "/upload" in path:
            if headers["Authorization"] != "none":
                raise AssertionError("the credential went to the upload address")
            self.assets[path.split("/")[3]]["data"] = bytes(body)
            return ""
        if headers["Authorization"] != f"Bearer {self.credential}" or self.mode == "unauthorized":
            return '{"error":{"code":"unauthorized","message":"这台设备的凭据无效。"}}'
        if (method, path) == ("POST", "/v1/assets"):
            asked = json.loads(body)
            if self.mode == "too-large":
                return '{"error":{"code":"too_large","message":"最大能存 3 MB。"}}'
            if self.mode == "over-quota":
                return '{"asset_id":"fil_q1","status":"over_quota"}'
            self.assets["fil_a1"] = {"sha256": asked["sha256"], "bytes": asked["bytes"], "data": None}
            if self.mode == "stored":
                return '{"asset_id":"fil_a1","status":"stored"}'
            return json.dumps({"asset_id": "fil_a1", "status": "upload", "upload_url": f"{self.origin}/v1/assets/fil_a1/upload?sig=s"}).replace("/", "\\/")
        if method == "POST" and path.endswith("/complete"):
            asset = self.assets[path.split("/")[3]]
            if asset["data"] is None or len(asset["data"]) != asset["bytes"] or hashlib.sha256(asset["data"]).hexdigest() != asset["sha256"]:
                return '{"error":{"code":"conflict","message":"…"}}'
            return ""
        if (method, path) == ("POST", "/v1/items"):
            item = json.loads(body)
            if self.mode == "refused":
                return '{"error":{"code":"bad_request","message":"…"}}'
            if self.mode == "duplicate":
                return '{"status":"duplicate","item_id":"itm_old","message_key":"duplicate","message":"之前存过了，没有重复存。"}'
            self.saved.append(item)
            return '{"message":"已存入。","item_id":"itm_new","message_key":"saved","status":"saved"}'
        raise AssertionError(f"a request this piece should not make: {method} {url}")


class Clipboard:
    """A stand-in for the clipboard as a phone holds it: the things that were copied, one or several, in the
    order they were copied in, and each of them in one kind or in several at once. A thing is written here
    as what it can be read as:
        "text"   plain text;
        "rich"   rich text: read as text, it is its characters;
        "url"    an address;
        "image"  a picture;
        "file"   a file, by its name.
    Copied from Safari's address bar, an address is one thing of two kinds, "url" and the same characters as
    "text". (A clipboard that is written as one text, as the old self-test's cases write theirs, is one thing
    that is plain text; an empty one is nothing copied.)

    As a text the clipboard is what each thing reads as, a line each, as a Text action writes a list. (What
    Replace Text does with a list that it is handed as it is was not measured: one text here as well.) A
    thing reads as its plain text, or as the characters of its rich text; a picture and a file read as
    nothing.

    What a thing reads as that has an address and no text is NOT known: nobody has read on a phone what
    "Get Clipboard" gives for it where a text is wanted (internal-qa#196 c7797348408; window eight, where a
    link that was copied in Safari's share sheet took the screen, is why it is asked). So the stand-in is
    told, and the cases are run each way. Three things it is told, one for each way the three builds of
    this script ask the clipboard:
        handed   True: where an action is handed the clipboard as it is (the Replace Text that takes the
                 blanks off its two ends: r8.4), such a thing reads as its address. False: as nothing.
        held     the same, where a Text action holds the clipboard (the draft IN_A_TEXT).
        asked    True: Get URLs from Input, handed the clipboard itself, is given such a thing's address
                 (the draft BY_URLS). False: it is given nothing for it.
    Get URLs from Input is given the address of every thing that has one beside its text as well, and the
    addresses that stand in a thing's text (http:// or https:// to the next blank: a stand-in, as in
    ios/build_web.py); what it gives is read as a text with a line for each address."""

    def __init__(self, *things, handed=True, held=True, asked=True):
        self.things, self.handed, self.held, self.asked = things, handed, held, asked

    def text(self, held=False):
        """The clipboard as a text, where a Text holds it (`held`) or where an action is handed it as it is;
        None when nothing on it reads as text there."""
        as_its_address = self.held if held else self.handed
        lines = [thing.get("text", thing.get("rich", thing.get("url"))) for thing in self.things
                 if "text" in thing or "rich" in thing or ("url" in thing and as_its_address)]
        return "\n".join(lines) if lines else None

    def urls(self):
        """What Get URLs from Input gives when it is handed the clipboard itself; None when it finds no address."""
        found = []
        for thing in self.things:
            words = thing.get("text", thing.get("rich"))
            if "url" in thing:
                found += [thing["url"]] if words is not None or self.asked else []
            elif words is not None:
                found += re.findall(r"https?://\S+", words)
        return "\n".join(found) if found else None


def run(workflow, core, handed="", clipboard="", screen=None, phone=None):
    """Run the piece once. Returns what the run said (in the notification, or in the alert: what was said in
    the alert is counted on the phone as well, `alerts`), what was touched on the way (the clipboard,
    the screen), and whether what was handed over was read (an If that asks whether anything was handed
    over does not read it). `clipboard`: one text, or the things that were copied and how the phone reads
    them (Clipboard). `phone`: the device's name and the files the piece may read and write (Phone);
    what it did with them, and what it put on the clipboard, is counted there, and a run that the system
    ended at a file action returns what was done until then."""
    actions = workflow["WFWorkflowActions"]
    outputs, variables, touched, said, looked_at = {}, {}, [], [], []

    def get(ref, asking=False):
        """None: nothing (an action that did not run or gave nothing). An empty text is a value, as on iOS."""
        if ref["Type"] == "ExtensionInput":
            if not asking:
                looked_at.append(True)
            return handed or None
        if ref["Type"] == "Variable":
            return variables.get(ref["VariableName"])
        return outputs.get(ref["OutputUUID"])

    def value(parameter, held=False):
        """What a parameter is. `held`: it is what a Text action holds (the clipboard may read otherwise there)."""
        if isinstance(parameter, str):
            return parameter
        if parameter.get("WFSerializationType") == "WFTextTokenAttachment":
            return get(parameter["Value"])  # may be None
        inner = parameter["Value"]
        parts, refs = inner["string"].split("\ufffc"), [inner["attachmentsByRange"][key] for key in
                                                        sorted(inner["attachmentsByRange"], key=lambda k: int(k[1:].split(",")[0]))]
        if inner["string"] == "\ufffc" and isinstance(get(refs[0]), (Picture, dict)):
            return get(refs[0])
        out = parts[0]
        for ref, part in zip(refs, parts[1:], strict=True):
            piece = get(ref)
            if isinstance(piece, Picture):
                raise AssertionError("a picture is written into a text")
            if isinstance(piece, Clipboard):
                piece = piece.text(held)
            out += (piece or "") + part
        return out

    # Where each If and each Repeat ends, and where an If's Otherwise is.
    ends, otherwise, opened = {}, {}, {}
    for index, action in enumerate(actions):
        p = action["WFWorkflowActionParameters"]
        if "GroupingIdentifier" in p:
            if p["WFControlFlowMode"] == 0:
                opened[p["GroupingIdentifier"]] = index
            elif p["WFControlFlowMode"] == 1:
                otherwise[opened[p["GroupingIdentifier"]]] = index
            else:
                ends[opened[p["GroupingIdentifier"]]] = index
    starts = {end: start for start, end in ends.items()}
    turns = {}
    index = 0
    while index < len(actions):
        kind = actions[index]["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.")
        p = actions[index]["WFWorkflowActionParameters"]
        uid = p["UUID"]
        if kind == "conditional":
            mode = p["WFControlFlowMode"]
            if mode == 0:
                looked = get(p["WFInput"]["Variable"]["Value"], asking=True)
                condition = p["WFCondition"]
                if condition in (4, 5):
                    if isinstance(looked, Picture):
                        raise AssertionError("an If compares a picture with a text")
                    holds = (looked == value(p["WFConditionalActionString"])) == (condition == 4)
                else:
                    holds = (looked is not None) == (condition == 100)
                if not holds:
                    index = otherwise.get(index, ends[index])
            elif mode == 1:
                index = ends[starts_of(otherwise, index)]
        elif kind == "repeat.count":
            if p["WFControlFlowMode"] == 0:
                turns[index] = p["WFRepeatCount"]
            else:
                start = starts[index]
                turns[start] -= 1
                if turns[start] > 0:
                    index = start
        elif kind == "comment":
            pass
        elif kind == "gettext":
            outputs[uid] = value(p["WFTextActionText"], held=True)
        elif kind == "setvariable":
            variables[p["WFVariableName"]] = value(p["WFInput"])
        elif kind == "text.match":
            found = re.search(_python(p["WFMatchTextPattern"]), value(p["text"]))
            outputs[uid] = (found[0] or "\x00") if found else None
        elif kind == "text.replace" and p["WFReplaceTextFind"] == NOT_IN_A_NAME:
            # The one pattern Python's `re` cannot read: asked of each character as file_of() asks it.
            outputs[uid] = file_of(value(p["WFInput"])).removeprefix(FILE_STEM).removesuffix(FILE_END)
        elif kind == "text.replace":
            replacement = re.sub(r"\$(\d)", r"\\\1", p["WFReplaceTextReplace"])
            outputs[uid] = re.sub(_python(p["WFReplaceTextFind"]), replacement, value(p["WFInput"]))
        elif kind == "getclipboard":
            touched.append("clipboard")
            # Nothing copied: the action gives nothing. Things copied: the things, whatever they read as.
            outputs[uid] = (clipboard if clipboard.things else None) if isinstance(clipboard, Clipboard) else clipboard or None
        elif kind == "detect.link":
            # Handed the clipboard itself (check() lets it be handed nothing else). A clipboard that is one
            # text: the addresses that stand in it. Nothing copied, or no address: the action gives nothing.
            source = value(p["WFInput"])
            phone.urls += 1
            outputs[uid] = source.urls() if isinstance(source, Clipboard) else "\n".join(re.findall(r"https?://\S+", source or "")) or None
        elif kind == "takescreenshot":
            touched.append("screen")
            outputs[uid] = screen
        elif kind == "image.resize":
            outputs[uid] = value(p["WFImage"])
        elif kind == "image.convert":
            outputs[uid] = value(p["WFInput"])
        elif kind == "properties.files":
            outputs[uid] = str(len(value(p["WFInput"]) or b""))
        elif kind == "format.filesize":
            outputs[uid] = f"{int(value(p['WFFileSize'])):,} bytes"
        elif kind == "hash":
            outputs[uid] = hashlib.sha256(value(p["WFInput"])).hexdigest().upper()
        elif kind == "number.random":
            outputs[uid] = "123,456,789"
        elif kind == "detect.dictionary":
            outputs[uid] = json.loads(value(p["WFInput"]))
        elif kind == "getvalueforkey":
            outputs[uid] = value(p["WFInput"]).get(p["WFDictionaryKey"], "")
        elif kind == "downloadurl":
            headers = {item["WFKey"]["Value"]["string"]: value(item["WFValue"]) for item in p["WFHTTPHeaders"]["Value"]["WFDictionaryFieldValueItems"]}
            outputs[uid] = core(value(p["WFURL"]), value(p["WFHTTPMethod"]), headers, value(p["WFRequestVariable"]))
        elif kind == "notification":
            said.append(value(p["WFNotificationActionBody"]))
        elif kind == "getdevicedetails":
            if p["WFDeviceDetail"] != "Device Name":
                raise AssertionError(f"the self-test's phone is asked for {p['WFDeviceDetail']!r}")
            outputs[uid] = phone.name
        elif kind == "documentpicker.open":
            phone.read += 1
            if not phone.drive:
                phone.stopped = kind
                break
            # Nothing when the file is not there: the action is told not to end the run for that.
            phone.asked.append(value(p["WFGetFilePath"]))
            outputs[uid] = phone.files.get(phone.asked[-1])
        elif kind == "setitemname":
            outputs[uid] = (value(p["WFName"]), value(p["WFInput"]))
        elif kind == "documentpicker.save":
            if not phone.drive:
                phone.stopped = kind
                break
            name, content = value(p["WFInput"])
            if name != value(p["WFFileDestinationPath"]):
                raise AssertionError("a file is written under another name than the one it was given")
            outputs[uid] = None
            if phone.takes:
                phone.files[name] = outputs[uid] = content
                phone.written.append(content)
        elif kind == "setclipboard":
            phone.copied.append(value(p["WFInput"]))
        elif kind == "alert":
            # The alert: its one button is pressed and the run goes on. With a Cancel button the run could end there.
            if p.get("WFAlertActionCancelButtonShown") is not False:
                raise AssertionError("the alert has a Cancel button")
            said.append(value(p["WFAlertActionMessage"]))
            phone.alerts.append((value(p["WFAlertActionTitle"]), said[-1]))
        else:
            raise AssertionError(f"the self-test does not know {kind}")
        index += 1
    return said, touched, bool(looked_at)


# What the self-test's phone is called where a case says nothing else: a name as the system makes one up,
# with a blank and a mark in it that do not go into a file's name. And its file, the name written out.
THIS, ITS_FILE = "Kim’s iPhone", "KeepEssence-save-code-Kim_s_iPhone.txt"


class Phone:
    """A stand-in for what the piece has of the phone: its name, the files in the Shortcuts folder of
    iCloud Drive, and whether there is an iCloud Drive at all. Without one, the first action that names a
    file ends the run with a box of the system's own (iOS 27.0 simulator: "Location Doesn't Exist");
    `stopped` is then that action. `takes`: whether a file that is written is taken; when not, the action
    that writes gives nothing back. `folder`: the folder itself, not a copy of it, for two devices of one
    Apple account, which have the one folder between them. What the piece read (`asked`: under which
    names) and wrote, what it put on the clipboard (`copied`), what it said in an alert (`alerts`: what
    stood above it, and the sentence), and how often it asked Get URLs from Input (`urls`), is counted here."""

    def __init__(self, files=None, drive=True, takes=True, name=THIS, folder=None):
        self.files, self.drive, self.takes, self.name = (folder if folder is not None else dict(files or {})), drive, takes, name
        self.read, self.asked, self.written, self.copied, self.stopped, self.alerts, self.urls = 0, [], [], [], None, [], 0


def boxed_with(workflow, pasted):
    """The piece as it stands in a library after `pasted` was put into its first action by hand, in the
    editor: the way out for a phone without iCloud Drive."""
    piece = copy.deepcopy(workflow)
    piece["WFWorkflowActions"][0]["WFWorkflowActionParameters"]["WFTextActionText"] = pasted
    return piece


def old_piece():
    """The piece of `59b5d4f3`, as its builder wrote it with a placeholder where the credential goes."""
    data = OLD_PIECE.read_bytes()
    if hashlib.sha256(data).hexdigest() != OLD_PIECE_SHA256:
        raise ValueError(f"{OLD_PIECE.name} is not the old piece (sha256 {OLD_PIECE_SHA256})")
    return plistlib.loads(data)


# The actions that are not the old piece's, place by place, each as (kind, If mode). Where each place
# stands among the old piece's actions is in differences().
_SET = [("gettext", None), ("setvariable", None)]
OWN = {
    # In front of the old first action: the box and its trimmed ends, 盒, the If on the box's shape (the box
    # into 凭; Otherwise the device's name, made fit for a file's name, the file's name into 档, and the
    # file, as text, trimmed, into 凭).
    "the box and the file": [("gettext", None), ("text.replace", None), *_SET, ("text.match", None), ("conditional", 0), *_SET, ("setvariable", None),
                             ("conditional", 1), ("getdevicedetails", None), ("text.replace", None), *_SET,
                             ("documentpicker.open", None), ("gettext", None), ("text.replace", None), ("setvariable", None), ("conditional", 2)],
    # In front of the If on what was handed over: 通, and the If on the credential's shape; and 说.
    "is it connected": [*_SET, ("text.match", None), ("conditional", 0), *_SET, ("conditional", 2), *_SET],
    # Right after that If: the If on 通 around what is done with what was handed over …
    "handed over, connected": [("conditional", 0)],
    # … and in front of that If's Otherwise: its Otherwise, the sentence, its End.
    "handed over, not connected": [("conditional", 1), *_SET, ("conditional", 2)],
    # After the clipboard was read and trimmed: 码 and 新; the If on its shape (码; where the piece does not
    # go by the box, the comparison with the credential and 新); the If on 新 (the sentence, the text, its
    # name, the file written, the If on that, the sentence and the clipboard emptied; the alert, and 说); its
    # Otherwise; the If on 通.
    "a save code copied": [*_SET, *_SET, ("text.match", None), ("conditional", 0), *_SET, ("conditional", 0), ("gettext", None), ("text.match", None),
                           ("conditional", 0), ("conditional", 1), *_SET, ("conditional", 2), ("conditional", 2), ("conditional", 2),
                           ("conditional", 0), *_SET, ("gettext", None), ("setitemname", None), ("documentpicker.save", None), ("conditional", 0), *_SET,
                           ("gettext", None), ("setclipboard", None), ("conditional", 2), ("alert", None), *_SET, ("conditional", 1), ("conditional", 0)],
    # After 无物 and 像密码 were set: the If on 码 (像密码), and its Otherwise around the old look at what was copied …
    "a save code passed over": [("conditional", 0), *_SET, ("conditional", 1)],
    # … and after that look: its End.
    "the rest looked at": [("conditional", 2)],
    # In front of the End of the If on what was handed over: the Otherwise of the If on 通, the sentence,
    # its End, and the End of the If on 新.
    "nothing handed over, not connected": [("conditional", 1), *_SET, ("conditional", 2), ("conditional", 2)],
    # In front of the old piece's last action, the notification: the If on 说 …
    "not said in the alert": [("conditional", 0)],
    # … and after it: its End.
    "the notification's If ends": [("conditional", 2)],
}
# And the actions a draft of r8.5 adds to those, in one place each.
OWN_AGAIN = {
    AS_IT_WAS: {},
    # In front of the End of the If on whether what was copied holds any character: its Otherwise, and what
    # stands in it (ASKED_AGAIN, which ends with the two Ends of its own Ifs).
    BY_URLS: {"no text copied, Get URLs asked": [("conditional", 1), ("detect.link", None), ("gettext", None), ("text.replace", None), ("text.match", None),
                                               ("conditional", 0), *_SET, ("text.match", None), ("conditional", 0), *_SET, ("conditional", 1), ("setvariable", None),
                                               *_SET, *_SET, ("conditional", 2), ("conditional", 2)]},
    # Between Get Clipboard and the Replace Text that trims it: the Text that holds the clipboard.
    IN_A_TEXT: {"the clipboard held in a Text": [("gettext", None)]},
}


def differences(old, new):
    """Where `new` is not `old`, each as one line; an empty list when `new` is the old piece but for where
    the credential comes from, the save code that is kept, the part for a run without a credential, and
    one sentence. What may differ, and nothing else:
      - what the piece is offered for: the old piece's (TYPES) without what is on the screen (RECEIVES);
      - the old piece's first action, a Text: there it is the credential, here it is 凭 (one reference);
      - the comment (what it says of the piece; a comment does nothing);
      - the sentence for a credential that no longer works (WAS → SAY), in the Texts that hold it;
      - the actions of this piece's own (OWN), in eight places among the old piece's.
    (r8.4, change 乙: ten places. The two more are around the old piece's last action.)
    (The two drafts of r8.5, by how `new` reads the clipboard, reads_clipboard(): one place more each,
    OWN_AGAIN, and the comment says r8.5. In the draft that reads the clipboard through a Text, the old
    piece's Replace Text that trims the clipboard is handed that Text, the action in front of it, where it
    was handed the clipboard: the one old action, beside the three above, that is not as it was.)
    Every other action is the old piece's, in the old order, under the UUID it had."""
    found = []
    old_actions, new_actions = old["WFWorkflowActions"], new["WFWorkflowActions"]
    uuid = lambda action: action["WFWorkflowActionParameters"]["UUID"]  # noqa: E731
    theirs = {uuid(action) for action in old_actions}
    kept = [action for action in new_actions if uuid(action) in theirs]
    if len(kept) != len(old_actions):
        found.append(f"{len(old_actions)} actions in the old piece, {len(kept)} of them in the new one")
    resaid = {WAS[key]: SAY[key] for key in WAS}
    way = reads_clipboard(new)
    old_kinds = _kinds(old)
    # Where the old piece trims the clipboard, and what it is handed there: the clipboard.
    trim = old_kinds.index("getclipboard") + 1 if "getclipboard" in old_kinds else -1
    clipboard = text(OBJ, {"Type": "ActionOutput", "OutputUUID": uuid(old_actions[trim - 1]), "OutputName": "Clipboard"}) if trim > 0 else None
    for index, (was, now) in enumerate(zip(old_actions, kept)):
        if was == now:
            continue
        before, after = was["WFWorkflowActionParameters"], now["WFWorkflowActionParameters"]
        if index == 0 and was["WFWorkflowActionIdentifier"] == now["WFWorkflowActionIdentifier"] and _rest(before).keys() == {"WFTextActionText"} \
                and {**before, "WFTextActionText": text(OBJ, variable("凭"))} == after and before["WFTextActionText"] == OLD_PLACEHOLDER:
            continue
        if was["WFWorkflowActionIdentifier"] == now["WFWorkflowActionIdentifier"] == "is.workflow.actions.comment" \
                and before["WFCommentActionText"].startswith(f"KeepEssence {MARK} {FROM_REVISION}\n") and {**before, "WFCommentActionText": comment_of(way)} == after:
            continue
        if way == IN_A_TEXT and index == trim and was["WFWorkflowActionIdentifier"] == now["WFWorkflowActionIdentifier"] and before.get("WFInput") == clipboard:
            # Handed the action that stands right in front of it in the new piece, which is not the old piece's
            # (that it is a Text, and where it stands, is asked below; what it holds, by check()).
            ahead = new_actions[new_actions.index(now) - 1]
            if uuid(ahead) not in theirs and {**before, "WFInput": text(OBJ, {"Type": "ActionOutput", "OutputUUID": uuid(ahead), "OutputName": "Text"})} == after:
                continue
        if was["WFWorkflowActionIdentifier"] == now["WFWorkflowActionIdentifier"] == "is.workflow.actions.gettext" \
                and before.get("WFTextActionText") in list(resaid) and {**before, "WFTextActionText": resaid[before["WFTextActionText"]]} == after:
            continue
        found.append(f"old action {index} ({was['WFWorkflowActionIdentifier']}) is not as it was")
    # A sentence that was to change is said nowhere any more.
    for index, action in enumerate(new_actions):
        if action["WFWorkflowActionParameters"].get("WFTextActionText") in list(resaid):
            found.append(f"action {index} still holds the old piece's sentence {action['WFWorkflowActionParameters']['WFTextActionText']!r}")
    for key in sorted(set(old) | set(new)):
        if key == "WFWorkflowTypes" and (old.get(key), new.get(key)) == (TYPES, RECEIVES):
            continue
        if key != "WFWorkflowActions" and old.get(key) != new.get(key):
            found.append(f"{key} is not as it was")
    # This piece's own: which they are and where they stand, counted in the old piece's actions. The
    # places are found in the old piece itself.
    kinds = _kinds(old)
    parameters = [action["WFWorkflowActionParameters"] for action in old_actions]
    try:
        ifs, _ = _ifs(kinds, parameters)
        handed = next(index for index in sorted(ifs) if parameters[index]["WFInput"]["Variable"]["Value"] == INPUT)
        # The second of the two that give 像密码 its "0": the Set Variable.
        secret = next(index for index in range(kinds.index("getclipboard"), len(kinds)) if parameters[index].get("WFVariableName") == "像密码")
        # The old look at what was copied: the Match Text after that, and the If on it, to its End.
        looked = ifs[secret + 2]["end"]
        places = {"the box and the file": 0, "is it connected": handed, "handed over, connected": handed + 1,
                  "handed over, not connected": ifs[handed]["otherwise"], "a save code copied": kinds.index("getclipboard") + 2,
                  "a save code passed over": secret + 1, "the rest looked at": looked + 1, "nothing handed over, not connected": ifs[handed]["end"],
                  "not said in the alert": kinds.index("notification"), "the notification's If ends": kinds.index("notification") + 1}
        # The drafts' one place more: the old piece's If on whether what was copied holds any character is
        # the one right after the Match Text that asks it; its End. And the old piece's Replace Text that
        # trims the clipboard.
        any_if = next(index for index in range(len(kinds)) if parameters[index].get("WFMatchTextPattern") == ANY_CHARACTER) + 1
        places.update({"no text copied, Get URLs asked": ifs[any_if]["end"], "the clipboard held in a Text": kinds.index("getclipboard") + 1})
        if kinds.index("notification") != len(kinds) - 1:
            raise ValueError("the old piece's last action is not its notification")
    except (KeyError, StopIteration, ValueError):
        return found + ["the old piece is not built as this script reads it"]
    own = {**OWN, **OWN_AGAIN[way]}
    must = sorted((places[name], shape) for name, shape in own.items())
    stand, before = {}, 0
    for action in new_actions:
        if uuid(action) in theirs:
            before += 1
        else:
            stand.setdefault(before, []).append((action["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions."),
                                                 action["WFWorkflowActionParameters"].get("WFControlFlowMode")))
    if sorted(stand.items()) != must:
        found.append("the actions that are not the old piece's are not the ones they must be, or not where they must be: "
                     + ", ".join(f"{len(shape)} after {before} old actions" for before, shape in sorted(stand.items())))
    return found


def self_test(way=AS_IT_WAS):
    """Everything below, of the build that reads the clipboard that way: each of the three builds is held
    against the old piece, run through every case and spoiled in every way, on its own. One line per
    case; returns how many failed."""
    origin, credential = PRODUCTION, "kd_" + "f" * 40
    piece = build(way)
    counts = check(piece)
    failed = 0

    def line(ok, words, problems=()):
        nonlocal failed
        failed += not ok
        print(("ok   " if ok else "FAIL ") + words + "".join(f"\n       {problem}" for problem in problems))

    def phone(holds=credential, drive=True):
        """A phone (called THIS) whose own file holds `holds`; None: the file is not there (yet)."""
        return Phone({} if holds is None else {ITS_FILE: holds}, drive)

    # ---- 1. The old piece is in the new one.
    template = old_piece()
    found = differences(template, piece)
    line(not found, f"the {len(template['WFWorkflowActions'])} actions of the old piece ({FROM_REVISION}, {FROM_COMMIT[:8]}) are in this one, each as it was "
         "under its own UUID, but for its first action's text, the comment and the sentence for a credential that no longer works; "
         "its settings are the old piece's but for what is on the screen, which this one does not receive; "
         f"{len(piece['WFWorkflowActions']) - len(template['WFWorkflowActions'])} actions are this piece's own, in {len(OWN) + len(OWN_AGAIN[way])} places", found)
    line(reads_clipboard(piece) == way and piece["WFWorkflowActions"][_kinds(piece).index("comment")]["WFWorkflowActionParameters"]["WFCommentActionText"]
         .startswith(f"KeepEssence {MARK} {REVISIONS[way]}\n"),
         f"it is the build that reads the clipboard as `{way}`, by its actions, and its comment calls it {REVISIONS[way]}")
    old = copy.deepcopy(template)
    old["WFWorkflowActions"][0]["WFWorkflowActionParameters"]["WFTextActionText"] = credential

    # ---- 2. The old self-test's cases, each run through the old piece and through the new one on a phone
    # whose file holds the save code.
    DUPLICATE, FAILED = SAY["duplicate"], SAY["failed"]
    # The screen, taken because what was copied was passed over.
    PASSED = SAVED["screen-not-secret"]
    SCREEN = {"kind": "image", "asset_id": "fil_a1"}
    link = "https://example.com/a?b=1&c=%E4%B8%AD#d"
    odd = 'He said "hi"\\ there\n第二行\t尾 😀'
    article = ("这是一篇两万字的长文。" * 2000)[:20000]
    one_link = "https://example.com/a"
    beside = f"好文章 {one_link}\n"
    small, none = Picture(b"\xff\xd8 a 20-byte screen\xd9"), None
    # One byte more than the core takes for a picture: over the limit even when made smaller. (The old
    # self-test asked this of a piece built with a limit of 5 bytes; here it is asked of the piece itself.)
    large = Picture(b"\xff\xd8" + bytes(picture_limit() - 1))
    # name, what is handed over, the clipboard, the core's mood → the sentence, what was touched, and what was saved.
    cases = [
        ("a page handed over", link, "https://other.example/x", "ok", SAVED["page"], [], {"kind": "link", "url": link}),
        ("a page handed over, saved before", link, "", "duplicate", DUPLICATE, [], None),
        ("this site's own page handed over", "https://keepessence.app/save#u=&t=&x=&s=sc", "https://example.com/a", "ok", SAY["own-page"], [], "nothing sent"),
        ("this site's own page, another name under it", "https://www.keepessence.app/", "", "ok", SAY["own-page"], [], "nothing sent"),
        ("handed over, not one web address", "标题 https://example.com/a", "https://example.com/a", "ok", SAY["not-a-link"], [], "nothing sent"),
        ("handed over, an address on this Mac", "http://127.0.0.1:8791/save", "", "ok", SAY["not-a-link"], [], "nothing sent"),
        ("a link copied", "", f"  {link}\n", "ok", SAVED["copied-link"], ["clipboard"], {"kind": "link", "url": link}),
        ("this site's own page copied", "", "https://keepessence.app/approve?code=ABC-DEF", "ok", SAY["own-page"], ["clipboard"], "nothing sent"),
        ("text copied", "", odd, "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": odd}),
        # One address and little beside it: the address.
        ("a title and its link copied: the link", "", beside, "ok", SAVED["copied-link"], ["clipboard"], {"kind": "link", "url": one_link}),
        ("a link and words after it copied: the link", "", "https://v.example.com/iJx9Qa/ 复制此链接，打开App直接观看", "ok", SAVED["copied-link"], ["clipboard"],
         {"kind": "link", "url": "https://v.example.com/iJx9Qa/"}),
        ("a link with a Chinese comma right after it: the link", "", "一双好鞋 http://xhs.example.com/a/Bc1，复制本条信息，打开App查看", "ok", SAVED["copied-link"], ["clipboard"],
         {"kind": "link", "url": "http://xhs.example.com/a/Bc1"}),
        ("a link in brackets, a full stop after it: the link without them", "", "(see https://example.com/wiki/A_(b)?x=1,2.)", "ok", SAVED["copied-link"], ["clipboard"],
         {"kind": "link", "url": "https://example.com/wiki/A_(b)?x=1,2"}),
        ("a title and a link saved before", "", beside, "duplicate", DUPLICATE, ["clipboard"], None),
        (f"a link and {BESIDE_MAX} characters beside it: the link", "", "字" * BESIDE_MAX + one_link, "ok", SAVED["copied-link"], ["clipboard"], {"kind": "link", "url": one_link}),
        (f"a link and {BESIDE_MAX + 1} characters beside it: the text", "", "字" * (BESIDE_MAX + 1) + " " + one_link, "ok", SAVED["copied-text"], ["clipboard"],
         {"kind": "text", "text": "字" * (BESIDE_MAX + 1) + " " + one_link}),
        ("two links copied: the text, whole", "", f"对比一下 {one_link} 和 https://example.org/b", "ok", SAVED["copied-text"], ["clipboard"],
         {"kind": "text", "text": f"对比一下 {one_link} 和 https://example.org/b"}),
        ("the same link twice: the text, whole", "", f"{one_link}\n{one_link}", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": f"{one_link}\n{one_link}"}),
        ("three hundred characters with one link in them: the text, whole", "", "记" * 150 + f" {one_link} " + "录" * 150, "ok", SAVED["copied-text"], ["clipboard"],
         {"kind": "text", "text": "记" * 150 + f" {one_link} " + "录" * 150}),
        ("an address with Chinese in it and a word after: the text, whole", "", "https://zh.example.org/wiki/快捷指令 详情", "ok", SAVED["copied-text"], ["clipboard"],
         {"kind": "text", "text": "https://zh.example.org/wiki/快捷指令 详情"}),
        ("a title and an address on a home network: the text, whole", "", "路由器 http://192.168.1.1/admin", "ok", SAVED["copied-text"], ["clipboard"],
         {"kind": "text", "text": "路由器 http://192.168.1.1/admin"}),
        ("a title and this site's own page copied", "", "KeepEssence https://keepessence.app/today", "ok", SAY["own-page"], ["clipboard"], "nothing sent"),
        # What looks like a password or a code is passed over: the screen.
        ("six digits copied", "", "482913", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        ("digits with a blank copied", "", "482 913", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        ("digits with a hyphen copied", "", "482-913", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        ("four digits copied", "", "4829", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        ("seven digits copied: a text", "", "4829137", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "4829137"}),
        ("eight digits copied, a date: a text", "", "20261207", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "20261207"}),
        ("eight digits with a blank copied, a telephone number: a text", "", "9123 4567", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "9123 4567"}),
        ("six digits with two blanks copied: a text", "", "48 29 13", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "48 29 13"}),
        ("nine digits copied: a text", "", "482913771", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "482913771"}),
        ("three digits copied: a text", "", "482", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "482"}),
        ("a credential copied", "", "ghp_" + "a1B2" * 9, "ok", PASSED, ["clipboard", "screen"], SCREEN),
        ("password: … copied", "", "我的 password: hunter2!", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        # The password question is asked of what would be saved as text. Of a title and its link only the link is sent.
        ("password: … and a link copied: the link, nothing else is sent", "", f"password: hunter2! {one_link}", "ok", SAVED["copied-link"], ["clipboard"],
         {"kind": "link", "url": one_link}),
        ("a title that ends in 密码 and its link: the link", "", f"忘记了 Apple 账户的密码 {one_link}", "ok", SAVED["copied-link"], ["clipboard"], {"kind": "link", "url": one_link}),
        ("重置密码 and a link: the link", "", "重置密码 https://example.com/reset", "ok", SAVED["copied-link"], ["clipboard"], {"kind": "link", "url": "https://example.com/reset"}),
        ("password: … and two links copied: passed over", "", f"password: hunter2! {one_link} https://example.org/b", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        ("one dense string copied", "", "aB3$efGh1jKl", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        ("another dense string copied", "", "Xk9#mP2$vL8q", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        ("a Chinese sentence without blanks that names a product: a text", "", "我买了iPhone17很好用啊真的", "ok", SAVED["copied-text"], ["clipboard"],
         {"kind": "text", "text": "我买了iPhone17很好用啊真的"}),
        ("a short link copied: the link", "", "https://youtu.be/dQw4w9WgXcQ", "ok", SAVED["copied-link"], ["clipboard"], {"kind": "link", "url": "https://youtu.be/dQw4w9WgXcQ"}),
        ("a short link with http copied: the link", "", "http://youtu.be/dQw4w9WgXcQ", "ok", SAVED["copied-link"], ["clipboard"], {"kind": "link", "url": "http://youtu.be/dQw4w9WgXcQ"}),
        ("a short link without https:// copied: a text", "", "youtu.be/dQw4w9WgXcQ", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "youtu.be/dQw4w9WgXcQ"}),
        ("a web address without https://, capitals in it: a text", "", "www.Example.com/Page1", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "www.Example.com/Page1"}),
        ("a mail address copied: a text", "", "Zhang.Wei2026@gmail.com", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "Zhang.Wei2026@gmail.com"}),
        # Known, and left as it is: a file's name with capitals, digits and a mark in it.
        ("a file's name copied: passed over (known)", "", "Report_2026Q4.pdf", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        # A Chinese label, in the two shapes KE v2 cto fixed (2026-12-07). These must be passed over:
        ("密码：hunter2!abc: passed over", "", "密码：hunter2!abc", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        ("密码：Hunter2!abcdef: passed over", "", "密码：Hunter2!abcdef", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        ("我的WiFi密码是Abc12345: passed over", "", "我的WiFi密码是Abc12345", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        ("验证码 482913: passed over", "", "验证码 482913", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        ("【某某银行】验证码482913，5分钟内有效: passed over", "", "【某某银行】验证码482913，5分钟内有效", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        ("您的验证码为 1234: passed over", "", "您的验证码为 1234", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        ("【某某】您的验证码：482913，请勿告诉他人: passed over", "", "【某某】您的验证码：482913，请勿告诉他人", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        ("我的口令=Hunter2abc: passed over", "", "我的口令=Hunter2abc", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        ("密码：Hunter2!abc😀: passed over", "", "密码：Hunter2!abc😀", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        ("密码：****: passed over", "", "密码：****", "ok", PASSED, ["clipboard", "screen"], SCREEN),
        # and these must be saved:
        ("密码学很有趣: a text", "", "密码学很有趣", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "密码学很有趣"}),
        ("这篇讲密码管理器怎么选: a text", "", "这篇讲密码管理器怎么选", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "这篇讲密码管理器怎么选"}),
        ("密码管理器1Password很好用: a text", "", "密码管理器1Password很好用", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "密码管理器1Password很好用"}),
        ("密码学 RSA2048 很有趣: a text", "", "密码学 RSA2048 很有趣", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "密码学 RSA2048 很有趣"}),
        ("输入密码后按 Enter: a text", "", "输入密码后按 Enter", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "输入密码后按 Enter"}),
        ("口令红包 2026: a text", "", "口令红包 2026", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "口令红包 2026"}),
        ("密码错误 1000 次: a text", "", "密码错误 1000 次", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "密码错误 1000 次"}),
        ("动态口令 OTP2026: a text", "", "动态口令 OTP2026", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "动态口令 OTP2026"}),
        ("修改密码 - iPhone使用手册: a text", "", "修改密码 - iPhone使用手册", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "修改密码 - iPhone使用手册"}),
        ("密码：请联系管理员重置您的账户: a text", "", "密码：请联系管理员重置您的账户", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "密码：请联系管理员重置您的账户"}),
        ("a dense string and a face after it: a text", "", "Xk9#mP2$vL8q😀", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "Xk9#mP2$vL8q😀"}),
        # Known, and nothing is added for them: an English label with a full-width colon, traditional characters,
        # full-width digits, a code of three digits, a label without a word that gives a value.
        ("password：hunter2: a text (known)", "", "password：hunter2", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "password：hunter2"}),
        ("密碼：hunter2!abc: a text (known)", "", "密碼：hunter2!abc", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "密碼：hunter2!abc"}),
        ("密码：１２３４５６: a text (known)", "", "密码：１２３４５６", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "密码：１２３４５６"}),
        ("验证码：123: a text (known)", "", "验证码：123", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "验证码：123"}),
        ("WiFi密码 Abc12345: a text (known)", "", "WiFi密码 Abc12345", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": "WiFi密码 Abc12345"}),
        ("a private key copied, long", "", "-----BEGIN OPENSSH PRIVATE KEY-----\n" + "x" * 400, "ok", PASSED, ["clipboard", "screen"], SCREEN),
        ("a code copied, the screen saved before as the same bytes", "", "482913", "stored", PASSED, ["clipboard", "screen"], SCREEN),
        ("a code copied, not the core that answers", "", "482913", "down", FAILED, ["clipboard", "screen"], None),
        ("a code copied, the credential turned off", "", "482913", "unauthorized", SAY["unauthorized"], ["clipboard", "screen"], None),
        ("a long text with password: far in it", "", "很长的一段。" * 60 + " password: hunter2!", "ok", SAVED["copied-text"], ["clipboard"], "a text"),
        ("an article of twenty thousand characters copied: all of it", "", article, "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": article}),
        ("the longest text the core takes", "", "长" * TEXT_MAX, "ok", SAVED["copied-text"], ["clipboard"], "a text"),
        ("too long a text copied", "", "长" * (TEXT_MAX + 1), "ok", SAY["too-long"], ["clipboard"], "nothing sent"),
        ("nothing copied: the screen", "", " \n", "ok", SAVED["screen"], ["clipboard", "screen"], SCREEN),
        ("the screen, the same bytes there already", "", "", "stored", SAVED["screen"], ["clipboard", "screen"], SCREEN),
        ("the screen, too large", "", "", "too-large", SAY["too-large"], ["clipboard", "screen"], None),
        ("the screen, no room left", "", "", "over-quota", SAY["no-room"], ["clipboard", "screen"], None),
        ("no screen to be had", "", "", "ok", FAILED, ["clipboard", "screen"], "nothing sent"),
        ("the screen, over the limit even when made smaller", "", "", "ok", SAY["too-large"], ["clipboard", "screen"], "nothing sent"),
        ("the screen, 400 where the item is saved", "", "", "refused", FAILED, ["clipboard", "screen"], None),
        ("text copied, the core's final no", "", "一段文字", "refused", SAY["refused"], ["clipboard"], None),
        ("a link copied, the core's final no", "", link, "refused", SAY["refused"], ["clipboard"], None),
        ("a title and its link copied, the core's final no", "", beside, "refused", SAY["refused"], ["clipboard"], None),
        ("a link copied, the credential turned off", "", link, "unauthorized", SAY["unauthorized"], ["clipboard"], None),
        ("a link copied, not the core that answers", "", link, "down", FAILED, ["clipboard"], None),
        ("the screen, not the core that answers", "", "", "down", FAILED, ["clipboard", "screen"], None),
    ]

    def once(which, handed, clipboard, mood, screen, on=None, holds=credential):
        """One run. `holds`: the credential the stand-in core takes."""
        core = Core(origin, holds, mood)
        said, touched, looked = run(which, core, handed, clipboard, screen, on)
        return core, said, touched, looked

    def screen_of(name):
        return none if name == "no screen to be had" else large if "even when made smaller" in name else small

    # The one sentence the two pieces say differently: the old piece's for this one's, and back.
    resaid = {WAS[key]: SAY[key] for key in WAS}
    said_then = {now: then for then, now in resaid.items()}
    for name, handed, clipboard, mood, sentence, touch, saved in cases:
        screen = screen_of(name)
        was, said_before, touched_before, _ = once(old, handed, clipboard, mood, screen)
        there = phone()
        core, said, touched, _ = once(piece, handed, clipboard, mood, screen, there)
        problems = []
        # The new piece against the old one: the same sentence (but for the one in WAS), the same things
        # touched, the same requests (address, method, every header, body) in the same order, the same
        # things saved.
        if (said, touched, core.requests, core.saved) != ([resaid.get(words, words) for words in said_before], touched_before, was.requests, was.saved):
            problems.append(f"not as the old piece: it said {said_before}, touched {touched_before}, sent {len(was.requests)}; "
                            f"this one said {said}, touched {touched}, sent {len(core.requests)}")
        if said_before != [said_then.get(sentence, sentence)]:
            problems.append(f"the old piece said {said_before}, not [{said_then.get(sentence, sentence)!r}]")
        # The file: the device's own, read once, and never written. Nothing is put on the clipboard.
        if (there.asked, there.written, there.copied, there.stopped) != ([ITS_FILE], [], [], None):
            problems.append(f"read {there.asked}, wrote {len(there.written)} time(s), put {there.copied} on the clipboard")
        # No alert: the sentence is said in the notification, as the old piece says it.
        if there.alerts:
            problems.append(f"showed an alert: {there.alerts}")
        # Get URLs from Input: asked by one build only, once, and only where nothing was handed over and
        # what was copied holds no character.
        if there.urls != (way == BY_URLS and not handed and not clipboard.strip()):
            problems.append(f"asked Get URLs from Input {there.urls} time(s)")
        # And both against what the old self-test asked of the old piece.
        if said != [sentence]:
            problems.append(f"said {said}, not [{sentence!r}]")
        if touched != touch:
            problems.append(f"touched {touched}, not {touch}")
        if saved == "nothing sent" and core.requests:
            problems.append(f"sent {len(core.requests)} request(s)")
        if saved == "a text" and [item["kind"] for item in core.saved] != ["text"]:
            problems.append(f"saved {core.saved}")
        if isinstance(saved, dict) and [{k: item.get(k) for k in saved} for item in core.saved] != [saved]:
            problems.append(f"saved {core.saved}, not {saved}")
        if saved is None and core.saved:
            problems.append(f"saved {core.saved}")
        for request in core.requests:
            # The key of the run is on every request; the credential only where it belongs.
            if not re.fullmatch(r"[0-9]{27}", request["headers"]["Idempotency-Key"]):
                problems.append(f"Idempotency-Key {request['headers']['Idempotency-Key']!r}")
            expected = f"Bearer {credential}" if request["url"].startswith(f"{origin}/v1/") and "/upload" not in request["url"] else "none"
            if request["headers"]["Authorization"] != expected:
                problems.append(f"Authorization on {request['method']} {request['url']} is not what it must be")
            if credential in request["url"] or (isinstance(request["body"], str) and credential in request["body"]):
                problems.append("the credential in an address or a body")
            # What was passed over as a password or a code goes nowhere.
            if sentence == PASSED or name.startswith("a code copied"):
                if clipboard in request["url"] or (isinstance(request["body"], str) and clipboard in request["body"]):
                    problems.append("what looks like a password was sent")
        if handed and any(what in touched for what in ("clipboard", "screen")):
            problems.append("a run that was handed something read the clipboard or took the screen")
        line(not problems, f"old and new, {name}", problems)
    # The old self-test's five cases of a piece built without the screen have no piece here to be asked of.
    print("—    not carried: the old self-test's 5 cases of a piece built without the screen (this piece is always built with it)")

    def as_with_the_file(label, which, on):
        """All the cases above, through `which` on the phone `on()` gives: each must go as it does on a
        phone whose file holds the code alone, down to each header of each request (the Authorization
        header is the code without what was around it: the stand-in core takes nothing else)."""
        problems, phones = [], []
        for name, handed, clipboard, mood, sentence, touch, saved in cases:
            alone, said_alone, touched_alone, _ = once(piece, handed, clipboard, mood, screen_of(name), phone())
            phones.append(on())
            core, said, touched, _ = once(which, handed, clipboard, mood, screen_of(name), phones[-1])
            if (said, touched, core.requests, core.saved) != (said_alone, touched_alone, alone.requests, alone.saved):
                problems.append(f"{name}: said {said}, touched {touched}, sent {len(core.requests)}; with the code alone {said_alone}, {touched_alone}, {len(alone.requests)}")
            if any(request["headers"]["Authorization"] not in (f"Bearer {credential}", "none") for request in core.requests):
                problems.append(f"{name}: the Authorization header is not the code alone")
        return label, problems, phones

    # ---- 2b. A file that holds the code with a blank or a line end around it holds the code (a file that
    # was opened and saved again in an editor ends in a line end; the person cannot see it).
    for label, kept in [
        ("a blank in front of the code", " " + credential),
        ("a line end after the code", credential + "\n"),
        ("blanks, a tab and line ends on both sides of the code", " \t\r\n" + credential + "\r\n \n"),
    ]:
        label, problems, phones = as_with_the_file(label, piece, lambda kept=kept: phone(kept))
        if any((on.asked, on.written, on.copied, on.stopped, on.alerts) != ([ITS_FILE], [], [], None, []) for on in phones):
            problems.append("the file was not read once, or was written, or something was put on the clipboard, or an alert was shown")
        line(not problems, f"the file holds {label}: connected; all {len(cases)} cases go as with the code alone", problems)

    # ---- 2c. The box, for a phone without iCloud Drive. With a save code in it (and whatever a paste
    # brought with it at its two ends) the piece goes by it: every case goes as with the file, and no
    # action that names a file runs, neither on a phone without iCloud Drive nor on one with it. Whatever
    # else is in the box is as nothing: the file decides.
    for label, pasted in [("a save code", credential), ("a save code, a blank in front of it and a line end after it", " " + credential + "\n")]:
        for drive in (False, True):
            label_, problems, phones = as_with_the_file(label, boxed_with(piece, pasted), lambda drive=drive: phone(None, drive))
            if any((on.read, on.written, on.copied, on.stopped, on.alerts) != (0, [], [], None, []) for on in phones):
                problems.append("an action that names a file ran, or something was put on the clipboard, or an alert was shown")
            line(not problems, f"the box holds {label}, {'no ' if not drive else ''}iCloud Drive: all {len(cases)} cases go as with the file; no file is read or written",
                 problems)
    label, problems, phones = as_with_the_file("", boxed_with(piece, "这里随手写了几个字"), phone)
    line(not problems and all((on.read, on.written) == (1, []) for on in phones),
         f"the box holds words that are no save code, the file holds the code: all {len(cases)} cases go as with an empty box", problems)

    # ---- 2d. The file is the device's own (KE v2 cto, internal-qa#196 c7691041691). Its name, for the
    # names a device may have: each written out here, not put together by this script. On a phone of that
    # name with nothing in the folder the save code is kept under exactly that name, and the run after it
    # reads that name and no other.
    another = "kd_" + "aB3-" * 10 + "_9"
    for device, name in [
        ("iPhone", "KeepEssence-save-code-iPhone.txt"),
        ("Kim’s iPhone", "KeepEssence-save-code-Kim_s_iPhone.txt"),
        ("Kim's iPhone 12 Pro", "KeepEssence-save-code-Kim_s_iPhone_12_Pro.txt"),
        ("小明的 iPhone", "KeepEssence-save-code-小明的_iPhone.txt"),
        ("iPad_2-mini.5", "KeepEssence-save-code-iPad_2-mini.5.txt"),
        ("a/b:c\\d", "KeepEssence-save-code-a_b_c_d.txt"),
        ("../../x", "KeepEssence-save-code-.._.._x.txt"),
        ("📱 Phone\n", "KeepEssence-save-code-__Phone_.txt"),
        ("", "KeepEssence-save-code-.txt"),
    ]:
        there = Phone(name=device)
        _, said, _, _ = once(piece, "", credential, "ok", small, there)
        core, then, _, _ = once(piece, "", link, "ok", small, there)
        line((said, sorted(there.files), there.files.get(name), there.asked) == ([SAY["connected"]], [name], credential, [name, name])
             and then == [SAVED["copied-link"]] and file_of(device) == name and there.alerts == [(NAME, SAY["connected"])],
             f"a device called {device!r}: its file is {name}")
    # Two devices of one Apple account: one folder between them, a file each. The second is not connected
    # by the first one's file: it reads its own name, finds nothing, says so, and nothing is sent. Once it
    # is connected, to another account, each saves with its own code and neither file was touched by the
    # other device.
    folder = {}
    first, second = Phone(name="Kim’s iPhone 12 Pro", folder=folder), Phone(name="Kim’s iPhone 17 Pro", folder=folder)
    its, others = "KeepEssence-save-code-Kim_s_iPhone_12_Pro.txt", "KeepEssence-save-code-Kim_s_iPhone_17_Pro.txt"
    problems = []
    _, said, _, _ = once(piece, "", credential, "ok", small, first)
    if said != [SAY["connected"]] or folder != {its: credential}:
        problems.append(f"the first device said {said}; the folder holds {sorted(folder)}")
    presses = [("a page handed over", link, "", []), ("a link copied", "", link, ["clipboard"]), ("nothing copied", "", "", ["clipboard"])]
    for given, handed, clipboard, touch in presses:
        core, said, touched, looked = once(piece, handed, clipboard, "ok", small, second)
        if said != [SAY["not-connected"]] or touched != touch or looked or core.requests or second.written or second.copied or second.alerts:
            problems.append(f"the second device, {given}: said {said}, touched {touched}, sent {len(core.requests)}, alerts {second.alerts}")
    if second.asked != [others] * len(presses) or folder != {its: credential}:
        problems.append(f"the second device read {second.asked}; the folder holds {sorted(folder)}")
    _, said, _, _ = once(piece, "", another, "ok", small, second, holds=another)
    if said != [SAY["connected"]] or folder != {its: credential, others: another}:
        problems.append(f"the second device, its own save code copied: said {said}; the folder holds {sorted(folder)}")
    for on, code in ((first, credential), (second, another)):
        core, said, _, _ = once(piece, link, "", "ok", small, on, holds=code)
        if said != [SAVED["page"]] or [request["headers"]["Authorization"] for request in core.requests] != [f"Bearer {code}"]:
            problems.append(f"{on.name} said {said}, and did not save with its own code")
    if set(first.asked) != {its} or set(second.asked) != {others} or (first.written, second.written) != ([credential], [another]):
        problems.append(f"a device named another device's file: {sorted(set(first.asked + second.asked))}")
    line(not problems, "two devices of one Apple account: a file each; the second is not connected by the first one's file and sends nothing; "
         "connected to another account, each saves with its own code", problems)
    # The name the piece was first built with, one file for every device: never read, whatever it holds.
    there = Phone({"KeepEssence-save-code.txt": credential})
    core, said, _, _ = once(piece, link, "", "ok", small, there)
    line(said == [SAY["not-connected"]] and not core.requests and there.asked == [ITS_FILE],
         "a file under the name without a device's (KeepEssence-save-code.txt) holds a save code: not read; the run says it is not connected")
    # Known, and left as it is: the name is all the piece has to tell two devices apart.
    folder = {}
    first, second = Phone(name="iPhone", folder=folder), Phone(name="iPhone", folder=folder)
    once(piece, "", credential, "ok", small, first)
    core, said, _, _ = once(piece, link, "", "ok", small, second)
    line(said == [SAVED["page"]] and [request["headers"]["Authorization"] for request in core.requests] == [f"Bearer {credential}"],
         "two devices of one Apple account that have the same name: the second saves with the first one's code (known)")
    there = Phone({ITS_FILE: credential})
    there.name = "Kim’s old iPhone"
    core, said, _, _ = once(piece, link, "", "ok", small, there)
    _, again, _, _ = once(piece, "", credential, "ok", small, there)
    line((said, again, sorted(there.files)) == ([SAY["not-connected"]], [SAY["connected"]], [ITS_FILE, "KeepEssence-save-code-Kim_s_old_iPhone.txt"]) and not core.requests,
         "a device that was given another name: not connected until it is connected again; the file under the old name stays (known)")

    # ---- 3. A run without a credential: one sentence. What was handed over is not read, the screen is not
    # taken, nothing is sent, nothing is written. Handed nothing, the run reads the clipboard (it may hold
    # the save code), and that is all it touches.
    link = "https://example.com/a?b=1&c=%E4%B8%AD#d"
    without = [
        ("no file yet", None),
        ("an empty file", ""),
        ("a file of blanks and line ends", " \n\t \r\n"),
        ("a credential with a blank inside it", credential[:20] + " " + credential[20:]),
        ("a credential with a line end inside it", credential[:20] + "\n" + credential[20:]),
        ("a credential with a line under it", credential + "\nmore"),
        ("a credential with a line above it (as r5 to r7.4 wrote theirs)", "KE3D\n" + credential),
        ("two credentials, a blank between them", credential + " " + credential),
        ("too short for a credential", "kd_short"),
        ("a credential one character short", "kd_" + "f" * 31),
        ("a credential one character long", "kd_" + "f" * 65),
        ("the old piece's placeholder", OLD_PLACEHOLDER),
        ("a web address", "https://keepessence.app/assistants"),
        ("a credential of another kind", "ghp_" + "a1B2" * 9),
    ]
    inputs = [
        ("a page handed over", link, "https://other.example/x", []),
        ("a page handed over, a save code copied", link, credential, []),
        ("a link copied", "", link, ["clipboard"]),
        ("text copied", "", odd, ["clipboard"]),
        ("a code copied", "", "482913", ["clipboard"]),
        ("nothing copied", "", "", ["clipboard"]),
    ]
    for label, kept in without:
        problems = []
        for given, handed, clipboard, touch in inputs:
            there = phone(kept)
            core, said, touched, looked = once(piece, handed, clipboard, "ok", small, there)
            if said != [SAY["not-connected"]] or touched != touch or looked or core.requests or there.written or there.copied or there.asked != [ITS_FILE] or there.alerts:
                problems.append(f"{given}: said {said}, touched {touched}, read what was handed over: {looked}, sent {len(core.requests)}, wrote {len(there.written)}, "
                                f"alerts {there.alerts}")
        line(not problems, f"{label}: says it is not connected, in the notification; reads nothing of what was handed over, takes no screen, sends nothing, writes nothing",
             problems)
    # With the code in the file the same piece goes on: the inputs above are not what holds it back.
    busy = [once(piece, handed, clipboard, "ok", small, phone()) for _, handed, clipboard, _ in inputs if clipboard != credential]
    line(all(core.requests and said != [SAY["not-connected"]] for core, said, _, _ in busy), "the file holds the code: the same inputs go on to the save")

    # ---- 4. The save code is kept. Handed nothing, with a save code on the clipboard that is not the one
    # the file holds: the code is written to the device's file, as it is and without what was around it,
    # the run says that it is connected and empties the clipboard, and nothing else happens. The run after
    # it saves with that code; a press right after it, the clipboard empty now, saves the screen.
    other = "kd_" + "aB3-" * 10 + "_9"
    plain = "kd_" + "abcdefghij" * 4
    for label, kept, clipboard, code in [
        ("no file yet, the save code copied", None, credential, credential),
        ("no file yet, the save code copied with a blank in front and a line end after", None, f" {credential}\n", credential),
        ("an empty file, the save code copied", "", credential, credential),
        ("a file of other words, the save code copied", "KE3D\nsomething", credential, credential),
        ("the file holds a code that no longer works, a new one copied", other, credential, credential),
        ("the file holds a code, another one copied, all small letters", credential, plain, plain),
    ]:
        there = phone(kept)
        problems = []
        core, said, touched, looked = once(piece, "", clipboard, "ok", small, there, holds=code)
        if (said, touched, looked, core.requests, there.written, there.files.get(ITS_FILE), there.copied) != ([SAY["connected"]], ["clipboard"], False, [], [code], code, [""]):
            problems.append(f"said {said}, touched {touched}, sent {len(core.requests)}, wrote {len(there.written)} time(s), put {there.copied} on the clipboard")
        # Said once, in the alert, under the piece's name: `said` holds one sentence, so the notification did not run.
        if there.alerts != [(NAME, SAY["connected"])]:
            problems.append(f"the alerts shown: {there.alerts}")
        if sorted(there.files) != [ITS_FILE]:
            problems.append(f"the files in the folder are {sorted(there.files)}")
        # A press right after it, the clipboard as the run left it (empty): the screen is saved, with the
        # code that was kept, and the run does not say that what was copied looks like a password.
        core, said, touched, _ = once(piece, "", there.copied[-1] if there.copied else clipboard, "ok", small, there, holds=code)
        if said != [SAVED["screen"]] or [item["kind"] for item in core.saved] != ["image"] or any(r["headers"]["Authorization"] not in (f"Bearer {code}", "none") for r in core.requests):
            problems.append(f"a press right after it said {said}, saved {core.saved}")
        # And a link copied after that: saved, with the code that was kept.
        core, said, touched, _ = once(piece, "", link, "ok", small, there, holds=code)
        if said != [SAVED["copied-link"]] or [request["headers"]["Authorization"] for request in core.requests] != [f"Bearer {code}"] or len(there.written) != 1 \
                or there.copied != [""]:
            problems.append(f"the run after it said {said}, sent {len(core.requests)}")
        # The two runs after it said theirs in the notification: no second alert.
        if len(there.alerts) != 1:
            problems.append(f"the runs after it showed an alert: {there.alerts[1:]}")
        line(not problems, f"{label}: written to the device's file, says it is connected in the alert and not in the notification, the clipboard emptied, nothing sent; "
             "a press right after it saves the screen, and the run after that saves with that code, each saying so in the notification", problems)
    # The action that writes gave nothing back: the run does not say that it is connected, and the save
    # code stays on the clipboard for the next try.
    there = Phone({}, takes=False)
    core, said, touched, _ = once(piece, "", credential, "ok", small, there)
    line(said == [SAY["not-connected"]] and not core.requests and not there.files and not there.copied and there.alerts == [(NAME, SAY["not-connected"])],
         "the action that writes gives nothing back: the run says it is not connected, not that it is, in the alert, and leaves the clipboard as it is",
         [] if said == [SAY["not-connected"]] else [f"said {said}"])
    # The code the file holds already, still on the clipboard at a later press: not kept again, never
    # saved as a text, never sent: passed over as what looks like a password, and the screen is taken.
    # Whatever characters the code is made of (the contract's rule for a dense string wants a capital, a
    # digit and a mark: a code without one of them is no password by that rule, and is passed over here all
    # the same).
    for label, code in [("capitals, digits and marks in it", other), ("all the same small letter", credential), ("small letters only", plain),
                        ("digits only", "kd_" + "0123456789" * 4)]:
        problems = []
        for around in ("{}", " {}\n"):
            there = phone(code)
            core, said, touched, _ = once(piece, "", around.format(code), "ok", small, there, holds=code)
            if (said, touched, there.written, there.copied, there.alerts) != ([SAVED["screen-not-secret"]], ["clipboard", "screen"], [], [], []) \
                    or [item["kind"] for item in core.saved] != ["image"]:
                problems.append(f"said {said}, touched {touched}, saved {core.saved}, wrote {len(there.written)} time(s)")
            if any(code in request["url"] or (isinstance(request["body"], str) and code in request["body"]) for request in core.requests):
                problems.append("the save code in an address or a body")
        line(not problems, f"the code the file holds, {label}, still copied: not written again, not saved as a text; the screen is taken and the run says both", problems)
    # Handed something, a run looks at nothing else: a save code on the clipboard is not read and not kept.
    there = phone(other)
    core, said, touched, _ = once(piece, link, credential, "ok", small, there, holds=other)
    line((said, touched, there.written, there.copied, there.alerts) == ([SAVED["page"]], [], [], [], []) and [item.get("url") for item in core.saved] == [link],
         "a page handed over, another save code copied: the page is saved with the code the file holds; the clipboard is not read, the file not written")
    # A piece that goes by the box keeps nothing: a save code that was copied is passed over, the file untouched.
    for drive in (False, True):
        there = phone(None, drive)
        core, said, touched, _ = once(boxed_with(piece, credential), "", other, "ok", small, there)
        line((said, touched, there.read, there.written, there.copied, there.stopped, there.alerts) == ([SAVED["screen-not-secret"]], ["clipboard", "screen"], 0, [], [], None, [])
             and not any(other in str(request["body"]) + request["url"] for request in core.requests),
             f"the box holds a save code, another one copied, {'no ' if not drive else ''}iCloud Drive: passed over, the screen is taken; no file is read or written")

    # ---- 5. A phone without iCloud Drive, the box empty. The first action that names the file ends the
    # run (the system's own box; nothing this piece can say). Before it the piece has done nothing: the
    # clipboard was not read, the screen not taken, nothing was sent.
    problems = []
    for given, handed, clipboard, _ in inputs:
        there = phone(None, drive=False)
        core, said, touched, looked = once(piece, handed, clipboard, "ok", small, there)
        if (said, touched, looked, core.requests, there.stopped, there.read) != ([], [], False, [], "documentpicker.open", 1):
            problems.append(f"{given}: said {said}, touched {touched}, sent {len(core.requests)}, stopped at {there.stopped}")
    line(not problems, "no iCloud Drive, the box empty: the run ends at the action that reads the file; nothing was read, taken, sent or said before it", problems)

    # ---- 6. The file as it is written: nothing in it is a credential, it asks nothing, and it names one file.
    said_of_it = describe(plistlib.loads(plistlib.dumps(piece, fmt=plistlib.FMT_BINARY)))
    wanted = [f"{len(piece['WFWorkflowActions'])} actions", "import questions: 0",
              "offered for: ActionExtension; what is on the screen: not received",
              "the first action, a Text (the box): empty (0 characters)",
              r"reads a file: 'KeepEssence-save-code-‹Device Name; [^\p{L}\p{N}._-] as '_'›.txt'; no place named (the Shortcuts folder of iCloud Drive); asks nothing",
              r"writes a file: 'KeepEssence-save-code-‹Device Name; [^\p{L}\p{N}._-] as '_'›.txt'; no place named (the Shortcuts folder of iCloud Drive); asks nothing",
              "the clipboard is read: " + {AS_IT_WAS: "handed to Replace Text as it is", IN_A_TEXT: "through a Text that holds it",
                                           BY_URLS: "handed to Replace Text as it is; and Get URLs from Input is asked for it"}[way],
              "puts on the clipboard: an empty text (the clipboard is emptied)",
              f"alerts of its own: {NAME!r}, one button",
              "texts in the file that are a credential by their shape: 0"]
    line(said_of_it == wanted, "the build read back: no question on import; the box empty; one file read and written, named after the device, by its name alone; "
         "the clipboard only ever emptied; one alert of its own, with one button; no credential in it", [] if said_of_it == wanted else said_of_it)

    # ---- 7. The checks themselves: each of these builds must be refused.
    def spoiled(change):
        other = build(way)
        change(other)
        return other

    def actions_of(w):
        return w["WFWorkflowActions"]

    def parameters_of(w, index):
        return actions_of(w)[index]["WFWorkflowActionParameters"]

    def at(w, kind, nth=0):
        """Where the `nth` action of that kind stands."""
        return [index for index, name in enumerate(_kinds(w)) if name == kind][nth]

    def where(w, test):
        return next(index for index, action in enumerate(actions_of(w)) if test(action["WFWorkflowActionParameters"]))

    def holding(w, words):
        """Where the Text that is `words` stands (the first of them)."""
        return where(w, lambda p: p.get("WFTextActionText") == words)

    def output(w, index, name):
        return {"Type": "ActionOutput", "OutputUUID": parameters_of(w, index)["UUID"], "OutputName": name}

    def move(w, index, to):
        actions_of(w).insert(to, actions_of(w).pop(index))

    def unwrap(w, start):
        """The If at `start`, its Otherwise and its End are taken out: what stood in it runs in every run."""
        group = parameters_of(w, start)["GroupingIdentifier"]
        w["WFWorkflowActions"] = [a for a in actions_of(w) if a["WFWorkflowActionParameters"].get("GroupingIdentifier") != group]

    def emptying(w, after_the_if=False):
        """The two actions that empty the clipboard (the Text that holds nothing, and the action that copies
        it) are taken out; `after_the_if`: and put back after the End of the If they stand in."""
        index = at(w, "setclipboard")
        pair = actions_of(w)[index - 1:index + 1]
        del actions_of(w)[index - 1:index + 1]
        if after_the_if:
            actions_of(w)[index:index] = pair

    def if_on(w, name, nth=0):
        """Where the `nth` If that asks of the variable `name` stands."""
        return [index for index, action in enumerate(actions_of(w)) if action["WFWorkflowActionIdentifier"].endswith(".conditional")
                and action["WFWorkflowActionParameters"]["WFControlFlowMode"] == 0
                and action["WFWorkflowActionParameters"]["WFInput"]["Variable"]["Value"] == variable(name)][nth]

    def trim_of(w):
        """Where the Replace Text that trims the clipboard stands: after Get Clipboard, or after the Text that holds it."""
        return at(w, "getclipboard") + (2 if way == IN_A_TEXT else 1)

    def any_if_of(w):
        """Where the If on whether what was copied holds any character stands: right after the Match Text that asks it."""
        return where(w, lambda p: p.get("WFMatchTextPattern") == ANY_CHARACTER) + 1

    def own_action(kind, **parameters):
        return {"WFWorkflowActionIdentifier": f"is.workflow.actions.{kind}", "WFWorkflowActionParameters": {"UUID": "X", **parameters}}

    def clipboard_of(w):
        return output(w, at(w, "getclipboard"), "Clipboard")

    # How the clipboard is read: what each of the three builds must not be. `asks`: where Get URLs from Input
    # stands in the draft that holds it; what follows it is ASKED_AGAIN, counted from there.
    once_more, one_way = "Get URLs from Input must be asked once", "what Get URLs from Input gives must go one way"
    read_once = "the clipboard must be read once"
    asks = _kinds(piece).index("detect.link") if way == BY_URLS else -1
    drafts_refused = {
        AS_IT_WAS: [
            ("Get URLs from Input asked for the clipboard, in a build that is not that draft",
             lambda w: actions_of(w).insert(trim_of(w) + 1, own_action("detect.link", WFInput=attachment(clipboard_of(w)))), once_more),
            ("an Otherwise where what was copied holds no character, in a build that is not that draft",
             lambda w: actions_of(w).insert(_ifs(_kinds(w), [a["WFWorkflowActionParameters"] for a in actions_of(w)])[0][any_if_of(w)]["end"], own_action(
                 "conditional", GroupingIdentifier=parameters_of(w, any_if_of(w))["GroupingIdentifier"], WFControlFlowMode=1)), "that If has no Otherwise"),
            ("the clipboard handed to one more action", lambda w: actions_of(w).insert(note + 1, own_action("gettext", WFTextActionText=text(OBJ, clipboard_of(w)))), read_once),
        ],
        BY_URLS: [
            ("Get URLs from Input handed a text of the clipboard, not the clipboard as it is",
             lambda w: parameters_of(w, asks).__setitem__("WFInput", text(OBJ, clipboard_of(w))), "must be handed the clipboard itself"),
            ("Get URLs from Input handed what was copied with its two ends trimmed, not the clipboard",
             lambda w: parameters_of(w, asks).__setitem__("WFInput", attachment(output(w, trim_of(w), "Updated Text"))), read_once),
            ("Get URLs from Input handed the clipboard and a setting more", lambda w: parameters_of(w, asks).__setitem__("WFShowFilePicker", True),
             "must be handed the clipboard itself"),
            ("Get URLs from Input asked in every run that was handed nothing", lambda w: move(w, asks, trim_of(w) + 1), once_more),
            ("Get URLs from Input asked where what was copied is a text as well", lambda w: move(w, asks, any_if_of(w) + 1), once_more),
            ("a second Get URLs from Input", lambda w: actions_of(w).insert(asks, copy.deepcopy(actions_of(w)[asks])), "detect.link = 2"),
            ("no Get URLs from Input, the Otherwise left as it is", lambda w: actions_of(w).pop(asks), "that If has no Otherwise"),
            ("what Get URLs from Input gave is saved whatever it is", lambda w: unwrap(w, asks + 4), once_more),
            ("what Get URLs from Input gave is saved though it is this site's own page", lambda w: unwrap(w, asks + 8), once_more),
            ("what Get URLs from Input gave is asked for any address, not for one public web address",
             lambda w: parameters_of(w, asks + 3).__setitem__("WFMatchTextPattern", r"\Ahttps?://"), one_way),
            ("what Get URLs from Input gave is not asked whether it is this site's own page",
             lambda w: parameters_of(w, asks + 7).__setitem__("WFMatchTextPattern", r"\Ahttps?://example\.com/"), one_way),
            ("what Get URLs from Input gave is saved as it is, its two ends not trimmed",
             lambda w: parameters_of(w, asks + 12).__setitem__("WFInput", attachment(output(w, asks + 1, "Text"))), one_way),
            ("what Get URLs from Input gave is handed to Replace Text as it is, with no Text of it",
             lambda w: parameters_of(w, asks + 2).__setitem__("WFInput", text(OBJ, output(w, asks, "URLs"))), one_way),
            ("what Get URLs from Input gave is read by one more action",
             lambda w: actions_of(w).insert(note + 1, own_action("gettext", WFTextActionText=text(OBJ, output(w, asks + 2, "Updated Text")))), one_way),
            ("the address Get URLs from Input gave is saved as a text", lambda w: parameters_of(w, asks + 13).__setitem__("WFTextActionText", "text"), one_way),
            ("the address Get URLs from Input gave is said to be the page that was handed over",
             lambda w: parameters_of(w, asks + 15).__setitem__("WFTextActionText", "page"), one_way),
            ("another sentence where Get URLs from Input gave this site's own page",
             lambda w: parameters_of(w, asks + 9).__setitem__("WFTextActionText", SAY["not-a-link"]), one_way),
            ("the screen is taken though Get URLs from Input gave a link", lambda w: [actions_of(w).pop(asks + 5) for _ in range(2)], once_more),
            ("a Text that holds the clipboard as well, between Get Clipboard and the Replace Text",
             lambda w: actions_of(w).insert(at(w, "getclipboard") + 1, own_action("gettext", WFTextActionText=text(OBJ, clipboard_of(w)))), read_once),
        ],
        IN_A_TEXT: [
            ("the Text that holds the clipboard holds something beside it",
             lambda w: parameters_of(w, at(w, "getclipboard") + 1).__setitem__("WFTextActionText", text("链接：" + OBJ, clipboard_of(w))), read_once),
            ("the Text between holds a text that is written out, not the clipboard",
             lambda w: parameters_of(w, at(w, "getclipboard") + 1).__setitem__("WFTextActionText", "https://example.com/"), read_once),
            ("the Replace Text is handed the clipboard as it is, the Text left unread",
             lambda w: parameters_of(w, trim_of(w)).__setitem__("WFInput", text(OBJ, clipboard_of(w))), read_once),
            ("the Text that holds the clipboard is read by one more action",
             lambda w: actions_of(w).insert(note + 1, own_action("gettext", WFTextActionText=text(OBJ, output(w, at(w, "getclipboard") + 1, "Text")))), read_once),
            ("the clipboard handed to one more action", lambda w: actions_of(w).insert(note + 1, own_action("gettext", WFTextActionText=text(OBJ, clipboard_of(w)))), read_once),
            ("Get Clipboard and the Text that holds the clipboard stand in front of the If on what was handed over",
             lambda w: (lambda clip: [move(w, clip, note + 1), move(w, clip + 1, note + 2)])(at(w, "getclipboard")), read_once),
            ("Get URLs from Input asked for the clipboard as well",
             lambda w: actions_of(w).insert(trim_of(w) + 1, own_action("detect.link", WFInput=attachment(clipboard_of(w)))), read_once),
        ],
    }[way]
    note = _kinds(piece).index("comment")
    box_way = "what is in the box must go one way"
    file_way = "what the file holds must go one way"
    for label, change, words in [
        ("a credential in the first action", lambda w: parameters_of(w, 0).__setitem__("WFTextActionText", credential), "empty"),
        ("a credential in a comment", lambda w: parameters_of(w, note).__setitem__("WFCommentActionText", "see " + credential), "by its shape"),
        ("a question on import (the box asked for when it is added)",
         lambda w: w.__setitem__("WFWorkflowImportQuestions", [{"ActionIndex": 0, "Category": "Parameter", "ParameterKey": "WFTextActionText", "Text": "?"}]),
         "it must ask nothing on import"),
        ("set to receive what is on the screen, as the old piece and r8.3 were", lambda w: w.__setitem__("WFWorkflowTypes", list(TYPES)),
         "it is set to receive what is on the screen"),
        ("offered for nothing, not even the share sheet", lambda w: w.__setitem__("WFWorkflowTypes", []), "it does not receive what was agreed"),
        ("offered somewhere else beside the share sheet", lambda w: w.__setitem__("WFWorkflowTypes", RECEIVES + ["Watch"]), "it does not receive what was agreed"),
        ("the box used as it is, its ends not trimmed",
         lambda w: parameters_of(w, at(w, "setvariable", 2)).__setitem__("WFInput", attachment(output(w, 0, "Text"))), box_way),
        ("blanks taken off inside the box too", lambda w: parameters_of(w, 1).__setitem__("WFReplaceTextFind", r"\s+"), box_way),
        ("the box taken for a credential whatever is in it", lambda w: parameters_of(w, at(w, "text.match")).__setitem__("WFMatchTextPattern", r"\A[\s\S]"),
         "asked for a credential's shape once"),
        ("the file read where the piece goes by the box too", lambda w: move(w, at(w, "documentpicker.open"), at(w, "conditional")), "only where the box holds no credential"),
        ("the file chosen in a picker", lambda w: parameters_of(w, at(w, "documentpicker.open")).__setitem__("WFShowFilePicker", True), "by its name alone"),
        ("an error when the file is not there", lambda w: parameters_of(w, at(w, "documentpicker.open")).__setitem__("WFFileErrorIfNotFound", True), "by its name alone"),
        ("the file read from a place named in the action", lambda w: parameters_of(w, at(w, "documentpicker.open")).__setitem__("WFFile", {"fileLocation": {}}),
         "by its name alone"),
        ("another file read", lambda w: parameters_of(w, at(w, "documentpicker.open")).__setitem__("WFGetFilePath", "other.txt"), "by its name alone"),
        ("the file read under a name that is written out, the same on every device",
         lambda w: parameters_of(w, at(w, "documentpicker.open")).__setitem__("WFGetFilePath", "KeepEssence-save-code.txt"), "by its name alone"),
        ("the file read under its name and something more", lambda w: parameters_of(w, at(w, "documentpicker.open")).__setitem__(
            "WFGetFilePath", text("../" + OBJ, variable("档"))), "by its name alone"),
        ("the file's name without the device's name", lambda w: parameters_of(w, at(w, "setvariable", 3) - 1).__setitem__("WFTextActionText", "KeepEssence-save-code.txt"),
         "the device's name, made fit for a file's name, must be read by one action"),
        ("the file's name with something else of the device than what was made fit", lambda w: parameters_of(w, at(w, "setvariable", 3) - 1).__setitem__(
            "WFTextActionText", text(FILE_STEM + OBJ + FILE_END, output(w, at(w, "getdevicedetails"), "Device Details"))), "the device's name must be read by one action"),
        ("the file's name under another stem", lambda w: parameters_of(w, at(w, "setvariable", 3) - 1).__setitem__(
            "WFTextActionText", text("ke-" + OBJ + FILE_END, output(w, at(w, "getdevicedetails") + 1, "Updated Text"))), "the file's name must be"),
        ("a / of the device's name let into the file's name",
         lambda w: parameters_of(w, at(w, "getdevicedetails") + 1).__setitem__("WFReplaceTextFind", r"[^\p{L}\p{N}._/-]"), "the file's name must be"),
        ("the file named after the device's model, not its name", lambda w: parameters_of(w, at(w, "getdevicedetails")).__setitem__("WFDeviceDetail", "Device Model"),
         "the file's name must be"),
        ("the device's name asked for where the piece goes by the box too", lambda w: move(w, at(w, "getdevicedetails"), at(w, "conditional")), "the file's name must be"),
        ("the file's name given a second time", lambda w: actions_of(w).insert(note + 1, {"WFWorkflowActionIdentifier": "is.workflow.actions.setvariable", "WFWorkflowActionParameters": {
            "UUID": "X", "WFVariableName": "档", "WFInput": attachment(output(w, note - 1, "Text"))}}), "the file's name must be"),
        ("the file's name read by one more action",
         lambda w: actions_of(w).insert(note + 1, {"WFWorkflowActionIdentifier": "is.workflow.actions.gettext", "WFWorkflowActionParameters": {
             "UUID": "X", "WFTextActionText": text(OBJ, variable("档"))}}), "档 must be read by the three actions"),
        ("a second file read", lambda w: actions_of(w).insert(at(w, "documentpicker.open"), copy.deepcopy(actions_of(w)[at(w, "documentpicker.open")])),
         "documentpicker.open = 2"),
        ("what the file holds used as it is, its ends not trimmed",
         lambda w: parameters_of(w, at(w, "setvariable", 4)).__setitem__("WFInput", attachment(output(w, at(w, "documentpicker.open") + 1, "Text"))), file_way),
        ("what the file holds named by one more action",
         lambda w: actions_of(w).insert(note + 1, {"WFWorkflowActionIdentifier": "is.workflow.actions.gettext", "WFWorkflowActionParameters": {
             "UUID": "X", "WFTextActionText": text(OBJ, output(w, at(w, "documentpicker.open"), "File"))}}), file_way),
        ("the credential named by one more action",
         lambda w: actions_of(w).insert(note + 1, {"WFWorkflowActionIdentifier": "is.workflow.actions.gettext", "WFWorkflowActionParameters": {
             "UUID": "X", "WFTextActionText": text(OBJ, output(w, note - 1, "Text"))}}), "names the credential outside"),
        ("the credential put into the notification", lambda w: parameters_of(w, holding(w, SAY["failed"])).__setitem__("WFTextActionText", text(
            "这次没存上 " + OBJ, output(w, note - 1, "Text"))), "names the credential outside"),
        ("no If on the credential in the part for what was handed over", lambda w: unwrap(w, if_on(w, "通", 0)), "without a credential the piece must do one thing"),
        ("no If on the credential in the part for nothing handed over", lambda w: unwrap(w, if_on(w, "通", 1)), "without a credential the piece must do one thing"),
        ("the If asks for any text, not for a credential's shape",
         lambda w: parameters_of(w, where(w, lambda p: p.get("WFMatchTextPattern") == CREDENTIAL_WHOLE and "text" in p
                                          and p["text"]["Value"]["attachmentsByRange"]["{0, 1}"].get("OutputUUID") == parameters_of(w, note - 1)["UUID"])).__setitem__(
                                              "WFMatchTextPattern", r"\A[\s\S]"), "names the credential outside"),
        ("the clipboard read in front of the If on what was handed over", lambda w: move(w, at(w, "getclipboard"), note + 1), "the clipboard must be read once"),
        ("the clipboard written to the file whatever it is", lambda w: unwrap(w, if_on(w, "新")), "one If must ask whether what was copied is a save code to keep"),
        ("what was copied kept as a save code whatever its shape",
         lambda w: parameters_of(w, where(w, lambda p: p.get("WFMatchTextPattern") == CREDENTIAL_WHOLE and "text" in p
                                          and p["text"]["Value"]["attachmentsByRange"]["{0, 1}"].get("OutputUUID") == parameters_of(w, trim_of(w))["UUID"])
                                 ).__setitem__("WFMatchTextPattern", r"\A\S+\z"), "asked for a save code's shape once"),
        ("the file written under another name", lambda w: parameters_of(w, at(w, "setitemname")).__setitem__("WFName", "other.txt"), "what is written must be"),
        ("the file written under a name that is written out, the same on every device",
         lambda w: parameters_of(w, at(w, "documentpicker.save")).__setitem__("WFFileDestinationPath", "KeepEssence-save-code.txt"), "what is written must be"),
        ("the file written somewhere else", lambda w: parameters_of(w, at(w, "documentpicker.save")).__setitem__(
            "WFFileDestinationPath", text("elsewhere/" + OBJ, variable("档"))), "what is written must be"),
        ("the file written to a place named in the action", lambda w: parameters_of(w, at(w, "documentpicker.save")).__setitem__("WFFolder", {"fileLocation": {}}),
         "what is written must be"),
        ("asked where to save", lambda w: parameters_of(w, at(w, "documentpicker.save")).__setitem__("WFAskWhereToSave", True), "what is written must be"),
        ("the credential written to the file, not what was copied",
         lambda w: parameters_of(w, at(w, "setitemname") - 1).__setitem__("WFTextActionText", text(OBJ, output(w, note - 1, "Text"))), "names the credential outside"),
        ("connected is said before the file is written", lambda w: move(w, at(w, "documentpicker.save"), holding(w, CONNECTED) + 5),
         "the file must be written only where"),
        ("connected is said whether the file was written or not", lambda w: unwrap(w, at(w, "documentpicker.save") + 1), "one If must ask whether the file was written"),
        ("the clipboard is not emptied", emptying, "setclipboard = 0"),
        ("the clipboard emptied whether the file was written or not", lambda w: emptying(w, after_the_if=True), "the clipboard must be emptied"),
        ("a blank put on the clipboard, not nothing", lambda w: parameters_of(w, at(w, "setclipboard") - 1).__setitem__("WFTextActionText", " "),
         "the clipboard must be emptied"),
        ("the save code put on the clipboard again", lambda w: parameters_of(w, at(w, "setclipboard")).__setitem__(
            "WFInput", attachment(output(w, at(w, "setitemname") - 1, "Text"))), "the clipboard must be emptied"),
        ("the clipboard written a second time", lambda w: actions_of(w).insert(note + 1, {"WFWorkflowActionIdentifier": "is.workflow.actions.setclipboard",
                                                                                 "WFWorkflowActionParameters": {"UUID": "X", "WFInput": attachment(variable("话"))}}),
         "setclipboard = 2"),
        ("a save code that was copied is looked at as any text", lambda w: unwrap(w, if_on(w, "码")), "one If must ask whether what was copied is a save code that was not kept"),
        ("a save code is kept though the piece goes by the box", lambda w: unwrap(w, if_on(w, "盒")), "one If must ask whether the piece goes by the box"),
        ("a save code is kept though it is the one held", lambda w: unwrap(w, where(w, lambda p: p.get("WFMatchTextPattern") == SAME) + 1),
         "one If must ask whether what was copied is the code the piece holds"),
        ("another sentence without a credential", lambda w: parameters_of(w, holding(w, SAY["not-connected"])).__setitem__("WFTextActionText", SAY["failed"]),
         "without a credential the piece must do one thing"),
        ("a page opened", lambda w: actions_of(w).insert(note + 1, {"WFWorkflowActionIdentifier": "is.workflow.actions.openurl",
                                                             "WFWorkflowActionParameters": {"UUID": "X", "WFInput": "https://keepessence.app/save"}}), "openurl is not one"),
        ("the file deleted", lambda w: actions_of(w).insert(note + 1, {"WFWorkflowActionIdentifier": "is.workflow.actions.file.delete",
                                                                "WFWorkflowActionParameters": {"UUID": "X"}}), "file.delete is not one"),
        ("the notification not last", lambda w: actions_of(w).append(actions_of(w)[note]), "the notification must be the last action"),
        ("the notification in every run, the one that said its sentence in the alert too", lambda w: unwrap(w, if_on(w, "说")),
         "one If must ask whether the run has said its sentence in the alert"),
        ("something else in the If of the notification", lambda w: actions_of(w).insert(at(w, "notification"), copy.deepcopy(actions_of(w)[note])),
         "the notification must stand alone in the If"),
        ("the If of the notification asks of another mark", lambda w: parameters_of(w, if_on(w, "说"))["WFInput"]["Variable"]["Value"].__setitem__("VariableName", "新"),
         "one If must ask whether the run has said its sentence in the alert"),
        ("no alert: the run that connects says nothing", lambda w: actions_of(w).pop(at(w, "alert")), "alert = 0"),
        ("a second alert", lambda w: actions_of(w).insert(at(w, "alert"), copy.deepcopy(actions_of(w)[at(w, "alert")])), "alert = 2"),
        ("the alert has a Cancel button", lambda w: parameters_of(w, at(w, "alert")).__setitem__("WFAlertActionCancelButtonShown", True), "the alert must be"),
        ("the alert says a sentence of its own, not 话", lambda w: parameters_of(w, at(w, "alert")).__setitem__("WFAlertActionMessage", CONNECTED), "the alert must be"),
        ("the alert says 话 and something more", lambda w: parameters_of(w, at(w, "alert")).__setitem__("WFAlertActionMessage", text(OBJ + "\n" + OBJ, variable("话"), variable("档"))),
         "the alert must be"),
        ("the alert under another name", lambda w: parameters_of(w, at(w, "alert")).__setitem__("WFAlertActionTitle", "KeepEssence"), "the alert must be"),
        ("the alert in every run that was handed nothing", lambda w: move(w, at(w, "alert"), if_on(w, "新")), "the alert must be"),
        ("the alert only where the file was written", lambda w: move(w, at(w, "alert"), at(w, "setclipboard") + 1), "the file must be written only where"),
        ("the alert at the end of the piece, in every run", lambda w: move(w, at(w, "alert"), if_on(w, "说")), "the alert must be"),
        ("说 is \"1\" before the alert, not after it", lambda w: move(w, at(w, "alert"), at(w, "alert") + 2), "the file must be written only where"),
        ("说 is \"1\" in every run that was handed nothing", lambda w: [move(w, at(w, "alert") + 1, if_on(w, "新")) for _ in range(2)], "the file must be written only where"),
        ("the sentence put on the clipboard as well", lambda w: parameters_of(w, at(w, "setclipboard") - 1).__setitem__("WFTextActionText", text(OBJ, variable("话"))),
         "the clipboard must be emptied"),
    ] + drafts_refused:
        try:
            check(spoiled(change))
        except ValueError as problem:
            ok = words is None or words in str(problem)
            line(ok, "refused: " + label, [] if ok else [f"refused with {str(problem)!r}, not with {words!r}"])
        else:
            line(False, "refused: " + label, ["it went through"])
    # And differences() itself: a change to an old action, or one more action, is found.
    for label, change in [
        ("an old sentence changed", lambda w: parameters_of(w, holding(w, SAY["duplicate"])).__setitem__("WFTextActionText", "这个之前已经存过了")),
        ("an old action left out", lambda w: actions_of(w).pop(_kinds(w).index("takescreenshot"))),
        ("the old sentence for a credential that no longer works, in one place",
         lambda w: parameters_of(w, holding(w, SAY["unauthorized"])).__setitem__("WFTextActionText", WAS["unauthorized"])),
        ("the old first action empty, not the credential", lambda w: parameters_of(w, note - 1).__setitem__("WFTextActionText", "")),
        ("one more action of its own", lambda w: actions_of(w).insert(note + 1, {"WFWorkflowActionIdentifier": "is.workflow.actions.comment",
                                                                          "WFWorkflowActionParameters": {"UUID": "X", "WFCommentActionText": "—"}})),
        ("one of its own in another place", lambda w: move(w, if_on(w, "码"), if_on(w, "码") + 6)),
        ("a question on import", lambda w: w.__setitem__("WFWorkflowImportQuestions", [{"ActionIndex": 0}])),
        ("the icon changed", lambda w: w["WFWorkflowIcon"].__setitem__("WFWorkflowIconGlyphNumber", 1)),
        ("offered somewhere else beside the share sheet", lambda w: w.__setitem__("WFWorkflowTypes", RECEIVES + ["Watch"])),
        ("offered for nothing", lambda w: w.__setitem__("WFWorkflowTypes", [])),
        ("the comment calls it by the other name", lambda w: parameters_of(w, note).__setitem__("WFCommentActionText", comment_of(BY_URLS if way == AS_IT_WAS else AS_IT_WAS))),
    ] + {
        AS_IT_WAS: [],
        BY_URLS: [("what the draft adds, in another place", lambda w: [move(w, asks - 1, trim_of(w) + 1) for _ in range(len(ASKED_AGAIN) + 1)]),
                  ("what the draft adds, one action short", lambda w: [actions_of(w).pop(asks + 13) for _ in range(2)])],
        IN_A_TEXT: [("the Text that holds the clipboard, in another place", lambda w: move(w, at(w, "getclipboard") + 1, note + 1)),
                    ("the old Replace Text handed something else than the Text in front of it",
                     lambda w: parameters_of(w, trim_of(w)).__setitem__("WFInput", text(OBJ, output(w, 0, "Text"))))],
    }[way]:
        line(bool(differences(template, spoiled(change))), "found, as not the old piece: " + label)

    # ---- 8. The clipboard as a phone holds it: several things, each of one kind or of several (Clipboard).
    # The cases of 2 say the clipboard as one text, which is one thing of one kind; none of them is an
    # address that is not a text, a picture or a file. What "Get Clipboard" gives for a thing that has an
    # address and no text, nobody has read on a phone, so each case here is run on four phones (READ): one
    # that reads such a thing as its text wherever a text is wanted; one that reads it as nothing, and gives
    # its address to Get URLs from Input; one that reads it as nothing where an action is handed the
    # clipboard as it is, and as its text where a Text holds the clipboard; one that gives nothing for it
    # at all. r8.4 on the last three is what window eight of internal-qa#196 looked like (12 Pro, iOS 27.0:
    # a link copied in Safari's share sheet, then the piece run in the Shortcuts app; it took the screen,
    # c7796649168), and the first case is that address.
    # Each of the three builds asks the clipboard its own way, so a case goes one of three ways on a phone:
    # the thing reads as its text where this build asks for a text ("text"); it does not, and this build
    # asks Get URLs from Input and is given its address ("urls"); neither ("nothing").
    visited, headline = "https://example.com/?keqa196w8=20261217-1659-first", "Example Domain"
    photo = Picture(b"\x89PNG a picture that was copied")
    READ = [("as its text", dict(handed=True, held=True, asked=True)),
            ("as nothing, its address given to Get URLs", dict(handed=False, held=False, asked=True)),
            ("as nothing where handed over as it is, as its text in a Text", dict(handed=False, held=True, asked=False)),
            ("as nothing at all", dict(handed=False, held=False, asked=False))]

    def goes(build_way, reads):
        """Which of the three ways a thing that has an address and no text goes, in that build on that phone."""
        return "text" if reads["held" if build_way == IN_A_TEXT else "handed"] else "urls" if build_way == BY_URLS and reads["asked"] else "nothing"

    def the_link(url):
        return "the link", SAVED["copied-link"], ["clipboard"], [{"kind": "link", "url": url}]

    def the_text(words):
        return "the text", SAVED["copied-text"], ["clipboard"], [{"kind": "text", "text": words}]

    THE_SCREEN = ("the screen", SAVED["screen"], ["clipboard", "screen"], [SCREEN])
    PASSED_OVER = ("passed over as a code, the screen", PASSED, ["clipboard", "screen"], [SCREEN])
    OUR_OWN = ("this site's own page, not saved", SAY["own-page"], ["clipboard"], None)
    home, both, place = "http://192.168.1.1/admin", f"{visited}\nhttps://example.org/b", "file:///private/var/mobile/Library/报告.pdf"
    # name, the things → what is done where such a thing goes as "text", as "urls", as "nothing".
    copied_things = [
        ("an address and no text beside it (window eight's, as it is read here)", [{"url": visited}], the_link(visited), the_link(visited), THE_SCREEN),
        ("an address that is plain text as well, one thing (as Safari's address bar copies it)", [{"url": visited, "text": visited}], *[the_link(visited)] * 3),
        ("an address, and the page's title as a second thing", [{"url": visited}, {"text": headline}], the_link(visited), the_text(headline), the_text(headline)),
        ("an address, and the same address as text as a second thing", [{"url": visited}, {"text": visited}],
         the_text(f"{visited}\n{visited}"), the_link(visited), the_link(visited)),
        ("plain text that is an address", [{"text": visited}], *[the_link(visited)] * 3),
        ("plain text, a title and an address in it", [{"text": f"{headline} {visited}"}], *[the_link(visited)] * 3),
        ("rich text", [{"rich": "一段带格式的字"}], *[the_text("一段带格式的字")] * 3),
        ("a picture", [{"image": photo}], *[THE_SCREEN] * 3),
        ("a picture that carries the address it was copied from", [{"image": photo, "url": visited}], the_link(visited), the_link(visited), THE_SCREEN),
        ("a file", [{"file": "报告.pdf"}], *[THE_SCREEN] * 3),
        ("a file that carries a web address", [{"file": "报告.webloc", "url": visited}], the_link(visited), the_link(visited), THE_SCREEN),
        ("a file that carries its place on the phone as an address", [{"file": "报告.pdf", "url": place}], the_text(place), THE_SCREEN, THE_SCREEN),
        ("this site's own page, an address and no text beside it", [{"url": "https://keepessence.app/today"}], OUR_OWN, OUR_OWN, THE_SCREEN),
        ("an address on a home network and no text beside it", [{"url": home}], the_text(home), THE_SCREEN, THE_SCREEN),
        ("an address and no text beside it, and six digits as a second thing", [{"url": visited}, {"text": "482913"}], the_link(visited), PASSED_OVER, PASSED_OVER),
        ("two addresses and no text beside them", [{"url": visited}, {"url": "https://example.org/b"}], the_text(both), THE_SCREEN, THE_SCREEN),
        ("nothing", [], *[THE_SCREEN] * 3),
    ]
    # The build each run is held against, down to every header of every request, wherever the case goes
    # there as it goes here: for r8.4 the old piece (as in 2); for a draft r8.4, on a phone of its own.
    r84 = old if way == AS_IT_WAS else build(AS_IT_WAS)
    for name, things, *by_way in copied_things:
        does = dict(zip(("text", "urls", "nothing"), by_way))
        problems, summary = [], []
        for label, reads in READ:
            here, there_ = goes(way, reads), goes(AS_IT_WAS, reads)
            _, sentence, touch, saved = does[here]
            summary.append(f"{does[here][0]} where it reads {label}")
            was, said_before, touched_before, _ = once(r84, "", Clipboard(*things, **reads), "ok", small, None if way == AS_IT_WAS else phone())
            there = phone()
            core, said, touched, _ = once(piece, "", Clipboard(*things, **reads), "ok", small, there)
            if does[here] == does[there_] and (said, touched, core.requests, core.saved) != (said_before, touched_before, was.requests, was.saved):
                problems.append(f"{label}: not as {'the old piece' if way == AS_IT_WAS else 'r8.4'}, which said {said_before}, touched {touched_before}, "
                                f"sent {len(was.requests)}; this one said {said}, touched {touched}, sent {len(core.requests)}")
            # `saved` None: nothing is sent at all. Else: exactly these, each by the keys written here.
            kept = [{key: item.get(key) for key in want} for item, want in zip(core.saved, saved or [])]
            if (said, touched) != ([sentence], touch) or (core.requests if saved is None else kept != saved or len(core.saved) != len(saved)):
                problems.append(f"{label}: said {said}, touched {touched}, saved {core.saved}")
            if (there.asked, there.written, there.copied, there.stopped, there.alerts) != ([ITS_FILE], [], [], None, []):
                problems.append(f"{label}: read {there.asked}, wrote {len(there.written)} time(s), put {there.copied} on the clipboard, alerts {there.alerts}")
            # Get URLs from Input is asked by one build only, once, and only where nothing that was copied reads as text.
            if there.urls != (way == BY_URLS and not (Clipboard(*things, **reads).text() or "").strip()):
                problems.append(f"{label}: asked Get URLs from Input {there.urls} time(s)")
            # What is on the clipboard and is not saved goes nowhere: not the title, not the six digits, not a second address.
            sent = "".join(request["url"] + (request["body"] if isinstance(request["body"], str) else "") for request in core.requests)
            in_what_was_saved = "".join(str(item.get("url", "")) + str(item.get("text", "")) for item in core.saved)
            if any(words in sent for thing in things for words in thing.values() if isinstance(words, str) and words not in in_what_was_saved):
                problems.append(f"{label}: something that was copied and not saved was sent")
        line(not problems, f"copied: {name}. An address that has no text beside it: " + "; ".join(summary), problems)
    # Without a credential nothing of it is looked at, however the phone reads it.
    problems = []
    for name, things, *_ in copied_things:
        for label, reads in READ:
            there = phone(None)
            core, said, touched, looked = once(piece, "", Clipboard(*things, **reads), "ok", small, there)
            if said != [SAY["not-connected"]] or touched != ["clipboard"] or looked or core.requests or there.written or there.copied or there.alerts or there.urls:
                problems.append(f"{name}, {label}: said {said}, touched {touched}, sent {len(core.requests)}, asked Get URLs from Input {there.urls} time(s)")
    line(not problems, f"not connected, each of these {len(copied_things)} clipboards on each of the {len(READ)} phones: says it is not connected, takes no screen, sends nothing, "
         "does not ask Get URLs from Input", problems)
    # A save code among several things: where it is all that reads as text, it is the save code (kept, the
    # clipboard emptied, nothing sent, the alert), in each build on each phone that reads the address beside it as nothing there.
    for label, reads in READ:
        there = phone(None)
        core, said, touched, _ = once(piece, "", Clipboard({"url": visited}, {"text": credential}, **reads), "ok", small, there)
        if goes(way, reads) == "text":
            # The address stands in front of the code: one text of two lines, which is no save code. Not connected.
            line((said, touched, core.requests, there.written, there.copied, there.urls) == ([SAY["not-connected"]], ["clipboard"], [], [], [], 0),
                 f"copied, not connected yet: an address and no text beside it, and a save code as a second thing, the address read {label}: "
                 "two lines, which is no save code; says it is not connected, keeps nothing, sends nothing")
        else:
            line((said, touched, core.requests, there.written, there.copied, there.alerts, there.urls)
                 == ([SAY["connected"]], ["clipboard"], [], [credential], [""], [(NAME, SAY["connected"])], 0),
                 f"copied, not connected yet: an address and no text beside it, and a save code as a second thing, the address read {label}: "
                 "the save code is kept, the clipboard emptied, nothing sent; Get URLs from Input is not asked")

    # ---- 9. A draft of r8.5 against r8.4, action by action: every action of r8.4 is in it, in r8.4's order,
    # under the UUID it has there and as it is there, but for the comment (which calls the piece r8.5: its
    # first line, and nothing else of it) and, in the draft that reads the clipboard through a Text, the
    # Replace Text that is handed that Text. The settings are r8.4's. (For r8.4 itself: it is r8.4's
    # unsigned build, by its bytes.)
    base = build(AS_IT_WAS)
    if way == AS_IT_WAS:
        data = plistlib.dumps(piece, fmt=plistlib.FMT_BINARY)
        line((len(data), hashlib.sha256(data).hexdigest()) == R84_UNSIGNED,
             f"it is r8.4's unsigned build, byte for byte: {R84_UNSIGNED[0]} bytes, sha256 {R84_UNSIGNED[1]}")
    else:
        theirs = {action["WFWorkflowActionParameters"]["UUID"]: action for action in base["WFWorkflowActions"]}
        kept = [action for action in piece["WFWorkflowActions"] if action["WFWorkflowActionParameters"]["UUID"] in theirs]
        changed = [index for index, (was, now) in enumerate(zip(base["WFWorkflowActions"], kept)) if was != now]
        kinds84 = _kinds(base)
        may = sorted([kinds84.index("comment")] + ([kinds84.index("getclipboard") + 1] if way == IN_A_TEXT else []))
        in_order = [action["WFWorkflowActionParameters"]["UUID"] for action in kept] == [action["WFWorkflowActionParameters"]["UUID"] for action in base["WFWorkflowActions"]]
        own = [kind for kind, action in zip(_kinds(piece), piece["WFWorkflowActions"]) if action["WFWorkflowActionParameters"]["UUID"] not in theirs]
        settings = {key: value for key, value in piece.items() if key != "WFWorkflowActions"} == {key: value for key, value in base.items() if key != "WFWorkflowActions"}
        line(in_order and changed == may and settings and len(own) == len(piece["WFWorkflowActions"]) - len(base["WFWorkflowActions"])
             and own == [kind for kind, _ in next(iter(OWN_AGAIN[way].values()))],
             f"r8.4's {len(base['WFWorkflowActions'])} actions are all in this draft, in r8.4's order and under r8.4's UUIDs, each as it is there but for "
             + ("the comment's first line and the Replace Text that is handed the Text" if way == IN_A_TEXT else "the comment's first line")
             + f"; the settings are r8.4's; {len(own)} action(s) more: {', '.join(own)}",
             [] if in_order and changed == may and settings else [f"in order: {in_order}; changed: {changed}, may be {may}; settings the same: {settings}"])

    # The pattern for "more bytes than the limit", around the contract's limit and around others.
    for limit in (picture_limit(), 12, 999, 1000, 3999999):
        wrongly = [n for n in (1, limit - 1, limit, limit + 1, limit + 9, limit * 10, 10 ** len(str(limit)), 10 ** len(str(limit)) - 1)
                   if bool(re.search(_python(over(limit)), str(n))) != (n > limit)]
        line(not wrongly, f"more than {limit} bytes" + (f": wrong for {wrongly}" if wrongly else ""))
    print(f"{len(piece['WFWorkflowActions'])} actions: " + ", ".join(f"{kind} {count}" for kind, count in counts.items()))
    return failed


# ---------------------------------------------------------------------------------------------- the file
def write(folder, way=AS_IT_WAS):
    """The unsigned build in `folder`, under the shortcut's own name. It holds no credential. `way`: how the
    build reads the clipboard (r8.4, or one of the two drafts of r8.5)."""
    workflow = build(way)
    check(workflow)
    folder.mkdir(parents=True, exist_ok=True)
    file = folder / f"{NAME}.unsigned.shortcut"
    file.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
    return file, workflow


def sign(folder, way=AS_IT_WAS):
    """Build, check and sign into `folder`, for anyone, by Apple: the published kind (as ios/build_web.py
    signs the one that is out now). The signed file is there under its name, looked at, or nothing signed
    by this run is there at all: whatever goes wrong after the signing, a file that was there before is as
    it was. The unsigned build does not stay. `way`: how the build reads the clipboard."""
    workflow = build(way)
    check(workflow)
    folder.mkdir(parents=True, exist_ok=True)
    unsigned = folder / f".{secrets.token_hex(8)}.unsigned.shortcut"
    signed = folder / f"{NAME}.shortcut"
    # `shortcuts` writes under a name of this run's own, and the file gets its name when it has been looked at.
    making = folder / f".{secrets.token_hex(8)}.signing.shortcut"
    unsigned.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
    try:
        subprocess.run(["shortcuts", "sign", "--mode", "anyone", "--input", str(unsigned), "--output", str(making)],
                       check=True, capture_output=True, stdin=subprocess.DEVNULL)
        data = making.read_bytes()
        # Signed for anyone: Apple's own chain, three certificates of Apple's, the first named by a number and
        # not by a person (ios/signature.py). A file that names a person's account is not published.
        if signed_how(data) != "by Apple" or not for_anyone(certificates(data)):
            raise ValueError("the signature is not Apple's three certificates")
        making.chmod(0o644)
        os.replace(making, signed)
    finally:
        making.unlink(missing_ok=True)
        unsigned.unlink(missing_ok=True)
    return signed, len(data), hashlib.sha256(data).hexdigest(), workflow


def signing_test():
    """sign() with stand-ins for `shortcuts` and `openssl` on the PATH (ios/build_inplace.py's: one copy of
    them; no Mac is needed, nothing is signed for real and nothing goes online). What is checked is what is
    in the folder afterwards. One line per case; returns how many failed."""
    import stat
    import tempfile
    from build_inplace import OPENSSL_STAND_IN, SIGNER_STAND_IN

    published = f"{NAME}.shortcut"
    failed = 0

    def case(label, check_it):
        nonlocal failed
        try:
            check_it()
            print("ok   " + label)
        except AssertionError as wrong:
            failed += 1
            print(f"FAIL {label}: {wrong}")

    with tempfile.TemporaryDirectory() as made:
        top = Path(made).resolve()
        programs = top / "bin"
        programs.mkdir()
        for program, source in (("shortcuts", SIGNER_STAND_IN), ("openssl", OPENSSL_STAND_IN)):
            (programs / program).write_text(source.format(python=sys.executable, there=str(top)), encoding="utf-8")
            (programs / program).chmod(0o755)
        path, mask = os.environ.get("PATH", ""), os.umask(0o077)
        counter = iter(range(1000))

        def attempt(mood, folder):
            (top / "mood").write_text(mood)
            os.environ["PATH"] = str(programs)
            return sign(folder)

        def left(folder):
            return sorted(file.name for file in folder.iterdir()) if folder.is_dir() else []

        def good():
            folder = top / f"out-{next(counter)}"
            file, size, digest, workflow = attempt("good", folder)
            assert left(folder) == [published] and file == folder / published, f"left: {left(folder)}"
            data = file.read_bytes()
            assert data[:4] == b"AEA1" and (size, digest) == (len(data), hashlib.sha256(data).hexdigest())
            assert stat.S_IMODE(file.stat().st_mode) == 0o644, "the signed file is not of mode 644"
            # What went to `shortcuts` is the build, and the build holds no credential.
            assert plistlib.loads(data[12 + int.from_bytes(data[8:12], "little"):]) == workflow == build(), "what was signed is not the build"
            assert (top / "seen").read_text().split("\n")[0] == "mode anyone", "it was not signed for anyone"

        def goes_wrong(mood, words):
            def check_it():
                # In an empty folder: nothing is left. Beside a file signed before: that file is as it was.
                folder = top / f"out-{next(counter)}"
                for before in ([], [published]):
                    if before:
                        (folder / published).write_bytes(b"the file that was there before")
                    try:
                        attempt(mood, folder)
                    except (ValueError, subprocess.CalledProcessError) as problem:
                        assert words in str(problem), f"refused with {str(problem)!r}, not with {words!r}"
                    else:
                        raise AssertionError("it went through")
                    assert left(folder) == before, f"left behind: {left(folder)}"
                assert (folder / published).read_bytes() == b"the file that was there before", "the file that was there before was touched"
            return check_it

        try:
            case("signed for anyone: only the signed file stays, under the name it is published by, of mode 644; what was signed is the build", good)
            case("`shortcuts sign` fails: nothing is left, a file that was there before is as it was", goes_wrong("the signing fails", "shortcuts"))
            case("signed in a person's name: nothing is left, a file that was there before is as it was", goes_wrong("a person", "not Apple's three certificates"))
            case("signed on this Mac, in the account's name: nothing is left, a file that was there before is as it was",
                 goes_wrong("the other way", "not Apple's three certificates"))
            case("the head of the signed file carries no chain of certificates: nothing is left, a file that was there before is as it was",
                 goes_wrong("no chain", "not Apple's three certificates"))
            case("openssl ends with 1: nothing is left, a file that was there before is as it was", goes_wrong("openssl fails", "openssl could not read"))
        finally:
            os.environ["PATH"] = path
            os.umask(mask)
    return failed


if __name__ == "__main__":
    # An option is said in full, as in ios/build_inplace.py: `--sig` is not `--sign`.
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter, allow_abbrev=False)
    parser.add_argument("output", type=Path, nargs="?",
                        help="a folder: the unsigned build, or with --sign the signed file, is written there under the shortcut's own name")
    parser.add_argument("--sign", action="store_true", help="sign the build for anyone, by Apple (macOS, `shortcuts sign`)")
    parser.add_argument("--read", type=Path, metavar="FILE", help="build nothing: say what the unsigned build in FILE asks on import and holds")
    parser.add_argument("--self-test", action="store_true", help="hold this piece against the old one, case by case, with a stand-in phone and core: "
                        "each of the three builds of --clipboard, one after the other")
    parser.add_argument("--clipboard", choices=list(REVISIONS), default=AS_IT_WAS,
                        help=f"how the build reads the clipboard. {AS_IT_WAS} (the default): r8.4, byte for byte. {BY_URLS}: r8.5 draft (i), where what was copied "
                        f"gives no text, Get URLs from Input is asked for it once more. {IN_A_TEXT}: r8.5 draft (ii), a Text that holds the clipboard stands "
                        "between Get Clipboard and the Replace Text that trims it")
    args = parser.parse_args()
    if args.self_test:
        failed = 0
        for way in REVISIONS:
            print(f"==== --clipboard {way}: {REVISIONS[way]}" + ("" if way == AS_IT_WAS else ", a draft: not chosen, not signed"))
            failed += self_test(way)
        print("==== signing (stand-ins for `shortcuts` and `openssl`; nothing is signed)")
        sys.exit(1 if failed + signing_test() else 0)
    try:
        if args.read:
            if args.output or args.sign or args.clipboard != AS_IT_WAS:
                parser.error("--read builds nothing: it takes no folder, no --sign and no --clipboard (it says which build the file is)")
            workflow = plistlib.loads(args.read.read_bytes())
            print("\n".join(describe(workflow)))
            try:
                check(workflow)
            except ValueError as problem:
                sys.exit(f"it does not pass this script's check: {problem}")
            way = reads_clipboard(workflow)
            print(f"it is this script's build with --clipboard {way} ({REVISIONS[way]}), action for action" if workflow == build(way)
                  else "it passes this script's check, and is not this script's build")
        elif args.output is None:
            parser.error("say where to write")
        elif args.sign:
            file, size, digest, workflow = sign(args.output, args.clipboard)
            print(f"{file}\n{REVISIONS[args.clipboard]} (--clipboard {args.clipboard}), {len(workflow['WFWorkflowActions'])} actions, calls {PRODUCTION}\n{size} bytes\nsha256 {digest}")
        else:
            file, workflow = write(args.output, args.clipboard)
            data = file.read_bytes()
            print(f"{file}\n{REVISIONS[args.clipboard]} (--clipboard {args.clipboard})\n{len(data)} bytes\nsha256 {hashlib.sha256(data).hexdigest()}\n" + "\n".join(describe(workflow)))
    except subprocess.CalledProcessError as problem:
        # What `shortcuts` said is not passed on (it may name the account signed in on this Mac): the command and how it ended.
        sys.exit(f"not written: `shortcuts sign --mode anyone` ended with {problem.returncode}; try again")
    except (OSError, ValueError, plistlib.InvalidFileException) as problem:
        sys.exit(f"not written: {problem}")
