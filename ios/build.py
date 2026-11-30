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
the same address (escaped slashes, \\u escapes) gives the same PUT; the address check stays."""
import argparse
from contextlib import contextmanager
from pathlib import Path
import plistlib
import uuid
from urllib.parse import urlsplit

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
# Percent-encoded once; the Web page only runs back names that match its own allowlist.
RELEASE_NAME_Q = "%E5%AD%98%E5%85%A5%20KeepEssence"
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
RETRY = "未收到存入回执。请再运行一次，继续这次存入。"
KEY_FAILED = "系统未能生成这次存入的编号。请再运行一次。"
REFUSED = "KeepEssence 拒绝了这次存入，没有存。"
NO_LINK = "分享来的不是公开的网页链接，没有存入。"
NO_SCREEN = "没拿到当前画面，没有存入。请再轻点两下背面试一次。"
SCREEN_UNREADABLE = "没读出当前画面的大小或校验值，没有存入。请再运行一次。"
SCREEN_TOO_LARGE = "当前画面超过 3 MB，没有存入。"
UPLOAD_RETRY = "当前画面没传完。请再运行一次「存入 KeepEssence」接着存这张图。"
BUSY = "还有一次存入没收到回执。请先在「快捷指令」里运行一次本指令，再分享这条链接。"
AUTH = "第一次使用或原授权已失效。请在浏览器登录并允许「仅存入」，允许后会自动回到「快捷指令」把刚才的内容存入。之后存入都留在原 App。"
PAIR_RETRY = "授权还未完成。在浏览器允许后，回到「快捷指令」再运行一次「存入 KeepEssence」即可接着存入。"
MENU_LINK = "存剪贴板链接"
MENU_SCREEN = "存当前画面"
MENU_CANCEL = "取消"

TOKEN = r"kd_[A-Za-z0-9_-]{43}"
POLL_SECRET = r"kp_[A-Za-z0-9_-]{43}"
CODE = r"[A-HJ-NP-Z2-9]{3}-[A-HJ-NP-Z2-9]{3}"
OPERATION = r"[0-9]{27}"
LINK = WEB_LINK.removeprefix(r"(?i)\A").removesuffix(r"\z")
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

    def uid(self, key):
        return str(uuid.uuid5(uuid.NAMESPACE_URL, f"keepessence/capture-{self.revision}/{len(self.actions)}/{key}")).upper()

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


def build(simulator=False, revision="r6.2", origin=PRODUCTION):
    b = Shortcut(revision)
    base = SIMULATOR if simulator else origin
    # The Web approval page (web PR for internal-qa#132) runs the shortcut back with this text.
    resume = rf"\Akeepessence-approve:({CODE})\z"
    b.add("comment", WFCommentActionText=f"KeepEssence iPhone {revision}（internal-qa#132）。没有分享内容时先截屏，再让用户选：存剪贴板链接、存当前画面或取消。短码只用于批准，仅存入的凭据由设备在运行时领取。")
    # The screen is taken first, before anything can draw on it (the menu, a notification, the
    # paste permission). Only when iOS handed over nothing: a shared link, Safari's page and the
    # approval callback never need it. It is used only if the user picks 「存当前画面」.
    with b.when(INPUT) as nothing_given:
        nothing_given()
        b.set("画面", b.add("takescreenshot", "Screenshot"))
    # Simulator mode uses an ephemeral local state fixture because CoreSimulator
    # does not have the iPhone's iCloud Shortcuts folder. Never build it for a user.
    if simulator:
        prefix = b.val(f"ke-{STATE}-simulator")
    else:
        device = b.add("getdevicedetails", "Device Details", WFDeviceDetail="Device Name")
        safe_name = b.replace(device, r"[^\p{L}\p{N}._-]", "_")
        prefix = b.val(text(f"ke-{STATE}-\ufffc", safe_name))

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
        path = text(f"\ufffc-{label}.txt", prefix)
        if simulator:
            payload = request(text(f"{base}/_fixture/\ufffc-{label}.txt", prefix))
            return b.val(text("\ufffc", payload))
        file = b.add("documentpicker.open", "File", WFGetFilePath=path, WFShowFilePicker=False, WFFileErrorIfNotFound=False)
        name = f"file:{label}"
        b.assign(name, "—")
        with b.when(file):
            b.assign(name, text("\ufffc", file))
        return variable(name)

    def persist(label, value, ext="txt", raw=False):
        path = text(f"\ufffc-{label}.{ext}", prefix)
        body = value if raw else b.val(value)
        if simulator:
            b.add("downloadurl", WFURL=text(f"{base}/_fixture/\ufffc-{label}.{ext}", prefix),
                  WFHTTPMethod="POST", WFHTTPBodyType="File", WFRequestVariable=attachment(body))
            return
        named = b.add("setitemname", "Renamed Item", WFInput=attachment(body), WFName=path)
        b.add("documentpicker.save", WFInput=attachment(named), WFAskWhereToSave=False,
              WFFileDestinationPath=path, WFSaveFileOverwrite=True)

    def load_screen():
        if simulator:
            return request(text(f"{base}/_fixture/\ufffc-screen.jpg", prefix))
        return b.add("documentpicker.open", "File", WFGetFilePath=text("\ufffc-screen.jpg", prefix),
                     WFShowFilePicker=False, WFFileErrorIfNotFound=False)

    def finish(body):
        """The save is over and will not be retried: Core's receipt, Core's final no, or a
        picture that can no longer be read. The pending save is cleared and, for a screen, the
        picture is overwritten, so nothing is replayed and no screenshot stays on the phone.
        Every exit that can be retried calls stop() instead and keeps both, with the same key."""
        b.notice(body)
        persist("pending", "—")
        with b.when(variable("种类"), 4, "image"):
            persist("screen", "—", "jpg")
        b.add("exit")

    auth = {"Authorization": text("Bearer \ufffc", variable("凭据")), "Accept-Language": "zh"}
    max_link = WEB_LINK.replace(r"\A", r"\A(?=[\s\S]{1,2000}\z)", 1)

    b.assign("授权回跳", "0")
    with b.when(INPUT):
        action_input = b.val(text("\ufffc", INPUT))
        with b.when(b.match(action_input, resume)):
            b.assign("授权回跳", "1")
            b.extract("回跳短码", action_input, resume)
    # 种类: what this run saves. link = a web address, image = the screen taken above.
    b.assign("种类", "—")
    b.assign("网页链接", "—")
    pending = load("pending")
    with b.when(b.match(pending, PENDING)):
        b.assign("种类", "link")
        b.extract("操作键", pending, PENDING)
        b.extract("网页链接", pending, PENDING, 2)
    with b.when(b.match(pending, PENDING_IMAGE)):
        b.assign("种类", "image")
        b.extract("操作键", pending, PENDING_IMAGE)
    with b.when(variable("种类"), 5, "—") as new:
        # A save without a receipt is finished first, with its own operation key.
        with b.when(INPUT):
            with b.when(variable("授权回跳"), 4, "0"):
                incoming = b.replace(INPUT, r"\A\s+|\s+\z", "")
                with b.when(incoming, 5, text("\ufffc", variable("网页链接"))):
                    b.stop(BUSY)
        new()
        with b.when(variable("授权回跳"), 4, "1"):
            # The approval page can be revisited. A stale callback must not
            # create a second operation or pick up whatever is on the clipboard.
            b.add("exit")
        with b.when(INPUT) as nothing_shared:
            # iOS handed over a URL or Safari's page: saved as a link, without asking.
            link = b.replace(INPUT, r"\A\s+|\s+\z", "")
            with b.when(b.match(link, max_link), 101):
                b.stop(NO_LINK)
            b.set("网页链接", link)
            b.assign("种类", "link")
            nothing_shared()
            # Nothing handed over: the user chooses. Never the screen silently, and never the
            # clipboard in place of the screen.
            clip = b.replace(b.add("getclipboard", "Clipboard"), r"\A\s+|\s+\z", "")
            b.assign("剪贴板链接", "—")
            with b.when(b.match(clip, max_link)):
                b.set("剪贴板链接", clip)
            with b.when(variable("剪贴板链接"), 4, "—") as clipboard_link:
                with b.menu("存入 KeepEssence", [MENU_SCREEN, MENU_CANCEL]) as case:
                    case(MENU_SCREEN)
                    b.assign("种类", "image")
                    case(MENU_CANCEL)
                    b.add("exit")
                clipboard_link()
                with b.menu(text("存入 KeepEssence\n剪贴板链接：\ufffc", variable("剪贴板链接")),
                            [MENU_LINK, MENU_SCREEN, MENU_CANCEL]) as case:
                    case(MENU_LINK)
                    b.assign("网页链接", text("\ufffc", variable("剪贴板链接")))
                    b.assign("种类", "link")
                    case(MENU_SCREEN)
                    b.assign("种类", "image")
                    case(MENU_CANCEL)
                    b.add("exit")
        raw = [b.add("number.random", "Random Number", WFRandomNumberMinimum=100000000,
                     WFRandomNumberMaximum=999999999) for _ in range(3)]
        # Numeric interpolation is locale-dependent; a unique text key only needs
        # the underlying digits. Keep the operation key unchanged after journaling.
        key = b.replace(b.val(text("\ufffc\ufffc\ufffc", *raw)), r"[^0-9]", "")
        with b.when(b.match(key, rf"\A{OPERATION}\z"), 101):
            b.stop(KEY_FAILED)
        b.set("操作键", key)
        with b.when(variable("种类"), 4, "image") as journal_link:
            with b.when(variable("画面"), 101):
                b.stop(NO_SCREEN)
            # A JPEG keeps a full-screen capture well under Core's 3 MB limit.
            jpeg = b.add("image.convert", "Converted Image", WFInput=attachment(variable("画面")),
                         WFImageFormat="JPEG", WFImageCompressionQuality=0.7, WFImagePreserveMetadata=False)
            with b.when(jpeg, 101):
                b.stop(NO_SCREEN)
            # The screen is kept until its receipt arrives, so a first approval or a lost
            # receipt continues with the same picture and the same key.
            persist("screen", jpeg, "jpg", raw=True)
            persist("pending", text("KE3I\n\ufffc", key))
            journal_link()
            persist("pending", text("KE3P\n\ufffc\n\ufffc", key, variable("网页链接")))

    credential = load("device")
    b.assign("凭据", "—")
    with b.when(b.match(credential, CREDENTIAL)):
        b.extract("凭据", credential, CREDENTIAL)
        with b.when(variable("授权回跳"), 4, "1"):
            b.add("exit")

    def get_poll():
        response = request(text(f"{base}/v1/device-codes/\ufffc", variable("短码")),
                           headers={"Authorization": text("Bearer \ufffc", variable("配对秘密"))})
        return b.val(text("\ufffc", response))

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
                    with b.when(variable("短码"), 5, text("\ufffc", variable("回跳短码"))):
                        b.add("exit")
                fetched = get_poll()
                with b.when(b.match(fetched, json_string("credential", TOKEN))) as unapproved:
                    b.extract("凭据", fetched, json_string("credential", TOKEN))
                    b.assign("重新申请", "0")
                    b.assign("打开批准页", "0")
                    unapproved()
                    with b.when(variable("授权回跳"), 4, "1"):
                        b.stop(PAIR_RETRY)
                    with b.when(b.match(fetched, result("pending"))) as not_pending:
                        b.assign("重新申请", "0")
                        not_pending()
                        # An expired or consumed code can be replaced. Keep a still
                        # valid code after transport or service failure.
                        expired = b.match(fetched, error("gone") + "|" + result("denied"))
                        with b.when(expired, 101):
                            b.stop(PAIR_RETRY)

            with b.when(variable("重新申请"), 4, "1"):
                created = request(f"{base}/v1/device-codes", "POST", body={
                    "device_name": "KeepEssence iPhone 快捷指令", "client": "shortcut", "requested_tier": "save"
                })
                pair_reply = b.val(text("\ufffc", created))
                code = json_string("code", CODE)
                secret = json_string("poll_secret", POLL_SECRET)
                with b.when(b.match(pair_reply, code), 101):
                    b.stop("暂时无法申请 KeepEssence 授权。请稍后再运行一次。")
                with b.when(b.match(pair_reply, secret), 101):
                    b.stop("暂时无法申请 KeepEssence 授权。请稍后再运行一次。")
                b.extract("短码", pair_reply, code)
                b.extract("配对秘密", pair_reply, secret)
                persist("approval", text("KE3A\n\ufffc\n\ufffc", variable("短码"), variable("配对秘密")))

            with b.when(variable("打开批准页"), 4, "1"):
                b.add("alert", WFAlertActionTitle="授权存入 KeepEssence", WFAlertActionMessage=AUTH,
                      WFAlertActionCancelButtonShown=True)
                b.add("openurl", WFInput=text(f"{base}/approve?code=\ufffc&from=shortcut&name={RELEASE_NAME_Q}", variable("短码")))
                b.add("exit")
            with b.when(variable("凭据"), 4, "—"):
                b.stop(PAIR_RETRY)
            persist("device", text("KE3D\n\ufffc", variable("凭据")))
            persist("approval", "—")

        # The screen goes through Core's asset upload first: announce size and SHA-256, PUT the
        # bytes to the signed address, complete. Same bytes already stored: nothing is uploaded.
        # Over quota: nothing is uploaded and the item is still saved; Core then says so.
        with b.when(variable("种类"), 4, "image"):
            screen = load_screen()
            with b.when(screen, 101):
                # The picture is gone (or unreadable for good): nothing left to replay.
                finish(NO_SCREEN)
            details = b.add("properties.files", "File Size", WFInput=attachment(screen),
                            WFContentItemPropertyName="File Size")
            size_text = b.add("format.filesize", "Formatted File Size", WFFileSize=attachment(details),
                              WFFileSizeFormat="Bytes", WFFileSizeIncludeUnits=False)
            size = b.replace(size_text, r"[^0-9]", "")
            digest = b.add("hash", "Hash", WFInput=attachment(screen), WFHashType="SHA256")
            # Core wants lower-case hex. Plain replacements, so no case-change action is involved.
            sha = b.val(text("\ufffc", digest))
            for upper in "ABCDEF":
                sha = b.replace(sha, upper, upper.lower())
            with b.when(b.match(size, r"\A[1-9][0-9]{0,9}\z"), 101):
                b.stop(SCREEN_UNREADABLE)
            with b.when(b.match(sha, SHA256), 101):
                b.stop(SCREEN_UNREADABLE)
            asked = request(f"{base}/v1/assets", "POST", headers=auth, body={
                "sha256": text("\ufffc", sha), "bytes": Number(text("\ufffc", size)), "content_type": "image/jpeg",
            })
            ask = b.val(text("\ufffc", asked))
            with b.when(b.match(ask, error("unauthorized"))) as authorized:
                persist("device", "—")
                b.assign("凭据", "—")
                authorized()
                with b.when(b.match(ask, error("too_large"))):
                    # Final: the same picture is always too large.
                    finish(SCREEN_TOO_LARGE)
                with b.when(b.match(ask, json_string("asset_id", ASSET)), 101):
                    b.stop(UPLOAD_RETRY)
                b.extract("资产", ask, json_string("asset_id", ASSET))
                with b.when(b.match(ask, result("upload"))):
                    # Read the address as JSON, not as text: "https:\/\/…" and "…&…" are the
                    # same address as "https://…&…", and a regex over the raw text only sees one.
                    # The decoded value still has to be one plain http(s) address.
                    answer = b.add("detect.dictionary", "Dictionary", WFInput=attachment(ask))
                    found = b.add("getvalueforkey", "Dictionary Value", WFInput=attachment(answer),
                                  WFGetDictionaryValueType="Value", WFDictionaryKey="upload_url")
                    upload_url = b.val(text("￼", found))
                    with b.when(b.match(upload_url, rf"\A{UPLOAD_URL}\z"), 101):
                        b.stop(UPLOAD_RETRY)
                    put = request(text("\ufffc", upload_url), "PUT", headers={"Content-Type": "image/jpeg"}, file=screen)
                    # Success is an empty 204; Core answers every failure with an error object.
                    with b.when(b.match(b.val(text("\ufffc", put)), r'"error"\s*:')):
                        b.stop(UPLOAD_RETRY)
                    done = request(text(f"{base}/v1/assets/\ufffc/complete", variable("资产")), "POST", headers=auth)
                    with b.when(b.match(b.val(text("\ufffc", done)), r'"error"\s*:')):
                        b.stop(UPLOAD_RETRY)

        with b.when(variable("凭据"), 5, "—"):
            headers = {**auth, "Idempotency-Key": text("\ufffc", variable("操作键"))}
            with b.when(variable("种类"), 4, "image") as as_link:
                sent = request(f"{base}/v1/items", "POST", headers=headers, body={
                    "kind": "image", "asset_id": text("\ufffc", variable("资产")), "entry": "ios-shortcut"})
                b.assign("回执原文", text("\ufffc", sent))
                as_link()
                sent = request(f"{base}/v1/items", "POST", headers=headers, body={
                    "kind": "link", "url": text("\ufffc", variable("网页链接")), "entry": "ios-shortcut"})
                b.assign("回执原文", text("\ufffc", sent))
            receipt = b.val(text("\ufffc", variable("回执原文")))
            with b.when(b.match(receipt, error("unauthorized"))) as answered:
                persist("device", "—")
                b.assign("凭据", "—")
                answered()
                with b.when(b.match(receipt, error("bad_request"))):
                    # Final: Core refused this save; a replay would get the same answer.
                    finish(REFUSED)
                b.assign("回执", "—")
                # Require both an outcome and a real item ID. HTTP status alone
                # cannot distinguish a proxy page from a Core result in Shortcuts.
                # A replay of a lost receipt (same key) returns the first answer.
                with b.when(b.match(receipt, json_string("item_id", r"itm_[A-Za-z0-9_-]+"))):
                    with b.when(variable("种类"), 4, "image") as link_receipt:
                        with b.when(b.match(receipt, result("saved"))):
                            b.assign("回执", IMAGE_SAVED)
                            with b.when(b.match(receipt, json_string("message_key", "saved_image_skipped_quota"))):
                                b.assign("回执", IMAGE_QUOTA)
                        with b.when(b.match(receipt, result("duplicate"))):
                            b.assign("回执", IMAGE_DUPLICATE)
                        link_receipt()
                        with b.when(b.match(receipt, result("saved"))):
                            b.assign("回执", SAVED)
                        with b.when(b.match(receipt, result("duplicate"))):
                            b.assign("回执", DUPLICATE)
                with b.when(variable("回执"), 4, "—"):
                    b.stop(RETRY)
                # The saved screen is not kept on the phone.
                finish(text("\ufffc", variable("回执")))
    b.stop(PAIR_RETRY)
    b.add("nothing")
    return {
        "WFWorkflowClientVersion": "2607.1.3",
        "WFWorkflowMinimumClientVersion": 900,
        "WFWorkflowMinimumClientVersionString": "900",
        "WFWorkflowIcon": {"WFWorkflowIconStartColor": 4292093695, "WFWorkflowIconGlyphNumber": 59511},
        "WFWorkflowImportQuestions": [],
        "WFWorkflowTypes": ["ActionExtension", "ReceivesOnScreenContent"],
        "WFWorkflowInputContentItemClasses": ["WFURLContentItem", "WFSafariWebPageContentItem"],
        "WFWorkflowHasShortcutInputVariables": True,
        "WFWorkflowOutputContentItemClasses": [],
        "WFWorkflowHasOutputFallback": False,
        "WFWorkflowActions": b.actions,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--revision", choices=("r6.2",), default="r6.2")
    parser.add_argument("--origin", default=PRODUCTION, help="HTTPS origin of the approved KeepEssence environment")
    parser.add_argument("--simulator-fixture", action="store_true", help="Test-only loopback transport and temporary state")
    args = parser.parse_args()
    parsed = urlsplit(args.origin)
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username is not None or parsed.password is not None or
            parsed.path not in ("", "/") or parsed.query or parsed.fragment or any(c.isspace() for c in args.origin)):
        parser.error("--origin must be an HTTPS origin with no account information, path, query or fragment")
    if args.simulator_fixture and args.origin != PRODUCTION:
        parser.error("--simulator-fixture always uses its own loopback origin")
    args.output.write_bytes(plistlib.dumps(build(args.simulator_fixture, args.revision, args.origin.rstrip("/")), fmt=plistlib.FMT_BINARY))
