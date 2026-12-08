#!/usr/bin/env python3
"""Build the PERSONAL piece of 「存入 KeepEssence」 (r8.0, mark `in-place`): it saves where the person is
and speaks only by one notification.

It is made for ONE person at a time and is never published: the credential of a save-only device of that
person's account is written into the piece when it is built. On an iPhone a shortcut that is started
outside the Shortcuts app cannot read a file on the phone until Shortcuts comes to the front (12 Pro, iOS
27.0, internal-qa#132 c7458356677), so this piece reads and writes NO file, never runs itself, opens no
page and no other app, and shows no box or menu of its own. What it does, top to bottom:

  1. The first action is a Text action that holds the credential. Nothing else in the piece holds it,
     and it goes to one place only: the Authorization header of the requests to this origin.
  2. What is saved. Something was handed over (the share sheet, or the page on the screen at a direct
     press): that address, and nothing else is looked at. Nothing was handed over: the clipboard, when
     it is one web address, or one web address with at most BESIDE_MAX characters around it ("a title
     and its link": the address is saved, the words around it are not sent); else the clipboard as
     text, whole (two addresses in it, or a note that quotes one: nothing he copied is dropped); else,
     with an empty clipboard, the screen. The first that is there is taken (a stop on the way to "take
     all of it as one item", which needs the backend first). An address of this site's own pages is
     not saved, and the notification says so. A clipboard that looks like a password or a code (the
     contract's `secret_like` patterns, read from contract/openapi.yaml when the piece is built, with
     three changes that are this piece's own for now, see secret_patterns(): a text that is nothing
     but 4 to 6 digits with at most one blank or hyphen between them counts too; "one dense string"
     is asked of visible ASCII only, and not of a mail address or a web address without https://;
     密码 / 口令 / 验证码 followed by 是, 为, a colon or = and a run of ASCII, and 验证码 followed by
     4 to 8 digits, count too) is passed over as if nothing had been copied, when it is what would be
     saved as text (of a title and its link only the link is sent, so that is not asked): a code the
     phone filled in
     stays in the clipboard, and would otherwise stop every later press. The screen is taken instead
     and the notification says both.
  3. The save: POST /v1/items (`link`, `text` or `image`), with a new Idempotency-Key for each run. The
     screen goes through POST /v1/assets, PUT to the address that came back and POST …/complete first.
     Every request is made by ONE Get Contents of URL action (iPhone keeps its answer to "may this
     shortcut send … to this site" for each action on its own), so the run is a loop of at most four
     turns. The picture is never written to a file.
  4. One notification, the last action: which kind was saved, or that nothing was and why. There is no
     queue: what could not be sent is not kept, and the notification says so.

Known, and not this script's to settle: iPhone lists the piece in the share sheet of a file too (Files, a PDF:
iOS 27.0 simulator) and then hands it nothing, which the piece cannot tell from a direct press: it goes on to
the clipboard and the screen. A picture in Photos does not list it.

Every operation it calls is `x-tier: save` in the contract, so a device credential of the save tier is
enough; it can read nothing of the account and change nothing in it.

    python3.11 ios/build_inplace.py --self-test
    python3.11 ios/build_inplace.py --template <folder>          # unsigned, with a placeholder, to look at
    python3.11 ios/build_inplace.py --credential-file <file> --sign <folder outside any git checkout>
    (--no-screen: the piece without the screen; with nothing handed over and nothing copied it says so)

The credential file holds the credential and nothing else (a first line `KE3D` is allowed: the shape of
the earlier shortcut's device.txt). It is never printed. A piece that holds it is written signed only, is
never written inside a git checkout or worktree (this one or any other), and is there whole, looked at and
readable by this user alone, or not at all: when anything goes wrong after the signing, nothing of this run
stays on the disk. A build for any origin but the production one is a test piece with its own name.

`shortcuts sign --mode anyone` goes online. Whether the whole piece (and so the credential) is sent to Apple
in that step has not been measured."""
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

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
# One copy of each: the shape of a public web address, the way a text with references is written, the
# reading of the core's answers, and the action list builder.
from build import WEB_LINK, Shortcut, attachment, compose, error, field, json_string, result, text, variable  # noqa: E402
from signature import certificates, for_anyone, self_test as signature_test  # noqa: E402

PRODUCTION = "https://keepessence.app"
NAME = "KeepEssence"
# Every build that does not call PRODUCTION. It can sit beside another piece without being taken for it.
TEST_NAME = "KE 原地存（测试）"
MARK = "in-place"
REVISION = "r8.0"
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
# Asked for the asset, the upload, the completion, the item: the most one run sends.
TURNS = 4

# What the one notification can say. KE v2 cto's and 用户体验's words (2026-12-07): the four "saved"
# sentences, and the table of the ones for a save that did not go through. An answer that is none of the
# cases named here falls to "failed": the piece does not guess.
SAVED = {"page": "网页链接已存入", "copied-link": "剪贴板里的链接已存入", "copied-text": "剪贴板里的文字已存入",
         "screen": "截屏已存入",
         # The screen, taken because what was copied looks like a password or a code: one notification says both.
         "screen-not-secret": "剪贴板里的像是密码或验证码，没有存它。截屏已存入"}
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
    "own-page": "这是 KeepEssence 自己的页面，这次没有存。",
    # A piece built without the screen only (--no-screen): with the screen, see SAVED["screen-not-secret"].
    "secret": "剪贴板里的像是密码或验证码，这次没有存。拷贝你想存的内容，再按一次。",
    # More than TEXT_MAX characters. Not cut: a text is saved whole or not at all.
    "too-long": "剪贴板里的文字太长，这次没有存。",
}
SENTENCES = tuple(SAVED.values()) + tuple(SAY.values())

# The actions a piece that touches no file, opens nothing and asks nothing is made of.
ALLOWED = {"comment", "gettext", "setvariable", "conditional", "repeat.count", "text.match", "text.replace",
           "getclipboard", "takescreenshot", "image.resize", "image.convert", "properties.files", "format.filesize", "hash",
           "number.random", "detect.dictionary", "getvalueforkey", "downloadurl", "notification"}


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


def secret_patterns(contract=CONTRACT):
    """The contract's `secret_like` rule as two patterns for Match Text: one for a text of any length, one
    for a text of at most `max_length_checked` characters. The yaml is read as far as this rule needs."""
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
    known = {"private_key_block", "known_credential_prefix", "bearer_or_basic_header", "assignment_of_secret", "single_dense_string"}
    if {rule["name"] for rule in rules} != known:
        raise ValueError(f"the contract's secret_like patterns changed ({sorted(rule['name'] for rule in rules)}): read them again before building")

    def icu(rule):
        # The contract writes `^` and `$` for the whole text (no multi-line flag); here that is \A and \z.
        body = re.sub(r"\A\^", r"\\A", rule["regex"])
        body = re.sub(r"\$\Z", r"\\z", body)
        if rule["name"] == "single_dense_string":
            # In this piece only (KE v2 cto and 用户体验, 2026-12-07), the second place where it leaves the
            # shared rule. It is asked of a text of visible ASCII characters only: as the contract writes
            # it, a Chinese character counts as the "symbol", and a Chinese sentence without blanks that
            # names a product (「我买了iPhone17很好用啊真的」) would be passed over as a password. And not
            # of what looks like a mail address (one @, then a name with a dot) or like a web address
            # without its `https://` (a name with a dot first, a path after it or not: youtu.be/dQw4w9WgXcQ).
            if not body.startswith(r"\A"):
                raise ValueError("the contract's single_dense_string no longer starts at the text's start: read it again before building")
            body = rf"\A(?=[\x21-\x7e]+\z)(?!(?i:[^@]+@{HOST})\z)(?!(?i:{HOST}(?::[0-9]{{1,5}})?(?:[/?#].*)?)\z)" + body[2:]
        return f"(?i:{body})" if rule["i"] else f"(?:{body})"

    anywhere = "|".join(icu(rule) for rule in rules if rule["any_length"])
    # In this piece only, the third place where it leaves the shared rule (KE v2 cto, 2026-12-07, final):
    # a Chinese label in two shapes and no other. One: the label, a word that gives a value (是, 为, a
    # colon of either width, =) and four or more visible ASCII characters: 「密码：hunter2!abc」,
    # 「我的WiFi密码是Abc12345」, 「您的验证码为 1234」; not 「密码学很有趣」, 「输入密码后按 Enter」.
    # Two, as a text message writes it: 验证码 and 4 to 8 digits: 「【某某银行】验证码482913，5分钟内有效」.
    # Asked, as the contract's own, of a text of at most `max_length_checked` characters.
    labelled = r"(?:(?:密码|口令|验证码)\s*(?:是|为|：|:|=)\s*[\x21-\x7e]{4,}|验证码\s*[0-9]{4,8})"
    short = "|".join([icu(rule) for rule in rules if not rule["any_length"]] + [labelled])
    # In this piece only, for now (KE v2 cto and 用户体验, 2026-12-07), the first place where it leaves the
    # shared rule: nothing but 4 to 6 digits, one blank or hyphen at most between them (482913, 482 913,
    # 482-913). Seven and more are saved: a date, a telephone number, an order number. Beside the
    # contract's patterns, not among them.
    digits = r"\A(?=(?:[ -]?[0-9]){4,6}\z)[0-9]+[ -]?[0-9]+\z"
    return anywhere, rf"(?s)\A(?=.{{1,{limit}}}\z)(?:.*?(?:{short}))|{digits}", [rule["name"] for rule in rules]


def name_for(origin):
    return NAME if origin == PRODUCTION else TEST_NAME


def own_origin(origin):
    """Whether `origin` is one a credential may be sent to: the production site, or a port of this Mac (a
    test). The piece calls no other, and ios/save_credential.py asks no other."""
    return origin == PRODUCTION or bool(re.fullmatch(r"http://127\.0\.0\.1:[0-9]{2,5}", origin))


def build(origin=PRODUCTION, credential=PLACEHOLDER, screen=True, limit=None):
    """`screen` False: the piece without the screen (nothing handed over and nothing copied: it says so).
    `limit`: the picture limit in bytes when it is not the contract's (a test piece that must make the
    picture smaller)."""
    b = Shortcut(f"{MARK}-{REVISION}")
    base = origin
    anywhere, short, _ = secret_patterns()
    too_many = over(picture_limit() if limit is None else limit)
    # 1. The credential: the first action, a Text. Named once below, for the Authorization header.
    held = b.val(credential)
    b.add("comment", WFCommentActionText=f"KeepEssence {MARK} {REVISION}\n"
          "在哪儿按就在哪儿存，存完只在屏幕顶上说一句。屏幕上的网页、分享来的链接 → 剪贴板里的链接 → 剪贴板里的文字 → 都没有就截屏，取到第一样就停。"
          "不读写文件、不打开网页、不切 App。第一行是这部手机存入用的凭据，不要改、不要给别人。")

    def say(key):
        b.assign("话", SAVED[key] if key in SAVED else SAY[key])

    b.assign("话", "—")
    b.assign("种类", "—")
    b.assign("来源", "—")
    # 2. What is saved. The clipboard is read, and the screen taken, only in the Otherwise of this If: a
    # run that was handed something looks at nothing else.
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
            if screen:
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
            else:
                say("nothing")
                with b.when(variable("像密码"), 4, "1"):
                    say("secret")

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


def check(workflow, origin, credential, screen=True):
    """Refuse a build that touches a file, opens anything, asks anything, or lets the credential or what was
    handed over go anywhere but where this script says. Raises ValueError with what is wrong."""
    wrong = []
    actions = workflow["WFWorkflowActions"]
    kinds = [a["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.") for a in actions]
    parameters = [a["WFWorkflowActionParameters"] for a in actions]
    for kind in sorted(set(kinds) - ALLOWED):
        wrong.append(f"action {kind} is not one this piece may hold")
    for kind, count in (("downloadurl", 1), ("notification", 1), ("getclipboard", 1), ("takescreenshot", int(screen)),
                        ("image.resize", int(screen)), ("image.convert", int(screen)), ("hash", int(screen))):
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
    # (A piece without the screen still holds the three turns for a picture; nothing ever starts them.)
    if sorted(addresses) != sorted([f"{origin}/v1/assets", "\ufffc", f"{origin}/v1/assets/\ufffc/complete", f"{origin}/v1/items"]):
        wrong.append(f"the requests are not the four this piece makes: {addresses}")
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
    # The clipboard is read, and the screen taken, only in the Otherwise of the first If, and that If asks
    # nothing but whether anything was handed over.
    depth, first, branch = 0, None, None
    for index, (kind, p) in enumerate(zip(kinds, parameters)):
        if kind == "conditional":
            mode = p["WFControlFlowMode"]
            if mode == 0:
                if first is None:
                    first, branch = p["GroupingIdentifier"], "then"
                    if p.get("WFCondition") != 100 or p["WFInput"]["Variable"]["Value"] != INPUT:
                        wrong.append("the first If must ask whether anything was handed over")
                depth += 1
            elif p["GroupingIdentifier"] == first:
                branch = "otherwise" if mode == 1 else "after"
            if mode == 2:
                depth -= 1
        elif kind in ("getclipboard", "takescreenshot") and branch != "otherwise":
            wrong.append(f"{kind} is not in the Otherwise of the If on what was handed over")
        elif branch != "then" and any(ref.get("Type") == "ExtensionInput" for ref in references({k: v for k, v in p.items() if k != "UUID"})):
            wrong.append(f"action {index} ({kind}) looks at what was handed over outside the first part of that If")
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
    """Run the piece once. Returns what the notification said, and what was touched on the way."""
    actions = workflow["WFWorkflowActions"]
    outputs, variables, touched, said = {}, {}, [], []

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
    DUPLICATE, FAILED = SAY["duplicate"], SAY["failed"]
    # The screen, taken because what was copied was passed over; and the same in a piece without the screen.
    PASSED, PASSED_BARE = SAVED["screen-not-secret"], SAY["secret"]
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
        ("built without the screen: nothing handed over, nothing copied", "", "", "ok", SAY["nothing"], ["clipboard"], "nothing sent"),
        ("built without the screen: a link copied", "", link, "ok", SAVED["copied-link"], ["clipboard"], {"kind": "link", "url": link}),
        ("built without the screen: a title and its link copied", "", beside, "ok", SAVED["copied-link"], ["clipboard"], {"kind": "link", "url": one_link}),
        ("built without the screen: six digits copied", "", "482913", "ok", PASSED_BARE, ["clipboard"], "nothing sent"),
        ("built without the screen: a credential copied", "", "ghp_" + "a1B2" * 9, "ok", PASSED_BARE, ["clipboard"], "nothing sent"),
        ("a link copied, the core's final no", "", link, "refused", SAY["refused"], ["clipboard"], None),
        ("a title and its link copied, the core's final no", "", beside, "refused", SAY["refused"], ["clipboard"], None),
        ("a link copied, the credential turned off", "", link, "unauthorized", SAY["unauthorized"], ["clipboard"], None),
        ("a link copied, not the core that answers", "", link, "down", FAILED, ["clipboard"], None),
        ("the screen, not the core that answers", "", "", "down", FAILED, ["clipboard", "screen"], None),
    ]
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
            if sentence in (PASSED, PASSED_BARE) or name.startswith("a code copied"):
                if clipboard in request["url"] or (isinstance(request["body"], str) and clipboard in request["body"]):
                    problems.append("what looks like a password was sent")
        if handed and any(what in touched for what in ("clipboard", "screen")):
            problems.append("a run that was handed something read the clipboard or took the screen")
        failed += bool(problems)
        print(("FAIL " if problems else "ok   ") + name + ("".join(f"\n       {problem}" for problem in problems)))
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
    print(f"{len(piece['WFWorkflowActions'])} actions: " + ", ".join(f"{kind} {count}" for kind, count in counts.items()))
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


def write(folder, origin, credential, sign, screen=True, limit=None):
    """The piece in `folder`: with the placeholder unsigned, with a credential signed. Prints nothing of the
    credential. A signed piece is there whole, looked at and of mode 600, or this run leaves nothing."""
    holds = credential != PLACEHOLDER
    if limit is not None and origin == PRODUCTION:
        raise ValueError("a picture limit of its own is for a test piece only")
    if holds and inside_repository(folder):
        raise ValueError(f"a piece that holds a credential is not written inside a git checkout ({checkout_of(folder)})")
    if sign and not holds:
        raise ValueError("a build with the placeholder is not signed: it could be taken for a piece that works")
    if holds and not sign:
        raise ValueError("a piece that holds a credential is written signed only (--sign): unsigned, it is the credential in the clear")
    workflow = build(origin, credential, screen, limit)
    counts = check(workflow, origin, credential, screen)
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
    mask = os.umask(0o077)
    try:
        private(unsigned, plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
        subprocess.run(["shortcuts", "sign", "--mode", "anyone", "--input", str(unsigned), "--output", str(making)],
                       check=True, capture_output=True, stdin=subprocess.DEVNULL)
        making.chmod(0o600)
        data = making.read_bytes()
        subjects = certificates(data)
        # Signed for anyone: three certificates of Apple's, the first named by a number and not by a person.
        if not for_anyone(subjects):
            raise ValueError(f"the signature is not Apple's three certificates: {subjects}")
        os.replace(making, signed)
    finally:
        os.umask(mask)
        # Both hold the credential in the clear. The unsigned build never stays; the other is still there
        # only when something went wrong after the signing.
        unsigned.unlink(missing_ok=True)
        making.unlink(missing_ok=True)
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
source, target = (sys.argv[sys.argv.index(flag) + 1] for flag in ("--input", "--output"))
seen = open(os.path.join(there, "seen"), "a")
seen.write("input %o\\n" % (os.stat(source).st_mode & 0o777))
if mood == "the signing fails":
    sys.exit("stand-in: no signing today")
head = plistlib.dumps({{"Something": "else"}} if mood == "no chain" else
                      {{"SigningCertificateChain": [b"person" if mood == "a person" else b"signer", b"above", b"root"]}})
with open(target, "wb") as out:
    out.write(b"AEA1" + bytes(4) + struct.pack("<I", len(head)) + head + open(source, "rb").read())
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
            assert (size, digest) == (len(data), hashlib.sha256(data).hexdigest()) and sum(counts.values()) == 450
            assert (top / "seen").read_text() == "input 600\noutput 600\n", "a file with the credential was readable by others: " + (top / "seen").read_text()
            assert os.umask(0o022) == 0o022, "the mask was not put back"

        def nothing_left(mood, words, programs=both):
            def check_it():
                folder = top / f"out-{next(counter)}" / "piece"
                refused(lambda: attempt(mood, folder, programs), words)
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
                                          ("the signing fails", both, "not written: signing failed (stand-in: no signing today)")):
                (top / "mood").write_text(mood)
                ran = subprocess.run([sys.executable, "-B", __file__, "--origin", origin, "--credential-file", str(file), "--sign", str(folder)],
                                     capture_output=True, text=True, env={**os.environ, "PATH": str(programs)})
                assert ran.returncode == 1 and ran.stderr.strip().startswith(words) and ran.stdout == "", (mood, ran.returncode, ran.stdout, ran.stderr)
                assert "Traceback" not in ran.stderr and credential not in ran.stderr and left(folder) == [], (mood, ran.stderr, left(folder))
            (top / "mood").write_text("good")
            ran = subprocess.run([sys.executable, "-B", __file__, "--origin", origin, "--credential-file", str(file), "--sign", str(folder)],
                                 capture_output=True, text=True, env={**os.environ, "PATH": str(both)})
            assert ran.returncode == 0 and "holds a credential" in ran.stdout and credential not in ran.stdout + ran.stderr, (ran.returncode, ran.stdout, ran.stderr)
            assert left(folder) == [f"{name}.shortcut"]
            ran = subprocess.run([sys.executable, "-B", __file__, "--origin", origin, "--credential-file", str(file), str(folder)],
                                 capture_output=True, text=True, env={**os.environ, "PATH": str(both)})
            assert ran.returncode == 1 and "signed only" in ran.stderr and left(folder) == [f"{name}.shortcut"], (ran.returncode, ran.stderr)

        try:
            case("signed: only the signed piece stays, of mode 600; no file with the credential was ever readable by others", good)
            case("`shortcuts sign` fails: nothing left", nothing_left("the signing fails", "shortcuts"))
            case("openssl ends with 1: nothing left", nothing_left("openssl fails", "openssl could not read"))
            case("no openssl on the PATH: nothing left", nothing_left("good", "openssl could not be run", lone))
            case("the head of the signed file carries no chain of certificates: nothing left", nothing_left("no chain", "does not carry a chain"))
            case("signed in a person's name: nothing left", nothing_left("a person", "not Apple's three certificates"))
            case("a piece that was there before: left as it was when the making fails, replaced when it works", earlier_piece)
            case("inside a checkout (.git is a folder), at its top, deep in it, through a link: not written, nothing made", in_a_checkout("folder"))
            case("inside a worktree (.git is a file): not written, nothing made", in_a_checkout("file"))
            case("inside this repository, and a folder that is not there yet: not written", this_repository)
            case("a credential without --sign, the placeholder with it, a limit for the production piece: not written", unsigned_or_placeholder)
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
            case("the script as it is run: one line and 1 when the making goes wrong, no secret said, nothing left", command_line)
        finally:
            os.environ["PATH"] = path
            os.umask(mask)
    return failed


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("output", type=Path, nargs="?", help="the folder the piece is written to, under its own name")
    parser.add_argument("--origin", default=PRODUCTION, help=f"the core that is called; anything but {PRODUCTION} makes the test piece")
    parser.add_argument("--credential-file", type=Path, metavar="FILE", help="a file that holds the device credential and nothing else")
    parser.add_argument("--template", action="store_true", help="build with a placeholder where the credential goes (unsigned, to look at)")
    parser.add_argument("--sign", action="store_true", help="sign the build for anyone (macOS, `shortcuts sign`); a piece with a credential is written signed only")
    parser.add_argument("--no-screen", action="store_true",
                        help="the piece without the screen: with nothing handed over and nothing copied it says so and saves nothing")
    parser.add_argument("--limit", type=int, metavar="BYTES", help="test piece only: a picture limit of its own, to see the picture made smaller")
    parser.add_argument("--self-test", action="store_true", help="run the piece's logic against a stand-in phone and core")
    args = parser.parse_args()
    if args.self_test:
        sys.exit(1 if self_test() + making_test() + signature_test() else 0)
    if args.output is None:
        parser.error("say where to write")
    if args.template == (args.credential_file is not None):
        parser.error("give --credential-file, or --template for a build with a placeholder")
    origin = args.origin.rstrip("/")
    try:
        credential = PLACEHOLDER if args.template else read_credential(args.credential_file)
        file, counts, signed = write(args.output, origin, credential, args.sign, not args.no_screen, args.limit)
        print(f"{file}\n{sum(counts.values())} actions, calls {origin}")
        if signed:
            print(f"{signed[0]} bytes\nsha256 {signed[1]}\nThis file holds a credential: keep it on this Mac, hand it to its owner only.")
    except subprocess.CalledProcessError as problem:
        sys.exit(f"not written: signing failed ({problem.stderr.decode(errors='replace').strip()[:200]}); try again")
    except (OSError, ValueError) as problem:
        sys.exit(f"not written: {problem}")
    except Exception as problem:  # whatever it is, write() has left nothing of this run; say so in one line
        sys.exit(f"not written: {type(problem).__name__}")
