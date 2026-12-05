#!/usr/bin/env python3
"""Build the KeepEssence iPhone Shortcut (r6.2, internal-qa#132). No account information is an input.

r5 was r4 by the original tester, with a stable release name (the Web approval page runs
the shortcut back by that name), a revision-free callback marker and one entry tag. r6 adds
the screen: with nothing handed over, the shortcut takes a screenshot first, then lets the
user choose the clipboard link, the screen or nothing; the screen goes through Core's asset
upload and is saved as an image item. r6.1: every exit that ends the save for good (Core's
final no, a picture that is gone, or the receipt) clears the pending save and overwrites the
picture; exits that can be retried keep both and the operation key. r6.2: the signed upload
address is read from the JSON answer as a dictionary value, so every valid JSON encoding of
the same address (escaped slashes, \\u escapes) gives the same PUT; the address check stays.
r7 builds two shortcuts from the same save logic. Silent (the daily one, release name) asks
nothing once paired: what it does when iOS hands over no URL is set once, on import (the
screen, the clipboard link, or nothing), success and duplicate show no banner and the user
stays in the source app; only failures and a partial save show a short notification. Debug
(a separate name) shows each run's redacted stages in an alert and can show the last result.
Both write a redacted last-result record (codes only, never a URL, picture, code or
credential) and share the r5 state, so one approval serves both.
r7.1 (KE Project, internal-qa#132 c7346124747): both shortcuts take their source the same way.
A URL or Safari page from iOS is always saved as a link. Without one, the first Text action
(the preset) decides: 画面 (default; the screenshot, the clipboard is never read), 剪贴板 (the
clipboard link, or one notice and nothing saved) or 询问 (r6.2's menu, unchanged). Anything
else means 画面. Neither shortcut shows a menu of its own; Debug only adds its stage lines and
asks the approval page to run back its own name.
r7.2 (QA web#74 c7346551239): the pending save keeps where it came from (KE3Q / KE3J), so a
rerun after a lost receipt or a first approval says what the first run would have said (a
clipboard link already saved says so); r5–r7.1 pending saves (KE3P / KE3I) still continue.
The screen is taken only for a new save (QA web#74 c7346564342): continuing one, or Debug's
read-only look and 取消, takes no screenshot.
r7.3 (KE Project, internal-qa#132 c7350297062) changes only what the shortcut says, not what it
does: the reminder before the approval page names the preset in effect (and the other two), and
the second action says that a fresh import takes what is typed in the import question (画面 if
it is skipped). Every other action stays byte for byte that of r7.2 (web ee716870): the action
UUIDs keep r7.2's seed and positions, and the actions added for the reminder take UUIDs of their
own.
r7.4 (KE Project, internal-qa#132 c7352397634): the date in the last-result record. Format Date
(action 16) takes the current date as a one-attachment text token string, as the Shortcuts
editor writes it; the bare token attachment of r7–r7.3 formatted to an empty string (simulator,
internal-qa#132 c7352320042). It refers
to the same Date output. Nothing else changes apart from the revision number.
r7.5 (KE v2 cto, 2026-12-05): r5–r7.4 kept their files in the Shortcuts folder, which exists only
in iCloud Drive; on an iPhone with no iCloud account or with iCloud Drive off, the first file
action (and every later one, reading or saving) ended the run with "The file doesn't exist"
before anything was sent (first real run of r7.4, iOS 26.0 simulator, action 57). The files now
live on the phone itself, in On My iPhone › KeepEssence, which every iPhone has; iOS asks once
whether the shortcut may use that folder. Files written by r5–r7.4 are not read, so a phone that
approved an earlier revision approves once more. The import question is gone: a fresh import
always starts with 画面."""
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
SIMULATOR = "http://127.0.0.1:8739"
# Saved state (credential, pending save, approval) keeps the r5 file names, so r6 replaces r5
# in place without a second approval.
STATE = "r5"
SAVED = "已存入 KeepEssence"
DUPLICATE = "这条链接已存过"
IMAGE_SAVED = "当前画面已存入 KeepEssence"
IMAGE_DUPLICATE = "这张图已存过"
# Core's save_messages.saved_image_skipped_quota, word for word.
IMAGE_QUOTA = "已存入。图片没存入：超出存储配额。"
RETRY = "还没确认是否存入。请再运行一次「{name}」核对，同一条不会重复存。"
KEY_FAILED = "系统未能生成这次存入的编号。请再运行一次。"
REFUSED = "未保存：KeepEssence 拒绝了这次存入。"
DEBUG_NAME = "存入 KeepEssence 调试"
# What a run without a URL from iOS saves: the first Text action of either shortcut (the
# preset). Edited in the Shortcuts app; a fresh import starts with 画面 (r7.5: no import
# question). Anything other than 剪贴板 or 询问 means 画面.
NO_URL_DEFAULT = "画面"
PRESETS = ("画面", "剪贴板", "询问")
NO_CLIP_LINK = "剪贴板里没有链接，没有存入。"
# Preset 剪贴板 only: a duplicate is said in both shortcuts, or an old clipboard link would be
# "saved" again and again without a word.
CLIP_DUPLICATE = "剪贴板里的链接已经存过"
PAIRED = "已授权，以后存入留在原 App，成功不提示。"
NO_LINK = "分享来的不是公开的网页链接，没有存入。"
NO_SCREEN = "没拿到当前画面，没有存入。请再轻点两下背面试一次。"
SCREEN_UNREADABLE = "没读出当前画面的大小或校验值，没有存入。请再运行一次。"
SCREEN_TOO_LARGE = "当前画面超过 3 MB，没有存入。"
UPLOAD_RETRY = "当前画面没传完。请再运行一次「{name}」接着存这张图。"
BUSY = "还有一次存入没收到回执。请先在「快捷指令」里运行一次本指令，再分享这条链接。"
AUTH = "第一次使用或原授权已失效。请在浏览器登录并允许「仅存入」，允许后会自动回到「快捷指令」把刚才的内容存入。之后存入都留在原 App。"
# r7.3: the reminder's second half follows the preset in effect (无网址时, already normalised, so
# an invalid preset reads as 画面) and lists only the other two.
AUTH_PRESET = {
    "画面": "以后没收到链接时（比如轻点背面），会存当前画面。要改成剪贴板或每次询问，在「快捷指令」App 里打开这条指令，改第一行的字。",
    "剪贴板": "以后没收到链接时（比如轻点背面），会存剪贴板里的链接。要改成画面或每次询问，在「快捷指令」App 里打开这条指令，改第一行的字。",
    "询问": "以后没收到链接时（比如轻点背面），会每次让你选存什么。要改成画面或剪贴板，在「快捷指令」App 里打开这条指令，改第一行的字。",
}
# The second action's last sentence (both shortcuts).
REIMPORT = "只改本指令；重新下载导入后，这个字回到画面。"
# r7.5: where the shortcut keeps its own files. Files' local storage ("On My iPhone") is on every
# iPhone; the Shortcuts folder (the default of the file actions, used by r5–r7.4) is an iCloud
# Drive container and does not exist without iCloud. Written as the Shortcuts editor writes a
# folder parameter; the subfolder is made by the first save.
LOCAL_FILES = {"fileLocation": {"WFFileLocationType": "LocalStorage",
                                "fileProviderDomainID": "com.apple.FileProvider.LocalStorage",
                                "relativeSubpath": ""},
               "filename": "File Provider Storage", "displayName": "On My iPhone"}
FOLDER = "KeepEssence"
# r7.5: every text file is saved by ONE Save File action. iOS asks "Allow … to save … to a file?"
# for each Save File action on its own (the answer is kept per action), so the 49 save sites of
# r7.4 would each ask once, and again for every app shared from. A save site now runs this same
# shortcut with the text below as its input; the run that receives it saves the file and stops.
# The run-back has to be an address for iOS to hand it over (the shortcut takes URLs only), so
# the order is percent-encoded behind this scheme.
WRITE = r"\Akeepessence-write:([\s\S]+)\z"
# The key keeps anything else from using that entrance (a web page can run a shortcut by name
# with a text of its choosing): it is made on this phone at the first run, kept in key.txt, and
# an order is carried out only if it starts with it.
WRITE_KEY = r"[0-9]{9,40}"
KEY = rf"\A[^\n]*\nKE5K\n({WRITE_KEY})\z"
# The first line of key.txt. iOS shows the text in its own question about this one save ("Allow …
# to save 1 text item to a file?"), so it says what the number is.
KEY_NOTE = "「存入 KeepEssence」在这部 iPhone 上自用的编号，请不要改动。"
# An order: the key, the file's name (one of the five the shortcut keeps, nothing else), the text
# to put in it. The text is at most 4,000 characters: the longest the shortcut writes is a
# pending save with a 2,000-character address.
ORDER = rf"\A({WRITE_KEY})\n((?:pending|last|approval|device|screen)\.(?:txt|jpg))\n([\s\S]{{0,4000}})\z"
# "Run Shortcut" with isSelf runs the shortcut it is in, whatever it is called in the library
# (a second import is named 「… 2」); the identifier is not looked at then.
SELF = "00000000-0000-0000-0000-000000000000"
PAIR_RETRY = "授权还未完成。在浏览器允许后，回到「快捷指令」再运行一次「{name}」即可接着存入。"
MENU_LINK = "存剪贴板链接"
MENU_SCREEN = "存当前画面"
MENU_CANCEL = "取消"

TOKEN = r"kd_[A-Za-z0-9_-]{43}"
POLL_SECRET = r"kp_[A-Za-z0-9_-]{43}"
CODE = r"[A-HJ-NP-Z2-9]{3}-[A-HJ-NP-Z2-9]{3}"
OPERATION = r"[0-9]{27}"
LINK = WEB_LINK.removeprefix(r"(?i)\A").removesuffix(r"\z")
# Where a save came from, as written into the pending save (r7.2) and as shown in Debug lines
# and the record. A rerun (lost receipt, first approval) reads it back, so it gives the same
# feedback as the run that started the save.
SOURCES = {"share": "分享或屏幕网页", "clipboard": "剪贴板", "ask_link": "询问→存剪贴板链接",
           "screen": "画面", "ask_screen": "询问→存当前画面"}
SOURCE = "(" + "|".join(SOURCES) + ")"
LEGACY_SOURCE = "接着上次未确认的存入"
# r7.2 pending saves: the operation key, the source and (for a link) the URL.
PENDING_SOURCED = rf"(?i)\AKE3Q\n({OPERATION})\n{SOURCE}\n({LINK})\z"
PENDING_IMAGE_SOURCED = rf"\AKE3J\n({OPERATION})\n{SOURCE}\z"
# r5–r7.1 pending saves, still continued (their source was not kept).
PENDING = rf"(?i)\AKE3P\n({OPERATION})\n({LINK})\z"
# A screen waiting to be saved: the operation key; the JPEG itself is the "screen" file.
PENDING_IMAGE = rf"\AKE3I\n({OPERATION})\z"
SHA256 = r"\A[0-9a-f]{64}\z"
ASSET = r"fil_[A-Za-z0-9_-]+"
UPLOAD_URL = r"https?://[^\s\"\\]+"
PAIR = rf"\AKE3A\n({CODE})\n({POLL_SECRET})\z"
CREDENTIAL = rf"\AKE3D\n({TOKEN})\z"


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
    def __init__(self, revision):
        self.actions = []
        self.revision = revision
        # Actions added by a later wording-only revision (see added()) do not count as positions,
        # so every other action keeps the UUID it had before.
        self.adding = None
        self.added_count = 0
        # How many actions each tag has added so far: a tag's actions are numbered on their own,
        # so a later revision's additions leave the earlier ones' UUIDs alone.
        self.added_by_tag = {}
        # Positions an earlier revision's actions held and a later one leaves out (see skip()).
        self.skipped = 0

    def uid(self, key):
        if self.adding:
            number = self.added_by_tag.get(self.adding, 0)
            return str(uuid.uuid5(uuid.NAMESPACE_URL, f"keepessence/capture-{self.revision}/{self.adding}/{number}/{key}")).upper()
        position = len(self.actions) - self.added_count + self.skipped
        return str(uuid.uuid5(uuid.NAMESPACE_URL, f"keepessence/capture-{self.revision}/{position}/{key}")).upper()

    def skip(self, count):
        """`count` actions of the earlier revision are not built here; the actions after them keep their UUIDs."""
        assert self.adding is None
        self.skipped += count

    @contextmanager
    def added(self, tag):
        """Actions added in the block take UUIDs of their own (tag + their own count)."""
        assert self.adding is None
        self.adding = tag
        try:
            yield
        finally:
            self.adding = None

    def add(self, name, output=None, **parameters):
        uid = self.uid(name)
        self.actions.append({"WFWorkflowActionIdentifier": f"is.workflow.actions.{name}",
                             "WFWorkflowActionParameters": {"UUID": uid, **parameters}})
        if self.adding:
            self.added_count += 1
            self.added_by_tag[self.adding] = self.added_by_tag.get(self.adding, 0) + 1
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

    def extract(self, name, ref, pattern, group=1):
        self.set(name, self.replace(ref, pattern, f"${group}"))

    @contextmanager
    def when(self, ref, condition=100, string=None):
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

    def notice(self, body):
        self.add("notification", WFNotificationActionBody=body, WFNotificationActionSound=False)

    def stop(self, body):
        self.notice(body)
        self.add("exit")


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


REVISION = "r7.5"
# The revision whose action UUIDs every later revision keeps (r7.3–r7.5: web ee716870).
UUID_REVISION = "r7.2"


def build(simulator=False, revision=REVISION, origin=PRODUCTION, variant="release"):
    debug = variant == "debug"
    name = DEBUG_NAME if debug else RELEASE_NAME
    # Percent-encoded once; the Web page only runs back names on its own allowlist.
    name_q = quote(name, safe="")
    b = Shortcut(f"{UUID_REVISION}-{variant}")
    base = SIMULATOR if simulator else origin
    # The Web approval page (web PR for internal-qa#132) runs the shortcut back with this text.
    resume = rf"\Akeepessence-approve:({CODE})\z"
    # The preset: the very first action (the first line in the editor), the same in both
    # shortcuts; the comment explaining it comes right after. Normalised once into
    # 无网址时, which is only ever 画面, 剪贴板 or 询问; anything else is 画面.
    setting = b.val(NO_URL_DEFAULT)
    if debug:
        b.add("comment", WFCommentActionText=f"KeepEssence iPhone {revision} 调试版（internal-qa#132）。和「{RELEASE_NAME}」同一套取材和存入逻辑、同一份授权；每次运行结束弹出各阶段和结果，不含网址、截图、剪贴板、授权码或凭据。第一行的字是没收到链接时（比如轻点背面）存什么：画面（默认，只截屏、不读剪贴板）、剪贴板或询问，填别的按画面。" + REIMPORT)
    else:
        b.add("comment", WFCommentActionText=f"KeepEssence iPhone {revision}（internal-qa#132）。授权后静默：成功不提示，留在原 App，只有失败或部分存入才发通知。第一行的字是没收到链接时（比如轻点背面）存什么：画面（默认，只截屏、不读剪贴板）、剪贴板或询问，填别的按画面。" + REIMPORT)
    if not simulator:
        with b.added("r7.5-write"):
            # The key of this phone (see WRITE_KEY), read first and made at the first run, before
            # anything looks at what was shared. iOS asks once about this save (it shows the text);
            # with "Always Allow" there, the saves through the entrance below are not asked about
            # (iOS 26.0 and 27.0 simulators).
            kept = b.val(text("￼", b.add("documentpicker.open", "File", WFFile=LOCAL_FILES, WFGetFilePath=f"{FOLDER}/key.txt",
                                         WFShowFilePicker=False, WFFileErrorIfNotFound=False)))
            b.assign("写钥", "—")
            with b.when(b.match(kept, KEY)) as no_key:
                b.extract("写钥", kept, KEY)
                no_key()
                digits = [b.add("number.random", "Random Number", WFRandomNumberMinimum=100000000, WFRandomNumberMaximum=999999999)
                          for _ in range(3)]
                made = b.replace(b.val(text("￼￼￼", *digits)), r"[^0-9]", "")
                b.set("写钥", made)
                named = b.add("setitemname", "Renamed Item", WFInput=attachment(b.val(text(f"{KEY_NOTE}\nKE5K\n￼", made))), WFName="key.txt")
                b.add("documentpicker.save", WFInput=attachment(named), WFAskWhereToSave=False, WFFolder=LOCAL_FILES,
                      WFFileDestinationPath=f"{FOLDER}/key.txt", WFSaveFileOverwrite=True)
            # The entrance of the save sites (see WRITE): an order that carries this phone's key is
            # carried out by the one Save File action, and the run stops. Anything else that starts
            # like an order stops here too, with nothing saved.
            asked = b.val(text("￼", INPUT))
            with b.when(b.match(asked, WRITE)):
                order = b.val(text("￼", b.add("urlencode", "URL Encoded Text", WFInput=text("￼", b.replace(asked, WRITE, "$1")),
                                              WFEncodeMode="Decode")))
                with b.when(b.match(order, ORDER)):
                    with b.when(b.replace(order, ORDER, "$1"), 4, text("￼", variable("写钥"))):
                        named = b.add("setitemname", "Renamed Item", WFInput=attachment(b.val(text("￼", b.replace(order, ORDER, "$3")))),
                                      WFName=text("￼", b.replace(order, ORDER, "$2")))
                        b.add("documentpicker.save", WFInput=attachment(named), WFAskWhereToSave=False, WFFolder=LOCAL_FILES,
                              WFFileDestinationPath=text(f"{FOLDER}/￼", b.replace(order, ORDER, "$2")), WFSaveFileOverwrite=True)
                b.add("exit")
    b.set("预设", b.replace(setting, r"\A\s+|\s+\z", ""))
    b.assign("无网址时", "画面")
    for preset in PRESETS[1:]:
        with b.when(variable("预设"), 4, preset):
            b.assign("无网址时", preset)
    now = b.add("date", "Date", WFDateActionMode="Current Date")
    # r7.4: a one-attachment text token string, the form the Shortcuts editor writes. As a bare
    # token attachment (r7–r7.3) it formatted to an empty 时间 (simulator, internal-qa#132 c7352320042).
    b.set("时间", b.add("format.date", "Formatted Date", WFDate=text("￼", now), WFDateFormatStyle="Custom",
                        WFDateFormat="yyyy-MM-dd HH:mm:ss"))
    b.assign("入口", "无网址")
    b.assign("来源", "—")
    b.assign("来源码", "—")
    b.assign("续跑", "否")
    b.assign("种类", "—")
    b.assign("过程", f"{DEBUG_NAME} {revision}")
    # Shown and recorded as fixed words only, never the typed text itself.
    b.set("预设显示", variable("无网址时"))
    with b.when(variable("预设"), 5, text("￼", variable("无网址时"))):
        b.assign("预设显示", "预设无效，按画面")
    # Simulator mode keeps its state in a loopback fixture instead of files (r4–r7.4: CoreSimulator
    # has no iCloud Shortcuts folder; kept for the fixture-driven cases). Never build it for a user.
    if simulator:
        prefix = b.val(f"ke-{STATE}-simulator")
    else:
        # r5–r7.4 put the device name into the file names, because the Shortcuts folder is shared
        # by every device of one iCloud account. The files are on the phone itself now, so the
        # names are fixed (and iOS has no "Settings" content to ask about in a save).
        prefix = None
        b.skip(3)

    def request(url, method="GET", headers=None, body=None, file=None):
        params = {"WFURL": url, "WFHTTPMethod": method}
        if headers:
            params.update(WFHTTPHeaders=field(headers), ShowHeaders=True, Advanced=True)
        if body is not None:
            params.update(WFHTTPBodyType="JSON", WFJSONValues=field(body), Advanced=True)
        if file is not None:
            params.update(WFHTTPBodyType="File", WFRequestVariable=attachment(file), Advanced=True)
        return b.add("downloadurl", "Contents of URL", **params)

    def load(label):
        if simulator:
            payload = request(text(f"{base}/_fixture/￼-{label}.txt", prefix))
            return b.val(text("￼", payload))
        # A file that is not there yet (first run) gives nothing; the run goes on.
        file = b.add("documentpicker.open", "File", WFFile=LOCAL_FILES, WFGetFilePath=f"{FOLDER}/{label}.txt",
                     WFShowFilePicker=False, WFFileErrorIfNotFound=False)
        name = f"file:{label}"
        b.assign(name, "—")
        with b.when(file):
            b.assign(name, text("￼", file))
        return variable(name)

    def persist(label, value, ext="txt", raw=False):
        body = value if raw else b.val(value)
        if simulator:
            b.add("downloadurl", WFURL=text(f"{base}/_fixture/￼-{label}.{ext}", prefix),
                  WFHTTPMethod="POST", WFHTTPBodyType="File", WFRequestVariable=attachment(body))
            return
        if raw:
            # The picture itself (one site): saved here, it cannot travel as text.
            named = b.add("setitemname", "Renamed Item", WFInput=attachment(body), WFName=f"{label}.{ext}")
            b.add("documentpicker.save", WFInput=attachment(named), WFAskWhereToSave=False, WFFolder=LOCAL_FILES,
                  WFFileDestinationPath=f"{FOLDER}/{label}.{ext}", WFSaveFileOverwrite=True)
            return
        # Text: handed to this shortcut's own entrance, where the one Save File action is (see
        # WRITE). r7.4's Set Name and Save File stood here.
        b.skip(2)
        with b.added("r7.5-write"):
            order = b.add("urlencode", "URL Encoded Text", WFInput=text(f"￼\n{label}.{ext}\n￼", variable("写钥"), body), WFEncodeMode="Encode")
            b.add("runworkflow", WFWorkflow={"isSelf": True, "workflowIdentifier": SELF, "workflowName": name}, WFWorkflowName=name,
                  WFInput=attachment(b.val(text("keepessence-write:￼", order))))

    def load_screen():
        if simulator:
            return request(text(f"{base}/_fixture/￼-screen.jpg", prefix))
        return b.add("documentpicker.open", "File", WFFile=LOCAL_FILES, WFGetFilePath=f"{FOLDER}/screen.jpg",
                     WFShowFilePicker=False, WFFileErrorIfNotFound=False)

    def stage(*parts):
        """Debug only: one more line in the run's redacted stage list. Never a URL, a picture,
        the clipboard, a code, a credential or a request body; only fixed words and codes."""
        if debug:
            b.assign("过程", compose(variable("过程"), "\n", *parts))

    def source(code):
        """Where this save comes from: the code goes into the pending save, the words are shown."""
        b.assign("来源", SOURCES[code])
        b.assign("来源码", code)

    def record(code, retry):
        """The redacted last-result record, readable after the fact (notifications off, iOS
        stopped the run). Codes only."""
        persist("last", compose(f"KE3L\n指令：{name} {revision}\n时间：", variable("时间"), "\n入口：", variable("入口"),
                                "\n来源：", variable("来源"), "\n续跑：", variable("续跑"), "\n预设：", variable("预设显示"), "\n种类：",
                                variable("种类"), "\n结果：", code, f"\n再运行会接着这次存入：{retry}"))

    def show(code, retry, body):
        if debug:
            b.add("alert", WFAlertActionTitle=DEBUG_NAME, WFAlertActionCancelButtonShown=False,
                  WFAlertActionMessage=compose(variable("过程"), "\n来源：", variable("来源"), "\n结果：", code,
                                               f"\n再运行会接着这次存入：{retry}",
                                               *(("\n提示：", body) if body is not None else ()),
                                               "\n\n本次之前的上次结果\n", variable("上次")))
        elif body is not None:
            b.notice(compose(body))

    def cut_point(code):
        """Before a request iOS can cut off (no connection, the run stopped): the record already
        says where this run is and that a rerun continues it, so the old result never stands in
        for this run. The pending save and the operation key are written before any of these."""
        record(code, "是")
        stage("记下本次进行到：", code)

    def stop(code, body, retry="是"):
        """Exit that keeps the pending save, the picture and the operation key (unless nothing
        was journaled yet, retry="否"). Always visible: a notification, or the Debug alert."""
        record(code, retry)
        show(code, retry, body)
        b.add("exit")

    def finish(code, body):
        """The save is over and will not be retried: Core's receipt, Core's final no, or a
        picture that can no longer be read. The pending save is cleared and, for a screen, the
        picture is overwritten, so nothing is replayed and no screenshot stays on the phone.
        body None: Silent shows nothing (success)."""
        show(code, "否", body)
        record(code, "否")
        persist("pending", "—")
        with b.when(variable("种类"), 4, "image"):
            persist("screen", "—", "jpg")
        b.add("exit")

    auth = {"Authorization": text("Bearer ￼", variable("凭据")), "Accept-Language": "zh"}
    max_link = WEB_LINK.replace(r"\A", r"\A(?=[\s\S]{1,2000}\z)", 1)

    def clipboard_link():
        """Preset 剪贴板 only. No link: one notice, nothing sent, and not the screen instead."""
        source("clipboard")
        clip = b.replace(b.add("getclipboard", "Clipboard"), r"\A\s+|\s+\z", "")
        with b.when(b.match(clip, max_link), 101):
            stop("no_clipboard_link", NO_CLIP_LINK, "否")
        b.set("网页链接", clip)
        b.assign("种类", "link")
        stage("剪贴板：有网页链接")

    def ask():
        """Preset 询问 only: r6.2's choice (actions 74, 83 and 91 there), word for word."""
        b.assign("来源", "询问")
        clip = b.replace(b.add("getclipboard", "Clipboard"), r"\A\s+|\s+\z", "")
        b.assign("剪贴板链接", "—")
        with b.when(b.match(clip, max_link)):
            b.set("剪贴板链接", clip)
        with b.when(variable("剪贴板链接"), 4, "—") as has_link:
            with b.menu("存入 KeepEssence", [MENU_SCREEN, MENU_CANCEL]) as case:
                case(MENU_SCREEN)
                b.assign("种类", "image")
                source("ask_screen")
                case(MENU_CANCEL)
                b.add("exit")
            has_link()
            with b.menu(text("存入 KeepEssence\n剪贴板链接：\ufffc", variable("剪贴板链接")),
                        [MENU_LINK, MENU_SCREEN, MENU_CANCEL]) as case:
                case(MENU_LINK)
                b.assign("网页链接", text("\ufffc", variable("剪贴板链接")))
                b.assign("种类", "link")
                source("ask_link")
                case(MENU_SCREEN)
                b.assign("种类", "image")
                source("ask_screen")
                case(MENU_CANCEL)
                b.add("exit")

    # Debug: the record of the run before this one, shown at the end. Read before this run
    # writes its own.
    b.assign("上次", "没有记录")
    if debug:
        last = load("last")
        with b.when(b.match(last, r"\AKE3L\n")):
            b.set("上次", b.replace(last, r"\AKE3L\n", ""))
    stage("预设：", variable("预设显示"))
    b.assign("授权回跳", "0")
    with b.when(INPUT):
        b.assign("入口", "分享或屏幕内容")
        action_input = b.val(text("￼", INPUT))
        with b.when(b.match(action_input, resume)):
            b.assign("授权回跳", "1")
            b.assign("入口", "授权回跳")
            b.extract("回跳短码", action_input, resume)
    stage("入口：", variable("入口"))
    # 种类: what this run saves. link = a web address, image = the screen taken above.
    b.assign("网页链接", "—")
    pending = load("pending")
    # r7.2 records carry the source of the save they continue; a rerun takes it over, so a
    # clipboard link already saved is said again after a lost receipt or a first approval.
    with b.when(b.match(pending, PENDING_SOURCED)):
        b.assign("种类", "link")
        b.extract("操作键", pending, PENDING_SOURCED)
        b.extract("来源码", pending, PENDING_SOURCED, 2)
        b.extract("网页链接", pending, PENDING_SOURCED, 3)
    with b.when(b.match(pending, PENDING_IMAGE_SOURCED)):
        b.assign("种类", "image")
        b.extract("操作键", pending, PENDING_IMAGE_SOURCED)
        b.extract("来源码", pending, PENDING_IMAGE_SOURCED, 2)
    for code, words in SOURCES.items():
        with b.when(variable("来源码"), 4, code):
            b.assign("来源", words)
    # r5–r7.1 records: continued with the same key; their source is unknown.
    with b.when(b.match(pending, PENDING)):
        b.assign("来源", LEGACY_SOURCE)
        b.assign("种类", "link")
        b.extract("操作键", pending, PENDING)
        b.extract("网页链接", pending, PENDING, 2)
    with b.when(b.match(pending, PENDING_IMAGE)):
        b.assign("来源", LEGACY_SOURCE)
        b.assign("种类", "image")
        b.extract("操作键", pending, PENDING_IMAGE)
    with b.when(variable("种类"), 5, "—"):
        b.assign("续跑", "是")
    stage("接着上次未确认的存入：", variable("种类"), "；原来源：", variable("来源"))
    # The screen is taken only for a new save (KE QA web#74 c7346564342, #132 c7346586113):
    # after the pending save is read, so continuing one, or Debug's read-only look and 取消,
    # takes no screenshot. Still before anything can draw on it (a menu, a notification, the
    # paste permission): only file reads come before. iOS handed over nothing, preset not 剪贴板.
    with b.when(variable("种类"), 4, "—"):
        with b.when(INPUT) as nothing_given:
            nothing_given()
            with b.when(variable("无网址时"), 5, "剪贴板"):
                b.set("画面", b.add("takescreenshot", "Screenshot"))
    if debug:
        # Read-only look before anything is sent: an unfinished save from either shortcut is
        # shown with its record while still offline. 取消 stops here and changes nothing; 好
        # continues it with the same operation key. Not on the approval run-back.
        with b.when(variable("种类"), 5, "—"):
            with b.when(variable("授权回跳"), 4, "0"):
                b.add("alert", WFAlertActionTitle=DEBUG_NAME, WFAlertActionCancelButtonShown=True,
                      WFAlertActionMessage=compose("有一次存入还没确认（", variable("种类"), "），这次会用同一编号接着存。\n点「取消」只看不存。\n\n上次结果\n",
                                                   variable("上次")))
    with b.when(variable("种类"), 5, "—") as new:
        # A save without a receipt is finished first, with its own operation key.
        with b.when(INPUT):
            with b.when(variable("授权回跳"), 4, "0"):
                incoming = b.replace(INPUT, r"\A\s+|\s+\z", "")
                with b.when(incoming, 5, text("￼", variable("网页链接"))):
                    stop("busy", BUSY)
        new()
        with b.when(variable("授权回跳"), 4, "1"):
            # The approval page can be revisited. A stale callback must not create a second
            # operation, pick up the clipboard, or overwrite the last result.
            b.add("exit")
        with b.when(INPUT) as nothing_shared:
            # iOS handed over a URL or Safari's page: saved as a link, without asking.
            link = b.replace(INPUT, r"\A\s+|\s+\z", "")
            with b.when(b.match(link, max_link), 101):
                stop("not_a_web_link", NO_LINK, "否")
            b.set("网页链接", link)
            b.assign("种类", "link")
            # Shortcuts cannot tell the share sheet from on-screen content: both are this input.
            source("share")
            nothing_shared()
            # No URL from iOS: the preset decides, the same in both shortcuts. Only 剪贴板 and
            # 询问 read the clipboard; only 询问 shows a menu.
            with b.when(variable("无网址时"), 4, "剪贴板") as not_clipboard:
                clipboard_link()
                not_clipboard()
                with b.when(variable("无网址时"), 4, "询问") as screen:
                    ask()
                    screen()
                    b.assign("种类", "image")
                    source("screen")
        stage("来源：", variable("来源"), "；本次种类：", variable("种类"))
        raw = [b.add("number.random", "Random Number", WFRandomNumberMinimum=100000000,
                     WFRandomNumberMaximum=999999999) for _ in range(3)]
        # Numeric interpolation is locale-dependent; a unique text key only needs
        # the underlying digits. Keep the operation key unchanged after journaling.
        key = b.replace(b.val(text("￼￼￼", *raw)), r"[^0-9]", "")
        with b.when(b.match(key, rf"\A{OPERATION}\z"), 101):
            stop("key_failed", KEY_FAILED, "否")
        b.set("操作键", key)
        with b.when(variable("种类"), 4, "image") as journal_link:
            with b.when(variable("画面"), 101):
                stop("no_screen", NO_SCREEN, "否")
            # A JPEG keeps a full-screen capture well under Core's 3 MB limit.
            jpeg = b.add("image.convert", "Converted Image", WFInput=attachment(variable("画面")),
                         WFImageFormat="JPEG", WFImageCompressionQuality=0.7, WFImagePreserveMetadata=False)
            with b.when(jpeg, 101):
                stop("no_screen", NO_SCREEN, "否")
            # The screen is kept until its receipt arrives, so a first approval or a lost
            # receipt continues with the same picture and the same key.
            persist("screen", jpeg, "jpg", raw=True)
            persist("pending", text("KE3J\n￼\n￼", key, variable("来源码")))
            journal_link()
            persist("pending", text("KE3Q\n￼\n￼\n￼", key, variable("来源码"), variable("网页链接")))
        stage("已记下待存（同一编号可重放）")

    credential = load("device")
    b.assign("凭据", "—")
    with b.when(b.match(credential, CREDENTIAL)) as no_credential:
        b.extract("凭据", credential, CREDENTIAL)
        stage("授权：已有")
        with b.when(variable("授权回跳"), 4, "1"):
            b.add("exit")
        no_credential()
        stage("授权：没有")

    def get_poll():
        response = request(text(f"{base}/v1/device-codes/￼", variable("短码")),
                           headers={"Authorization": text("Bearer ￼", variable("配对秘密"))})
        return b.val(text("￼", response))

    with b.repeat(2):
        with b.when(variable("凭据"), 4, "—"):
            pair = load("approval")
            with b.when(variable("授权回跳"), 4, "1"):
                with b.when(b.match(pair, PAIR), 101):
                    b.add("exit")
            b.assign("重新申请", "1")
            b.assign("打开批准页", "1")
            with b.when(b.match(pair, PAIR)):
                b.extract("短码", pair, PAIR)
                b.extract("配对秘密", pair, PAIR, 2)
                with b.when(variable("授权回跳"), 4, "1"):
                    with b.when(variable("短码"), 5, text("￼", variable("回跳短码"))):
                        b.add("exit")
                cut_point("unconfirmed_pair_check")
                fetched = get_poll()
                with b.when(b.match(fetched, json_string("credential", TOKEN))) as unapproved:
                    b.extract("凭据", fetched, json_string("credential", TOKEN))
                    b.assign("重新申请", "0")
                    b.assign("打开批准页", "0")
                    stage("授权：刚批准，已领取")
                    unapproved()
                    with b.when(variable("授权回跳"), 4, "1"):
                        stop("pair_pending", PAIR_RETRY.format(name=name))
                    with b.when(b.match(fetched, result("pending"))) as not_pending:
                        b.assign("重新申请", "0")
                        not_pending()
                        # An expired or consumed code can be replaced. Keep a still
                        # valid code after transport or service failure.
                        expired = b.match(fetched, error("gone") + "|" + result("denied"))
                        with b.when(expired, 101):
                            stop("pair_pending", PAIR_RETRY.format(name=name))

            with b.when(variable("重新申请"), 4, "1"):
                cut_point("unconfirmed_pair_request")
                created = request(f"{base}/v1/device-codes", "POST", body={
                    "device_name": "KeepEssence iPhone 快捷指令", "client": "shortcut", "requested_tier": "save"
                })
                pair_reply = b.val(text("￼", created))
                code = json_string("code", CODE)
                secret = json_string("poll_secret", POLL_SECRET)
                with b.when(b.match(pair_reply, code), 101):
                    stop("pair_unavailable", "暂时无法申请 KeepEssence 授权。请稍后再运行一次。")
                with b.when(b.match(pair_reply, secret), 101):
                    stop("pair_unavailable", "暂时无法申请 KeepEssence 授权。请稍后再运行一次。")
                b.extract("短码", pair_reply, code)
                b.extract("配对秘密", pair_reply, secret)
                persist("approval", text("KE3A\n￼\n￼", variable("短码"), variable("配对秘密")))

            with b.when(variable("打开批准页"), 4, "1"):
                # First use or a revoked credential: the only place a run leaves the source app.
                # Each shortcut sends its own name; the page runs back only names on its
                # allowlist (src/i18n/shortcut.ts), so Debug is run back as Debug.
                record("awaiting_approval", "是")
                stage("授权：打开授权页")
                # r7.3: the second half names the preset in effect; 无网址时 is normalised, so
                # an invalid preset reads as 画面.
                with b.added("r7.3-auth"):
                    b.assign("授权预设说明", AUTH_PRESET["画面"])
                    for preset in PRESETS[1:]:
                        with b.when(variable("无网址时"), 4, preset):
                            b.assign("授权预设说明", AUTH_PRESET[preset])
                b.add("alert", WFAlertActionTitle="授权存入 KeepEssence",
                      WFAlertActionMessage=compose(AUTH, variable("授权预设说明")),
                      WFAlertActionCancelButtonShown=True)
                b.add("openurl", WFInput=text(f"{base}/approve?code=￼&from=shortcut&name={name_q}", variable("短码")))
                b.add("exit")
            with b.when(variable("凭据"), 4, "—"):
                stop("pair_pending", PAIR_RETRY.format(name=name))
            persist("device", text("KE3D\n￼", variable("凭据")))
            persist("approval", "—")

        # The screen goes through Core's asset upload first: announce size and SHA-256, PUT the
        # bytes to the signed address, complete. Same bytes already stored: nothing is uploaded.
        # Over quota: nothing is uploaded and the item is still saved; Core then says so.
        with b.when(variable("种类"), 4, "image"):
            screen = load_screen()
            with b.when(screen, 101):
                # The picture is gone (or unreadable for good): nothing left to replay.
                finish("no_screen", NO_SCREEN)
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
            with b.when(b.match(size, r"\A[1-9][0-9]{0,9}\z"), 101):
                stop("screen_unreadable", SCREEN_UNREADABLE)
            with b.when(b.match(sha, SHA256), 101):
                stop("screen_unreadable", SCREEN_UNREADABLE)
            cut_point("unconfirmed_asset_request")
            asked = request(f"{base}/v1/assets", "POST", headers=auth, body={
                "sha256": text("￼", sha), "bytes": Number(text("￼", size)), "content_type": "image/jpeg",
            })
            ask = b.val(text("￼", asked))
            with b.when(b.match(ask, error("unauthorized"))) as authorized:
                persist("device", "—")
                b.assign("凭据", "—")
                stage("附件申请：授权失效")
                authorized()
                with b.when(b.match(ask, error("too_large"))):
                    # Final: the same picture is always too large.
                    finish("too_large", SCREEN_TOO_LARGE)
                with b.when(b.match(ask, json_string("asset_id", ASSET)), 101):
                    stop("upload_unfinished", UPLOAD_RETRY.format(name=name))
                b.extract("资产", ask, json_string("asset_id", ASSET))
                stage("附件申请：已受理")
                with b.when(b.match(ask, result("upload"))):
                    # Read the address as JSON, not as text: "https:\/\/…" and "…&…" are the
                    # same address as "https://…&…", and a regex over the raw text only sees one.
                    # The decoded value still has to be one plain http(s) address.
                    answer = b.add("detect.dictionary", "Dictionary", WFInput=attachment(ask))
                    found = b.add("getvalueforkey", "Dictionary Value", WFInput=attachment(answer),
                                  WFGetDictionaryValueType="Value", WFDictionaryKey="upload_url")
                    upload_url = b.val(text("￼", found))
                    with b.when(b.match(upload_url, rf"\A{UPLOAD_URL}\z"), 101):
                        stop("upload_unfinished", UPLOAD_RETRY.format(name=name))
                    cut_point("unconfirmed_upload")
                    put = request(text("￼", upload_url), "PUT", headers={"Content-Type": "image/jpeg"}, file=screen)
                    # Success is an empty 204; Core answers every failure with an error object.
                    with b.when(b.match(b.val(text("￼", put)), r'"error"\s*:')):
                        stop("upload_unfinished", UPLOAD_RETRY.format(name=name))
                    cut_point("unconfirmed_asset_complete")
                    done = request(text(f"{base}/v1/assets/￼/complete", variable("资产")), "POST", headers=auth)
                    with b.when(b.match(b.val(text("￼", done)), r'"error"\s*:')):
                        stop("upload_unfinished", UPLOAD_RETRY.format(name=name))
                    stage("附件：已上传")

        with b.when(variable("凭据"), 5, "—"):
            headers = {**auth, "Idempotency-Key": text("￼", variable("操作键"))}
            # If iOS stops the run from here on (connection lost, run cut short), the record
            # already says the save is unconfirmed and that a rerun continues it.
            record("sent_unconfirmed", "是")
            stage("存入请求：已发出")
            with b.when(variable("种类"), 4, "image") as as_link:
                sent = request(f"{base}/v1/items", "POST", headers=headers, body={
                    "kind": "image", "asset_id": text("￼", variable("资产")), "entry": "ios-shortcut"})
                b.assign("回执原文", text("￼", sent))
                as_link()
                sent = request(f"{base}/v1/items", "POST", headers=headers, body={
                    "kind": "link", "url": text("￼", variable("网页链接")), "entry": "ios-shortcut"})
                b.assign("回执原文", text("￼", sent))
            receipt = b.val(text("￼", variable("回执原文")))
            with b.when(b.match(receipt, error("unauthorized"))) as answered:
                persist("device", "—")
                b.assign("凭据", "—")
                stage("存入请求：授权失效")
                answered()
                with b.when(b.match(receipt, error("bad_request"))):
                    # Final: Core refused this save; a replay would get the same answer.
                    finish("refused", REFUSED)
                b.assign("回执", "—")
                b.assign("结果码", "—")
                # Require both an outcome and a real item ID. HTTP status alone
                # cannot distinguish a proxy page from a Core result in Shortcuts.
                # A replay of a lost receipt (same key) returns the first answer.
                if debug:
                    # Debug line: Core's status and message_key, and only the last 6 characters
                    # of item_id.
                    for label, key, pattern in (("status", "status", r"[a-z_]+"), ("message_key", "message_key", r"[a-z_]+")):
                        b.assign(label, "—")
                        with b.when(b.match(receipt, json_string(key, pattern))):
                            b.extract(label, receipt, json_string(key, pattern))
                    tail = rf'\A[\s\S]*?(?<!\\)"item_id"\s*:\s*"itm_[A-Za-z0-9_-]*?([A-Za-z0-9_-]{{6}})"[\s\S]*\z'
                    b.assign("条目尾号", "—")
                    with b.when(b.match(receipt, tail)):
                        b.extract("条目尾号", receipt, tail)
                    stage("Core：status=", variable("status"), " message_key=", variable("message_key"),
                          " item_id 末 6 位=", variable("条目尾号"))
                with b.when(b.match(receipt, json_string("item_id", r"itm_[A-Za-z0-9_-]+"))):
                    with b.when(variable("种类"), 4, "image") as link_receipt:
                        with b.when(b.match(receipt, result("saved"))):
                            b.assign("回执", IMAGE_SAVED)
                            b.assign("结果码", "saved")
                            with b.when(b.match(receipt, json_string("message_key", "saved_image_skipped_quota"))):
                                b.assign("回执", IMAGE_QUOTA)
                                b.assign("结果码", "saved_without_image_quota")
                        with b.when(b.match(receipt, result("duplicate"))):
                            b.assign("回执", IMAGE_DUPLICATE)
                            b.assign("结果码", "duplicate")
                        link_receipt()
                        with b.when(b.match(receipt, result("saved"))):
                            b.assign("回执", SAVED)
                            b.assign("结果码", "saved")
                        with b.when(b.match(receipt, result("duplicate"))):
                            b.assign("回执", DUPLICATE)
                            b.assign("结果码", "duplicate")
                            # Also on a rerun: the source comes from the pending save.
                            with b.when(variable("来源码"), 4, "clipboard"):
                                b.assign("回执", CLIP_DUPLICATE)
                with b.when(variable("结果码"), 4, "—"):
                    stop("no_receipt", RETRY.format(name=name))
                if debug:
                    finish(variable("结果码"), variable("回执"))
                else:
                    # Release: a full success or a duplicate says nothing. A partial save says what
                    # is missing, a clipboard link already saved says so, and the run that
                    # completes the first approval says it once, with the receipt (so a clipboard
                    # link already saved is still said). One notice at most.
                    b.assign("提示", "—")
                    with b.when(variable("结果码"), 4, "saved_without_image_quota"):
                        b.assign("提示", compose(variable("回执")))
                    with b.when(variable("回执"), 4, CLIP_DUPLICATE):
                        b.assign("提示", compose(variable("回执")))
                    with b.when(variable("授权回跳"), 4, "1"):
                        b.assign("提示", compose(PAIRED, variable("回执")))
                    with b.when(variable("提示"), 5, "—") as quiet:
                        finish(variable("结果码"), variable("提示"))
                        quiet()
                        finish(variable("结果码"), None)
    stop("pair_pending", PAIR_RETRY.format(name=name))
    b.add("nothing")
    icon = 4282601983 if debug else 4292093695
    return {
        "WFWorkflowClientVersion": "2607.1.3",
        "WFWorkflowMinimumClientVersion": 900,
        "WFWorkflowMinimumClientVersionString": "900",
        "WFWorkflowIcon": {"WFWorkflowIconStartColor": icon, "WFWorkflowIconGlyphNumber": 59511},
        # r7.5: nothing is asked on import (on iOS 27.0 the question page's Add Shortcut did not
        # respond); the preset is the first line and starts as 画面.
        "WFWorkflowImportQuestions": [],
        "WFWorkflowTypes": ["ActionExtension", "ReceivesOnScreenContent"],
        "WFWorkflowInputContentItemClasses": ["WFURLContentItem", "WFSafariWebPageContentItem"],
        "WFWorkflowHasShortcutInputVariables": True,
        "WFWorkflowOutputContentItemClasses": [],
        "WFWorkflowHasOutputFallback": False,
        "WFWorkflowActions": b.actions,
    }


# https://keepessence.app/ios/latest.json says which signed pair is in public/ios. The install page
# reads it, and from r8 the shortcut's own update check. The date and the notes are written here by
# hand with each revision; the sizes and SHA-256 are always read from the signed files themselves.
# The iCloud share link is the one thing nothing here can work out: a person copies it in Shortcuts
# ("Copy iCloud Link") and puts it in ios/icloud-link.txt; with no such file latest.json has no `icloud`.
LATEST_SCHEMA = 1
ICLOUD_LINK = Path(__file__).with_name("icloud-link.txt")
ICLOUD = r"https://www\.icloud\.com/shortcuts/[0-9A-Za-z]+"
RELEASED = "2026-12-05"
NOTES = {
    "zh": ["没开 iCloud 云盘的手机上也能用了。"],
    "en": ["Works on phones without iCloud Drive too."],
}


def sequence(revision):
    """r7.4 → 704, r8 → 800 (major × 100 + minor). Newer and older are told apart by this number
    alone, so it only ever goes up; the minor part stays below 100 to keep it that way."""
    parts = re.fullmatch(r"r([1-9][0-9]*)(?:\.([0-9]{1,2}))?", revision)
    if not parts:
        raise ValueError(f"{revision!r} is not a revision like r7.4 or r8")
    return int(parts[1]) * 100 + int(parts[2] or 0)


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
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--revision", choices=(REVISION,), default=REVISION)
    parser.add_argument("--variant", choices=("release", "silent", "debug"), default="release",
                        help=f"release (silent is the same): 「{RELEASE_NAME}」, the daily one; debug: 「{DEBUG_NAME}」")
    parser.add_argument("--origin", default=PRODUCTION, help="HTTPS origin of the approved KeepEssence environment")
    parser.add_argument("--simulator-fixture", action="store_true", help="Test-only loopback transport and temporary state")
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
        if args.variant != "release" or args.origin != PRODUCTION or args.simulator_fixture:
            parser.error("--latest describes the signed pair as it is; it takes no --variant, --origin or --simulator-fixture")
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
    if args.simulator_fixture and args.origin != PRODUCTION:
        parser.error("--simulator-fixture always uses its own loopback origin")
    variant = "release" if args.variant == "silent" else args.variant
    workflow = build(args.simulator_fixture, args.revision, args.origin.rstrip("/"), variant)
    args.output.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
