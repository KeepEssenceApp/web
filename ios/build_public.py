#!/usr/bin/env python3
"""Build 「存入 KeepEssence」 as the shortcut that saves where the person is, one file for everybody (r8.2,
mark `in-place`; internal-qa#196). It is the published one: its signed file is the one in public/ios, and
this script writes public/ios/latest.json for it (`"way": "paste"`). The one that saves through the page
(ios/build_web.py, r7.8) was published before it and is not beside it.

It is the personal piece of web `59b5d4f3` (r8.0, ios/build_inplace.py as it was at that commit), whole:
what is looked at, what is saved, the requests, the one notification and every sentence of that piece,
action for action. Three things are not that piece's, and nothing else is:

  1. The credential. The personal piece was built for one person, with that person's credential written
     into its first action. This file is the same for everybody, so its first action, a Text, is EMPTY,
     and the file asks one question when it is added to a library (an import question on that action's
     text): the save code of the person's own account, which the install page puts on the clipboard, to
     be pasted once. A paste sometimes brings a blank or a line end with it: those are taken off the two
     ends, and what is left is what the piece goes by. What was pasted stays in that person's copy of the
     shortcut and goes to one place only, the Authorization header of the requests to this site. No build
     of this script holds a credential, and none can be given to it.
  2. Without a credential. A copy that was added without the code (the question passed over, or something
     pasted that is not a credential by its shape: a blank inside it, too short or too long, a second
     line, other words) says so in one notification and does nothing else: it does not look at what was
     handed over, does not read the clipboard or take the screen, sends nothing, saves nothing, opens no
     page.
  3. One sentence. When the credential no longer works, the old piece asked the person to tell us. Whoever
     got this file from the site has nowhere to tell: this piece says to copy the save code and add the
     shortcut again (KE v2 用户体验, 2026-12-13).

What the piece does, top to bottom (as the old piece's builder says it):

  1. The first action is the Text that holds what was pasted once the question was answered. The third, a
     Text too, is that without the blanks and line ends at its two ends: the credential as the piece uses
     it. Nothing else in the piece holds it.
  2. What is saved. Something was handed over (the share sheet, or the page on the screen at a direct
     press): that address, and nothing else is looked at. Nothing was handed over: the clipboard, when
     it is one web address, or one web address with at most BESIDE_MAX characters around it (the
     address is saved, the words around it are not sent); else the clipboard as text, whole; else, with
     an empty clipboard, the screen. An address of this site's own pages is not saved. A clipboard that
     looks like a password or a code is passed over as if nothing had been copied: the screen is taken
     instead and the notification says both.
  3. The save: POST /v1/items (`link`, `text` or `image`), with a new Idempotency-Key for each run. The
     screen goes through POST /v1/assets, PUT to the address that came back and POST …/complete first.
     Every request is made by ONE Get Contents of URL action, so the run is a loop of at most four turns.
     The picture is never written to a file.
  4. One notification, the last action: which kind was saved, or that nothing was and why.

It reads and writes no file, never runs itself, opens no page and no other app, and shows no box or menu
of its own. Every operation it calls is `x-tier: save` in the contract.

    python3.11 ios/build_public.py --self-test          # the old piece and this one, case by case
    python3.11 ios/build_public.py <folder>             # the unsigned build, to read: it holds no credential
    python3.11 ios/build_public.py --sign <folder>      # signed for anyone, by Apple (macOS, `shortcuts sign`)
    python3.11 ios/build_public.py --read <file>        # what an unsigned build asks on import, and holds
    python3.11 ios/build_public.py --sign public/ios                # the published file: public/ios/存入 KeepEssence.shortcut
    python3.11 ios/build_public.py --latest public/ios/latest.json  # rewrite latest.json from the signed file
    python3.11 ios/build_public.py --latest --check public/ios/latest.json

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

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
# One copy of each. From the earlier builder: the way a text with references is written, the reading of the
# core's answers, and the action list builder.
from build import Shortcut, attachment, compose, error, field, json_string, result, text, variable  # noqa: E402
# What latest.json is made of, as the two builders before this one write it.
from build import ICLOUD_LINK, LATEST_SCHEMA, icloud_link, sequence  # noqa: E402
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
# Named by KE v2 cto (internal-qa#196, 2026-12-13): r8.2, which latest.json says as 802.
REVISION = "r8.2"
# The day it goes out: the day the change that puts it in public/ios is merged.
RELEASED = "2026-12-14"
# Settled by KE v2 用户体验 (2026-12-13).
NOTES = {
    "zh": ["原地存，不再跳网页。装的时候粘贴一次存入码。"],
    "en": ["Saves in place, no web page. Paste your save code once when you add it."],
}
# How latest.json says that the published shortcut saves by itself, with a save code pasted once when it is added
# (read by src/install-entry.ts: the install page then hands the signed-in owner that code to copy).
WAY = "paste"
# The piece whose actions these are. Every action of that piece is here under the UUID it had there: the
# ones this piece adds (ADDED) take UUIDs of their own and do not count as positions (Shortcut.added()).
FROM_REVISION, FROM_COMMIT = "r8.0", "59b5d4f3b62e2bddc89fa030c1bd9ed8ee3ea7bd"
OLD_PIECE = Path(__file__).with_name("in-place-r8.0.template.shortcut")
OLD_PIECE_SHA256 = "fd5420d9a49798f3df2db646c0b0caa9ac7e64a6668b6fcbdd285916ed02ad34"
# What stood in the old piece's first action when it was built to be looked at.
OLD_PLACEHOLDER = "【这里不是凭据：出件时由 build_inplace.py 填入】"
ADDED = "public"

# A device credential and nothing else: what the piece must hold, once the blanks and line ends at the two
# ends of what was pasted are off (TRIM), to go on. A blank inside it, a second line, a web address, an
# empty text: not a credential, and nothing of it is sent.
CREDENTIAL_WHOLE = rf"\A{CREDENTIAL}\z"
# The one question the file asks when it is added. KE v2 用户体验's words (2026-12-13); what that screen
# looks like on a phone has not been seen yet, and the words may change once more when it has.
QUESTION = "点一下输入框，选「粘贴」。存入码在安装页点「复制存入码」时已经复制好了。只这一次，以后存东西不用再管它。"
# Asked for the asset, the upload, the completion, the item: the most one run sends.
TURNS = 4

# What the one notification can say. KE v2 cto's and 用户体验's words (2026-12-07): the four "saved"
# sentences, and the table of the ones for a save that did not go through. An answer that is none of the
# cases named here falls to "failed": the piece does not guess.
SAVED = {"page": "网页链接已存入", "copied-link": "剪贴板里的链接已存入", "copied-text": "剪贴板里的文字已存入",
         "screen": "截屏已存入",
         # The screen, taken because what was copied looks like a password or a code: one notification says both.
         "screen-not-secret": "剪贴板里的像是密码或验证码，没有存它。截屏已存入"}
# A copy that holds no credential. KE v2 用户体验's words (2026-12-13). Chinese only, as every sentence of
# the old piece: a piece that speaks two languages is another ticket.
NOT_CONNECTED = "还没接上你的 KeepEssence。回到安装页，点「复制存入码」，再装一次。"
SAY = {
    "duplicate": "这个之前已经存过了。",
    # The credential no longer works: the device was removed, or it was not used for 90 days. Not the old
    # piece's sentence (WAS): KE v2 用户体验's words (2026-12-13).
    "unauthorized": "和 KeepEssence 的连接断开了，这次没存上。回到安装页，点「复制存入码」，再装一次就好。",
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
    # Not the old piece's: the copy was added without a credential.
    "not-connected": NOT_CONNECTED,
}
# What the old piece says where this one says otherwise, by the key in SAY. One sentence: the old one asks
# the person to tell us ("…告诉我们一声，我们帮你重新接上。"), and whoever got the file from the site has
# nowhere to tell.
WAS = {"unauthorized": "和 KeepEssence 的连接断开了，这次没存上。告诉我们一声，我们帮你重新接上。"}
# The old piece's sentences for a build without the screen ("nothing", "secret") are not here: this piece
# is always built with the screen.
SENTENCES = tuple(SAVED.values()) + tuple(SAY.values())

# The actions a piece that touches no file, opens nothing and asks nothing while it runs is made of.
ALLOWED = {"comment", "gettext", "setvariable", "conditional", "repeat.count", "text.match", "text.replace",
           "getclipboard", "takescreenshot", "image.resize", "image.convert", "properties.files", "format.filesize", "hash",
           "number.random", "detect.dictionary", "getvalueforkey", "downloadurl", "notification"}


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


def question():
    """The import question: asked once, when the file is added, of the first action's text. No answer is
    proposed, and the parameter it fills is empty in the file."""
    return {"ActionIndex": 0, "Category": "Parameter", "ParameterKey": "WFTextActionText", "Text": QUESTION}


def build():
    b = Shortcut(f"{MARK}-{FROM_REVISION}")
    base = PRODUCTION
    anywhere, short = secret_patterns()
    too_many = over(picture_limit())
    # 1. The credential. The first action, a Text, is empty in the file: the answer to question() is written
    # into it when the file is added. A paste sometimes brings a blank or a line end with it, and a copy
    # that says "not connected" for that makes the person add it again without knowing why: the two ends
    # are trimmed (as the old piece trims what was handed over and what was copied), and nothing inside.
    # The Text after that is the old piece's first action, under its UUID, and holds what is left: it is
    # named twice below, where its shape is asked and for the Authorization header.
    with b.added(ADDED):
        pasted = b.val("")
        bare = b.replace(pasted, TRIM, "")
    held = b.val(text("\ufffc", bare))
    b.add("comment", WFCommentActionText=f"KeepEssence {MARK} {REVISION}\n"
          "在哪儿按就在哪儿存，存完只在屏幕顶上说一句。屏幕上的网页、分享来的链接 → 剪贴板里的链接 → 剪贴板里的文字 → 都没有就截屏，取到第一样就停。"
          "不读写文件、不打开网页、不切 App。第一行是这部手机存入用的凭据，不要改、不要给别人。")

    def say(key):
        b.assign("话", SAVED[key] if key in SAVED else SAY[key])

    @contextmanager
    def with_a_credential():
        """The actions of the block run only in a copy that holds a credential (what was pasted, its two
        ends trimmed). Any other copy says that it is not connected and looks at nothing: 种类 stays "—",
        so nothing is sent either. The If, its Otherwise and the sentence there are this piece's own
        (ADDED)."""
        with b.added(ADDED):
            holds = b.when(b.match(held, CREDENTIAL_WHOLE))
            otherwise = holds.__enter__()
        yield
        with b.added(ADDED):
            otherwise()
            say("not-connected")
            holds.__exit__(None, None, None)

    b.assign("话", "—")
    b.assign("种类", "—")
    b.assign("来源", "—")
    # 2. What is saved. The clipboard is read, and the screen taken, only in the Otherwise of the If on
    # what was handed over: a run that was handed something looks at nothing else.
    with with_a_credential():
        with b.when(INPUT) as nothing_handed:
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
            copied = b.replace(b.add("getclipboard", "Clipboard"), TRIM, "")
            # "1": nothing was copied that this run may save. The screen is next.
            b.assign("无物", "1")
            b.assign("像密码", "0")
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
                with b.when(b.match(copied, r"\A[\s\S]")):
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
    # 4. The one notification: the last action. 话 holds one of SENTENCES here on every path.
    b.add("notification", WFNotificationActionBody=text("\ufffc", variable("话")), WFNotificationActionSound=False)
    return {
        "WFWorkflowClientVersion": "2607.1.3",
        "WFWorkflowMinimumClientVersion": 900,
        "WFWorkflowMinimumClientVersionString": "900",
        "WFWorkflowIcon": {"WFWorkflowIconStartColor": 4292093695, "WFWorkflowIconGlyphNumber": 59511},
        "WFWorkflowImportQuestions": [question()],
        "WFWorkflowTypes": TYPES,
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


def check(workflow):
    """Refuse a build that holds a credential, asks anything but the one question, touches a file, opens
    anything, looks at anything without a credential, or lets the credential or what was handed over go
    anywhere but where this script says. Raises ValueError with what is wrong."""
    wrong = []
    origin = PRODUCTION
    actions = workflow["WFWorkflowActions"]
    kinds = _kinds(workflow)
    parameters = [a["WFWorkflowActionParameters"] for a in actions]
    for kind in sorted(set(kinds) - ALLOWED):
        wrong.append(f"action {kind} is not one this piece may hold")
    for kind, count in (("downloadurl", 1), ("notification", 1), ("getclipboard", 1), ("takescreenshot", 1),
                        ("image.resize", 1), ("image.convert", 1), ("hash", 1)):
        if kinds.count(kind) != count:
            wrong.append(f"{kind} = {kinds.count(kind)}, must be {count}")
    if kinds[-1] != "notification":
        wrong.append("the notification must be the last action")
    # The one question, of the first action's text; and that text is empty in the file.
    if workflow["WFWorkflowImportQuestions"] != [question()]:
        wrong.append("it must ask one thing on import, the credential, of the first action's text, and propose no answer")
    if "WFWorkflowNoInputBehavior" in workflow:
        wrong.append("it sets what the system does when nothing is handed over")
    if workflow["WFWorkflowTypes"] != TYPES or workflow["WFWorkflowInputContentItemClasses"] != INPUT_CLASSES:
        wrong.append("it does not receive what was agreed (share sheet and screen; addresses and Safari pages)")
    if kinds[0] != "gettext" or parameters[0].get("WFTextActionText") != "":
        wrong.append("the first action must be a Text, and empty: the file holds no credential")
    # Nothing in the file is a credential by its shape: no action, and no word of the question.
    for index, p in enumerate(parameters):
        if any(re.search(CREDENTIAL, words) for words in literals(p)):
            wrong.append(f"action {index} ({kinds[index]}) holds what is a credential by its shape")
    if any(re.search(CREDENTIAL, words) for words in literals(workflow["WFWorkflowImportQuestions"])):
        wrong.append("the question holds what is a credential by its shape")
    # What was pasted goes one way. The first action is named by one action, the second: a Replace Text that
    # takes the blanks and line ends off its two ends and nothing else. That one is named by one action, the
    # third: a Text that is it and nothing more, the credential as the piece uses it.
    def named_by(uuid):
        return [index for index, p in enumerate(parameters) if any(ref.get("OutputUUID") == uuid for ref in references(_rest(p)))]

    def only(parameter):
        """The one reference a text is, when it is one reference and nothing else."""
        inner = parameter.get("Value", {}) if isinstance(parameter, dict) else {}
        return list(inner.get("attachmentsByRange", {}).values())[0].get("OutputUUID") if inner.get("string") == "\ufffc" else None

    trim, holder = (parameters[1], parameters[2]) if len(parameters) > 2 else ({}, {})
    if kinds[1:3] != ["text.replace", "gettext"] or named_by(parameters[0]["UUID"]) != [1] or named_by(trim.get("UUID")) != [2] \
            or only(trim.get("WFInput")) != parameters[0]["UUID"] or only(holder.get("WFTextActionText")) != trim.get("UUID") \
            or (trim.get("WFReplaceTextFind"), trim.get("WFReplaceTextReplace"), trim.get("WFReplaceTextRegularExpression")) != (TRIM, "", True):
        wrong.append("what was pasted must go one way: the second action takes the blanks off its two ends and nothing else, "
                     "and the third, a Text, is that and nothing more")
    # That Text is named in two kinds of place only: the Match Text that asks its shape, and a Text that is
    # "Bearer " and the credential, put into 权.
    held = holder.get("UUID")
    bearers, shapes = set(), []
    for index, (kind, p) in enumerate(zip(kinds, parameters)):
        named = [ref for ref in references(_rest(p)) if ref.get("OutputUUID") == held]
        if not named:
            continue
        if kind == "text.match" and p.get("WFMatchTextPattern") == CREDENTIAL_WHOLE and p.get("WFMatchTextCaseSensitive") is True:
            shapes.append(index)
        elif kind != "gettext" or p["WFTextActionText"]["Value"]["string"] != "Bearer \ufffc":
            wrong.append(f"action {index} ({kind}) names the credential outside \"Bearer …\" and outside the question of its shape")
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
            if words == "\ufffc":
                if authority != "none":
                    wrong.append("the turn that puts the picture carries the credential")
            elif not words.startswith(f"{origin}/v1/") or isinstance(authority, str):
                wrong.append(f"a request goes to {words!r}, or goes to this origin without the credential")
    if sorted(addresses) != sorted([f"{origin}/v1/assets", "\ufffc", f"{origin}/v1/assets/\ufffc/complete", f"{origin}/v1/items"]):
        wrong.append(f"the requests are not the four this piece makes: {addresses}")
    # What the notification says is one of SENTENCES: every value put into 话 is written here, in full.
    for index, (kind, p) in enumerate(zip(kinds, parameters)):
        if kind == "setvariable" and p.get("WFVariableName") == "话":
            words = parameters[index - 1].get("WFTextActionText")
            if words != "—" and words not in SENTENCES:
                wrong.append(f"话 is given something that is not one of the sentences: {words!r}")
    body = parameters[-1].get("WFNotificationActionBody", {}).get("Value", {})
    if body.get("string") != "\ufffc" or [ref.get("VariableName") for ref in body.get("attachmentsByRange", {}).values()] != ["话"]:
        wrong.append("the notification must say 话 and nothing else")
    # The Ifs. The first asks whether the piece holds a credential, and nothing else asks that. All
    # that looks at what was handed over, at the clipboard or at the screen is in its first part: there the
    # next If asks nothing but whether anything was handed over, the clipboard is read and the screen taken
    # only in that If's Otherwise, and what was handed over is looked at only in its first part. The
    # Otherwise of the first If is the one sentence, and its End follows.
    opened, groups = {}, {}
    for index, (kind, p) in enumerate(zip(kinds, parameters)):
        if kind == "conditional":
            if p["WFControlFlowMode"] == 0:
                opened[p["GroupingIdentifier"]] = index
                groups[index] = {"if": index}
            else:
                groups[opened[p["GroupingIdentifier"]]]["otherwise" if p["WFControlFlowMode"] == 1 else "end"] = index
    ifs = sorted(groups)
    gate, first = (groups[ifs[0]], groups[ifs[1]]) if len(ifs) > 1 else ({}, {})

    def looks(index):
        return parameters[index]["WFInput"]["Variable"]["Value"] if "WFInput" in parameters[index] else None

    if len(shapes) != 1 or not gate or gate["if"] != shapes[0] + 1 or parameters[gate["if"]].get("WFCondition") != 100 \
            or looks(gate["if"]).get("OutputUUID") != parameters[shapes[0]]["UUID"]:
        wrong.append("the first If must ask whether the piece holds a credential, of the one Match Text that asks its shape")
    else:
        if any(ref.get("OutputUUID") == parameters[shapes[0]]["UUID"] for index, p in enumerate(parameters) if index != gate["if"] for ref in references(_rest(p))):
            wrong.append("the answer to \"is it a credential\" is read outside the first If")
        if first.get("if") != gate["if"] + 1 or parameters[first["if"]].get("WFCondition") != 100 or looks(first["if"]) != INPUT:
            wrong.append("the If after it must ask whether anything was handed over")
        elif gate.get("otherwise") != first.get("end", -2) + 1:
            wrong.append("the Otherwise of the first If must follow the End of the If on what was handed over")
        otherwise = list(zip(kinds, parameters))[gate.get("otherwise", 0) + 1:gate.get("end", 0)]
        if [kind for kind, _ in otherwise] != ["gettext", "setvariable"] or otherwise[0][1].get("WFTextActionText") != SAY["not-connected"] \
                or otherwise[1][1].get("WFVariableName") != "话":
            wrong.append("without a credential the piece must do one thing: take the sentence that says so")
        for index, (kind, p) in enumerate(zip(kinds, parameters)):
            branch = "then" if first.get("if", len(kinds)) < index < first.get("otherwise", -1) else \
                "otherwise" if first.get("otherwise", len(kinds)) < index < first.get("end", -1) else "outside"
            if kind in ("getclipboard", "takescreenshot") and branch != "otherwise":
                wrong.append(f"{kind} is not in the Otherwise of the If on what was handed over")
            elif index != first.get("if") and branch != "then" and any(ref.get("Type") == "ExtensionInput" for ref in references(_rest(p))):
                wrong.append(f"action {index} ({kind}) looks at what was handed over outside the first part of that If")
    if wrong:
        raise ValueError("; ".join(dict.fromkeys(wrong)))
    return {kind: kinds.count(kind) for kind in sorted(set(kinds))}


def describe(workflow):
    """What a build asks when it is added and what it holds where the credential goes, read from the build
    itself and not from this script: one line each."""
    actions = workflow["WFWorkflowActions"]
    lines = [f"{len(actions)} actions", f"import questions: {len(workflow['WFWorkflowImportQuestions'])}"]
    for number, asked in enumerate(workflow["WFWorkflowImportQuestions"], 1):
        action = actions[asked["ActionIndex"]]
        value = action["WFWorkflowActionParameters"].get(asked["ParameterKey"])
        held = "not there" if value is None else "empty (0 characters)" if value == "" else f"NOT EMPTY ({type(value).__name__})"
        proposed = "none" if "DefaultValue" not in asked else "empty" if asked["DefaultValue"] == "" else "NOT EMPTY"
        lines.append(f"question {number}: action {asked['ActionIndex']} ({action['WFWorkflowActionIdentifier']}), "
                     f"parameter {asked['ParameterKey']} ({asked['Category']}); it reads 「{asked['Text']}」")
        lines.append(f"question {number}: that parameter in the file: {held}; answer proposed: {proposed}")
    shaped = sum(bool(re.search(CREDENTIAL, words)) for words in literals(workflow))
    lines.append(f"texts in the file that are a credential by their shape: {shaped}")
    return lines


# --------------------------------------------------------------------------------------------- self-test
# The action list is run here one action at a time, with a phone and a core that exist only in this
# script (the old builder's, as they were). It is not an iPhone: iPhone's own boxes, what the system hands
# over, how a picture is written, and above all what iPhone does with the question when the file is added
# are settled on a phone. What is checked here is the piece's own logic, and that it is the old piece's.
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


def run(workflow, core, handed="", clipboard="", screen=None):
    """Run the piece once. Returns what the notification said, what was touched on the way (the clipboard,
    the screen), and whether what was handed over was looked at."""
    actions = workflow["WFWorkflowActions"]
    outputs, variables, touched, said, looked_at = {}, {}, [], [], []

    def get(ref):
        """None: nothing (an action that did not run or gave nothing). An empty text is a value, as on iOS."""
        if ref["Type"] == "ExtensionInput":
            looked_at.append(True)
            return handed or None
        if ref["Type"] == "Variable":
            return variables.get(ref["VariableName"])
        return outputs.get(ref["OutputUUID"])

    def value(parameter):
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
                looked = get(p["WFInput"]["Variable"]["Value"])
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
            outputs[uid] = value(p["WFTextActionText"])
        elif kind == "setvariable":
            variables[p["WFVariableName"]] = value(p["WFInput"])
        elif kind == "text.match":
            found = re.search(_python(p["WFMatchTextPattern"]), value(p["text"]))
            outputs[uid] = (found[0] or "\x00") if found else None
        elif kind == "text.replace":
            replacement = re.sub(r"\$(\d)", r"\\\1", p["WFReplaceTextReplace"])
            outputs[uid] = re.sub(_python(p["WFReplaceTextFind"]), replacement, value(p["WFInput"]))
        elif kind == "getclipboard":
            touched.append("clipboard")
            outputs[uid] = clipboard or None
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
        else:
            raise AssertionError(f"the self-test does not know {kind}")
        index += 1
    return said, touched, bool(looked_at)


def added_with(workflow, answer):
    """The piece as it stands in a library after it was added with `answer` given to its question: the
    answer is written into the parameter the question names. (So the builder of this script understands
    an import question; what iPhone does with one is settled on a phone.)"""
    piece = copy.deepcopy(workflow)
    (asked,) = piece["WFWorkflowImportQuestions"]
    piece["WFWorkflowActions"][asked["ActionIndex"]]["WFWorkflowActionParameters"][asked["ParameterKey"]] = answer
    return piece


def old_piece():
    """The piece of `59b5d4f3`, as its builder wrote it with a placeholder where the credential goes."""
    data = OLD_PIECE.read_bytes()
    if hashlib.sha256(data).hexdigest() != OLD_PIECE_SHA256:
        raise ValueError(f"{OLD_PIECE.name} is not the old piece (sha256 {OLD_PIECE_SHA256})")
    return plistlib.loads(data)


def differences(old, new):
    """Where `new` is not `old`, each as one line; an empty list when `new` is the old piece but for the
    credential's step, the part for a copy without a credential, and one sentence. What may differ, and
    nothing else:
      - the old piece's first action, a Text: there it is the credential, here it is what was pasted with
        its two ends trimmed (one reference, to the Replace Text in front of it);
      - the comment's first line (the revision's name; a comment does nothing);
      - the sentence for a credential that no longer works (WAS → SAY), in the Texts that hold it;
      - eight actions of this piece's own, in three places: in front of the old first action, the empty
        Text the import question fills and the Replace Text that trims it; in front of the If on what was
        handed over, a Match Text on the old first action and an If on it; behind that If's End, the
        Otherwise, the two actions that take the sentence, and the End.
    Every other action is the old piece's, in the old order, under the UUID it had."""
    found = []
    old_actions, new_actions = old["WFWorkflowActions"], new["WFWorkflowActions"]
    uuid = lambda action: action["WFWorkflowActionParameters"]["UUID"]  # noqa: E731
    theirs = {uuid(action) for action in old_actions}
    own = [index for index, action in enumerate(new_actions) if uuid(action) not in theirs]
    kept = [action for action in new_actions if uuid(action) in theirs]
    if len(kept) != len(old_actions):
        found.append(f"{len(old_actions)} actions in the old piece, {len(kept)} of them in the new one")
    trimmed = text("\ufffc", {"Type": "ActionOutput", "OutputUUID": uuid(new_actions[1]), "OutputName": "Updated Text"}) if len(new_actions) > 1 else None
    resaid = {WAS[key]: SAY[key] for key in WAS}
    for index, (was, now) in enumerate(zip(old_actions, kept)):
        if was == now:
            continue
        before, after = was["WFWorkflowActionParameters"], now["WFWorkflowActionParameters"]
        if index == 0 and was["WFWorkflowActionIdentifier"] == now["WFWorkflowActionIdentifier"] and _rest(before).keys() == {"WFTextActionText"} \
                and {**before, "WFTextActionText": trimmed} == after and before["WFTextActionText"] == OLD_PLACEHOLDER:
            continue
        if was["WFWorkflowActionIdentifier"] == now["WFWorkflowActionIdentifier"] == "is.workflow.actions.comment" \
                and {**before, "WFCommentActionText": before["WFCommentActionText"].replace(
                    f"KeepEssence {MARK} {FROM_REVISION}\n", f"KeepEssence {MARK} {REVISION}\n", 1)} == after:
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
        if key not in ("WFWorkflowActions", "WFWorkflowImportQuestions") and old.get(key) != new.get(key):
            found.append(f"{key} is not as it was")
    if old["WFWorkflowImportQuestions"] != [] or new["WFWorkflowImportQuestions"] != [question()]:
        found.append("the questions on import are not: none in the old piece, the one in the new")
    # The eight of its own: where they stand and what they are.
    kinds = _kinds(new)
    modes = [action["WFWorkflowActionParameters"].get("WFControlFlowMode") for action in new_actions]
    shape = [(kinds[index], modes[index]) for index in own]
    if shape != [("gettext", None), ("text.replace", None),
                 ("text.match", None), ("conditional", 0), ("conditional", 1), ("gettext", None), ("setvariable", None), ("conditional", 2)]:
        found.append(f"the actions that are not the old piece's are not the eight they must be: {shape}")
    elif own[:2] != [0, 1] or own[3] != own[2] + 1 or own[5:] != [own[4] + 1, own[4] + 2, own[4] + 3]:
        found.append(f"the actions that are not the old piece's stand in more than three places, or not at the start: {own}")
    else:
        # Between the second place and the third: one If of the old piece, from its If to its End, and nothing else.
        inner = new_actions[own[3] + 1:own[4]]
        opens, closes = inner[0]["WFWorkflowActionParameters"], inner[-1]["WFWorkflowActionParameters"]
        if not (opens.get("WFControlFlowMode") == 0 and closes.get("WFControlFlowMode") == 2
                and opens.get("GroupingIdentifier") == closes.get("GroupingIdentifier")
                and opens["WFInput"]["Variable"]["Value"] == INPUT):
            found.append("what the new If is put around is not the old piece's If on what was handed over, whole")
    return found


def self_test():
    origin, credential = PRODUCTION, "kd_" + "f" * 40
    piece = build()
    counts = check(piece)
    new = added_with(piece, credential)
    failed = 0

    def line(ok, words, problems=()):
        nonlocal failed
        failed += not ok
        print(("ok   " if ok else "FAIL ") + words + "".join(f"\n       {problem}" for problem in problems))

    # ---- 1. The old piece is in the new one.
    template = old_piece()
    found = differences(template, piece)
    line(not found, f"the {len(template['WFWorkflowActions'])} actions of the old piece ({FROM_REVISION}, {FROM_COMMIT[:8]}) are in this one, each as it was "
         "under its own UUID, but for its first action's text, the comment's first line and the sentence for a credential that no longer works; "
         "eight actions are this piece's own", found)
    old = copy.deepcopy(template)
    old["WFWorkflowActions"][0]["WFWorkflowActionParameters"]["WFTextActionText"] = credential

    # ---- 2. The old self-test's cases, each run through the old piece and through the new one.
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

    def once(which, handed, clipboard, mood, screen):
        core = Core(origin, credential, mood)
        said, touched, looked = run(which, core, handed, clipboard, screen)
        return core, said, touched, looked

    def screen_of(name):
        return none if name == "no screen to be had" else large if "even when made smaller" in name else small

    # The one sentence the two pieces say differently: the old piece's for this one's, and back.
    resaid = {WAS[key]: SAY[key] for key in WAS}
    said_then = {now: then for then, now in resaid.items()}
    for name, handed, clipboard, mood, sentence, touch, saved in cases:
        screen = screen_of(name)
        was, said_before, touched_before, _ = once(old, handed, clipboard, mood, screen)
        core, said, touched, _ = once(new, handed, clipboard, mood, screen)
        problems = []
        # The new piece against the old one: the same sentence (but for the one in WAS), the same things
        # touched, the same requests (address, method, every header, body) in the same order, the same
        # things saved.
        if (said, touched, core.requests, core.saved) != ([resaid.get(words, words) for words in said_before], touched_before, was.requests, was.saved):
            problems.append(f"not as the old piece: it said {said_before}, touched {touched_before}, sent {len(was.requests)}; "
                            f"this one said {said}, touched {touched}, sent {len(core.requests)}")
        if said_before != [said_then.get(sentence, sentence)]:
            problems.append(f"the old piece said {said_before}, not [{said_then.get(sentence, sentence)!r}]")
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

    # ---- 3. A copy without a credential: one sentence, and nothing looked at, touched or sent.
    without = [
        ("the question passed over (empty)", ""),
        ("a blank", " "),
        ("blanks and line ends only", " \n\t \r\n"),
        ("a credential with a blank inside it", credential[:20] + " " + credential[20:]),
        ("a credential with a line end inside it", credential[:20] + "\n" + credential[20:]),
        ("a credential with a line under it", credential + "\nmore"),
        ("a credential with a line above it", "KE3D\n" + credential),
        ("two credentials, a blank between them", credential + " " + credential),
        ("too short for a credential", "kd_short"),
        ("a credential one character short", "kd_" + "f" * 31),
        ("a credential one character long", "kd_" + "f" * 65),
        ("the old piece's placeholder", OLD_PLACEHOLDER),
        ("a web address", "https://keepessence.app/assistants"),
        ("a credential of another kind", "ghp_" + "a1B2" * 9),
    ]
    inputs = [
        ("a page handed over", link, "https://other.example/x"),
        ("a link copied", "", link),
        ("text copied", "", odd),
        ("a code copied", "", "482913"),
        ("nothing copied", "", ""),
    ]
    for label, answer in without:
        problems = []
        for given, handed, clipboard in inputs:
            core, said, touched, looked = once(added_with(piece, answer), handed, clipboard, "ok", small)
            if said != [SAY["not-connected"]] or touched or looked or core.requests:
                problems.append(f"{given}: said {said}, touched {touched}, looked at what was handed over: {looked}, sent {len(core.requests)}")
        line(not problems, f"added with {label}: says it is not connected; looks at nothing, touches nothing, sends nothing", problems)
    # With a credential the same piece looks and sends: the five inputs above are not what holds it back.
    busy = [once(new, handed, clipboard, "ok", small) for _, handed, clipboard in inputs]
    line(all(core.requests and said != [SAY["not-connected"]] for core, said, _, _ in busy), "added with a credential: the same five go on to the save")

    # ---- 3b. A code pasted with a blank or a line end around it is the code. The paste sometimes brings
    # one, and the person cannot see it: such a copy is connected, and every one of the cases above goes as
    # it does with the code alone, down to each header of each request (the Authorization header is the
    # code without what was around it: the stand-in core takes nothing else).
    around = [
        ("a blank in front of it", " " + credential),
        ("a line end after it", credential + "\n"),
        ("blanks, a tab and line ends on both sides", " \t\r\n" + credential + "\r\n \n"),
    ]
    for label, answer in around:
        problems = []
        pasted = added_with(piece, answer)
        for name, handed, clipboard, mood, sentence, touch, saved in cases:
            alone, said_alone, touched_alone, _ = once(new, handed, clipboard, mood, screen_of(name))
            core, said, touched, _ = once(pasted, handed, clipboard, mood, screen_of(name))
            if (said, touched, core.requests, core.saved) != (said_alone, touched_alone, alone.requests, alone.saved):
                problems.append(f"{name}: said {said}, touched {touched}, sent {len(core.requests)}; with the code alone {said_alone}, {touched_alone}, {len(alone.requests)}")
            if any(request["headers"]["Authorization"] not in (f"Bearer {credential}", "none") for request in core.requests):
                problems.append(f"{name}: the Authorization header is not the code alone")
        line(not problems, f"added with the code and {label}: connected; all {len(cases)} cases go as with the code alone", problems)

    # ---- 4. The file as it is written: nothing in it is a credential, and the question is the one.
    said_of_it = describe(plistlib.loads(plistlib.dumps(piece, fmt=plistlib.FMT_BINARY)))
    wanted = [f"{len(piece['WFWorkflowActions'])} actions", "import questions: 1",
              f"question 1: action 0 (is.workflow.actions.gettext), parameter WFTextActionText (Parameter); it reads 「{QUESTION}」",
              "question 1: that parameter in the file: empty (0 characters); answer proposed: none",
              "texts in the file that are a credential by their shape: 0"]
    line(said_of_it == wanted, "the file read back: one question, of the first action's text; that text empty, no answer proposed; no credential in it",
         [] if said_of_it == wanted else said_of_it)

    # ---- 5. The checks themselves: each of these builds must be refused.
    def spoiled(change):
        other = build()
        change(other)
        return other

    def actions_of(w):
        return w["WFWorkflowActions"]

    def parameters_of(w, index):
        return actions_of(w)[index]["WFWorkflowActionParameters"]

    gate = next(index for index, kind in enumerate(_kinds(piece)) if kind == "conditional")
    clip = _kinds(piece).index("getclipboard")
    note = _kinds(piece).index("comment")
    one_way = "what was pasted must go one way"
    for label, change, words in [
        ("a credential in the first action", lambda w: parameters_of(w, 0).__setitem__("WFTextActionText", credential), "empty"),
        ("a credential in a comment", lambda w: parameters_of(w, note).__setitem__("WFCommentActionText", "see " + credential), "by its shape"),
        ("a credential proposed as the answer", lambda w: w["WFWorkflowImportQuestions"][0].__setitem__("DefaultValue", credential), "one thing on import"),
        ("no question", lambda w: w.__setitem__("WFWorkflowImportQuestions", []), "one thing on import"),
        ("a second question", lambda w: w["WFWorkflowImportQuestions"].append({**question(), "ActionIndex": 1}), "one thing on import"),
        ("the question on another action", lambda w: w["WFWorkflowImportQuestions"][0].__setitem__("ActionIndex", 2), "one thing on import"),
        ("what was pasted used as it is, its ends not trimmed",
         lambda w: parameters_of(w, 2).__setitem__("WFTextActionText", text("\ufffc", {"Type": "ActionOutput", "OutputUUID": parameters_of(w, 0)["UUID"], "OutputName": "Text"})),
         one_way),
        ("blanks taken off inside what was pasted too", lambda w: parameters_of(w, 1).__setitem__("WFReplaceTextFind", r"\s+"), one_way),
        ("something put where the trimmed ends were", lambda w: parameters_of(w, 1).__setitem__("WFReplaceTextReplace", "kd_"), one_way),
        ("what was pasted named by one more action",
         lambda w: actions_of(w).insert(note + 1, {"WFWorkflowActionIdentifier": "is.workflow.actions.gettext", "WFWorkflowActionParameters": {
             "UUID": "X", "WFTextActionText": text("\ufffc", {"Type": "ActionOutput", "OutputUUID": parameters_of(w, 0)["UUID"], "OutputName": "Text"})}}),
         one_way),
        ("no If on the credential (the old piece's actions alone)",
         lambda w: w.__setitem__("WFWorkflowActions", [a for a in actions_of(w) if a["WFWorkflowActionParameters"]["UUID"] in
                                                       {b["WFWorkflowActionParameters"]["UUID"] for b in template["WFWorkflowActions"]}]),
         "the first If must ask whether the piece holds a credential"),
        ("the If asks for any text, not for a credential's shape", lambda w: parameters_of(w, gate - 1).__setitem__("WFMatchTextPattern", r"\A[\s\S]"),
         "names the credential outside"),
        ("the clipboard read in front of the If on the credential", lambda w: actions_of(w).insert(gate - 1, actions_of(w).pop(clip)), "getclipboard is not in the Otherwise"),
        ("another sentence without a credential", lambda w: parameters_of(w, next(
            i for i, a in enumerate(actions_of(w)) if a["WFWorkflowActionParameters"].get("WFTextActionText") == SAY["not-connected"])).__setitem__(
                "WFTextActionText", SAY["failed"]), "must do one thing"),
        ("a page opened", lambda w: actions_of(w).insert(note + 1, {"WFWorkflowActionIdentifier": "is.workflow.actions.openurl",
                                                             "WFWorkflowActionParameters": {"UUID": "X", "WFInput": "https://keepessence.app/save"}}), "openurl is not one"),
        ("the notification not last", lambda w: actions_of(w).append(actions_of(w)[note]), "the notification must be the last action"),
    ]:
        try:
            check(spoiled(change))
        except ValueError as problem:
            line(words in str(problem), "refused: " + label, [] if words in str(problem) else [f"refused with {str(problem)!r}, not with {words!r}"])
        else:
            line(False, "refused: " + label, ["it went through"])
    # And differences() itself: a change to an old action, or one more action, is found.
    for label, change in [
        ("an old sentence changed", lambda w: parameters_of(w, next(
            i for i, a in enumerate(actions_of(w)) if a["WFWorkflowActionParameters"].get("WFTextActionText") == SAY["duplicate"])).__setitem__(
                "WFTextActionText", "这个之前已经存过了")),
        ("an old action left out", lambda w: actions_of(w).pop(_kinds(w).index("getclipboard"))),
        ("the old sentence for a credential that no longer works, in one place", lambda w: parameters_of(w, next(
            i for i, a in enumerate(actions_of(w)) if a["WFWorkflowActionParameters"].get("WFTextActionText") == SAY["unauthorized"])).__setitem__(
                "WFTextActionText", WAS["unauthorized"])),
        ("the old first action empty, not what was pasted", lambda w: parameters_of(w, 2).__setitem__("WFTextActionText", "")),
        ("one more action of its own", lambda w: actions_of(w).insert(note + 1, {"WFWorkflowActionIdentifier": "is.workflow.actions.comment",
                                                                          "WFWorkflowActionParameters": {"UUID": "X", "WFCommentActionText": "—"}})),
        ("the icon changed", lambda w: w["WFWorkflowIcon"].__setitem__("WFWorkflowIconGlyphNumber", 1)),
    ]:
        line(bool(differences(template, spoiled(change))), "found, as not the old piece: " + label)

    # The pattern for "more bytes than the limit", around the contract's limit and around others.
    for limit in (picture_limit(), 12, 999, 1000, 3999999):
        wrongly = [n for n in (1, limit - 1, limit, limit + 1, limit + 9, limit * 10, 10 ** len(str(limit)), 10 ** len(str(limit)) - 1)
                   if bool(re.search(_python(over(limit)), str(n))) != (n > limit)]
        line(not wrongly, f"more than {limit} bytes" + (f": wrong for {wrongly}" if wrongly else ""))
    print(f"{len(piece['WFWorkflowActions'])} actions: " + ", ".join(f"{kind} {count}" for kind, count in counts.items()))
    return failed


# ---------------------------------------------------------------------------------------------- the file
def write(folder):
    """The unsigned build in `folder`, under the shortcut's own name. It holds no credential."""
    workflow = build()
    check(workflow)
    folder.mkdir(parents=True, exist_ok=True)
    file = folder / f"{NAME}.unsigned.shortcut"
    file.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
    return file, workflow


def sign(folder):
    """Build, check and sign into `folder`, for anyone, by Apple: the published kind (as ios/build_web.py
    signs the one that is out now). The signed file is there under its name, looked at, or nothing signed
    by this run is there at all: whatever goes wrong after the signing, a file that was there before is as
    it was. The unsigned build does not stay."""
    workflow = build()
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


# ---------------------------------------------------------------------------------------------- latest.json
def latest(folder, link_file=ICLOUD_LINK):
    """What latest.json says about the signed file in `folder` (public/ios)."""
    file = folder / f"{NAME}.shortcut"
    data = file.read_bytes()
    if data[:4] != b"AEA1":
        raise ValueError(f"{file} is not a signed shortcut (python3.11 ios/build_public.py --sign {folder})")
    for other in sorted(folder.glob("*.shortcut")):
        if other != file:
            raise ValueError(f"{other} is published beside {file.name}: only that one file goes out")
    link = icloud_link(link_file, REVISION)
    return {
        "schema": LATEST_SCHEMA,
        "revision": REVISION,
        "seq": sequence(REVISION),
        "released": RELEASED,
        "release": {"path": f"/ios/{NAME}.shortcut", "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()},
        **({"icloud": link} if link else {}),
        "way": WAY,
        "notes": NOTES,
    }


def latest_text(folder, link_file=ICLOUD_LINK):
    """latest.json as it is written: UTF-8, names not escaped, the same bytes for the same file."""
    return json.dumps(latest(folder, link_file), ensure_ascii=False, indent=2) + "\n"


if __name__ == "__main__":
    # An option is said in full, as in ios/build_inplace.py: `--sig` is not `--sign`.
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter, allow_abbrev=False)
    parser.add_argument("output", type=Path, nargs="?",
                        help="a folder: the unsigned build, or with --sign the signed file, is written there under the shortcut's own name; "
                             "or with --latest the latest.json to write")
    parser.add_argument("--sign", action="store_true", help="sign the build for anyone, by Apple (macOS, `shortcuts sign`)")
    parser.add_argument("--read", type=Path, metavar="FILE", help="build nothing: say what the unsigned build in FILE asks on import and holds")
    parser.add_argument("--latest", action="store_true", help="build nothing: write latest.json for the signed file beside it")
    parser.add_argument("--check", action="store_true", help="with --latest, write nothing: fail unless latest.json is right")
    parser.add_argument("--self-test", action="store_true", help="hold this piece against the old one, case by case, with a stand-in phone and core")
    args = parser.parse_args()
    if args.self_test:
        sys.exit(1 if self_test() + signing_test() else 0)
    if args.check and not args.latest:
        parser.error("--check goes with --latest")
    try:
        if args.latest:
            if args.sign or args.read:
                parser.error("--latest describes the published file as it is: it takes no --sign and no --read")
            if args.output is None:
                parser.error("say which latest.json")
            wanted = latest_text(args.output.parent)
            if not args.check:
                args.output.write_text(wanted, encoding="utf-8")
            elif not args.output.is_file() or args.output.read_text(encoding="utf-8") != wanted:
                sys.exit(f"{args.output} does not say what the signed file in {args.output.parent} is; "
                         f"run: python3.11 ios/build_public.py --latest {args.output}")
        elif args.read:
            if args.output or args.sign:
                parser.error("--read builds nothing: it takes no folder and no --sign")
            workflow = plistlib.loads(args.read.read_bytes())
            print("\n".join(describe(workflow)))
            try:
                check(workflow)
            except ValueError as problem:
                sys.exit(f"it does not pass this script's check: {problem}")
            print("it is this script's build, action for action" if workflow == build() else "it passes this script's check, and is not this script's build")
        elif args.output is None:
            parser.error("say where to write")
        elif args.sign:
            file, size, digest, workflow = sign(args.output)
            print(f"{file}\n{len(workflow['WFWorkflowActions'])} actions, calls {PRODUCTION}\n{size} bytes\nsha256 {digest}")
        else:
            file, workflow = write(args.output)
            data = file.read_bytes()
            print(f"{file}\n{len(data)} bytes\nsha256 {hashlib.sha256(data).hexdigest()}\n" + "\n".join(describe(workflow)))
    except subprocess.CalledProcessError as problem:
        # What `shortcuts` said is not passed on (it may name the account signed in on this Mac): the command and how it ended.
        sys.exit(f"not written: `shortcuts sign --mode anyone` ended with {problem.returncode}; try again")
    except (OSError, ValueError, plistlib.InvalidFileException) as problem:
        sys.exit(f"not written: {problem}")
