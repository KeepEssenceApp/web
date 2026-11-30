#!/usr/bin/env python3
"""Build the link-only KeepEssence iPhone Shortcut (r5, internal-qa#132). No account information is an input.

r5 is r4 by the original tester, with: a stable release name (the Web approval page
runs the shortcut back by that name), a revision-free callback marker, and one entry tag."""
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
SAVED = "已存入 KeepEssence"
DUPLICATE = "这条链接已存过"
RETRY = "未收到存档回执。请再运行一次，继续这条链接。"
NO_LINK = "没拿到当前网页链接。请在原 App 点「分享 → 存入 KeepEssence」，或先复制链接再轻点两下背面。"
BUSY = "还有一条链接待确认。请先在「快捷指令」里运行本指令，再分享这条链接。"
AUTH = "第一次使用或原授权已失效。请在浏览器登录并允许「仅存入」，允许后会自动回到「快捷指令」把刚才的链接存入。之后存入都留在原 App。"
PAIR_RETRY = "授权还未完成。在浏览器允许后，回到「快捷指令」再运行一次「存入 KeepEssence」即可接着存入。"

TOKEN = r"kd_[A-Za-z0-9_-]{43}"
POLL_SECRET = r"kp_[A-Za-z0-9_-]{43}"
CODE = r"[A-HJ-NP-Z2-9]{3}-[A-HJ-NP-Z2-9]{3}"
OPERATION = r"[0-9]{27}"
LINK = WEB_LINK.removeprefix(r"(?i)\A").removesuffix(r"\z")
PENDING = rf"(?i)\AKE3P\n({OPERATION})\n({LINK})\z"
PAIR = rf"\AKE3A\n({CODE})\n({POLL_SECRET})\z"
CREDENTIAL = rf"\AKE3D\n({TOKEN})\z"


def text(template, *refs):
    positions = [len(template[:i].encode("utf-16-le")) // 2 for i, c in enumerate(template) if c == "\ufffc"]
    return {"Value": {"string": template, "attachmentsByRange": {
        f"{{{p}, 1}}": ref for p, ref in zip(positions, refs, strict=True)
    }}, "WFSerializationType": "WFTextTokenString"}


def field(values):
    return {"Value": {"WFDictionaryFieldValueItems": [
        {"WFItemType": 0, "WFKey": text(key), "WFValue": text(value) if isinstance(value, str) else value}
        for key, value in values.items()
    ]}, "WFSerializationType": "WFDictionaryFieldValue"}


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

    def notice(self, body):
        self.add("notification", WFNotificationActionBody=body, WFNotificationActionSound=False)

    def stop(self, body):
        self.notice(body)
        self.add("exit")


def build(simulator=False, revision="r5", origin=PRODUCTION):
    b = Shortcut(revision)
    base = SIMULATOR if simulator else origin
    # The Web approval page (web PR for internal-qa#132) runs the shortcut back with this text.
    resume = rf"\Akeepessence-approve:({CODE})\z"
    # Simulator mode uses an ephemeral local state fixture because CoreSimulator
    # does not have the iPhone's iCloud Shortcuts folder. Never build it for a user.
    if simulator:
        prefix = b.val(f"ke-{revision}-simulator")
    else:
        device = b.add("getdevicedetails", "Device Details", WFDeviceDetail="Device Name")
        safe_name = b.replace(device, r"[^\p{L}\p{N}._-]", "_")
        prefix = b.val(text(f"ke-{revision}-\ufffc", safe_name))

    def request(url, method="GET", headers=None, body=None):
        params = {"WFURL": url, "WFHTTPMethod": method}
        if headers:
            params.update(WFHTTPHeaders=field(headers), ShowHeaders=True, Advanced=True)
        if body is not None:
            params.update(WFHTTPBodyType="JSON", WFJSONValues=field(body), Advanced=True)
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

    def persist(label, value):
        path = text(f"\ufffc-{label}.txt", prefix)
        body = b.val(value)
        if simulator:
            b.add("downloadurl", WFURL=text(f"{base}/_fixture/\ufffc-{label}.txt", prefix),
                  WFHTTPMethod="POST", WFHTTPBodyType="File", WFRequestVariable=attachment(body))
            return
        named = b.add("setitemname", "Renamed Item", WFInput=attachment(body), WFName=path)
        b.add("documentpicker.save", WFInput=attachment(named), WFAskWhereToSave=False,
              WFFileDestinationPath=path, WFSaveFileOverwrite=True)

    b.add("comment", WFCommentActionText=f"KeepEssence iPhone {revision}（internal-qa#132）。来源：分享菜单或屏幕上的当前网页；没有时用剪贴板链接并先确认。短码只用于批准，仅存入的凭据由设备在运行时领取。")
    b.assign("授权回跳", "0")
    with b.when(INPUT):
        action_input = b.val(text("\ufffc", INPUT))
        with b.when(b.match(action_input, resume)):
            b.assign("授权回跳", "1")
            b.extract("回跳短码", action_input, resume)
    pending = load("pending")
    with b.when(b.match(pending, PENDING)) as new:
        b.extract("操作键", pending, PENDING)
        b.extract("网页链接", pending, PENDING, 2)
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
        with b.when(INPUT) as clipboard:
            b.assign("网页链接", text("\ufffc", INPUT))
            b.assign("入口", "share")
            clipboard()
            clip = b.add("getclipboard", "Clipboard")
            b.assign("网页链接", text("\ufffc", clip))
            b.assign("入口", "shortcut")
        link = b.replace(variable("网页链接"), r"\A\s+|\s+\z", "")
        max_link = WEB_LINK.replace(r"\A", r"\A(?=[\s\S]{1,2000}\z)", 1)
        with b.when(b.match(link, max_link), 101):
            b.stop(NO_LINK)
        b.set("网页链接", link)
        with b.when(variable("入口"), 4, "shortcut"):
            b.add("alert", WFAlertActionTitle="将剪贴板链接存入 KeepEssence？",
                  WFAlertActionMessage=text("\ufffc", link), WFAlertActionCancelButtonShown=True)
        random_number = "randomnumber" if revision == "r3" else "number.random"
        raw = [b.add(random_number, "Random Number", WFRandomNumberMinimum=100000000,
                     WFRandomNumberMaximum=999999999) for _ in range(3)]
        # Numeric interpolation is locale-dependent; a unique text key only needs
        # the underlying digits. Keep the operation key unchanged after journaling.
        key = b.replace(b.val(text("\ufffc\ufffc\ufffc", *raw)), r"[^0-9]", "")
        with b.when(b.match(key, rf"\A{OPERATION}\z"), 101):
            b.stop("系统未能生成存档编号。请再运行一次。")
        b.set("操作键", key)
        persist("pending", text("KE3P\n\ufffc\n\ufffc", key, link))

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

        response = request(f"{base}/v1/items", "POST", headers={
            "Authorization": text("Bearer \ufffc", variable("凭据")),
            "Idempotency-Key": text("\ufffc", variable("操作键")),
            "Accept-Language": "zh",
        }, body={"kind": "link", "url": text("\ufffc", variable("网页链接")), "entry": "ios-shortcut"})
        receipt = b.val(text("\ufffc", response))
        with b.when(b.match(receipt, error("unauthorized"))) as answered:
            persist("device", "—")
            b.assign("凭据", "—")
            answered()
            with b.when(b.match(receipt, error("bad_request"))):
                b.notice("KeepEssence 拒绝了这条链接。请核对链接后重新分享。")
                persist("pending", "—")
                b.add("exit")
            b.assign("回执", "—")
            # Require both an outcome and a real item ID. HTTP status alone
            # cannot distinguish a proxy page from a Core result in Shortcuts.
            with b.when(b.match(receipt, json_string("item_id", r"itm_[A-Za-z0-9_-]+"))):
                with b.when(b.match(receipt, result("saved"))):
                    b.assign("回执", SAVED)
                with b.when(b.match(receipt, result("duplicate"))):
                    b.assign("回执", DUPLICATE)
            with b.when(variable("回执"), 4, "—"):
                b.stop(RETRY)
            b.notice(text("\ufffc", variable("回执")))
            persist("pending", "—")
            b.add("exit")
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
    parser.add_argument("--revision", choices=("r5",), default="r5")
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
