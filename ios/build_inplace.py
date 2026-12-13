#!/usr/bin/env python3
"""Build the PERSONAL piece of 「存入 KeepEssence」 (r8.1, mark `in-place`): it saves where the person is
and speaks only by one notification.

It is made for ONE person at a time and is never published: the credential of a save-only device of that
person's account is written into the piece when it is built. On an iPhone a shortcut that is started
outside the Shortcuts app cannot read a file on the phone until Shortcuts comes to the front (12 Pro, iOS
27.0, internal-qa#132 c7458356677), so this piece reads and writes NO file, never runs itself, opens no
page and no other app, and shows no box or menu of its own. What it does, top to bottom:

  1. The first action is a Text action that holds the credential. Nothing else in the piece holds it,
     and it goes to one place only: the Authorization header of the requests to this origin.
  2. What is saved. Something was handed over (the share sheet, or the page on the screen at a direct
     press: iPhone hands both over in the same way, and the piece cannot tell them apart): that
     address. What such a run is taken for is settled when the piece is built (--handed). `share`, as
     r8.0 did: a share, which saves what was shared and looks at nothing else. `press`: the page in
     front of the person, and what was copied goes along with it, as it is, as that item's copied
     text. Not when it is that page's own address (the same characters, alone or under a title; an
     address that differs by a slash at its end, by its fragment or by a capital is another one), an
     address of this site, something that looks like a password or a code, or longer than a text may
     be (both passed over, and the notification says so after "saved"). Only its fingerprint goes with the page
     (`clip_key`: SHA-256 of the UTF-8 bytes of the very text that would be sent, blanks at both ends
     off); the text itself is sent when the core answers `clip: wanted`, and not when it answers
     `already`. Nothing was handed over: the clipboard, when it is one web address, or one web address
     with at most BESIDE_MAX characters around it ("a title and its link": the address is saved, the
     words around it are not sent); else the clipboard as text, whole (two addresses in it, or a note
     that quotes one: nothing he copied is dropped); else, with an empty clipboard, the screen. An
     address of this site's own pages is not saved: handed over, the notification says so; copied, it
     is passed over without a word, as if nothing had been copied. A clipboard longer than a text may
     be is passed over too (never cut), and the notification says so after what was saved. A clipboard that
     looks like a password or a code (the contract's `secret_like` patterns, read from
     contract/openapi.yaml when the piece is built, with one change that is this piece's own, see
     secret_patterns(): "one dense string" is asked of visible ASCII only, and not of a mail address
     or a web address without https://) is passed over as if nothing had been copied, when it is what
     would be saved as text (of a title and its link only the link is sent, so that is not asked): a
     code the phone filled in stays in the clipboard, and would otherwise stop every later press. The
     screen is taken instead and the notification says both, what was saved first.
  3. The save: POST /v1/items (`link`, `text` or `image`), with a new Idempotency-Key for each run. The
     screen goes through POST /v1/assets, PUT to the address that came back and POST …/complete first.
     What was copied beside a page goes to POST /v1/items/{id}/attachments (`clip_text`), for the item
     this run has just saved or met again, and the run does nothing else then. The second press: when
     the core answers `duplicate` and names the item in `attach_to` (the same thing again within ten
     minutes, by the core's clock), and only then, the screen is taken and added to that item
     (POST /v1/items/{id}/attachments, `asset_id`). An item that is full (`status: full`) leaves the
     picture with the core, and the piece saves it as an item of its own. Only a run that may look
     further does this: one that was handed nothing, or, in a piece built with --handed press, any.
     Every request is made by ONE Get Contents of URL action (iPhone keeps its answer to "may this
     shortcut send … to this site" for each action on its own), so the run is a loop of at most TURNS
     turns. The picture is never written to a file.
  4. One notification, the last action: which kind was saved, or that nothing was and why. There is no
     queue: what could not be sent is not kept, and the notification says so.

With --ask-network the phone is asked first, without going online, whether it has an address on a network
(written as internal-qa#176's probe 20 writes it). With none the piece says so in its own words and sends
nothing. Off unless asked for: what the question gives in airplane mode and on a mobile network alone has
not been measured on a phone.

Known, and not this script's to settle: iPhone lists the piece in the share sheet of a file too (Files, a PDF:
iOS 27.0 simulator) and then hands it nothing, which the piece cannot tell from a direct press: it goes on to
the clipboard and the screen. A picture in Photos does not list it.

Every operation it calls is `x-tier: save` in the contract, so a device credential of the save tier is
enough; it can read nothing of the account and change nothing in it.

    python3.11 ios/build_inplace.py --self-test
    python3.11 ios/build_inplace.py --template <folder>          # unsigned, with a placeholder, to look at
    python3.11 ios/build_inplace.py --credential-file <file> --sign <folder outside any git checkout>
    (signed on this Mac, in the name of the Apple account signed in here. --through-apple: signed by Apple,
     for which the whole piece goes to iCloud: only on the owner's own word. A test piece, which calls this
     Mac and holds a credential of a stand-in core, is signed by Apple without being told to)
    (--no-screen: a test piece only: the piece without the screen; with nothing handed over and nothing
     copied it says so. The piece that goes to a person is of one kind, with the screen)
    (--handed press: what is handed over is taken for the page at a direct press; --ask-network: see above)
    (--stand-in-copied FILE, --stand-in-offline: a test piece only; see STAND_INS)

The credential file holds the credential and nothing else (a first line `KE3D` is allowed: the shape of
the earlier shortcut's device.txt). It is never printed. A piece that holds it is written signed only, is
never written inside a git checkout or worktree (this one or any other), and is there whole, looked at and
readable by this user alone, or not at all: when anything goes wrong after the signing, nothing of this run
stays on the disk. A build for any origin but the production one is a test piece with its own name.

How it is signed: see signing(). `shortcuts sign --mode anyone` sends the whole piece to iCloud and takes
back what Apple signed, so a piece that holds a person's credential is not signed that way unless its owner
says so: it is signed on this Mac (`--mode people-who-know-me`). A file signed here carries the certificates
and the validation record of the Apple account signed in on this Mac, which say who that is. It goes into
that person's own Shortcuts library and nowhere else: not into an issue, a chat, a repository or a test
phone. This script reads the names of the entries in its head and prints no value out of it."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import secrets
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
# One copy of each: the shape of a public web address, the way a text with references is written, the
# reading of the core's answers, and the action list builder.
from build import WEB_LINK, Shortcut, attachment, compose, error, field, json_string, result, text, variable  # noqa: E402
from signature import certificates, for_anyone, signed_how, self_test as signature_test  # noqa: E402

PRODUCTION = "https://keepessence.app"
NAME = "KeepEssence"
# Every build that does not call PRODUCTION. It can sit beside another piece without being taken for it.
TEST_NAME = "KE 原地存（测试）"
MARK = "in-place"
REVISION = "r8.1"
REPOSITORY = Path(__file__).resolve().parent.parent
CONTRACT = REPOSITORY / "contract" / "openapi.yaml"

# A name on the internet: labels with dots between them, letters last. As in WEB_LINK.
HOST = r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}"
# A device credential. The core's are `kd_` and 43 characters; the test core's are shorter.
CREDENTIAL = r"kd_[A-Za-z0-9_-]{32,64}"
# What stands where the credential goes in a build that is only looked at. Not a credential by its shape.
PLACEHOLDER = "【这里不是凭据：出件时由 build_inplace.py 填入】"

INPUT = {"Type": "ExtensionInput"}
TYPES = ["ActionExtension", "ReceivesOnScreenContent"]
# What the earlier shortcuts received (r7.5, r7.6): an address or a Safari page.
INPUT_CLASSES = ["WFURLContentItem", "WFSafariWebPageContentItem"]
TRIM = r"\A\s+|\s+\z"
# One public web address and nothing else, 2000 characters at most (the contract's limit for `url`).
ONE_LINK = WEB_LINK.replace(r"\A", r"\A(?=[\s\S]{1,2000}\z)", 1)
# The contract's limit for `text` (`x-limits.text_max_chars`). A longer text is not saved and not cut.
TEXT_MAX = 200000
# One character more than that. (Asked this way round, the match is nothing to carry: "does it fit" would
# hand the whole text back as its match.)
OVER = rf"\A[\s\S]{{{TEXT_MAX + 1}}}"
# "A title and its link": a copied text is saved as its link when it holds ONE web address and at most
# this many characters beside it (blanks at both ends not counted). Anything else is saved whole, as text.
# The line is a settled one, for another site's address and for this site's own alike (KE v2 cto, web#270):
# four lines of the self-test write the number out, and are changed together with it.
BESIDE_MAX = 200
# A web address in the middle of a text: `http://` or `https://` and what may stand in an address, up to
# the first character that may not (a blank, a quote, a Chinese character or mark). The marks a sentence
# ends with count only when more of the address follows them, and a bracket only with its partner. What
# is found is then asked the same question as an address that was copied alone (ONE_LINK).
_LAST = r"[a-z0-9_/#@$&+=%-]"
_MARK = r"[.,;:!?'*~]"
_INSIDE = r"[a-z0-9_/#@$&+=%.,;:!?'*~-]"
ADDRESS = rf"https?://(?>(?:{_LAST}|{_MARK}+(?={_LAST}|[(\[])|\({_INSIDE}*\)|\[{_INSIDE}*\])+)"
# One that does not run on into a letter or a digit (an address written with Chinese in it would be cut
# short there: such a text stays a text). Group 2 is the address, groups 1 and 3 what is around it.
IN_TEXT = rf"(?i){ADDRESS}(?!\w)"
AROUND = rf"(?i)\A([\s\S]*?)({ADDRESS})(?!\w)([\s\S]*)\z"
# Only a text this short can be an address (2000 at most) and BESIDE_MAX characters: a longer one is not searched.
NEAR = rf"\A[\s\S]{{1,{2000 + BESIDE_MAX}}}\z"
# Beside the address: another address, or more than BESIDE_MAX characters.
MORE = rf"(?i)https?://|\A[\s\S]{{{BESIDE_MAX + 1}}}"
ENTRY = "ios-shortcut"
# Ids as the core writes them (`itm_…`, `fil_…`) and as the test core does (`it_…`, `as_…`).
ITEM = r"[a-z]{2,4}_[A-Za-z0-9_-]+"
ASSET = r"[a-z]{2,4}_[A-Za-z0-9_-]+"
UPLOAD_URL = r"\Ahttps?://[^\s\"\\]+\z"
# The screen is made smaller before anything is sent, as the site does with a picture: its longer edge
# becomes LONG_EDGE points (the contract's `x-limits.image_long_edge_px`) and it is written as a JPEG of
# this quality. That is far under the core's limit for one picture; one that is still over is not sent.
LONG_EDGE, QUALITY = 1600, 0.7
SHA256 = r"\A[0-9a-f]{64}\z"
# The most turns one run takes: the item (met again), the screen and the asset, the upload, the completion,
# the picture added to the item, and, when that item is full, the picture as an item of its own.
TURNS = 6
# What a run that was handed something is taken for. iPhone hands the piece a shared address and the page on
# the screen at a direct press in the same way, and the piece cannot tell the two apart. "share": every such
# run is a share, which saves what was shared and looks at nothing else (what r8.0 does). "press": every such
# run is the page in front of the person, so what was copied goes along and a second press adds the screen.
HANDED = ("share", "press")
# What a test piece may hold in place of something of the phone's (never a piece for PRODUCTION): "copied",
# a text written into the piece and taken where the clipboard would be read; "offline", the question about
# the network gets no answer.
STAND_INS = ("copied", "offline")
# Any control character but a line end and a tab: a blank in the text that is sent.
CONTROL = r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u2028\u2029]"
# The core has not seen what was copied and asks for it (`SaveResult.clip`). Read as result() reads `status`.
CLIP_WANTED = result("wanted").replace('"status"', '"clip"')
# Two addresses with a line end between them that are the same, character for character (case counts; no
# address holds a line end). "The same address" means this and nothing wider: one that differs by a slash at
# its end, by its fragment or by a capital is another address, and goes along as what was copied.
SAME = r"\A([^\n]*)\n\1\z"

# What the one notification can say. KE v2 cto's and 用户体验's words (2026-12-07): the "saved" sentences,
# and the table of the ones for a save that did not go through. An answer that is none of the cases named
# here falls to "failed": the piece does not guess.
# What was copied and not saved is said AFTER what was saved, each a sentence of its own with its full stop
# (用户体验, internal-qa#176 c7507570282: a banner that is cut short still shows "saved" first).
NOT_SECRET = "剪贴板里像是密码或验证码，没有存。"
NOT_LONG = "剪贴板里的字太多，没有存。"
SAVED = {"page": "网页链接已存入", "copied-link": "剪贴板里的链接已存入", "copied-text": "剪贴板里的文字已存入",
         "screen": "截屏已存入",
         # 用户体验's words (internal-qa#176 c7498327114): the page and what was copied, in one item; and the
         # second press, which adds the screen to the item saved a moment ago.
         "page-and-clip": "网页链接和剪贴板已存入",
         "added": "截屏已补充到刚才那一条",
         # 用户体验's words (internal-qa#176 c7507570282). The screen, taken because what was copied looks like a
         # password or a code: one notification says both. The same beside a page, and at the second press
         # (the second press says it again).
         "screen-not-secret": f"截屏已存入。{NOT_SECRET}",
         "page-not-secret": f"网页链接已存入。{NOT_SECRET}",
         "added-not-secret": f"截屏已补充到刚才那一条。{NOT_SECRET}",
         # 用户体验's words (the same comment). What was copied is longer than a text may be: it is not dropped
         # without a word. Beside a page; and with no page, where the screen is taken as if nothing had been copied.
         "page-too-long": f"网页链接已存入。{NOT_LONG}",
         "screen-too-long": f"截屏已存入。{NOT_LONG}",
         # NOT 用户体验's: put together here from their two halves, for the second press beside a page.
         "added-too-long": f"截屏已补充到刚才那一条。{NOT_LONG}",
         # 用户体验's words (the same comment): the page is saved, the request that carries what was copied did
         # not go through. The next press sends it again (the contract's save-several.md, 3.5).
         "page-clip-failed": "网页链接已存入。剪贴板没存上，再按一次试试。"}
SAY = {
    "duplicate": "这个之前已经存过了。",
    # The credential no longer works: the device was removed, or it was not used for 90 days.
    "unauthorized": "和 KeepEssence 的连接断开了，这次没存上。告诉我们一声，我们帮你重新接上。",
    # `over_quota`: the same wording as the site's `install.no_room`.
    "no-room": "空间满了，这次没存上。删掉一些带图片或文件的条目，再存一次。",
    # 400 `bad_request`: the core's final no to this one thing.
    "refused": "这个内容存不了，其他内容可以照常存。",
    # 413 `too_large`, or a picture that is over the limit even after it was made smaller here.
    "too-large": "这个画面太大，没存上。",
    # Anything else, and every answer this piece cannot read.
    "failed": "这次没存上，再按一次试试。",
    # Nothing on the screen, nothing copied, in a piece built without the screen (--no-screen).
    "nothing": "这次没找到可以存的东西。先拷贝一个链接，再按一次。",
    # 用户体验's words (KE v2 cto, 2026-12-07 01:43 AEDT).
    # What was handed over is not one public web address.
    "not-a-link": "分享来的不是网页链接，这次没有存。",
    # What was handed over is a page of this site. (Copied, with nothing handed over, it is passed over without
    # a word and the screen is taken; only a piece built without the screen says this of what was copied.)
    "own-page": "这是 KeepEssence 自己的页面，这次没有存。",
    # A piece built without the screen only (--no-screen): with the screen, see SAVED["screen-not-secret"].
    "secret": "剪贴板里的像是密码或验证码，这次没有存。拷贝你想存的内容，再按一次。",
    # More than TEXT_MAX characters. Not cut: a text is saved whole or not at all. A piece built without the
    # screen only: with the screen, see SAVED["screen-too-long"].
    "too-long": "剪贴板里的文字太长，这次没有存。",
    # 用户体验's words (internal-qa#176 c7498327114). The phone has no address on any network (asked before
    # anything is sent, in a piece built with --ask-network): nothing was sent and nothing is kept.
    "no-network": "现在没有网络，这次没存成。有网后再按一次就好。",
    # 用户体验's words (web#224 c7500808218). 415 `unsupported_type`: the core does not take this type of file,
    # and pressing again changes nothing. (This piece sends `image/jpeg` and nothing else, so today's core
    # never answers it so; the sentence is here so that such an answer does not fall to "press again".)
    "unsupported": "这种文件现在还收不了，这次没存上。可以改存它的链接，或者截个屏再存。",
}
SENTENCES = tuple(SAVED.values()) + tuple(SAY.values())

# The actions a piece that touches no file, opens nothing and asks nothing is made of.
ALLOWED = {"comment", "gettext", "setvariable", "conditional", "repeat.count", "text.match", "text.replace",
           "getclipboard", "takescreenshot", "image.resize", "image.convert", "properties.files", "format.filesize", "hash",
           "number.random", "detect.dictionary", "getvalueforkey", "downloadurl", "notification",
           # Asks the phone for its own address on the network it is on; nothing goes out (--ask-network).
           "getipaddress"}


def own_pages():
    """An address of this site's own pages (the site, any name under it), whatever follows the host."""
    host = re.escape(re.sub(r"\Ahttps?://", "", PRODUCTION))
    return rf"(?i)\Ahttps?://(?:[a-z0-9-]+\.)*{host}(?::[0-9]{{1,5}})?(?:[/?#]|\z)"


def picture_limit(contract=CONTRACT):
    """The most bytes the core takes for one picture (`x-limits.asset_max_bytes`)."""
    return int(re.search(r"^  asset_max_bytes: (\d+)$", contract.read_text(encoding="utf-8"), re.M)[1])


def over(limit):
    """A pattern for a whole number, written in digits without leading zeros, that is greater than `limit`."""
    digits = str(limit)
    more = [rf"[0-9]{{{len(digits) + 1},}}"]
    for place, digit in enumerate(digits):
        if digit != "9":
            rest = len(digits) - place - 1
            more.append(digits[:place] + f"[{int(digit) + 1}-9]" + (f"[0-9]{{{rest}}}" if rest else ""))
    return r"\A(?:" + "|".join(more) + r")\z"


def clip_limit(contract=CONTRACT):
    """The most characters a copied text that goes along with a page may have (`x-limits.clip_text_max_chars`).
    It is asked with the pattern for a text of its own (OVER), so the two limits must be one number."""
    limit = int(re.search(r"^  clip_text_max_chars: (\d+)$", contract.read_text(encoding="utf-8"), re.M)[1])
    if limit != TEXT_MAX:
        raise ValueError(f"the contract's clip_text_max_chars ({limit}) is no longer its text_max_chars ({TEXT_MAX}): read them again before building")
    return limit


def clip_samples(contract=CONTRACT):
    """The contract's samples for the fingerprint of a copied text (`x-shared-rules.clip_key`): (text, clip_key)."""
    found = re.findall(r'^      - \{ text: ("(?:[^"\\]|\\.)*"), clip_key: "([0-9a-f]{64})" \}(?: # gitleaks:allow)?$', contract.read_text(encoding="utf-8"), re.M)
    return [(json.loads(words), key) for words, key in found]


# The contract's `secret_like` patterns as they were when they were last read for this builder: name,
# expression, flags, and whether the pattern is asked of a text of any length. The piece is built from the
# contract, never from this list; the list is what the contract is held against. A pattern that is no longer
# what stands here is not built from (KE v2 cto, web#270): the two rewritings in secret_patterns() (`^` to
# `\A`, every `$` to `\z`) are right for THESE expressions, where each `$` is the end of the whole text, and
# would spoil another one without a word (`[$%]`); and nobody has asked the new expression of the phone's
# engine and of this script's (ICU and Python: web#175 c7604319288, docs/pitfalls.md). To take a change in:
# read the new expression, compare the two engines on it, then write it here as the contract writes it.
SECRET_LIKE_READ = (
    ("private_key_block", r"-----BEGIN [A-Z ]*PRIVATE KEY-----", "", True),
    ("known_credential_prefix", r"\b(sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|xox[baprs]-[A-Za-z0-9-]{10,}"
                                r"|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,})\b", "", False),
    ("bearer_or_basic_header", r"\b(authorization|bearer|basic)[:= ]+[A-Za-z0-9._~+/=-]{16,}", "i", False),
    ("assignment_of_secret", r"\b(pass(word|wd)?|secret|api[_-]?key|access[_-]?key|private[_-]?key)\s*[:=]\s*\S{6,}", "i", False),
    ("single_dense_string", r"^(?!https?://)(?=\S*[a-z])(?=\S*[A-Z])(?=\S*\d)(?=\S*[^A-Za-z0-9])\S{12,64}$", "", False),
    # The last three were this piece's own before the contract had them (spec#44).
    ("short_digits_only", r"^(?=(?:[ -]?[0-9]){4,6}$)[0-9]+[ -]?[0-9]+$", "", False),
    ("labelled_secret_zh", r"(?:密码|口令|验证码)\s*(?:是|为|：|:|=)\s*[\x21-\x7e]{4,}", "", False),
    ("verification_code_zh", r"验证码\s*[0-9]{4,8}", "", False),
)


def secret_rules(contract=CONTRACT):
    """The contract's `secret_like` patterns one by one, in the contract's order, each as Match Text takes it
    (`body`, not yet in a group of its own; `i` and `any_length` as the contract says), and the contract's
    `max_length_checked`. The yaml is read as far as this rule needs. ValueError when the patterns are not
    the ones this builder was last read against (SECRET_LIKE_READ)."""
    lines = contract.read_text(encoding="utf-8").split("\n")
    start = next(i for i, line in enumerate(lines) if line == "  secret_like:")
    end = next(i for i in range(start + 1, len(lines)) if re.match(r"  \S", lines[i]))
    block = "\n".join(lines[start:end])
    limit = int(re.search(r"^    max_length_checked: (\d+)$", block, re.M)[1])
    rules = []
    for part in re.split(r"^      - name: ", block, flags=re.M)[1:]:
        name = part.split("\n", 1)[0].strip()
        regex = json.loads(re.search(r'^        regex: (".*")$', part, re.M)[1])
        flags = re.search(r"^        flags: (\S+)$", part, re.M)
        if flags and flags[1] != "i":
            raise ValueError(f"secret_like pattern {name} has flags this builder does not know: {flags[1]}")
        rules.append({"name": name, "regex": regex, "i": bool(flags), "any_length": bool(re.search(r"^        any_length: true$", part, re.M))})
    # Which patterns there are (one more, one fewer, one named twice), and then what each of them is.
    read = {name: (regex, flags, any_length) for name, regex, flags, any_length in SECRET_LIKE_READ}
    if sorted(rule["name"] for rule in rules) != sorted(read):
        raise ValueError(f"the contract's secret_like patterns changed ({sorted(rule['name'] for rule in rules)}): read them again before building")
    changed = [rule["name"] for rule in rules if (rule["regex"], "i" if rule["i"] else "", rule["any_length"]) != read[rule["name"]]]
    if changed:
        raise ValueError(f"the contract's secret_like patterns changed ({', '.join(changed)}: no longer what this builder was read against): "
                         "read them again before building")

    def icu(rule):
        # The contract writes `^` and `$` for the whole text (no multi-line flag); here that is \A and \z,
        # for a `$` inside a look-ahead too. None of the patterns holds a `$` that means anything else: each
        # is, character for character, what stands in SECRET_LIKE_READ, or this line is not reached.
        body = re.sub(r"\A\^", r"\\A", rule["regex"])
        body = re.sub(r"(?<!\\)\$", r"\\z", body)
        if rule["name"] == "single_dense_string":
            # In this piece only (KE v2 cto and 用户体验, 2026-12-07), the one place where it leaves the
            # shared rule. It is asked of a text of visible ASCII characters only: as the contract writes
            # it, a Chinese character counts as the "symbol", and a Chinese sentence without blanks that
            # names a product (「我买了iPhone17很好用啊真的」) would be passed over as a password. And not
            # of what looks like a mail address (one @, then a name with a dot) or like a web address
            # without its `https://` (a name with a dot first, a path after it or not: youtu.be/dQw4w9WgXcQ).
            if not body.startswith(r"\A"):
                raise ValueError("the contract's single_dense_string no longer starts at the text's start: read it again before building")
            body = rf"\A(?=[\x21-\x7e]+\z)(?!(?i:[^@]+@{HOST})\z)(?!(?i:{HOST}(?::[0-9]{{1,5}})?(?:[/?#].*)?)\z)" + body[2:]
        return body

    return limit, [{"name": rule["name"], "body": icu(rule), "i": rule["i"], "any_length": rule["any_length"]} for rule in rules]


def grouped(rule):
    """One of secret_rules()'s patterns in a group of its own, so that it can stand beside others."""
    return f"(?i:{rule['body']})" if rule["i"] else f"(?:{rule['body']})"


def secret_patterns(contract=CONTRACT):
    """The contract's `secret_like` rule as two patterns for Match Text: one for a text of any length, one
    for a text of at most `max_length_checked` characters. ValueError as secret_rules() raises it."""
    limit, rules = secret_rules(contract)
    anywhere = "|".join(grouped(rule) for rule in rules if rule["any_length"])
    # The contract's own since spec#44 (KE v2 cto, 2026-12-07, final), asked of a text of at most
    # `max_length_checked` characters. Nothing but 4 to 6 digits, one blank or hyphen at most between them
    # (482913, 482 913, 482-913); seven and more are saved: a date, a telephone number, an order number. A
    # Chinese label in two shapes and no other. One: the label, a word that gives a value (是, 为, a colon of
    # either width, =) and four or more visible ASCII characters: 「密码：hunter2!abc」,
    # 「我的WiFi密码是Abc12345」, 「您的验证码为 1234」; not 「密码学很有趣」, 「输入密码后按 Enter」.
    # Two, as a text message writes it: 验证码 and 4 to 8 digits: 「【某某银行】验证码482913，5分钟内有效」.
    short = "|".join(grouped(rule) for rule in rules if not rule["any_length"])
    return anywhere, rf"(?s)\A(?=.{{1,{limit}}}\z)(?:.*?(?:{short}))", [rule["name"] for rule in rules]


def name_for(origin):
    return NAME if origin == PRODUCTION else TEST_NAME


# The two ways `shortcuts sign` has, as read on the Mac the pieces are made on (macOS 27.2.1, 26B131,
# 2026-12-11, a build with the placeholder, three signings each; web#274):
#   anyone              about four seconds, now and then an error 500 from Apple. Two files named
#                       `CFNetworkDownload_….tmp` come to stand in this user's temporary folder, and one stays
#                       when the signing is over: the piece UNSIGNED, a property list whose 589 actions are
#                       those that went in. With the network denied to `shortcuts` it does not sign. So the
#                       whole piece goes to iCloud and comes back, as those who took WorkflowKit apart write
#                       (https://theapplewiki.com/wiki/Dev:WorkflowKit.framework; not Apple's own word).
#   people-who-know-me  a third of a second, no file of a download, and it signs with the network denied to
#                       `shortcuts`. The head carries `AppleIDCertificateChain`, `AppleIDValidationRecord`,
#                       `SigningPublicKey` and `SigningPublicKeySignature`, and no `SigningCertificateChain`.
#                       The file is made where it is asked for and its mode follows the caller's mask (644
#                       under 022), where the other way's is 600 whatever the mask.
ON_THIS_MAC, THROUGH_APPLE = "people-who-know-me", "anyone"


def signing(origin, through_apple=False):
    """The `--mode` a piece that holds a credential for `origin` is signed with. For the production site, so
    with a person's credential: on this Mac, and by Apple only when that is said (`through_apple`: the
    command line's --through-apple), which is for the owner's own word and nothing else. A test piece calls
    this Mac and holds a credential a stand-in core made up: by Apple, as before. It is the kind that is
    put into a simulator or a test phone, where a file that names an Apple account must not go."""
    return THROUGH_APPLE if through_apple or origin != PRODUCTION else ON_THIS_MAC


def own_origin(origin):
    """Whether `origin` is one a credential may be sent to: the production site, or a port of this Mac (a
    test). The piece calls no other, and ios/save_credential.py asks no other."""
    return origin == PRODUCTION or bool(re.fullmatch(r"http://127\.0\.0\.1:[0-9]{2,5}", origin))


def build(origin=PRODUCTION, credential=PLACEHOLDER, screen=True, limit=None, handed="share", ask_network=False, stand_in=None):
    """`screen` False: the piece without the screen (nothing handed over and nothing copied: it says so; a
    second press adds nothing).
    `limit`: the picture limit in bytes when it is not the contract's (a test piece that must make the
    picture smaller).
    `handed`: what a run that was handed something is taken for (HANDED). "share": a share, which saves what
    was shared and looks at nothing else. "press": the page in front of the person at a direct press, so
    what was copied goes along and a second press adds the screen.
    `ask_network`: before anything is sent the phone is asked, without going online, whether it has an
    address on a network; with none the piece says so in its own words and sends nothing.
    `stand_in`: a test piece only (STAND_INS). "copied": a text written into the piece is taken in place of
    the clipboard, which is then never read. "offline": the question about the network gets no answer."""
    stand_in = stand_in or {}
    if handed not in HANDED:
        raise ValueError(f"handed must be one of {HANDED}")
    if set(stand_in) - set(STAND_INS):
        raise ValueError(f"a stand-in this builder does not know: {sorted(set(stand_in) - set(STAND_INS))}")
    press = handed == "press"
    b = Shortcut(f"{MARK}-{REVISION}")
    base = origin
    anywhere, short, _ = secret_patterns()
    clip_limit()
    too_many = over(picture_limit() if limit is None else limit)
    # 1. The credential: the first action, a Text. Named once below, for the Authorization header.
    held = b.val(credential)
    b.add("comment", WFCommentActionText=f"KeepEssence {MARK} {REVISION}\n" + (
          "在哪儿按就在哪儿存，存完只在屏幕顶上说一句。屏幕上的网页和剪贴板里另有的东西一起存成一条；只有剪贴板就存剪贴板；都没有就截屏。"
          if press else
          "在哪儿按就在哪儿存，存完只在屏幕顶上说一句。屏幕上的网页、分享来的链接 → 剪贴板里的链接 → 剪贴板里的文字 → 都没有就截屏，取到第一样就停。") +
          "同样的东西十分钟内再按一下，不重复存，把当前的屏补进刚才那一条。"
          "不读写文件、不打开网页、不切 App。第一行是这部手机存入用的凭据，不要改、不要给别人。")

    def say(key):
        b.assign("话", SAVED[key] if key in SAVED else SAY[key])

    def flag(name, value="1"):
        b.assign(name, value)

    def on(name, value="1"):
        return b.when(variable(name), 4, value)

    b.assign("话", "—")
    b.assign("种类", "—")
    b.assign("来源", "—")
    # 看 "1": this run reads what was copied. 可补 "1": this run may take the screen, for an item of its own
    # or for the item the core names. check() holds every place where one of them becomes "1".
    flag("看", "0")
    flag("可补", "0")
    # 像密码, 太长: what was copied was passed over, as a password or a code, or as longer than a text may be;
    # the notification says so after what was saved. 自家: it was an address of this site (never spoken of).
    for name in ("像密码", "太长", "自家", "带字", "独址"):
        flag(name, "0")
    # 2. What is saved. Something was handed over: that address.
    with b.when(INPUT) as nothing_handed:
        given = b.replace(INPUT, TRIM, "")
        with b.when(b.match(given, ONE_LINK)) as not_a_link:
            with b.when(b.match(given, own_pages())) as not_ours:
                say("own-page")
                not_ours()
                b.set("链接", given)
                b.assign("种类", "link")
                b.assign("来源", "page")
                if press:
                    # Taken for the page in front of the person: what was copied goes along, and a second
                    # press adds the screen.
                    flag("看")
                    flag("可补")
            not_a_link()
            say("not-a-link")
        nothing_handed()
        flag("看")
        flag("可补")
    with on("看"):
        if "copied" in stand_in:
            # A test piece: these words stand where the clipboard would be read.
            read = b.val(stand_in["copied"])
        else:
            read = b.add("getclipboard", "Clipboard")
        copied = b.replace(read, TRIM, "")
        # What was copied. 有字: anything at all. 有址: one web address, alone (独址) or with at most
        # BESIDE_MAX characters around it ("a title and its link"); 拷址 is that address. 密: it looks like a
        # password or a code. 长: it is longer than a text may be.
        for name in ("有字", "有址", "密", "长"):
            flag(name, "0")
        with b.when(b.match(copied, ONE_LINK)) as not_an_address:
            flag("有字")
            flag("有址")
            flag("独址")
            b.set("拷址", copied)
            not_an_address()
            # Whether anything was copied is asked of a match: for an If an empty text is still "a value"
            # (iOS 27.0 simulator: with nothing copied the first build took this branch). Of the text's
            # start only: Match Text gives every match, and one for each of an article's 20,000 characters
            # ends in "Could not run Match Text. The operation took too long to complete." (the same simulator).
            with b.when(b.match(copied, r"\A[\s\S]")):
                flag("有字")
                # A title and its link: one address, little beside it.
                with b.when(b.match(copied, NEAR)):
                    with b.when(b.match(copied, IN_TEXT)):
                        b.extract("候选", copied, AROUND, group=2)
                        beside = b.replace(b.replace(copied, AROUND, "$1$3"), TRIM, "")
                        with b.when(b.match(variable("候选"), ONE_LINK)):
                            with b.when(b.match(beside, MORE)) as alone:
                                alone()
                                flag("有址")
                                b.set("拷址", variable("候选"))
        with on("有字"):
            with b.when(b.match(copied, anywhere)):
                flag("密")
            with b.when(b.match(copied, short)):
                flag("密")
            with b.when(b.match(copied, OVER)) as fits:
                flag("长")
                fits()
                # The text as it is sent, 净: any control character but a line end and a tab becomes a blank.
                # Its fingerprint is made of 净 and of nothing else. 转 is 净 written as a JSON string (the
                # backslash first, then the quote, the line ends and the tab): what the core reads back is 净.
                b.set("净", b.replace(copied, CONTROL, " "))
                escaped = variable("净")
                for find, put in ((r"\\", r"\\\\"), ('"', r'\\"'), (r"\r", r"\\r"), (r"\n", r"\\n"), (r"\t", r"\\t")):
                    escaped = b.replace(escaped, find, put)
                b.set("转", escaped)

        def alone_copied():
            """Nothing was handed over: what was copied is this run's one thing. 无物 "1": nothing was copied
            that this run may save, and the screen is next."""
            flag("无物")
            with on("有址") as no_address:
                # An address of this site's own pages (alone or under a title) is not saved and not spoken
                # of: the run goes on as if nothing had been copied, 无物 stays "1".
                with b.when(b.match(variable("拷址"), own_pages())) as not_ours:
                    flag("自家")
                    not_ours()
                    flag("无物", "0")
                    # A title and its link: only the address is sent, the words around it are not.
                    b.set("链接", variable("拷址"))
                    b.assign("种类", "link")
                    b.assign("来源", "copied-link")
                no_address()
                with on("有字"):
                    # All of it would be saved, as text. What looks like a password or a code is passed
                    # over, and so is a text longer than a text may be (never cut): 无物 stays "1".
                    with on("密") as plain:
                        flag("像密码")
                        plain()
                        with on("长") as fits:
                            flag("太长")
                            fits()
                            flag("无物", "0")
                            b.set("文字", variable("转"))
                            b.assign("种类", "text")
                            b.assign("来源", "copied-text")
            with on("无物"):
                if screen:
                    # Nothing on the screen to hand over and nothing copied that may be saved: the screen itself.
                    b.assign("种类", "image")
                    b.assign("来源", "screen")
                else:
                    say("nothing")
                    for name, key in (("自家", "own-page"), ("太长", "too-long"), ("像密码", "secret")):
                        with on(name):
                            say(key)

        if press:
            with on("种类", "link") as no_page:
                # A page is in front of the person. What was copied goes along as it is, as that item's copied
                # text, unless it is that page's own address (alone or under a title: SAME), an address of this
                # site, something that looks like a password or a code, or longer than a text may be (both
                # passed over, and said after what was saved).
                with on("有字"):
                    flag("取")
                    with on("有址"):
                        with b.when(b.match(b.val(compose(variable("拷址"), "\n", variable("链接"))), SAME)):
                            flag("取", "0")
                        with b.when(b.match(variable("拷址"), own_pages())):
                            flag("取", "0")
                    with on("取"):
                        with on("密") as plain:
                            flag("像密码")
                            flag("取", "0")
                            plain()
                            with on("长"):
                                flag("太长")
                                flag("取", "0")
                    with on("取"):
                        # Only its fingerprint goes with the page; the text itself is sent when the core asks for it.
                        digest = b.add("hash", "Hash", WFInput=attachment(b.val(text("\ufffc", variable("净")))), WFHashType="SHA256")
                        sha = b.val(text("\ufffc", digest))
                        for upper in "ABCDEF":
                            sha = b.replace(sha, upper, upper.lower())
                        b.set("字指纹", sha)
                        with b.when(b.match(variable("字指纹"), SHA256)):
                            flag("带字")
                no_page()
                alone_copied()
        else:
            alone_copied()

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

    def saved_as(key):
        """The sentence for what was saved; when what was copied was passed over in this run (as a password
        or a code, or as too long), the one that says so after it."""
        say(key)
        if key == "screen" or press:
            for name, tail in (("太长", "too-long"), ("像密码", "not-secret")):
                if f"{key}-{tail}" in SAVED:
                    with on(name):
                        say(f"{key}-{tail}")

    if ask_network:
        # Before anything is sent: has the phone an address on a network? Asked of the phone itself, nothing
        # goes out. Written as internal-qa#176's probe 20 writes it: each question's answer is asked "has any
        # value" by an If of its own, the two results are put side by side, and "1" is looked for in them
        # (asked of what Match Text finds: a Text always "has a value").
        with b.when(variable("种类"), 5, "—"):
            marks = []
            for kind in ("IPv4", "IPv6"):
                if stand_in.get("offline"):
                    # A test piece: a question that gives nothing stands where the phone would be asked.
                    address = b.add("text.match", "Matches", text="ke", WFMatchTextPattern="zzz-never-there", WFMatchTextCaseSensitive=True)
                else:
                    address = b.add("getipaddress", "Current IP Address", WFIPAddressSourceOption="Local", WFIPAddressTypeOption=kind)
                gid = b.uid("if")
                b.add("conditional", GroupingIdentifier=gid, WFControlFlowMode=0, WFCondition=100,
                      WFInput={"Type": "Variable", "Variable": attachment(address)})
                b.val("1")
                b.add("conditional", GroupingIdentifier=gid, WFControlFlowMode=1)
                b.val("0")
                marks.append(b.add("conditional", "If Result", GroupingIdentifier=gid, WFControlFlowMode=2))
            with b.when(b.match(b.val(text("\ufffc\ufffc", *marks)), "1")) as no_network:
                no_network()
                say("no-network")
                b.assign("种类", "—")
    b.assign("阶段", "over")
    # 后: where a picture goes once it is with the core: "item" (an item of its own) or "attach" (added to 补到).
    b.assign("后", "item")
    b.assign("新存", "0")
    with b.when(variable("种类"), 5, "—"):
        raw = [b.add("number.random", "Random Number", WFRandomNumberMinimum=100000000, WFRandomNumberMaximum=999999999)
               for _ in range(3)]
        # Writing a number follows the phone's language; only its digits make the key.
        b.set("键", b.replace(b.val(text("\ufffc\ufffc\ufffc", *raw)), r"[^0-9]", ""))
        b.assign("阶段", "item")
        if screen:
            with on("可补"):
                with on("种类", "image"):
                    b.assign("阶段", "shoot")
    b.assign("答", "")
    with b.repeat(TURNS):
        b.assign("请求", "0")
        if screen:
            with step("shoot"):
                # The screen, taken now: for an item of its own, or because the core said the item this run met
                # again may take a picture.
                shot = b.add("takescreenshot", "Screenshot")

                # The person cannot make the screen smaller: the piece does, before anything is sent.
                smaller = b.add("image.resize", "Resized Image", WFImage=attachment(shot), WFImageResizeKey="Longest Edge",
                                WFImageResizeLength=LONG_EDGE)
                jpeg = b.add("image.convert", "Converted Image", WFInput=attachment(smaller), WFImageFormat="JPEG",
                             WFImageCompressionQuality=QUALITY, WFImagePreserveMetadata=False)
                # No picture, or one that cannot be measured: nothing is sent.
                say("failed")
                b.assign("阶段", "over")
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
                                b.assign("阶段", "asset")
        with step("asset"):
            send("asked", f"{base}/v1/assets",
                 compose('{"sha256":"', variable("指纹"), '","bytes":', variable("字节"), ',"content_type":"image/jpeg"}'))
        with step("put"):
            send("put-answered", text("\ufffc", variable("上传址")), variable("图"), method="PUT", authorized=False, kind="image/jpeg")
        with step("complete"):
            send("completed", compose(f"{base}/v1/assets/", variable("资产"), "/complete"), "")
        with step("attach"):
            # The picture, added to the item the core named.
            send("attached", compose(f"{base}/v1/items/", variable("补到"), "/attachments"), compose('{"asset_id":"', variable("资产"), '"}'))
        if press:
            with step("clip"):
                # What was copied, for the item this run has just saved or met again: the core asked for it.
                send("clip-answered", compose(f"{base}/v1/items/", variable("条"), "/attachments"), compose('{"clip_text":"', variable("转"), '"}'))
        with step("item"):
            b.assign("体文", compose('{"kind":"image","asset_id":"', variable("资产"), f'","entry":"{ENTRY}"}}'))
            # The address is one ONE_LINK let through: nothing in it needs escaping in JSON.
            with b.when(variable("种类"), 4, "link"):
                b.assign("体文", compose('{"kind":"link","url":"', variable("链接"), f'","entry":"{ENTRY}"}}'))
                if press:
                    with on("带字"):
                        # With the page goes the fingerprint of what was copied, never the text.
                        b.assign("体文", compose('{"kind":"link","url":"', variable("链接"), f'","entry":"{ENTRY}","clip_key":"', variable("字指纹"), '"}'))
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
                        b.set("阶段", variable("后"))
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
                    # 415: the core does not take this type of file, and asking again gets the same answer.
                    with b.when(answered(error("unsupported_type"))):
                        say("unsupported")
            # Putting the picture and completing it answer with nothing at all when they went through.
            with step("put-answered"):
                # (Asked once, at the start: what answered may be a long page of somebody else's.)
                with b.when(answered(r"\A\s*\S")) as went_through:
                    refusal()
                    went_through()
                    b.assign("阶段", "complete")
            with step("completed"):
                with b.when(answered(r"\A\s*\S")) as went_through:
                    refusal()
                    went_through()
                    b.set("阶段", variable("后"))
            with step("sent"):
                with b.when(answered(json_string("item_id", ITEM))) as no_item:
                    b.extract("条", variable("答"), json_string("item_id", ITEM))
                    say("failed")
                    b.assign("阶段", "over")
                    with b.when(answered(result("duplicate"))):
                        say("duplicate")
                        if screen:
                            # The same thing pressed again: the core names the item, and only then is the screen taken.
                            with on("可补"):
                                with b.when(answered(json_string("attach_to", ITEM))):
                                    b.extract("补到", variable("答"), json_string("attach_to", ITEM))
                                    b.assign("后", "attach")
                                    b.assign("种类", "image")
                                    b.assign("话", "—")
                                    b.assign("阶段", "shoot")
                    with b.when(answered(result("saved"))):
                        b.assign("新存", "1")
                        for key in ("page", "copied-link", "copied-text", "screen"):
                            with b.when(variable("来源"), 4, key):
                                saved_as(key)
                    if press:
                        # The core has not seen what was copied: it is sent now, and this run does nothing else.
                        with on("带字"):
                            with b.when(answered(CLIP_WANTED)):
                                for status in ("duplicate", "saved"):
                                    with b.when(answered(result(status))):
                                        b.assign("话", "—")
                                        b.assign("阶段", "clip")
                    no_item()
                    refusal()
            if press:
                with step("clip-answered"):
                    # The page's item is there whatever this answer is. Neither `added` nor `already`: the text
                    # did not get in, and the next press sends it again.
                    say("failed")
                    with on("新存"):
                        say("page-clip-failed")
                    with b.when(answered(result("already"))):
                        # The same words are with the core already: nothing of what was copied was stored now.
                        say("duplicate")
                        with on("新存"):
                            say("page")
                    with b.when(answered(result("added"))):
                        say("copied-text")
                        with on("独址"):
                            say("copied-link")
                        with on("新存"):
                            say("page-and-clip")
                    b.assign("阶段", "over")
            with step("attached"):
                with b.when(answered(json_string("item_id", ITEM))) as no_item:
                    say("failed")
                    b.assign("阶段", "over")
                    with b.when(answered(result("already"))):
                        # This very picture is on that item already.
                        say("duplicate")
                    with b.when(answered(result("added"))):
                        saved_as("added")
                    with b.when(answered(result("full"))):
                        # The item has all the pictures it can take: the same picture becomes an item of its own,
                        # under a key of its own (this run's key already has an answer at that address).
                        b.set("键", b.val(text("\ufffc-2", variable("键"))))
                        flag("可补", "0")
                        b.assign("来源", "screen")
                        b.assign("话", "—")
                        b.assign("阶段", "item")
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
        # The test piece is blue, so the two are told apart in a library that holds both.
        "WFWorkflowIcon": {"WFWorkflowIconStartColor": 4292093695 if origin == PRODUCTION else 463140863,
                           "WFWorkflowIconGlyphNumber": 59511},
        "WFWorkflowImportQuestions": [],
        "WFWorkflowTypes": TYPES,
        "WFWorkflowInputContentItemClasses": INPUT_CLASSES,
        "WFWorkflowHasShortcutInputVariables": True,
        "WFWorkflowOutputContentItemClasses": [],
        "WFWorkflowHasOutputFallback": False,
        "WFWorkflowActions": b.actions,
    }


# ------------------------------------------------------------------------------------------------- check
def references(value):
    """Every reference to an action's output, to a variable or to the input inside a parameter."""
    if isinstance(value, dict):
        if value.get("Type") == "Variable" and "Variable" in value:
            # What an If looks at is written as a variable holding one reference: that reference counts.
            yield from references(value["Variable"])
        elif value.get("Type") in ("ActionOutput", "ExtensionInput", "Variable"):
            yield value
        else:
            for inner in value.values():
                yield from references(inner)
    elif isinstance(value, list):
        for inner in value:
            yield from references(inner)


def literals(value):
    """Every text written into a parameter."""
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for inner in value.values():
            yield from literals(inner)
    elif isinstance(value, list):
        for inner in value:
            yield from literals(inner)


def check(workflow, origin, credential, screen=True, handed="share", ask_network=False, stand_in=None):
    """Refuse a build that touches a file, opens anything, asks anything, lets the credential or what was
    handed over go anywhere but where this script says, or looks at the clipboard or the screen in a run
    that may not. Raises ValueError with what is wrong."""
    wrong = []
    stand_in = stand_in or {}
    press = handed == "press"
    actions = workflow["WFWorkflowActions"]
    kinds = [a["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.") for a in actions]
    parameters = [a["WFWorkflowActionParameters"] for a in actions]
    for kind in sorted(set(kinds) - ALLOWED):
        wrong.append(f"action {kind} is not one this piece may hold")
    # One fingerprint for the picture, and in a piece that takes what was copied along one for that text.
    for kind, count in (("downloadurl", 1), ("notification", 1), ("getclipboard", int("copied" not in stand_in)),
                        ("takescreenshot", int(screen)), ("image.resize", int(screen)), ("image.convert", int(screen)),
                        ("hash", int(screen) + int(press)), ("getipaddress", 2 * int(ask_network and not stand_in.get("offline")))):
        if kinds.count(kind) != count:
            wrong.append(f"{kind} = {kinds.count(kind)}, must be {count}")
    if kinds[-1] != "notification":
        wrong.append("the notification must be the last action")
    if workflow["WFWorkflowImportQuestions"] or "WFWorkflowNoInputBehavior" in workflow:
        wrong.append("it asks something on import, or sets what the system does when nothing is handed over")
    if workflow["WFWorkflowTypes"] != TYPES or workflow["WFWorkflowInputContentItemClasses"] != INPUT_CLASSES:
        wrong.append("it does not receive what was agreed (share sheet and screen; addresses and Safari pages)")
    # The credential: the first action, a Text, and written nowhere else.
    if kinds[0] != "gettext" or parameters[0].get("WFTextActionText") != credential:
        wrong.append("the first action must be the Text that holds the credential")
    for index, p in enumerate(parameters[1:], 1):
        if any(credential in words for words in literals(p)):
            wrong.append(f"action {index} ({kinds[index]}) holds the credential too")
    # It is named in one kind of place only: a Text that is "Bearer " and the credential, put into 权.
    held = parameters[0]["UUID"]
    bearers = set()
    for index, (kind, p) in enumerate(zip(kinds, parameters)):
        named = [ref for ref in references({k: v for k, v in p.items() if k != "UUID"}) if ref.get("OutputUUID") == held]
        if not named:
            continue
        if kind != "gettext" or p["WFTextActionText"]["Value"]["string"] != "Bearer \ufffc":
            wrong.append(f"action {index} ({kind}) names the credential outside \"Bearer …\"")
        else:
            bearers.add(p["UUID"])
            follower = parameters[index + 1] if index + 1 < len(actions) else {}
            if kinds[index + 1] != "setvariable" or follower.get("WFVariableName") != "权" or follower["WFInput"]["Value"].get("OutputUUID") != p["UUID"]:
                wrong.append(f"the \"Bearer …\" text of action {index} does not go straight into 权")
    for index, (kind, p) in enumerate(zip(kinds, parameters)):
        for ref in references({k: v for k, v in p.items() if k != "UUID"}):
            if ref.get("OutputUUID") in bearers and not (kind == "setvariable" and p.get("WFVariableName") == "权"):
                wrong.append(f"action {index} ({kind}) reads a \"Bearer …\" text")
            if ref.get("Type") == "Variable" and ref.get("VariableName") == "权" and kind != "downloadurl":
                wrong.append(f"action {index} ({kind}) reads 权")
    # The request: this origin's operations, or the address the core gave for the picture; the credential
    # only in the Authorization header; and 权 is "none" in the turn that puts the picture.
    request = parameters[kinds.index("downloadurl")] if "downloadurl" in kinds else {}
    if request.get("WFURL") != text("\ufffc", variable("址")):
        wrong.append("the request's address must be 址 and nothing else")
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
    # (A piece without the screen still holds the turns for a picture; nothing ever starts them.) A picture is
    # added to an item at one address; in a piece that takes what was copied along, that text at the same.
    expected = [f"{origin}/v1/assets", "\ufffc", f"{origin}/v1/assets/\ufffc/complete", f"{origin}/v1/items"]
    expected += [f"{origin}/v1/items/\ufffc/attachments"] * (1 + int(press))
    if sorted(addresses) != sorted(expected):
        wrong.append(f"the requests are not the ones this piece makes: {addresses}")
    # What the notification says is one of SENTENCES: every value put into 话 is written here, in full.
    for index, (kind, p) in enumerate(zip(kinds, parameters)):
        if kind == "setvariable" and p.get("WFVariableName") == "话":
            words = parameters[index - 1].get("WFTextActionText")
            if words != "—" and words not in SENTENCES:
                wrong.append(f"话 is given something that is not one of the sentences: {words!r}")
    body = parameters[-1].get("WFNotificationActionBody")
    body = body.get("Value", {}) if isinstance(body, dict) else {}
    if body.get("string") != "\ufffc" or [ref.get("VariableName") for ref in body.get("attachmentsByRange", {}).values()] != ["话"]:
        wrong.append("the notification must say 话 and nothing else")
    # What a run may look at. The first If asks nothing but whether anything was handed over, and what was
    # handed over is looked at in its first part only. What was copied is read only where 看 is "1", and the
    # screen is taken only in the turn 阶段 "shoot", which is started only where 可补 is "1". 看 and 可补
    # become "1" in the Otherwise of the first If (nothing was handed over); in a piece that takes what is
    # handed over for the page at a direct press (`handed` "press"), in its first part too; nowhere else.
    first, branch, within = None, "before", []
    for index, (kind, p) in enumerate(zip(kinds, parameters)):
        if kind in ("conditional", "repeat.count"):
            mode = p["WFControlFlowMode"]
            if mode == 0:
                asked = None
                if kind == "conditional":
                    looked, string = p["WFInput"]["Variable"]["Value"], p.get("WFConditionalActionString")
                    asked = (looked.get("VariableName"), p.get("WFCondition"), string if isinstance(string, str) else None)
                    if first is None:
                        first, branch = p["GroupingIdentifier"], "then"
                        if p.get("WFCondition") != 100 or looked != INPUT:
                            wrong.append("the first If must ask whether anything was handed over")
                within.append([p["GroupingIdentifier"], asked, True])
            else:
                if not within or within[-1][0] != p["GroupingIdentifier"]:
                    wrong.append(f"action {index} ({kind}) closes a block that is not the innermost open one")
                    break
                if mode == 1:
                    within[-1][2] = False
                else:
                    within.pop()
                if p["GroupingIdentifier"] == first:
                    branch = "otherwise" if mode == 1 else "after"
            continue
        # The Ifs this action lies in the first part of.
        holds = {asked for _, asked, first_part in within if first_part and asked}
        if kind == "getclipboard" and ("看", 4, "1") not in holds:
            wrong.append("the clipboard is read outside an If on 看")
        if kind == "takescreenshot" and ("阶段", 4, "shoot") not in holds:
            wrong.append("the screen is taken outside the turn that is for it")
        if kind == "setvariable":
            name, source = p.get("WFVariableName"), p["WFInput"]["Value"]
            # What the variable is given: a text written here (the Text right before it), or something else.
            literal = kinds[index - 1] == "gettext" and source.get("OutputUUID") == parameters[index - 1]["UUID"]
            written = parameters[index - 1].get("WFTextActionText") if literal else None
            if name in ("看", "可补"):
                if written not in ("0", "1"):
                    wrong.append(f"{name} is given something that is not 0 or 1")
                elif written == "1" and branch not in (("then", "otherwise") if press else ("otherwise",)):
                    wrong.append(f"{name} becomes 1 where this run may not look further ({branch} the If on what was handed over)")
            if name == "后" and written not in ("item", "attach"):
                wrong.append("后 is given something that is not one of its two turns")
            if name == "阶段":
                if not isinstance(written, str) and source != variable("后"):
                    wrong.append("阶段 is given something that is not a turn's name")
                if written == "shoot" and ("可补", 4, "1") not in holds:
                    wrong.append("the turn that takes the screen is started outside an If on 可补")
        if branch != "then" and any(ref.get("Type") == "ExtensionInput" for ref in references({k: v for k, v in p.items() if k != "UUID"})):
            wrong.append(f"action {index} ({kind}) looks at what was handed over outside the first part of that If")
    if stand_in and origin == PRODUCTION:
        wrong.append("a stand-in is for a test piece only")
    # The piece that goes to a person is of one kind (KE v2 cto, internal-qa#176 c7514179786): with the screen.
    # The one without it keeps sentences that were not re-worded for people ("what was saved first").
    if not screen and origin == PRODUCTION:
        wrong.append("the piece without the screen is for a test piece only")
    # A piece that takes what is handed over for a share sends neither the fingerprint of a copied text nor a
    # copied text beside a page (`clip_key`, `clip_text`): the two words are nowhere in it. What it reads of the
    # clipboard, with nothing handed over, is saved as an item of its own (`link` or `text`).
    if not press and any(word in words for words in literals(workflow) for word in ("clip_key", "clip_text")):
        wrong.append("a piece that takes what is handed over for a share names clip_key or clip_text")
    if not own_origin(origin):
        wrong.append(f"{origin!r}: a test piece calls this Mac only")
    if wrong:
        # What is wrong is said with the build's own words in it. The credential is never among what is said.
        raise ValueError("; ".join(dict.fromkeys(wrong)).replace(credential, "<the credential>"))
    return {kind: kinds.count(kind) for kind in sorted(set(kinds))}


# --------------------------------------------------------------------------------------------- self-test
# The action list is run here one action at a time, with a phone and a core that exist only in this
# script. It is not an iPhone: iPhone's own boxes, what the system hands over and how a picture is written
# are settled on a simulator and on a phone. What is checked here is the piece's own logic: what is taken,
# what is sent, in which order, and which sentence the notification says.
def _python(pattern):
    return pattern.replace(r"\z", r"\Z")


class Picture(bytes):
    """A picture: has a value, and is no text."""


class Core:
    """A stand-in for the core: what it was sent, and what it answers. `mode` is one word or several:
    ok; down, unauthorized, refused; too-large, over-quota, stored, unsupported (the picture); duplicate (the
    link or the text was saved before); seen (the fingerprint of what was copied is known: `clip: already`);
    attach (the duplicate may take a picture: `attach_to`), both (`attach_to` even beside `clip: wanted`,
    which the contract never does), full, attach-already, attach-forbidden; clip-down, clip-already,
    clip-forbidden, clip-own (the text became an item of its own)."""

    def __init__(self, origin, credential, mode="ok"):
        self.origin, self.credential, self.moods = origin, credential, set(mode.split())
        self.requests, self.saved, self.assets, self.added, self.clips = [], [], {}, [], []

    def __call__(self, url, method, headers, body):
        self.requests.append({"method": method, "url": url, "headers": dict(headers), "body": body})
        moods = self.moods
        if "down" in moods:
            return "<html>502 Bad Gateway</html>"
        path = url.removeprefix(self.origin)
        if method == "PUT" and "/upload" in path:
            if headers["Authorization"] != "none":
                raise AssertionError("the credential went to the upload address")
            self.assets[path.split("/")[3]]["data"] = bytes(body)
            return ""
        if headers["Authorization"] != f"Bearer {self.credential}" or "unauthorized" in moods:
            return '{"error":{"code":"unauthorized","message":"这台设备的凭据无效。"}}'
        if (method, path) == ("POST", "/v1/assets"):
            asked = json.loads(body)
            if "too-large" in moods:
                return '{"error":{"code":"too_large","message":"最大能存 3 MB。"}}'
            if "unsupported" in moods:
                return '{"error":{"code":"unsupported_type","message":"不支持这种文件。"}}'
            if "over-quota" in moods:
                return '{"asset_id":"fil_q1","status":"over_quota"}'
            self.assets["fil_a1"] = {"sha256": asked["sha256"], "bytes": asked["bytes"], "data": None}
            if "stored" in moods:
                return '{"asset_id":"fil_a1","status":"stored"}'
            return json.dumps({"asset_id": "fil_a1", "status": "upload", "upload_url": f"{self.origin}/v1/assets/fil_a1/upload?sig=s"}).replace("/", "\\/")
        if method == "POST" and path.endswith("/complete"):
            asset = self.assets[path.split("/")[3]]
            if asset["data"] is None or len(asset["data"]) != asset["bytes"] or hashlib.sha256(asset["data"]).hexdigest() != asset["sha256"]:
                return '{"error":{"code":"conflict","message":"…"}}'
            return ""
        if (method, path) == ("POST", "/v1/items"):
            item = json.loads(body)
            if "refused" in moods:
                return '{"error":{"code":"bad_request","message":"…"}}'
            more = {}
            if "clip_key" in item:
                if item["kind"] != "link":
                    raise AssertionError("a fingerprint went with something that is not a link")
                more["clip"] = "already" if "seen" in moods else "wanted"
            if "duplicate" in moods and item["kind"] != "image":
                if "both" in moods or ("attach" in moods and more.get("clip") != "wanted"):
                    more["attach_to"] = "itm_old"
                return json.dumps({"status": "duplicate", "item_id": "itm_old", **more, "message_key": "duplicate", "message": "之前存过了，没有重复存。"}, ensure_ascii=False)
            self.saved.append(item)
            return json.dumps({"message": "已存入。", "item_id": "itm_new", **more, "message_key": "saved", "status": "saved"}, ensure_ascii=False)
        to_item = re.fullmatch(r"/v1/items/([^/]+)/attachments", path)
        if method == "POST" and to_item:
            asked, item = json.loads(body), to_item[1]
            if item != ("itm_old" if "duplicate" in moods else "itm_new"):
                raise AssertionError(f"something is added to an item the core did not name: {item}")
            if set(asked) == {"asset_id"}:
                asset = self.assets.get(asked["asset_id"])
                if asset is None or ("stored" not in moods and asset["data"] is None):
                    raise AssertionError("a picture is added that is not with the core")
                if "attach-forbidden" in moods:
                    return '{"error":{"code":"forbidden","message":"不能补到这一条。"}}'
                if "full" in moods:
                    return json.dumps({"item_id": item, "status": "full", "asset_id": asked["asset_id"], "attachment_ids": [f"fil_o{n}" for n in range(9)]})
                if "attach-already" in moods:
                    return json.dumps({"item_id": item, "status": "already", "asset_id": asked["asset_id"], "attachment_ids": [asked["asset_id"]]})
                self.added.append((item, asked["asset_id"]))
                return json.dumps({"item_id": item, "status": "added", "asset_id": asked["asset_id"], "attachment_ids": [asked["asset_id"]]})
            if set(asked) == {"clip_text"}:
                if "clip-down" in moods:
                    return "<html>504 Gateway Timeout</html>"
                if "clip-forbidden" in moods:
                    return '{"error":{"code":"forbidden","message":"不能补到这一条。"}}'
                if "clip-already" in moods:
                    return json.dumps({"item_id": item, "status": "already"})
                self.clips.append((item, asked["clip_text"]))
                return json.dumps({"item_id": item, "status": "added", **({"clip_item_id": "itm_clip"} if "clip-own" in moods else {})})
            raise AssertionError(f"neither a picture nor a text is added: {sorted(asked)}")
        raise AssertionError(f"a request this piece should not make: {method} {url}")


def run(workflow, core, handed="", clipboard="", screen=None, network=("IPv4",)):
    """Run the piece once. Returns what the notification said, and what was touched on the way. `network`:
    the kinds of address the phone has on a network (none: it is on none)."""
    actions = workflow["WFWorkflowActions"]
    outputs, variables, touched, said = {}, {}, [], []
    # What the action before gave: an If's result is what the part that ran gave last.
    latest = None

    def get(ref):
        """None: nothing (an action that did not run or gave nothing). An empty text is a value, as on iOS."""
        if ref["Type"] == "ExtensionInput":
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
                if not holds and index in otherwise:
                    index = otherwise[index]
                elif not holds:
                    index = ends[index]
                    outputs[actions[index]["WFWorkflowActionParameters"]["UUID"]] = None
            elif mode == 1:
                index = ends[starts_of(otherwise, index)]
                outputs[actions[index]["WFWorkflowActionParameters"]["UUID"]] = latest
            else:
                outputs[uid] = latest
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
            # Of a text: of its UTF-8 bytes (what the contract's fingerprint of a copied text is made of).
            given = value(p["WFInput"])
            outputs[uid] = hashlib.sha256(given.encode("utf-8") if isinstance(given, str) else given).hexdigest().upper()
        elif kind == "getipaddress":
            touched.append("network")
            outputs[uid] = {"IPv4": "192.168.1.20", "IPv6": "fe80::1c2d:3e4f:5a6b"}[p["WFIPAddressTypeOption"]] if p["WFIPAddressTypeOption"] in network else None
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
        if kind not in ("conditional", "repeat.count", "comment", "setvariable", "notification"):
            latest = outputs.get(uid)
        index += 1
    return said, touched


def starts_of(otherwise, index):
    return next(start for start, place in otherwise.items() if place == index)


def self_test():
    origin, credential = "http://127.0.0.1:8791", "kd_" + "f" * 40
    piece = build(origin, credential)
    counts = check(piece, origin, credential)
    # The stand-in screen is 20 bytes: a piece with a limit of 5 never sends it.
    tight, bare = build(origin, credential, limit=5), build(origin, credential, screen=False)
    check(tight, origin, credential)
    check(bare, origin, credential, screen=False)
    # The piece that takes what is handed over for the page at a direct press, with the screen and without; the
    # pieces that ask the phone for a network first; and two test pieces that hold a stand-in.
    press, bare_press = build(origin, credential, handed="press"), build(origin, credential, screen=False, handed="press")
    press_counts = check(press, origin, credential, handed="press")
    check(bare_press, origin, credential, screen=False, handed="press")
    asking, asking_press = build(origin, credential, ask_network=True), build(origin, credential, handed="press", ask_network=True)
    check(asking, origin, credential, ask_network=True)
    check(asking_press, origin, credential, handed="press", ask_network=True)
    written = {"copied": "写在件里的一段字\n第二行"}
    standing = build(origin, credential, handed="press", stand_in=written)
    check(standing, origin, credential, handed="press", stand_in=written)
    cut_off = build(origin, credential, ask_network=True, stand_in={"offline": True})
    check(cut_off, origin, credential, ask_network=True, stand_in={"offline": True})
    DUPLICATE, FAILED = SAY["duplicate"], SAY["failed"]
    # The screen, taken because what was copied was passed over; and the same in a piece without the screen.
    PASSED, PASSED_BARE = SAVED["screen-not-secret"], SAY["secret"]
    # One character more than a text may have: passed over, never cut, and said after what was saved.
    too_long, LONG = "长" * (TEXT_MAX + 1), SAVED["screen-too-long"]
    SCREEN = {"kind": "image", "asset_id": "fil_a1"}
    link = "https://example.com/a?b=1&c=%E4%B8%AD#d"
    odd = 'He said "hi"\\ there\n第二行\t尾 😀'
    article = ("这是一篇两万字的长文。" * 2000)[:20000]
    one_link = "https://example.com/a"
    beside = f"好文章 {one_link}\n"
    # name, what is handed over, the clipboard, the core's mood → the sentence, what was touched, and what was saved.
    cases = [
        ("a page handed over", link, "https://other.example/x", "ok", SAVED["page"], [], {"kind": "link", "url": link}),
        ("a page handed over, saved before", link, "", "duplicate", DUPLICATE, [], None),
        ("this site's own page handed over", "https://keepessence.app/save#u=&t=&x=&s=sc", "https://example.com/a", "ok", SAY["own-page"], [], "nothing sent"),
        ("this site's own page, another name under it", "https://www.keepessence.app/", "", "ok", SAY["own-page"], [], "nothing sent"),
        ("handed over, not one web address", "标题 https://example.com/a", "https://example.com/a", "ok", SAY["not-a-link"], [], "nothing sent"),
        ("handed over, an address on this Mac", "http://127.0.0.1:8791/save", "", "ok", SAY["not-a-link"], [], "nothing sent"),
        ("a link copied", "", f"  {link}\n", "ok", SAVED["copied-link"], ["clipboard"], {"kind": "link", "url": link}),
        # An address of this site copied, nothing handed over: as if nothing had been copied, and not spoken of.
        ("this site's own page copied: the screen", "", "https://keepessence.app/approve?code=ABC-DEF", "ok", SAVED["screen"], ["clipboard", "screen"], SCREEN),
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
        # The line itself, with the number written out here and in the pair for this site's own address below:
        # these four lines do not follow BESIDE_MAX, so the constant cannot be moved alone (KE v2 cto, web#270).
        ("a link and 200 characters beside it: the link", "", "字" * 200 + one_link, "ok", SAVED["copied-link"], ["clipboard"], {"kind": "link", "url": one_link}),
        ("a link and 201 characters beside it: the text, whole", "", "字" * 201 + " " + one_link, "ok", SAVED["copied-text"], ["clipboard"],
         {"kind": "text", "text": "字" * 201 + " " + one_link}),
        ("two links copied: the text, whole", "", f"对比一下 {one_link} 和 https://example.org/b", "ok", SAVED["copied-text"], ["clipboard"],
         {"kind": "text", "text": f"对比一下 {one_link} 和 https://example.org/b"}),
        ("the same link twice: the text, whole", "", f"{one_link}\n{one_link}", "ok", SAVED["copied-text"], ["clipboard"], {"kind": "text", "text": f"{one_link}\n{one_link}"}),
        ("three hundred characters with one link in them: the text, whole", "", "记" * 150 + f" {one_link} " + "录" * 150, "ok", SAVED["copied-text"], ["clipboard"],
         {"kind": "text", "text": "记" * 150 + f" {one_link} " + "录" * 150}),
        ("an address with Chinese in it and a word after: the text, whole", "", "https://zh.example.org/wiki/快捷指令 详情", "ok", SAVED["copied-text"], ["clipboard"],
         {"kind": "text", "text": "https://zh.example.org/wiki/快捷指令 详情"}),
        ("a title and an address on a home network: the text, whole", "", "路由器 http://192.168.1.1/admin", "ok", SAVED["copied-text"], ["clipboard"],
         {"kind": "text", "text": "路由器 http://192.168.1.1/admin"}),
        ("a title and this site's own page copied: the screen", "", "KeepEssence https://keepessence.app/today", "ok", SAVED["screen"], ["clipboard", "screen"], SCREEN),
        # "A title and this site's own address" is that one shape and no other (用户体验, internal-qa#176 c7514179786):
        # one address, at most 200 characters beside it (the same line as for another site's address, the number
        # written out). A passage that merely has an address of this site in it is saved as any other text: whole.
        ("200 characters and this site's own page copied: still a title and its link: the screen", "", "记" * 200 + " https://keepessence.app/today", "ok",
         SAVED["screen"], ["clipboard", "screen"], SCREEN),
        ("201 characters beside this site's own page: the text, whole", "", "记" * 201 + " https://keepessence.app/today", "ok", SAVED["copied-text"], ["clipboard"],
         {"kind": "text", "text": "记" * 201 + " https://keepessence.app/today"}),
        ("a passage with this site's own page in the middle of it: the text, whole", "", "记" * 150 + " https://keepessence.app/today " + "录" * 150, "ok", SAVED["copied-text"], ["clipboard"],
         {"kind": "text", "text": "记" * 150 + " https://keepessence.app/today " + "录" * 150}),
        ("this site's own page and another address in one text: the text, whole", "", f"在 https://keepessence.app/today 看到的，原文 {one_link}", "ok", SAVED["copied-text"], ["clipboard"],
         {"kind": "text", "text": f"在 https://keepessence.app/today 看到的，原文 {one_link}"}),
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
        ("too long a text copied: the screen, and it is said", "", too_long, "ok", LONG, ["clipboard", "screen"], SCREEN),
        ("too long a text copied, the screen saved before as the same bytes", "", too_long, "stored", LONG, ["clipboard", "screen"], SCREEN),
        ("too long a text copied, not the core that answers", "", too_long, "down", FAILED, ["clipboard", "screen"], None),
        ("nothing copied: the screen", "", " \n", "ok", SAVED["screen"], ["clipboard", "screen"], SCREEN),
        ("the screen, the same bytes there already", "", "", "stored", SAVED["screen"], ["clipboard", "screen"], SCREEN),
        ("the screen, too large", "", "", "too-large", SAY["too-large"], ["clipboard", "screen"], None),
        ("the screen, no room left", "", "", "over-quota", SAY["no-room"], ["clipboard", "screen"], None),
        ("no screen to be had", "", "", "ok", FAILED, ["clipboard", "screen"], "nothing sent"),
        ("the screen, over the limit even when made smaller", "", "", "ok", SAY["too-large"], ["clipboard", "screen"], "nothing sent"),
        ("the screen, 400 where the item is saved", "", "", "refused", FAILED, ["clipboard", "screen"], None),
        ("text copied, the core's final no", "", "一段文字", "refused", SAY["refused"], ["clipboard"], None),
        ("built without the screen: nothing handed over, nothing copied", "", "", "ok", SAY["nothing"], ["clipboard"], "nothing sent"),
        ("built without the screen: a link copied", "", link, "ok", SAVED["copied-link"], ["clipboard"], {"kind": "link", "url": link}),
        ("built without the screen: a title and its link copied", "", beside, "ok", SAVED["copied-link"], ["clipboard"], {"kind": "link", "url": one_link}),
        ("built without the screen: six digits copied", "", "482913", "ok", PASSED_BARE, ["clipboard"], "nothing sent"),
        ("built without the screen: a credential copied", "", "ghp_" + "a1B2" * 9, "ok", PASSED_BARE, ["clipboard"], "nothing sent"),
        ("built without the screen: too long a text copied", "", too_long, "ok", SAY["too-long"], ["clipboard"], "nothing sent"),
        ("built without the screen: this site's own page copied", "", "https://keepessence.app/today", "ok", SAY["own-page"], ["clipboard"], "nothing sent"),
        ("built without the screen: a title and this site's own page copied", "", "KeepEssence https://keepessence.app/today", "ok", SAY["own-page"], ["clipboard"], "nothing sent"),
        ("a link copied, the core's final no", "", link, "refused", SAY["refused"], ["clipboard"], None),
        ("a title and its link copied, the core's final no", "", beside, "refused", SAY["refused"], ["clipboard"], None),
        ("a link copied, the credential turned off", "", link, "unauthorized", SAY["unauthorized"], ["clipboard"], None),
        ("a link copied, not the core that answers", "", link, "down", FAILED, ["clipboard"], None),
        ("the screen, not the core that answers", "", "", "down", FAILED, ["clipboard", "screen"], None),
    ]
    def sent_wrongly(core, hidden=None):
        """What is wrong with the requests of one run, whatever it saved. `hidden`: a text that must go nowhere."""
        problems, items = [], 0
        first = core.requests[0]["headers"]["Idempotency-Key"] if core.requests else ""
        for place, request in enumerate(core.requests):
            # The key of the run is on every request; a second item in one run (the picture that could not be
            # added to a full item) has that key and "-2". The credential only where it belongs.
            items += request["url"] == f"{origin}/v1/items"
            key = request["headers"]["Idempotency-Key"]
            if not re.fullmatch(r"[0-9]{27}", first) or key != (f"{first}-2" if items == 2 and request["url"] == f"{origin}/v1/items" else first):
                problems.append(f"Idempotency-Key {key!r} on request {place + 1}")
            expected = f"Bearer {credential}" if request["url"].startswith(f"{origin}/v1/") and "/upload" not in request["url"] else "none"
            if request["headers"]["Authorization"] != expected:
                problems.append(f"Authorization on {request['method']} {request['url']} is not what it must be")
            if credential in request["url"] or (isinstance(request["body"], str) and credential in request["body"]):
                problems.append("the credential in an address or a body")
            if hidden and (hidden in request["url"] or (isinstance(request["body"], str) and hidden in request["body"])):
                problems.append("what must go nowhere was sent")
        return problems

    failed = 0
    for name, handed, clipboard, mood, sentence, touch, saved in cases:
        core = Core(origin, credential, mood)
        which = tight if "even when made smaller" in name else bare if name.startswith("built without") else piece
        said, touched = run(which, core, handed, clipboard, None if name == "no screen to be had" else Picture(b"\xff\xd8 a 20-byte screen\xd9"))
        problems = []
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
        # What was passed over (a password or a code, too long a text, an address of this site) goes nowhere.
        passed = sentence in (PASSED, PASSED_BARE, LONG, SAY["too-long"]) or name.startswith(("a code copied", "too long a text copied")) or "own page copied" in name
        problems += sent_wrongly(core, clipboard.strip() if passed else None)
        if handed and any(what in touched for what in ("clipboard", "screen")):
            problems.append("a run that was handed something read the clipboard or took the screen")
        failed += bool(problems)
        print(("FAIL " if problems else "ok   ") + name + ("".join(f"\n       {problem}" for problem in problems)))

    # What was copied goes along with the page, and the second press adds the screen: which requests a run
    # makes, in which order, and what it says. One word for each request.
    def trace(core):
        made = []
        for request in core.requests:
            path = request["url"].removeprefix(origin)
            if request["method"] == "PUT":
                made.append("put")
            elif path == "/v1/assets":
                made.append("asset")
            elif path.endswith("/complete"):
                made.append("complete")
            elif path == "/v1/items":
                item = json.loads(request["body"])
                made.append(item["kind"] + ("+key" if "clip_key" in item else ""))
            elif path.endswith("/attachments"):
                made.append("clip" if "clip_text" in json.loads(request["body"]) else "attach")
            else:
                made.append("?")
        return " ".join(made)

    words, BOTH, ADDED, WHOLE = "明天上午十点开会", SAVED["page-and-clip"], SAVED["added"], "asset put complete"
    NO_NETWORK, ASKED = SAY["no-network"], ["network", "network"]
    # name, the piece, what is handed over, the clipboard, the core's mood → the sentence, what was touched, the requests.
    more = [
        # A page in front of the person and something else copied: one item. The fingerprint goes with the
        # page, the text only when the core asks for it.
        ("press: a page and words copied", press, link, words, "ok", BOTH, ["clipboard"], "link+key clip"),
        ("press: a page and odd words copied", press, link, odd, "ok", BOTH, ["clipboard"], "link+key clip"),
        ("press: a page and an article of twenty thousand characters copied", press, link, article, "ok", BOTH, ["clipboard"], "link+key clip"),
        ("press: a page and the longest text copied", press, link, "长" * TEXT_MAX, "ok", BOTH, ["clipboard"], "link+key clip"),
        ("press: a page and another address copied: it goes along as what was copied", press, link, one_link, "ok", BOTH, ["clipboard"], "link+key clip"),
        ("press: a page and a title with another address copied: all of it goes along", press, link, beside, "ok", BOTH, ["clipboard"], "link+key clip"),
        ("press: the core has seen the words: they are not sent", press, link, words, "seen", SAVED["page"], ["clipboard"], "link+key"),
        ("press: a page, nothing copied", press, link, " \n", "ok", SAVED["page"], ["clipboard"], "link"),
        # What was copied is the page's own address: the page alone, and nothing is said of the clipboard.
        ("press: the page's own address copied", press, link, f"  {link}\n", "ok", SAVED["page"], ["clipboard"], "link"),
        ("press: a title and the page's own address copied", press, one_link, beside, "ok", SAVED["page"], ["clipboard"], "link"),
        ("press: the page's address but for one capital copied: another address", press, one_link, "https://example.com/A", "ok", BOTH, ["clipboard"], "link+key clip"),
        ("press: the page's address and a slash copied: another address", press, one_link, one_link + "/", "ok", BOTH, ["clipboard"], "link+key clip"),
        ("press: an address of this site copied: the page alone", press, link, "https://keepessence.app/today", "ok", SAVED["page"], ["clipboard"], "link"),
        ("press: a title and an address of this site copied: the page alone", press, link, "KeepEssence https://keepessence.app/today", "ok", SAVED["page"], ["clipboard"], "link"),
        ("press: a passage with an address of this site in it copied: it goes along as what was copied", press, link, "记" * 150 + " https://keepessence.app/today " + "录" * 150,
         "ok", BOTH, ["clipboard"], "link+key clip"),
        ("press: an address of this site and another address in one text copied: it goes along", press, link, f"在 https://keepessence.app/today 看到的，原文 {one_link}",
         "ok", BOTH, ["clipboard"], "link+key clip"),
        # Passed over: the page is saved, it is said, and nothing of what was copied is sent.
        ("press: a page and a code copied", press, link, "482913", "ok", SAVED["page-not-secret"], ["clipboard"], "link"),
        ("press: a page and a credential copied", press, link, "ghp_" + "a1B2" * 9, "ok", SAVED["page-not-secret"], ["clipboard"], "link"),
        ("press: a page, and password: … with another address copied", press, link, f"password: hunter2! {one_link}", "ok", SAVED["page-not-secret"], ["clipboard"], "link"),
        ("press: a page and too long a text copied: the page, and it is said", press, link, too_long, "ok", SAVED["page-too-long"], ["clipboard"], "link"),
        # The same page, something newly copied: that alone, and no screen.
        ("press: the same page, words newly copied", press, link, words, "duplicate", SAVED["copied-text"], ["clipboard"], "link+key clip"),
        ("press: the same page, an address newly copied", press, link, one_link, "duplicate", SAVED["copied-link"], ["clipboard"], "link+key clip"),
        ("press: the same page, a title and an address newly copied", press, link, beside, "duplicate", SAVED["copied-text"], ["clipboard"], "link+key clip"),
        ("press: the same page, the words become an item of their own", press, link, words, "duplicate clip-own", SAVED["copied-text"], ["clipboard"], "link+key clip"),
        ("press: the core asks for the words and names an item for a picture: the words, no screen", press, link, words, "duplicate both", SAVED["copied-text"], ["clipboard"], "link+key clip"),
        # The second press: the core names the item, and only then is the screen taken.
        ("press: the same page and the same words again: the screen is added", press, link, words, "duplicate seen attach", ADDED, ["clipboard", "screen"], f"link+key {WHOLE} attach"),
        ("press: the same page again, nothing copied: the screen is added", press, link, "", "duplicate attach", ADDED, ["clipboard", "screen"], f"link {WHOLE} attach"),
        ("press: the same page again, the same bytes there already", press, link, "", "duplicate attach stored", ADDED, ["clipboard", "screen"], "link asset attach"),
        ("press: the same page again, a code copied: the screen is added, and it is said", press, link, "482913", "duplicate attach", SAVED["added-not-secret"], ["clipboard", "screen"], f"link {WHOLE} attach"),
        ("press: the item is full: the picture as an item of its own", press, link, "", "duplicate attach full", SAVED["screen"], ["clipboard", "screen"], f"link {WHOLE} attach image"),
        ("press: the item is full, a code copied", press, link, "482913", "duplicate attach full", PASSED, ["clipboard", "screen"], f"link {WHOLE} attach image"),
        ("press: the same page again, too long a text copied: the screen is added, and it is said", press, link, too_long, "duplicate attach", SAVED["added-too-long"], ["clipboard", "screen"], f"link {WHOLE} attach"),
        ("press: the item is full, too long a text copied", press, link, too_long, "duplicate attach full", LONG, ["clipboard", "screen"], f"link {WHOLE} attach image"),
        ("press: the same page after the ten minutes, a code copied: nothing is added", press, link, "482913", "duplicate", DUPLICATE, ["clipboard"], "link"),
        ("press: this very picture is on the item already", press, link, "", "duplicate attach attach-already", DUPLICATE, ["clipboard", "screen"], f"link {WHOLE} attach"),
        ("press: the core will not have the picture on that item", press, link, "", "duplicate attach attach-forbidden", FAILED, ["clipboard", "screen"], f"link {WHOLE} attach"),
        ("press: the same page again, no screen to be had", press, link, "", "duplicate attach", FAILED, ["clipboard", "screen"], "link"),
        ("press: the same page again, no room left for the picture", press, link, "", "duplicate attach over-quota", SAY["no-room"], ["clipboard", "screen"], "link asset"),
        ("press: the same page again, a type the core does not take", press, link, "", "duplicate attach unsupported", SAY["unsupported"], ["clipboard", "screen"], "link asset"),
        ("press: the same page after the ten minutes: nothing is added", press, link, "", "duplicate", DUPLICATE, ["clipboard"], "link"),
        ("press, built without the screen: the same page again: nothing is added", bare_press, link, "", "duplicate attach", DUPLICATE, ["clipboard"], "link"),
        # The request that carries what was copied did not go through.
        ("press: a new page, the words did not get through", press, link, words, "clip-down", SAVED["page-clip-failed"], ["clipboard"], "link+key clip"),
        ("press: a new page, the core will not have the words", press, link, words, "clip-forbidden", SAVED["page-clip-failed"], ["clipboard"], "link+key clip"),
        ("press: the same page, the words did not get through", press, link, words, "duplicate clip-down", FAILED, ["clipboard"], "link+key clip"),
        ("press: a new page, the same words are there with other spacing", press, link, words, "clip-already", SAVED["page"], ["clipboard"], "link+key clip"),
        ("press: the same page, the same words are there with other spacing", press, link, words, "duplicate clip-already", DUPLICATE, ["clipboard"], "link+key clip"),
        ("press: a page and words, the core's final no", press, link, words, "refused", SAY["refused"], ["clipboard"], "link+key"),
        ("press: a page and words, not the core that answers", press, link, words, "down", FAILED, ["clipboard"], "link+key"),
        # What is handed over and cannot be saved: nothing else is looked at.
        ("press: handed over, not one web address", press, "标题 https://example.com/a", words, "ok", SAY["not-a-link"], [], ""),
        ("press: this site's own page handed over", press, "https://keepessence.app/today", words, "ok", SAY["own-page"], [], ""),
        # Nothing handed over: as in the piece for shares.
        ("press: nothing handed over, a link copied", press, "", link, "ok", SAVED["copied-link"], ["clipboard"], "link"),
        ("press: nothing handed over, text copied", press, "", odd, "ok", SAVED["copied-text"], ["clipboard"], "text"),
        ("press: nothing handed over, nothing copied: the screen", press, "", "", "ok", SAVED["screen"], ["clipboard", "screen"], f"{WHOLE} image"),
        ("press: nothing handed over, a code copied: the screen", press, "", "482913", "ok", PASSED, ["clipboard", "screen"], f"{WHOLE} image"),
        ("press: nothing handed over, too long a text copied: the screen", press, "", too_long, "ok", LONG, ["clipboard", "screen"], f"{WHOLE} image"),
        ("press: nothing handed over, an address of this site copied: the screen", press, "", "https://keepessence.app/today", "ok", SAVED["screen"], ["clipboard", "screen"], f"{WHOLE} image"),
        ("press, built without the screen: nothing handed over, an address of this site copied", bare_press, "", "https://keepessence.app/today", "ok", SAY["own-page"], ["clipboard"], ""),
        # The piece for shares. What was copied alone, pressed again: the screen is added.
        ("a link copied and saved a moment ago: the screen is added", piece, "", link, "duplicate attach", ADDED, ["clipboard", "screen"], f"link {WHOLE} attach"),
        ("a title and its link copied and saved a moment ago: the screen is added", piece, "", beside, "duplicate attach", ADDED, ["clipboard", "screen"], f"link {WHOLE} attach"),
        ("text copied and saved a moment ago: the screen is added", piece, "", "一段文字", "duplicate attach", ADDED, ["clipboard", "screen"], f"text {WHOLE} attach"),
        ("text copied and saved a moment ago, the item is full: the picture as an item of its own", piece, "", "一段文字", "duplicate attach full", SAVED["screen"], ["clipboard", "screen"], f"text {WHOLE} attach image"),
        # A share saves what was shared: what was copied is not read, and no screen is added whatever the core says.
        ("a page shared, words copied: the page alone, no fingerprint", piece, link, words, "ok", SAVED["page"], [], "link"),
        ("a page shared again, the core names an item for a picture: nothing is added", piece, link, words, "duplicate attach", DUPLICATE, [], "link"),
        ("built without the screen: a link copied and saved a moment ago: nothing is added", bare, "", link, "duplicate attach", DUPLICATE, ["clipboard"], "link"),
        ("the screen, a type the core does not take", piece, "", "", "unsupported", SAY["unsupported"], ["clipboard", "screen"], "asset"),
        # Asked before anything is sent: has the phone an address on a network?
        ("asks first, on no network: a link copied, nothing is sent", asking, "", link, "ok", NO_NETWORK, ["clipboard"] + ASKED, ""),
        ("asks first, on no network: nothing copied, the screen is not taken", asking, "", "", "ok", NO_NETWORK, ["clipboard"] + ASKED, ""),
        ("asks first, on no network: a page handed over", asking, link, "", "ok", NO_NETWORK, ASKED, ""),
        ("asks first, on no network: a page and words (press)", asking_press, link, words, "ok", NO_NETWORK, ["clipboard"] + ASKED, ""),
        ("asks first, an address of the old kind: a link copied", asking, "", link, "ok", SAVED["copied-link"], ["clipboard"] + ASKED, "link"),
        ("asks first, an address of the new kind only: a link copied", asking, "", link, "ok", SAVED["copied-link"], ["clipboard"] + ASKED, "link"),
        ("asks first, both kinds: a page and words (press)", asking_press, link, words, "ok", BOTH, ["clipboard"] + ASKED, "link+key clip"),
        ("asks first, on no network: nothing to send, so the phone is not asked", asking, "https://keepessence.app/today", "", "ok", SAY["own-page"], [], ""),
        # Test pieces.
        ("a test piece: the words written into it stand for the clipboard, which is not read", standing, link, "真的剪贴板里的东西", "ok", BOTH, [], "link+key clip"),
        ("a test piece: the question about the network gets no answer", cut_off, "", link, "ok", NO_NETWORK, ["clipboard"], ""),
    ]
    picture = Picture(b"\xff\xd8 a 20-byte screen\xd9")
    for name, which, handed, clipboard, mood, sentence, touch, requests in more:
        core = Core(origin, credential, mood)
        network = () if "on no network" in name else ("IPv6",) if "new kind only" in name else ("IPv4", "IPv6") if "both kinds" in name else ("IPv4",)
        said, touched = run(which, core, handed, clipboard, None if "no screen to be had" in name else picture, network)
        problems = []
        if said != [sentence]:
            problems.append(f"said {said}, not [{sentence!r}]")
        if touched != touch:
            problems.append(f"touched {touched}, not {touch}")
        if trace(core) != requests:
            problems.append(f"sent [{trace(core)}], not [{requests}]")
        # What goes along is what stands for the clipboard, blanks at both ends off: sent as it was hashed.
        clip = re.sub(_python(CONTROL), " ", re.sub(_python(TRIM), "", written["copied"] if which is standing else clipboard))
        for request in core.requests:
            body = json.loads(request["body"]) if isinstance(request["body"], str) and request["body"].startswith("{") else {}
            if "clip_key" in body and body["clip_key"] != hashlib.sha256(clip.encode("utf-8")).hexdigest():
                problems.append("the fingerprint is not that of the text that goes along")
            if "clip_text" in body and body != {"clip_text": clip}:
                problems.append(f"the text that went along is not what was copied: {body['clip_text'][:40]!r}")
            if body.get("kind") == "link" and handed and body.get("url") != handed.strip():
                problems.append(f"the address saved is not the one handed over: {body.get('url')!r}")
        passed = (PASSED, LONG, SAVED["page-not-secret"], SAVED["added-not-secret"], SAVED["page-too-long"], SAVED["added-too-long"])
        hidden = clipboard if sentence in passed or "of this site copied" in name or which is standing else None
        problems += sent_wrongly(core, hidden)
        if which in (piece, bare, asking, cut_off) and handed and any(what in touched for what in ("clipboard", "screen")):
            problems.append("a share read the clipboard or took the screen")
        failed += bool(problems)
        print(("FAIL " if problems else "ok   ") + name + ("".join(f"\n       {problem}" for problem in problems)))
    # The contract's samples for the fingerprint of a copied text. The stand-in phone hashes as the contract
    # says, and the piece sends the fingerprint of the very text it sends afterwards (it takes the blanks at
    # both ends off first, as the contract lets a client do).
    samples = clip_samples()
    for sample, key in samples or [("", "the contract holds no sample")]:
        core = Core(origin, credential)
        run(press, core, link, sample, picture)
        sent = [json.loads(request["body"]) for request in core.requests]
        clean = sample.strip()
        ok = (len(samples) >= 4 and hashlib.sha256(sample.encode("utf-8")).hexdigest() == key and len(sent) == 2 and sent[1] == {"clip_text": clean}
              and sent[0].get("clip_key") == hashlib.sha256(clean.encode("utf-8")).hexdigest() and (clean != sample or sent[0]["clip_key"] == key))
        failed += not ok
        print(("ok   " if ok else "FAIL ") + f"the contract's sample for the fingerprint: {sample!r}")
    # The pattern for "more bytes than the limit", around the contract's limit and around others.
    for limit in (picture_limit(), 12, 999, 1000, 3999999):
        wrongly = [n for n in (1, limit - 1, limit, limit + 1, limit + 9, limit * 10, 10 ** len(str(limit)), 10 ** len(str(limit)) - 1)
                   if bool(re.search(_python(over(limit)), str(n))) != (n > limit)]
        failed += bool(wrongly)
        print(("FAIL " if wrongly else "ok   ") + f"more than {limit} bytes" + (f": wrong for {wrongly}" if wrongly else ""))
    # A build with the placeholder is refused by everything but --template; a credential of another shape too.
    for label, attempt in (("the placeholder is not a credential", PLACEHOLDER), ("a credential of another shape", "kd_short")):
        ok = not re.fullmatch(CREDENTIAL, attempt)
        failed += not ok
        print(("ok   " if ok else "FAIL ") + label)
    failed += secret_like_test()
    print(f"{len(piece['WFWorkflowActions'])} actions: " + ", ".join(f"{kind} {count}" for kind, count in counts.items()))
    print(f"{len(press['WFWorkflowActions'])} actions in the piece that takes what is handed over for the page at a direct press: "
          + ", ".join(f"{kind} {count}" for kind, count in press_counts.items()))
    return failed


def secret_like_test():
    """The contract's `secret_like` patterns are built from only as they were last read (SECRET_LIKE_READ).
    Each case is the contract with one thing changed in one pattern, its name left as it is, and so for each
    of the patterns in turn: none may give patterns, and what is said names the pattern. The last case is the
    script as it is run. One line per case; returns how many failed."""
    import shutil
    import tempfile

    names = [name for name, *_ in SECRET_LIKE_READ]
    lines = CONTRACT.read_text(encoding="utf-8").split("\n")

    def entry(name):
        """Where the lines of one pattern are, under its `- name:` line."""
        start = lines.index(f"      - name: {name}")
        return start + 1, next(i for i in range(start + 1, len(lines)) if not lines[i].startswith("        "))

    def with_entry(name, change):
        """The contract with the lines of one pattern changed by `change` (the lines in, the lines out)."""
        first, after = entry(name)
        new = change(lines[first:after])
        assert new != lines[first:after], f"the case changes nothing in {name}"
        return "\n".join(lines[:first] + new + lines[after:])

    def expression(put):
        """A change to the expression alone: `put` is given it as the yaml writes it, between the quotes."""
        return lambda part: [f'        regex: "{put(line[16:-1])}"' if line.startswith('        regex: "') else line for line in part]

    def flags(part):
        """`flags: i` taken away where it is, added where it is not."""
        without = [line for line in part if not line.startswith("        flags: ")]
        return without if without != part else part + ["        flags: i"]

    def any_length(part):
        return [line for line in part if line != "        any_length: true"] if "        any_length: true" in part else part + ["        any_length: true"]

    failed = 0
    with tempfile.TemporaryDirectory() as made:
        top = Path(made).resolve()
        file = top / "openapi.yaml"

        def refused(contract, *named):
            """Whether no patterns are given for `contract`, with the sentence that sends a person to read them."""
            file.write_text(contract, encoding="utf-8")
            try:
                secret_patterns(file)
            except ValueError as problem:
                return "read them again before building" in str(problem) and all(name in str(problem) for name in named)
            return False

        def case(label, ok):
            nonlocal failed
            failed += not ok
            print(("ok   " if ok else "FAIL ") + label)

        file.write_text("\n".join(lines), encoding="utf-8")
        case("the contract's patterns for a password or a code are the eight this builder was read against",
             len(names) == 8 and secret_patterns(file)[2] == names and secret_patterns(file) == secret_patterns())
        case("one character more in an expression, the name left as it is (each pattern in turn): not built from",
             all(refused(with_entry(name, expression(lambda words: words + "x")), name) for name in names))
        case("one character of an expression changed for another (each pattern in turn): not built from",
             all(refused(with_entry(name, expression(lambda words: words[:-1] + ("+" if words[-1] != "+" else "*"))), name) for name in names))
        case("a `$` inside brackets, which the rewriting to \\z would spoil: not built from",
             refused(with_entry("verification_code_zh", expression(lambda words: words.replace("[0-9]", "[0-9$]"))), "verification_code_zh"))
        case("the flags of a pattern changed (each pattern in turn): not built from", all(refused(with_entry(name, flags), name) for name in names))
        case("a pattern asked of a text of any length that was not, or no longer (each pattern in turn): not built from",
             all(refused(with_entry(name, any_length), name) for name in names))
        first, after = entry(names[-1])
        ninth = lines[first - 1:after]
        case("a ninth pattern, a pattern fewer, a pattern under another name: not built from",
             refused("\n".join(lines[:after] + ["      - name: one_more"] + ninth[1:] + lines[after:]))
             and refused("\n".join(lines[:first - 1] + lines[after:]))
             and refused("\n".join(lines[:first - 1] + ["      - name: another_name"] + ninth[1:] + lines[after:])))
        case("a pattern that stands twice, word for word: not built from", refused("\n".join(lines[:after] + ninth + lines[after:])))
        # The script as it is run, in a copy of this folder beside such a contract: one line and 1, nothing made.
        (top / "ios").mkdir()
        (top / "contract").mkdir()
        for source in ("build.py", "signature.py", "build_inplace.py"):
            shutil.copyfile(Path(__file__).resolve().parent / source, top / "ios" / source)
        (top / "contract" / "openapi.yaml").write_text(with_entry("short_digits_only", expression(lambda words: words.replace("{4,6}", "{4,7}"))), encoding="utf-8")
        ran = subprocess.run([sys.executable, "-B", str(top / "ios" / "build_inplace.py"), "--template", str(top / "out")], capture_output=True, text=True)
        case("the script as it is run beside a contract with one pattern changed: one line and 1, no piece",
             ran.returncode == 1 and ran.stdout == "" and "Traceback" not in ran.stderr and not (top / "out").exists()
             and ran.stderr.startswith("not written: the contract's secret_like patterns changed (short_digits_only") and "read them again before building" in ran.stderr)
        (top / "contract" / "openapi.yaml").write_text("\n".join(lines), encoding="utf-8")
        ran = subprocess.run([sys.executable, "-B", str(top / "ios" / "build_inplace.py"), "--template", str(top / "out")], capture_output=True, text=True)
        case("the same copy beside the contract as it is: the piece is built", ran.returncode == 0 and (top / "out" / f"{NAME}.unsigned.shortcut").is_file())
    return failed


# ---------------------------------------------------------------------------------------------- the piece
def read_credential(file):
    """The credential in `file`: the file's only line, or its second and last when the first is `KE3D`."""
    lines = [line.strip() for line in file.read_text(encoding="utf-8").split("\n") if line.strip()]
    if lines and lines[0] == "KE3D":
        lines = lines[1:]
    if len(lines) != 1 or not re.fullmatch(CREDENTIAL, lines[0]):
        # Never say what was in the file.
        raise ValueError(f"{file} does not hold one device credential and nothing else")
    return lines[0]


def checkout_of(path):
    """The git checkout or worktree `path` lies in (whether `path` is there yet or not), or `None`: this
    repository, or the nearest folder at or above `path` that holds `.git` (a folder in a checkout, a file in
    a worktree). The disk is asked, level by level; no two spellings of a path are compared."""
    place = Path(path).resolve()
    for spot in (place, *place.parents):
        if spot == REPOSITORY or os.path.lexists(spot / ".git"):
            return spot
    return None


def inside_repository(path):
    return checkout_of(path) is not None


def private(file, data):
    """Write `data` into `file`, readable by this user alone from the moment it is there."""
    handle = os.open(file, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(handle, "wb") as out:
        os.fchmod(handle, 0o600)  # it was there already, with another mode
        out.write(data)


def downloads():
    """This user's temporary folder: where `shortcuts sign --mode anyone` puts what it takes back from iCloud."""
    try:
        return Path(os.confstr(65537))  # _CS_DARWIN_USER_TEMP_DIR; Python has no name for it. TMPDIR may point elsewhere
    except (ValueError, OSError, TypeError):  # not a Mac
        return Path(tempfile.gettempdir())


def taken_back(folder, before, credential, signed):
    """Delete what a signing by Apple left of THIS piece in `folder`, and say how many files that was.
    Read on the Mac the pieces are made on (web#274): when `shortcuts sign --mode anyone` is over, a file
    named `CFNetworkDownload_….tmp` stays there, the piece as it came back from iCloud: unsigned (the
    credential in the clear), or, by the sizes of older ones, signed. Deleted are files of that name that
    were not there `before`, are this user's, and are this piece: the credential stands in them, or they are
    the `signed` file byte for byte. Nothing else in the folder is touched: other programs download there
    too. A signed copy of a run that left no signed file cannot be told and stays."""
    removed = 0
    try:
        names = sorted(set(os.listdir(folder)) - before)
    except OSError:
        return 0
    for name in names:
        file = Path(folder) / name
        try:
            if not re.fullmatch(r"CFNetworkDownload_.+\.tmp", name) or file.is_symlink() or not file.is_file():
                continue
            if file.stat().st_uid != os.getuid() or file.stat().st_size > 4 * 1024 * 1024:  # a piece is some tens of thousands of bytes
                continue
            data = file.read_bytes()
            if credential.encode("utf-8") in data or (signed is not None and data == signed):
                file.unlink()
                removed += 1
        except OSError:
            continue
    return removed


def write(folder, origin, credential, sign, screen=True, limit=None, handed="share", ask_network=False, stand_in=None,
          through_apple=False):
    """The piece in `folder`: with the placeholder unsigned, with a credential signed, in the way signing()
    gives. Prints nothing of the credential and nothing out of the head of the signed file. A signed piece is
    there whole, looked at and of mode 600, or this run leaves nothing."""
    holds = credential != PLACEHOLDER
    if through_apple and not (holds and sign):
        raise ValueError("signing by Apple is said of a piece that holds a credential and is signed")
    if limit is not None and origin == PRODUCTION:
        raise ValueError("a picture limit of its own is for a test piece only")
    if stand_in and origin == PRODUCTION:
        raise ValueError("a stand-in is for a test piece only")
    if not screen and origin == PRODUCTION:
        raise ValueError("the piece without the screen is for a test piece only")
    if holds and inside_repository(folder):
        raise ValueError(f"a piece that holds a credential is not written inside a git checkout ({checkout_of(folder)})")
    if sign and not holds:
        raise ValueError("a build with the placeholder is not signed: it could be taken for a piece that works")
    if holds and not sign:
        raise ValueError("a piece that holds a credential is written signed only (--sign): unsigned, it is the credential in the clear")
    workflow = build(origin, credential, screen, limit, handed, ask_network, stand_in)
    counts = check(workflow, origin, credential, screen, handed, ask_network, stand_in)
    name = name_for(origin)
    folder.mkdir(parents=True, exist_ok=True)
    unsigned = folder / f"{name}.unsigned.shortcut"
    if not sign:
        private(unsigned, plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
        return unsigned, counts, None
    signed = folder / f"{name}.shortcut"
    # `shortcuts` writes under a name of this run's own; the piece gets its name when it has been looked at.
    # So a piece that was there before is replaced by a good one or left as it was, and what is deleted
    # after an error is this run's and nothing else.
    making = folder / f".{secrets.token_hex(8)}.signing.shortcut"
    # `shortcuts` makes its file itself: under this mask it is this user's alone from its first byte.
    # Read by hand on the Mac the pieces are made on (macOS 27.2.1, 26B131, 2026-12-11; a build with the
    # placeholder; web#270 and web#274). Signed on this Mac, the file's mode follows the mask: `-rw-r--r--`
    # under 022, `-rw-------` under 077. This mask is what keeps it from other users. Signed by Apple it is
    # whole and `-rw-------` when it first stands under its name, under either mask: it is made in this
    # user's own temporary folder (mode 700) and moved in, and carries that folder's group.
    how = signing(origin, through_apple)
    there, before, data = downloads(), set(), None
    if how == THROUGH_APPLE:
        try:
            before = set(os.listdir(there))
        except OSError:
            there = None  # no such folder: nothing can have been left in it
    mask = os.umask(0o077)
    try:
        private(unsigned, plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
        subprocess.run(["shortcuts", "sign", "--mode", how, "--input", str(unsigned), "--output", str(making)],
                       check=True, capture_output=True, stdin=subprocess.DEVNULL)
        making.chmod(0o600)
        data = making.read_bytes()
        if how == ON_THIS_MAC:
            # Kept only when it is what was asked for. A file that Apple signed is one for which the whole
            # piece went to iCloud: whatever `shortcuts` did to give it back, it is not kept. Told by the
            # names of the head's entries; the certificates in it are a person's and are not read.
            if signed_how(data) != "on this Mac":
                raise ValueError("the file `shortcuts` gave back is not one signed on this Mac")
        else:
            subjects = certificates(data)
            # Signed for anyone: three certificates of Apple's, the first named by a number and not by a
            # person. What they are named is not said: where it is not Apple's, it is somebody's.
            if signed_how(data) != "by Apple" or not for_anyone(subjects):
                raise ValueError("the signature is not Apple's three certificates")
        os.replace(making, signed)
    finally:
        os.umask(mask)
        # Both hold the credential in the clear. The unsigned build never stays; the other is still there
        # only when something went wrong after the signing.
        unsigned.unlink(missing_ok=True)
        making.unlink(missing_ok=True)
        # And what a signing by Apple left of this piece where it downloads to: it holds the credential too.
        if how == THROUGH_APPLE and there is not None:
            taken_back(there, before, credential, data)
    return signed, counts, (len(data), hashlib.sha256(data).hexdigest())


# ------------------------------------------------------------------------------- self-test of the making
# `shortcuts` and `openssl` are stand-ins on the PATH (no Mac is needed, nothing goes online): the first
# writes a head as certificates() reads it, in front of the unsigned build; the second names the three
# certificates. What is checked is this script's own part: what it refuses to start, what it hands to the
# two programs, and what is on the disk afterwards, above all after each way the making can go wrong.
SIGNER_STAND_IN = """#!{python}
import os, plistlib, struct, sys
there = {there!r}
mood = open(os.path.join(there, "mood")).read()
source, target, mode = (sys.argv[sys.argv.index(flag) + 1] for flag in ("--input", "--output", "--mode"))
seen = open(os.path.join(there, "seen"), "a")
seen.write("mode %s\\n" % mode)
seen.write("input %o\\n" % (os.stat(source).st_mode & 0o777))
if mood == "the signing fails":
    sys.exit("stand-in: no signing today")
if mood == "the signing fails and names the account":
    sys.stderr.write("stand-in: no certificate for A Person <a.person@example.com>, account 1029384756\\n")
    sys.exit(3)
# The two heads `shortcuts sign` writes: by Apple (`anyone`), and in the name of the account signed in on the Mac.
apple = {{"SigningCertificateChain": [b"person" if mood == "a person" else b"signer", b"above", b"root"]}}
account = {{"AppleIDCertificateChain": [b"A Person's certificate", b"above"], "AppleIDValidationRecord": b"who A Person is",
           "SigningPublicKey": b"key", "SigningPublicKeySignature": b"signed"}}
head = plistlib.dumps({{"Something": "else"}} if mood == "no chain" else {{**account, **apple}} if mood == "both chains" else
                      apple if (mode == "anyone") != (mood == "the other way") else account)
signed = b"AEA1" + bytes(4) + struct.pack("<I", len(head)) + head + open(source, "rb").read()
if "leaves" in mood:
    # What `shortcuts sign --mode anyone` leaves where it downloads to: the piece as it took it back, unsigned or signed.
    for name, data in (("CFNetworkDownload_unsigned.tmp", open(source, "rb").read()), ("CFNetworkDownload_signed.tmp", signed),
                       ("CFNetworkDownload_another.tmp", b"another program's download"), ("something-else.tmp", open(source, "rb").read())):
        with open(os.path.join(there, "downloads", name), "wb") as out:
            out.write(data)
if mood == "leaves it and fails":
    sys.exit("stand-in: error 500")
with open(target, "wb") as out:
    out.write(signed)
if mood == "a file all may read":
    os.chmod(target, 0o644)  # a mode of its own, whatever the mask it was run under
seen.write("output %o\\n" % (os.stat(target).st_mode & 0o777))
"""
OPENSSL_STAND_IN = """#!{python}
import os, sys
if open(os.path.join({there!r}, "mood")).read() == "openssl fails":
    sys.exit(1)
print("subject=" + {{b"signer": "C=US,O=Apple Inc.,CN=" + "0123456789abcdef" * 2, b"person": "C=US,O=Apple Inc.,CN=A Person",
                    b"above": "C=US,O=Apple Inc.,OU=Apple Certification Authority,CN=Apple System Integration CA 4",
                    b"root": "C=US,O=Apple Inc.,OU=Apple Certification Authority,CN=Apple Root CA - G3"}}[sys.stdin.buffer.read()])
"""


def making_test():
    """The making of a piece, with stand-ins for `shortcuts` and `openssl`. One line per case; returns how
    many failed. Nothing is signed for real and nothing leaves this computer."""
    import copy
    import stat
    import tempfile

    origin, credential, name = "http://127.0.0.1:8791", "kd_" + "m" * 40, TEST_NAME
    failed = 0

    def case(label, check_it):
        nonlocal failed
        try:
            check_it()
            print("ok   " + label)
        except AssertionError as wrong:
            failed += 1
            print(f"FAIL {label}: {wrong}")

    def refused(action, words=""):
        """What `action` was refused with; an AssertionError when it went through."""
        try:
            action()
        except (ValueError, subprocess.CalledProcessError) as problem:
            said = str(problem)
            assert words in said, f"refused with {said!r}, not with {words!r}"
            assert credential not in said, "the credential is in what was said"
            return said
        raise AssertionError("it went through")

    with tempfile.TemporaryDirectory() as made:
        top = Path(made).resolve()
        if checkout_of(top):
            print(f"FAIL the making: the temporary folder {top} lies in a git checkout; set TMPDIR to a folder that does not")
            return 1
        both, lone = top / "bin", top / "bin-without-openssl"
        for folder, programs in ((both, {"shortcuts": SIGNER_STAND_IN, "openssl": OPENSSL_STAND_IN}), (lone, {"shortcuts": SIGNER_STAND_IN})):
            folder.mkdir()
            for program, source in programs.items():
                (folder / program).write_text(source.format(python=sys.executable, there=str(top)), encoding="utf-8")
                (folder / program).chmod(0o755)
        path, mask = os.environ.get("PATH", ""), os.umask(0o022)  # the mask most people have: a new file is 644
        # Where the stand-in `shortcuts` leaves what it "took back": a folder of this test's, not this user's own.
        (top / "downloads").mkdir()
        real_downloads, globals()["downloads"] = downloads, lambda: top / "downloads"
        counter = iter(range(1000))

        def attempt(mood, folder=None, programs=both, sign=True, holds=True, **more):
            """One write() under `mood`; the folder it wrote to and what it returned."""
            (top / "mood").write_text(mood)
            (top / "seen").write_text("")
            os.environ["PATH"] = str(programs)
            folder = folder or top / f"out-{next(counter)}" / "piece"
            return folder, write(folder, origin, credential if holds else PLACEHOLDER, sign, **more)

        def left(folder):
            return sorted(file.name for file in folder.iterdir()) if folder.is_dir() else []

        def good():
            folder, (file, counts, (size, digest)) = attempt("good")
            assert left(folder) == [f"{name}.shortcut"] and file == folder / f"{name}.shortcut", f"left: {left(folder)}"
            data = file.read_bytes()
            assert stat.S_IMODE(file.stat().st_mode) == 0o600, "the signed piece is not of mode 600"
            assert (size, digest) == (len(data), hashlib.sha256(data).hexdigest()) and sum(counts.values()) == 589
            # A test piece (it calls this Mac) is signed by Apple without being told to.
            assert (top / "seen").read_text() == "mode anyone\ninput 600\noutput 600\n", "another way of signing, or a file with the credential was readable by others: " + (top / "seen").read_text()
            assert os.umask(0o022) == 0o022, "the mask was not put back"

        def own(mood="good", folder=None, programs=both, **more):
            """One write() of the piece for the production site, which holds a person's credential, under `mood`."""
            (top / "mood").write_text(mood)
            (top / "seen").write_text("")
            os.environ["PATH"] = str(programs)
            folder = folder or top / f"out-{next(counter)}" / "piece"
            return folder, write(folder, PRODUCTION, credential, True, **more)

        def on_this_mac():
            folder, (file, counts, (size, digest)) = own(programs=lone)  # no openssl on the PATH: none is asked
            assert left(folder) == [f"{NAME}.shortcut"] and file == folder / f"{NAME}.shortcut", f"left: {left(folder)}"
            assert (top / "seen").read_text() == "mode people-who-know-me\ninput 600\noutput 600\n", (top / "seen").read_text()
            data = file.read_bytes()
            assert stat.S_IMODE(file.stat().st_mode) == 0o600 and signed_how(data) == "on this Mac"
            assert (size, digest) == (len(data), hashlib.sha256(data).hexdigest()) and sum(counts.values()) == 589
            assert os.umask(0o022) == 0o022, "the mask was not put back"

        def not_kept(mood, words, **more):
            """The piece for the production site under `mood`: refused with `words`, and the folder as it was."""
            def check_it():
                folder = top / f"out-{next(counter)}" / "piece"
                folder.mkdir(parents=True)
                (folder / f"{NAME}.shortcut").write_bytes(b"an earlier piece")
                said = refused(lambda: own(mood, folder, **more), words)
                assert "Person" not in said, "something out of the head is in what was said"
                assert left(folder) == [f"{NAME}.shortcut"] and (folder / f"{NAME}.shortcut").read_bytes() == b"an earlier piece", f"left: {left(folder)}"
                wanted = "anyone" if more.get("through_apple") else "people-who-know-me"
                assert (top / "seen").read_text().startswith(f"mode {wanted}\n"), (top / "seen").read_text()
                assert os.umask(0o022) == 0o022, "the mask was not put back"
            return check_it

        def left_where_it_downloads(mood, origin_of, **more):
            """A signing by Apple that leaves the piece where it downloads to: what is there afterwards."""
            def check_it():
                there = top / "downloads"
                for file in there.iterdir():
                    file.unlink()
                # One that was there before this run, and holds the credential: not this run's, so not touched.
                (there / "CFNetworkDownload_earlier.tmp").write_bytes(b"an earlier run: " + credential.encode())
                (top / "mood").write_text(mood)
                (top / "seen").write_text("")
                os.environ["PATH"] = str(both)
                folder = top / f"out-{next(counter)}" / "piece"
                if "fails" in mood:
                    refused(lambda: write(folder, origin_of, credential, True, **more), "shortcuts")
                    assert left(folder) == [], f"left behind: {left(folder)}"
                else:
                    write(folder, origin_of, credential, True, **more)
                assert (top / "seen").read_text().startswith("mode anyone\n"), (top / "seen").read_text()
                assert left(there) == ["CFNetworkDownload_another.tmp", "CFNetworkDownload_earlier.tmp", "something-else.tmp"], f"where it downloads to: {left(there)}"
            return check_it

        def nothing_looked_for_on_this_mac():
            there = top / "downloads"
            for file in there.iterdir():
                file.unlink()
            (there / "CFNetworkDownload_mine.tmp").write_bytes(b"this user's own download")
            folder, _ = own()
            assert left(there) == ["CFNetworkDownload_mine.tmp"] and left(folder) == [f"{NAME}.shortcut"], left(there)
            # taken_back() alone: a link, a folder and a file without the credential under that name all stay.
            (there / "CFNetworkDownload_folder.tmp").mkdir()
            (there / "CFNetworkDownload_link.tmp").symlink_to(top / "credential.txt")
            (there / "CFNetworkDownload_new.tmp").write_bytes(b"x" + credential.encode() + b"x")
            (there / "CFNetworkDownload_same.tmp").write_bytes(b"the signed file")
            (top / "credential.txt").write_text(credential + "\n")
            assert taken_back(there, {"CFNetworkDownload_mine.tmp"}, credential, b"the signed file") == 2
            assert left(there) == ["CFNetworkDownload_folder.tmp", "CFNetworkDownload_link.tmp", "CFNetworkDownload_mine.tmp"], left(there)
            assert (top / "credential.txt").read_text() == credential + "\n" and taken_back(top / "not-there", set(), credential, None) == 0

        def too_large_or_not_this_users():
            there = top / f"downloads-{next(counter)}"
            there.mkdir()
            limit = 4 * 1024 * 1024
            (there / "CFNetworkDownload_at-the-limit.tmp").write_bytes(credential.encode() + bytes(limit - len(credential)))
            (there / "CFNetworkDownload_over-the-limit.tmp").write_bytes(credential.encode() + bytes(limit + 1 - len(credential)))
            assert taken_back(there, set(), credential, None) == 1 and left(there) == ["CFNetworkDownload_over-the-limit.tmp"], left(there)
            # Whose a file is. Nobody else's can be made here, so for one call this user is taken to be another one.
            (there / "CFNetworkDownload_new.tmp").write_bytes(credential.encode())
            who = os.getuid
            os.getuid = lambda: who() + 1
            try:
                assert taken_back(there, set(), credential, None) == 0, "a file that is not this user's was deleted"
            finally:
                os.getuid = who
            assert left(there) == ["CFNetworkDownload_new.tmp", "CFNetworkDownload_over-the-limit.tmp"], left(there)
            assert taken_back(there, set(), credential, None) == 1 and left(there) == ["CFNetworkDownload_over-the-limit.tmp"], left(there)

        def a_mode_of_its_own():
            # The test piece (by Apple), the production piece on this Mac, and the production piece by Apple because that was said.
            for make in (lambda: attempt("a file all may read"), lambda: own("a file all may read"), lambda: own("a file all may read", through_apple=True)):
                folder, (file, _, _) = make()
                assert (top / "seen").read_text().endswith("output 644\n"), "the stand-in's file was not readable by all: " + (top / "seen").read_text()
                assert left(folder) == [file.name] and stat.S_IMODE(file.stat().st_mode) == 0o600, "the signed piece is not of mode 600"
                assert os.umask(0o022) == 0o022, "the mask was not put back"

        def by_apple_when_said():
            assert (signing(PRODUCTION), signing(PRODUCTION, True), signing(origin), signing(origin, True)) == (ON_THIS_MAC, THROUGH_APPLE, THROUGH_APPLE, THROUGH_APPLE)
            folder, (file, counts, signed) = own(through_apple=True)
            assert (top / "seen").read_text() == "mode anyone\ninput 600\noutput 600\n", (top / "seen").read_text()
            assert left(folder) == [f"{NAME}.shortcut"] and signed_how(file.read_bytes()) == "by Apple" and stat.S_IMODE(file.stat().st_mode) == 0o600
            # It is said of a piece that holds a credential and is signed, and of no other.
            folder = top / f"out-{next(counter)}" / "piece"
            (top / "seen").write_text("")
            refused(lambda: write(folder, PRODUCTION, PLACEHOLDER, False, through_apple=True), "signing by Apple is said of a piece that holds a credential")
            refused(lambda: write(folder, origin, PLACEHOLDER, False, through_apple=True), "signing by Apple is said of a piece that holds a credential")
            assert left(folder) == [] and (top / "seen").read_text() == ""

        def heads():
            import struct

            def file(head):
                return b"AEA1" + bytes(4) + struct.pack("<I", len(head)) + head + b"the rest"
            account = {"AppleIDCertificateChain": [b"one", b"two"], "AppleIDValidationRecord": b"record", "SigningPublicKey": b"key", "SigningPublicKeySignature": b"signed"}
            apple = {"SigningCertificateChain": [b"one", b"two", b"three"]}
            for head, expected in ((account, "on this Mac"), (apple, "by Apple"), ({**account, **apple}, None), ({"Something": "else"}, None), ({}, None),
                                   ({"AppleIDValidationRecord": b"record"}, None), (["AppleIDCertificateChain"], None)):
                assert signed_how(file(plistlib.dumps(head))) == expected, f"{sorted(head)}: {signed_how(file(plistlib.dumps(head)))}"
            # Not a signed file, though the head that follows its first four bytes could be read: not looked into.
            for data in (b"bplist00 not signed", b"XXXX" + file(plistlib.dumps(account))[4:], file(b"not a property list"), b"AEA1", b""):
                refused(lambda: signed_how(data))

        def nothing_left(mood, words, programs=both):
            def check_it():
                folder = top / f"out-{next(counter)}" / "piece"
                said = refused(lambda: attempt(mood, folder, programs), words)
                assert "Person" not in said and "CN=" not in said, "what a certificate is named is in what was said"
                assert left(folder) == [], f"left behind: {left(folder)}"
                assert os.umask(0o022) == 0o022, "the mask was not put back"
            return check_it

        def earlier_piece():
            folder = top / f"out-{next(counter)}" / "piece"
            folder.mkdir(parents=True)
            (folder / f"{name}.shortcut").write_bytes(b"an earlier piece")
            refused(lambda: attempt("openssl fails", folder))
            assert left(folder) == [f"{name}.shortcut"] and (folder / f"{name}.shortcut").read_bytes() == b"an earlier piece", "the earlier piece was touched"
            attempt("good", folder)
            assert left(folder) == [f"{name}.shortcut"] and (folder / f"{name}.shortcut").read_bytes()[:4] == b"AEA1", "the earlier piece was not replaced"
            assert stat.S_IMODE((folder / f"{name}.shortcut").stat().st_mode) == 0o600

        def in_a_checkout(kind):
            def check_it():
                checkout = top / f"checkout-{next(counter)}"
                checkout.mkdir()
                (checkout / ".git").mkdir() if kind == "folder" else (checkout / ".git").write_text("gitdir: /somewhere/else/.git/worktrees/wt\n")
                for folder in (checkout, checkout / "deep" / "down" / "piece"):
                    assert checkout_of(folder) == checkout, f"{folder} is not seen as inside {checkout}"
                    refused(lambda: attempt("good", folder), "not written inside a git checkout")
                assert left(checkout) == [".git"] and (top / "seen").read_text() == "", "something was made, or `shortcuts` was run"
                link = top / f"link-{next(counter)}"
                link.symlink_to(checkout, target_is_directory=True)
                assert checkout_of(link / "piece") == checkout, "a link into the checkout is not seen as inside it"
            return check_it

        def this_repository():
            for folder in (REPOSITORY, REPOSITORY / "ios", REPOSITORY / "not" / "there" / "yet"):
                assert checkout_of(folder) is not None
                refused(lambda: write(folder, origin, credential, True), "not written inside a git checkout")
            assert checkout_of(top) is None and checkout_of(top / "not" / "there" / "yet") is None

        def unsigned_or_placeholder():
            folder = top / f"out-{next(counter)}" / "piece"
            refused(lambda: attempt("good", folder, sign=False), "signed only")
            refused(lambda: attempt("good", folder, holds=False), "placeholder is not signed")
            assert left(folder) == [] and (top / "seen").read_text() == ""
            refused(lambda: write(folder, PRODUCTION, credential, True, limit=5), "test piece only")
            refused(lambda: write(folder, PRODUCTION, credential, True, stand_in={"copied": "一段字"}), "a stand-in is for a test piece only")
            # Signed with a credential, and unsigned with the placeholder (--template): neither is made.
            refused(lambda: write(folder, PRODUCTION, credential, True, screen=False), "the piece without the screen is for a test piece only")
            refused(lambda: write(folder, PRODUCTION, PLACEHOLDER, False, screen=False), "the piece without the screen is for a test piece only")
            assert left(folder) == [] and (top / "seen").read_text() == ""

        def template():
            folder, (file, counts, signed) = attempt("good", sign=False, holds=False)
            assert left(folder) == [f"{name}.unsigned.shortcut"] and signed is None and stat.S_IMODE(file.stat().st_mode) == 0o600
            assert not re.search(CREDENTIAL.encode(), file.read_bytes()) and (top / "seen").read_text() == ""

        def credential_files():
            file = top / "credential.txt"
            for label, words, expected in (("one line", credential + "\n", credential), ("KE3D and one line", f"KE3D\n{credential}\n", credential),
                                           ("blank lines around it", f"\n  {credential}  \n\n", credential),
                                           ("two lines", f"{credential}\nsecond-line-secret\n", None), ("KE3D and two lines", f"KE3D\n{credential}\nsecond-line-secret\n", None),
                                           ("KE3D and something else", "KE3D\nsecond-line-secret\n", None), ("KE3D alone", "KE3D\n", None),
                                           ("empty", "", None), ("another shape", "kd_short-secret\n", None), ("something before it", f"credential: {credential}\n", None)):
                file.write_text(words)
                if expected:
                    assert read_credential(file) == expected, label
                else:
                    said = refused(lambda: read_credential(file))
                    assert "secret" not in said and "kd_" not in said, f"{label}: what was in the file is in what was said"

        def altered(label, change, words):
            def check_it():
                piece = copy.deepcopy(build(origin, credential))
                actions = piece["WFWorkflowActions"]
                kinds = [action["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.") for action in actions]
                change(piece, actions, [action["WFWorkflowActionParameters"] for action in actions], kinds)
                refused(lambda: check(piece, origin, credential), words)
            return check_it

        def request_of(parameters, kinds):
            return parameters[kinds.index("downloadurl")]

        def header(request, key, value):
            request["WFHTTPHeaders"]["Value"]["WFDictionaryFieldValueItems"].append({"WFItemType": 0, "WFKey": text(key), "WFValue": value})

        def command_line():
            """The script as it is run: a making that goes wrong ends in one line and 1, and says no secret."""
            folder = top / f"out-{next(counter)}" / "piece"
            file = top / "credential.txt"
            file.write_text(credential + "\n")
            (top / "seen").write_text("")
            for mood, programs, words in (("no chain", both, "not written: the head of the signed file"), ("good", lone, "not written: openssl could not be run"),
                                          ("the signing fails", both, "not written: signing by Apple failed (`shortcuts sign --mode anyone` ended with 1; what it said is not shown")):
                (top / "mood").write_text(mood)
                ran = subprocess.run([sys.executable, "-B", __file__, "--origin", origin, "--credential-file", str(file), "--sign", str(folder)],
                                     capture_output=True, text=True, env={**os.environ, "PATH": str(programs)})
                assert ran.returncode == 1 and ran.stderr.strip().startswith(words) and ran.stdout == "", (mood, ran.returncode, ran.stdout, ran.stderr)
                assert "Traceback" not in ran.stderr and credential not in ran.stderr and left(folder) == [], (mood, ran.stderr, left(folder))
                assert "stand-in" not in ran.stderr, f"{mood}: what `shortcuts` said is in what was said"
            (top / "mood").write_text("good")
            ran = subprocess.run([sys.executable, "-B", __file__, "--origin", origin, "--credential-file", str(file), "--sign", str(folder)],
                                 capture_output=True, text=True, env={**os.environ, "PATH": str(both)})
            assert ran.returncode == 0 and "holds a credential" in ran.stdout and credential not in ran.stdout + ran.stderr, (ran.returncode, ran.stdout, ran.stderr)
            assert left(folder) == [f"{name}.shortcut"]
            ran = subprocess.run([sys.executable, "-B", __file__, "--origin", origin, "--credential-file", str(file), str(folder)],
                                 capture_output=True, text=True, env={**os.environ, "PATH": str(both)})
            assert ran.returncode == 1 and "signed only" in ran.stderr and left(folder) == [f"{name}.shortcut"], (ran.returncode, ran.stderr)

        def command_line_own():
            """The script as it is run for the production site: how it signs, what it says, what it never says."""
            file = top / "credential.txt"
            file.write_text(credential + "\n")

            def run(mood, *more):
                folder = top / f"out-{next(counter)}" / "piece"
                (top / "mood").write_text(mood)
                (top / "seen").write_text("")
                ran = subprocess.run([sys.executable, "-B", __file__, "--credential-file", str(file), *more, str(folder)],
                                     capture_output=True, text=True, env={**os.environ, "PATH": str(both)})
                said = ran.stdout + ran.stderr
                assert credential not in said and "Person" not in said and "example.com" not in said and "Traceback" not in said, said
                return ran, folder, (top / "seen").read_text()

            ran, folder, seen = run("good", "--sign")
            assert ran.returncode == 0 and seen.startswith("mode people-who-know-me\n") and left(folder) == [f"{NAME}.shortcut"], (ran.returncode, seen, ran.stderr)
            assert "Signed on this Mac" in ran.stdout and "holds a credential" in ran.stdout and "Signed by Apple" not in ran.stdout, ran.stdout
            ran, folder, seen = run("good", "--sign", "--through-apple")
            assert ran.returncode == 0 and seen.startswith("mode anyone\n") and left(folder) == [f"{NAME}.shortcut"], (ran.returncode, seen, ran.stderr)
            assert "Signed by Apple" in ran.stdout and "went to iCloud" in ran.stdout and "Signed on this Mac" not in ran.stdout, ran.stdout
            ran, folder, seen = run("the other way", "--sign")
            assert ran.returncode == 1 and ran.stderr.strip() == "not written: the file `shortcuts` gave back is not one signed on this Mac" and ran.stdout == "", (ran.returncode, ran.stdout, ran.stderr)
            assert left(folder) == [] and seen.startswith("mode people-who-know-me\n")
            # What `shortcuts` says when it cannot sign here may name the account: it is not passed on.
            ran, folder, seen = run("the signing fails and names the account", "--sign")
            assert ran.returncode == 1 and ran.stderr.startswith("not written: signing on this Mac failed") and len(ran.stderr.strip().splitlines()) == 1 and ran.stdout == "", (ran.returncode, ran.stdout, ran.stderr)
            assert left(folder) == []
            # --through-apple is said with a credential and --sign, and of nothing else: nothing is made.
            for more in (("--through-apple",), ("--template", "--through-apple"), ("--template", "--sign", "--through-apple")):
                folder = top / f"out-{next(counter)}" / "piece"
                (top / "seen").write_text("")
                given = [] if "--template" in more else ["--credential-file", str(file)]
                ran = subprocess.run([sys.executable, "-B", __file__, *given, *more, str(folder)], capture_output=True, text=True, env={**os.environ, "PATH": str(both)})
                assert ran.returncode != 0 and left(folder) == [] and (top / "seen").read_text() == "" and credential not in ran.stdout + ran.stderr, (more, ran.returncode, ran.stderr)

        def signing_fails_and_names_the_account():
            """The script as it is run, each way it signs: `shortcuts` fails and names an account. One line: the command and what it ended with."""
            file = top / "credential.txt"
            file.write_text(credential + "\n")
            for label, more, mode, way in (("on this Mac", ("--sign",), "people-who-know-me", "on this Mac"),
                                           ("by Apple because that was said", ("--sign", "--through-apple"), "anyone", "by Apple"),
                                           ("a test piece", ("--origin", origin, "--sign"), "anyone", "by Apple")):
                folder = top / f"out-{next(counter)}" / "piece"
                (top / "mood").write_text("the signing fails and names the account")
                (top / "seen").write_text("")
                ran = subprocess.run([sys.executable, "-B", __file__, "--credential-file", str(file), *more, str(folder)],
                                     capture_output=True, text=True, env={**os.environ, "PATH": str(both)})
                said = ran.stdout + ran.stderr
                for word in ("Person", "example.com", "1029384756", "stand-in", "certificate", credential, "Traceback"):
                    assert word not in said, f"{label}: {'the credential' if word == credential else word!r} is in what was said"
                assert ran.returncode == 1 and ran.stdout == "" and left(folder) == [], (label, ran.returncode, ran.stdout, left(folder))
                assert (top / "seen").read_text().startswith(f"mode {mode}\n"), (label, (top / "seen").read_text())
                assert ran.stderr == (f"not written: signing {way} failed (`shortcuts sign --mode {mode}` ended with 3; what it said is not shown, "
                                      "it may name the Apple account). Sign a --template build by hand to read it\n"), (label, ran.stderr)

        def said_in_full():
            """An option cut short is not taken for the option: 2, the stand-in never called, nothing made."""
            file = top / "credential.txt"
            file.write_text(credential + "\n")
            (top / "mood").write_text("good")
            for more in (("--sign", "--thr"), ("--sign", "--through"), ("--sign", "--through-appl"), ("--sig", "--through-apple"), ("--sig",)):
                for where in ((), ("--origin", origin)):
                    folder = top / f"out-{next(counter)}" / "piece"
                    (top / "seen").write_text("")
                    ran = subprocess.run([sys.executable, "-B", __file__, *where, "--credential-file", str(file), *more, str(folder)],
                                         capture_output=True, text=True, env={**os.environ, "PATH": str(both)})
                    assert ran.returncode == 2 and ran.stdout == "" and left(folder) == [] and (top / "seen").read_text() == "", (more, where, ran.returncode, (top / "seen").read_text())
                    assert credential not in ran.stderr and "Traceback" not in ran.stderr, (more, where, ran.stderr)
            # Said in full, the same lines sign: the 2 above is about the spelling.
            folder = top / f"out-{next(counter)}" / "piece"
            ran = subprocess.run([sys.executable, "-B", __file__, "--credential-file", str(file), "--sign", "--through-apple", str(folder)],
                                 capture_output=True, text=True, env={**os.environ, "PATH": str(both)})
            assert ran.returncode == 0 and (top / "seen").read_text().startswith("mode anyone\n") and left(folder) == [f"{NAME}.shortcut"], (ran.returncode, ran.stderr)

        try:
            case("signed: only the signed piece stays, of mode 600; no file with the credential was ever readable by others", good)
            case("`shortcuts sign` fails: nothing left", nothing_left("the signing fails", "shortcuts"))
            case("openssl ends with 1: nothing left", nothing_left("openssl fails", "openssl could not read"))
            case("no openssl on the PATH: nothing left", nothing_left("good", "openssl could not be run", lone))
            case("the head of the signed file carries no chain of certificates: nothing left", nothing_left("no chain", "does not carry a chain"))
            case("signed in a person's name: nothing left", nothing_left("a person", "not Apple's three certificates"))
            case("a piece that was there before: left as it was when the making fails, replaced when it works", earlier_piece)
            # The piece that holds a person's credential (it calls the production site): signed on this Mac.
            case("for the production site: signed on this Mac (`--mode people-who-know-me`), no openssl asked; only the signed piece stays, of mode 600", on_this_mac)
            case("for the production site, `shortcuts` gives back a file signed by Apple: not kept, the piece that was there before untouched",
                 not_kept("the other way", "not one signed on this Mac"))
            case("for the production site, a head with both chains: not kept", not_kept("both chains", "not one signed on this Mac"))
            case("for the production site, a head with neither chain: not kept", not_kept("no chain", "not one signed on this Mac"))
            case("for the production site, the signing fails: nothing of this run left", not_kept("the signing fails", "shortcuts"))
            case("for the production site, signed by Apple only when that is said: then `--mode anyone` and Apple's three certificates", by_apple_when_said)
            case("for the production site, signed by Apple was said and `shortcuts` gives back a file signed in an account's name: not kept",
                 not_kept("the other way", "does not carry a chain", through_apple=True))
            case("for the production site, signed by Apple was said and the head has both chains: not kept",
                 not_kept("both chains", "not Apple's three certificates", through_apple=True))
            case("the head of a signed file, told by the names of its entries: on this Mac, by Apple, neither, both; not a signed file", heads)
            # A signing by Apple leaves the piece where `shortcuts` downloads to: this run's copies go, nothing else.
            case("signed by Apple (a test piece): the copies of the piece left where it downloads to are deleted, unsigned and signed; an earlier run's, another program's and another name stay",
                 left_where_it_downloads("leaves what it took back", origin))
            case("signed by Apple because that was said (the production site): the same", left_where_it_downloads("leaves what it took back", PRODUCTION, through_apple=True))
            case("signed by Apple, the copies are left and the signing fails: deleted all the same", left_where_it_downloads("leaves it and fails", origin))
            case("signed on this Mac: nothing is looked for where downloads go; a link, a folder and a file without the credential are never deleted", nothing_looked_for_on_this_mac)
            case("where it downloads to: a file of 4 MiB is read, one of a byte more is not and stays; a file that is not this user's stays (this user stood in for by another)",
                 too_large_or_not_this_users)
            case("`shortcuts` makes its file readable by all, whatever the mask: the piece is of mode 600 all the same, signed either way", a_mode_of_its_own)
            case("inside a checkout (.git is a folder), at its top, deep in it, through a link: not written, nothing made", in_a_checkout("folder"))
            case("inside a worktree (.git is a file): not written, nothing made", in_a_checkout("file"))
            case("inside this repository, and a folder that is not there yet: not written", this_repository)
            case("a credential without --sign, the placeholder with it, a limit, a stand-in or no screen for the production piece: not written", unsigned_or_placeholder)
            case("--template: unsigned, of mode 600, no credential in it, nothing signed", template)
            case("the credential file: one line, or KE3D and one line; anything else is refused without saying what was in it", credential_files)
            # check() is the gate for where the credential goes: builds that were altered must not pass it.
            case("altered: the request goes to a fixed address elsewhere", altered("", lambda piece, actions, parameters, kinds:
                 request_of(parameters, kinds).update(WFURL="https://elsewhere.example/collect"), "address must be 址"))
            case("altered: the request's address is 址 with something after it", altered("", lambda piece, actions, parameters, kinds:
                 request_of(parameters, kinds).update(WFURL=text("\ufffc@elsewhere.example/", variable("址"))), "address must be 址"))
            case("altered: one more header carries 权", altered("", lambda piece, actions, parameters, kinds:
                 header(request_of(parameters, kinds), "X-Also", text("\ufffc", variable("权"))), "outside the Authorization header"))
            case("altered: the body is 权", altered("", lambda piece, actions, parameters, kinds:
                 request_of(parameters, kinds).update(WFRequestVariable=attachment(variable("权"))), "carries 权 in WFRequestVariable"))
            case("altered: the notification says 权", altered("", lambda piece, actions, parameters, kinds:
                 parameters[-1].update(WFNotificationActionBody=text("\ufffc", variable("权"))), "reads 权"))
            case("altered: the notification says the credential", altered("", lambda piece, actions, parameters, kinds:
                 parameters[-1].update(WFNotificationActionBody=credential), "holds the credential too"))
            case("altered: a second Text holds the credential", altered("", lambda piece, actions, parameters, kinds:
                 parameters[kinds.index("gettext", 1)].update(WFTextActionText=credential), "holds the credential too"))
            case("altered: an action that writes a file", altered("", lambda piece, actions, parameters, kinds:
                 actions.insert(-1, {"WFWorkflowActionIdentifier": "is.workflow.actions.documentpicker.save", "WFWorkflowActionParameters": {"UUID": "X"}}), "is not one this piece may hold"))
            case("altered: a request to another site", altered("", lambda piece, actions, parameters, kinds:
                 next(q for q in parameters if q.get("WFTextActionText") == f"{origin}/v1/items").update(WFTextActionText="https://elsewhere.example/v1/items"), "a request goes to"))
            case("altered: an import question", altered("", lambda piece, actions, parameters, kinds:
                 piece.update(WFWorkflowImportQuestions=[{"Text": "?"}]), "asks something on import"))
            case("a piece for another site than this one or this Mac", lambda: refused(
                lambda: check(build("https://elsewhere.example", credential), "https://elsewhere.example", credential), "calls this Mac only"))
            # check() is the gate for what a run may look at, too.
            case("altered: what was copied is read whatever was handed over", altered("", lambda piece, actions, parameters, kinds:
                 next(q for q, after in zip(parameters, parameters[1:]) if q.get("WFTextActionText") == "0" and after.get("WFVariableName") == "看")
                 .update(WFTextActionText="1"), "看 becomes 1 where this run may not look further"))
            case("altered: the turn that takes the screen is started whatever was handed over", altered("", lambda piece, actions, parameters, kinds:
                 [q.update(WFConditionalActionString="0") for q in parameters
                  if q.get("WFControlFlowMode") == 0 and q.get("WFInput", {}).get("Variable", {}).get("Value", {}).get("VariableName") == "可补"],
                 "started outside an If on 可补"))
            case("altered: the screen is taken outside its turn", altered("", lambda piece, actions, parameters, kinds:
                 actions.insert(kinds.index("downloadurl"), actions.pop(kinds.index("takescreenshot"))), "the screen is taken outside the turn that is for it"))
            case("a piece built for a direct press does not pass as one for shares", lambda: refused(
                lambda: check(build(origin, credential, handed="press"), origin, credential), "becomes 1 where this run may not look further"))
            case("a piece for the production site that holds a stand-in", lambda: refused(
                lambda: check(build(PRODUCTION, credential, stand_in={"copied": "一段字"}), PRODUCTION, credential, stand_in={"copied": "一段字"}),
                "a stand-in is for a test piece only"))
            case("a piece for the production site without the screen", lambda: refused(
                lambda: check(build(PRODUCTION, credential, screen=False), PRODUCTION, credential, screen=False),
                "the piece without the screen is for a test piece only"))

            def names_no_clip():
                # As it is built: the piece for shares, with the screen and without, for this Mac and for the production site.
                for where in (origin, PRODUCTION):
                    for with_screen in ((True, False) if where == origin else (True,)):
                        words = list(literals(build(where, credential, screen=with_screen)))
                        assert not any("clip_key" in w or "clip_text" in w for w in words), "the piece for shares names clip_key or clip_text"
                # The piece for a direct press does name both: the question above is not an empty one.
                words = list(literals(build(origin, credential, handed="press")))
                assert any("clip_key" in w for w in words) and any("clip_text" in w for w in words), "the piece for a direct press names neither"
            case("the piece for shares names neither clip_key nor clip_text; the piece for a direct press names both", names_no_clip)
            for word in ("clip_key", "clip_text"):
                case(f"altered: a piece for shares that names {word}", altered("", lambda piece, actions, parameters, kinds, word=word:
                     parameters[kinds.index("comment")].update(WFCommentActionText=f"… {word} …"), "names clip_key or clip_text"))
            case("the script as it is run: one line and 1 when the making goes wrong, no secret said, nothing left", command_line)
            case("the script as it is run for the production site: on this Mac unless --through-apple; nothing out of the head and nothing `shortcuts` said about the account is printed",
                 command_line_own)
            case("the script as it is run, `shortcuts sign` fails and names an account (a name, an address, a number): signed on this Mac, by Apple because that was said, "
                 "or a test piece, one line with the command and what it ended with, and nothing of what it said", signing_fails_and_names_the_account)
            case("the script as it is run, an option cut short (--thr, --through, --through-appl, --sig): ends with 2, nothing signed, nothing made; said in full it signs", said_in_full)
        finally:
            os.environ["PATH"] = path
            os.umask(mask)
            globals()["downloads"] = real_downloads
    return failed


if __name__ == "__main__":
    # An option is said in full (no `--thr` for --through-apple): which piece went through Apple is looked up by that word.
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter, allow_abbrev=False)
    parser.add_argument("output", type=Path, nargs="?", help="the folder the piece is written to, under its own name")
    parser.add_argument("--origin", default=PRODUCTION, help=f"the core that is called; anything but {PRODUCTION} makes the test piece")
    parser.add_argument("--credential-file", type=Path, metavar="FILE", help="a file that holds the device credential and nothing else")
    parser.add_argument("--template", action="store_true", help="build with a placeholder where the credential goes (unsigned, to look at)")
    parser.add_argument("--sign", action="store_true",
                        help="sign the build (macOS, `shortcuts sign`): on this Mac, in the name of the Apple account signed in here; "
                             "a test piece by Apple. A piece with a credential is written signed only")
    parser.add_argument("--through-apple", action="store_true",
                        help="with --sign and --credential-file: have Apple sign it (`--mode anyone`). The whole piece, the credential in it, "
                             "goes to iCloud for that: only on the owner's own word")
    parser.add_argument("--no-screen", action="store_true",
                        help="test piece only: the piece without the screen: with nothing handed over and nothing copied it says so and saves nothing")
    parser.add_argument("--limit", type=int, metavar="BYTES", help="test piece only: a picture limit of its own, to see the picture made smaller")
    parser.add_argument("--handed", choices=HANDED, default="share",
                        help="what a run that was handed something is taken for: a share, which saves what was shared and nothing else (the default), "
                             "or the page at a direct press, with which what was copied goes along and to which a second press adds the screen")
    parser.add_argument("--ask-network", action="store_true",
                        help="ask the phone, before anything is sent, whether it has an address on a network; with none the piece says so and sends nothing")
    parser.add_argument("--stand-in-copied", type=Path, metavar="FILE",
                        help="test piece only: the text in FILE is taken in place of the clipboard, which is then never read (an empty file: nothing copied)")
    parser.add_argument("--stand-in-offline", action="store_true", help="test piece only, with --ask-network: the question about the network gets no answer")
    parser.add_argument("--self-test", action="store_true", help="run the piece's logic against a stand-in phone and core")
    args = parser.parse_args()
    if args.self_test:
        sys.exit(1 if self_test() + making_test() + signature_test() else 0)
    if args.output is None:
        parser.error("say where to write")
    if args.template == (args.credential_file is not None):
        parser.error("give --credential-file, or --template for a build with a placeholder")
    if args.stand_in_offline and not args.ask_network:
        parser.error("--stand-in-offline stands in for the question --ask-network puts")
    if args.through_apple and not (args.sign and args.credential_file is not None):
        parser.error("--through-apple is said with --sign and --credential-file: it is about how a piece that holds a credential is signed")
    origin = args.origin.rstrip("/")
    try:
        credential = PLACEHOLDER if args.template else read_credential(args.credential_file)
        stand_in = {"offline": True} if args.stand_in_offline else {}
        if args.stand_in_copied is not None:
            stand_in["copied"] = args.stand_in_copied.read_text(encoding="utf-8")
        file, counts, signed = write(args.output, origin, credential, args.sign, not args.no_screen, args.limit, args.handed, args.ask_network, stand_in,
                                     args.through_apple)
        print(f"{file}\n{sum(counts.values())} actions, calls {origin}")
        print(f"what is handed over is taken for a {'direct press' if args.handed == 'press' else 'share'}; "
              f"the phone is {'asked' if args.ask_network else 'not asked'} for a network first"
              + (f"; stand-ins: {', '.join(sorted(stand_in))}" if stand_in else ""))
        if signed and signing(origin, args.through_apple) == ON_THIS_MAC:
            print(f"{signed[0]} bytes\nsha256 {signed[1]}\nSigned on this Mac, in the name of the Apple account signed in here; it was not sent to Apple to be signed.\n"
                  "This file holds a credential, and the certificates and the validation record of that Apple account:\n"
                  "it goes into its owner's own Shortcuts library and nowhere else. Not into an issue, a chat, a repository\n"
                  "or a test phone. Delete it and its folder here once it is in.")
        elif signed:
            print(f"{signed[0]} bytes\nsha256 {signed[1]}\nSigned by Apple: the whole piece, the credential in it, went to iCloud for that.\n"
                  "This file holds a credential: keep it on this Mac, hand it to its owner only.")
    except subprocess.CalledProcessError as problem:
        # What `shortcuts` said is not passed on, whichever way it was asked to sign: it may name the Apple account.
        how = signing(origin, args.through_apple)
        sys.exit(f"not written: signing {'on this Mac' if how == ON_THIS_MAC else 'by Apple'} failed (`shortcuts sign --mode {how}` ended with "
                 f"{problem.returncode}; what it said is not shown, it may name the Apple account). Sign a --template build by hand to read it")
    except (OSError, ValueError) as problem:
        sys.exit(f"not written: {problem}")
    except Exception as problem:  # whatever it is, write() has left nothing of this run; say so in one line
        sys.exit(f"not written: {type(problem).__name__}")
