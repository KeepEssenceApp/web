#!/usr/bin/env python3
"""「KE 诊 1」: a throw-away diagnostic shortcut for the 12 Pro (internal-qa#196, fifth window, 2026-12-15).
Never part of the product, never in public/ios, latest.json or a PR.

What it is: the FIRST-RUN branch of the public piece r8.3 (web main 26c3ff1, ios/build_public.py), action for
action and with the same parameters, in the same order and the same If nesting up to the clipboard read, with
ONE Show Notification after each step. The number on the last notification seen is the last step that came back.

What is different from r8.3, on purpose:
  * the file is `KE-diag-1-<device name>.txt` (iCloud Drive > Shortcuts), never `KeepEssence-save-code-…`;
  * what is written is the fixed word `KE-diag-1 ` followed by the clipboard text with every character taken
    out (so it still COMES FROM the clipboard, as in r8.3, but holds none of it);
  * the write is not behind "the clipboard holds a credential": it is done whatever the clipboard holds;
  * no request, no Open URL, nothing of the share-sheet branch or of the saving part (r8.3 actions 35-57,
    66-81, 91-521 are left out);
  * notifications are fixed words only: no device name, no clipboard text, no file text.

usage: make_diag.py <unsigned r8.3 piece> <out folder>"""
import copy
import hashlib
import plistlib
import re
import sys
import uuid
from pathlib import Path

R83_UNSIGNED_SHA256 = "34a81e5c520eb43bc574a68415d6a455fb8500246e23910f2959a2afd078e97b"
NAME = "KE 诊 1"
FILE_TEMPLATE = "KE-diag-1-￼.txt"
MARK = "KE-diag-1 "
PREFIX = "is.workflow.actions."
SECRET_LIKE = re.compile(r"kd_[A-Za-z0-9_-]{32,64}")
STEPS = 11


def new_id(key):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"keepessence/diag-1/{key}")).upper()


def text(template, *refs):
    """A text with references in it, as the Shortcuts editor writes one."""
    positions = [len(template[:i].encode("utf-16-le")) // 2 for i, c in enumerate(template) if c == "￼"]
    return {"Value": {"string": template, "attachmentsByRange": {
        f"{{{p}, 1}}": ref for p, ref in zip(positions, refs, strict=True)
    }}, "WFSerializationType": "WFTextTokenString"}


def attachment(ref):
    return {"Value": ref, "WFSerializationType": "WFTextTokenAttachment"}


class Diag:
    def __init__(self, real):
        self.real = real
        self.actions = []
        self.ids = {}          # r8.3 action / group id -> this piece's id
        self.count = 0
        self.marks = []
        for action in real:
            parameters = action["WFWorkflowActionParameters"]
            for key in ("UUID", "GroupingIdentifier"):
                if key in parameters:
                    self.ids.setdefault(parameters[key], new_id(f"r83/{parameters[key]}"))

    def renamed(self, value):
        if isinstance(value, dict):
            return {k: self.renamed(v) for k, v in value.items()}
        if isinstance(value, list):
            return [self.renamed(v) for v in value]
        if isinstance(value, str):
            return self.ids.get(value, value)
        return value

    def take(self, first, last=None):
        """r8.3's actions first..last as they are, under this piece's own ids."""
        for index in range(first, (first if last is None else last) + 1):
            self.actions.append(self.renamed(copy.deepcopy(self.real[index])))

    def out(self, index, name):
        """The output of r8.3's action `index`, as this piece knows it."""
        uid = self.real[index]["WFWorkflowActionParameters"]["UUID"]
        return {"Type": "ActionOutput", "OutputUUID": self.ids[uid], "OutputName": name}

    def add(self, action, output=None, **parameters):
        self.count += 1
        uid = new_id(f"new/{self.count}/{action}")
        self.actions.append({"WFWorkflowActionIdentifier": PREFIX + action,
                             "WFWorkflowActionParameters": {"UUID": uid, **parameters}})
        return {"Type": "ActionOutput", "OutputUUID": uid, "OutputName": output}

    def say(self, step, words):
        body = f"{step:02d}/{STEPS} {words}" if step is not None else f"岔路 {words}"
        self.marks.append(body)
        self.add("notification", WFNotificationActionTitle=NAME, WFNotificationActionBody=body,
                 WFNotificationActionSound=False)

    def when(self, ref, yes, no):
        """If `ref` has any value: yes(); otherwise: no()."""
        self.count += 1
        gid = new_id(f"new/{self.count}/if")
        self.add("conditional", GroupingIdentifier=gid, WFControlFlowMode=0, WFCondition=100,
                 WFInput={"Type": "Variable", "Variable": attachment(ref)})
        yes()
        self.add("conditional", GroupingIdentifier=gid, WFControlFlowMode=1)
        no()
        self.add("conditional", GroupingIdentifier=gid, WFControlFlowMode=2)


def build(real):
    d = Diag(real)
    names = [a["WFWorkflowActionIdentifier"].removeprefix(PREFIX) for a in real]
    # The places this script counts on in r8.3; a different build stops here.
    for index, name in {4: "text.match", 10: "getdevicedetails", 12: "gettext", 14: "documentpicker.open",
                        19: "gettext", 20: "comment", 29: "text.match", 34: "conditional", 58: "conditional",
                        59: "getclipboard", 60: "text.replace", 65: "text.match", 83: "setitemname",
                        84: "documentpicker.save", 88: "gettext", 89: "setclipboard"}.items():
        assert names[index] == name, (index, names[index], name)

    d.say(0, "开始")
    d.take(0, 4)                                   # the box (empty), trimmed, 盒 = 0, Match Text on it
    d.say(1, "第一格（空字）比对：过")
    d.take(5, 10)                                  # If … Otherwise, Get Device Details
    d.say(2, "取设备名：过")
    d.take(11, 14)                                 # the name made safe, the file name, 档, Get File
    d.say(3, "读文件：过")
    d.take(15, 17)                                 # the file as text, trimmed, 凭
    d.say(4, "文件转成字：过")
    d.take(18, 29)                                 # End If, Text(凭), the comment, 话 种类 来源 通, Match Text on it
    d.say(5, "对文件里的字做比对：过")
    d.take(30, 34)                                 # If matches … End If; If Shortcut Input has any value
    d.say(None, "有分享内容进来（这一趟不该有）")
    d.take(58, 59)                                 # Otherwise; Get Clipboard
    d.say(6, "读剪贴板：过")
    d.take(60, 65)                                 # trimmed, 码 = 0, 新 = 0, Match Text on it
    copied = d.out(60, "Updated Text")
    some = d.add("text.match", "Matches", WFMatchTextPattern=r"\S", WFMatchTextCaseSensitive=True,
                 text=text("￼", copied))
    d.when(d.out(65, "Matches"),
           lambda: d.say(7, "剪贴板比对：过（像凭据）"),
           lambda: d.when(some,
                          lambda: d.say(7, "剪贴板比对：过（有字，不像凭据）"),
                          lambda: d.say(7, "剪贴板比对：过（空的）")))
    # What is written: the fixed word, then the clipboard text with every character taken out.
    nothing = d.add("text.replace", "Updated Text", WFInput=text("￼", copied), WFReplaceTextFind=r"[\s\S]",
                    WFReplaceTextReplace="", WFReplaceTextRegularExpression=True, WFReplaceTextCaseSensitive=True)
    content = d.add("gettext", "Text", WFTextActionText=text(MARK + "￼", nothing))
    d.take(83)                                     # Set Name, to 档
    d.actions[-1]["WFWorkflowActionParameters"]["WFInput"] = attachment(content)
    d.say(8, "起名：过")
    d.take(84)                                     # Save File, to 档, no asking, overwrite
    d.when(d.out(84, "Saved File"),
           lambda: d.say(9, "写文件：过（有回执）"),
           lambda: d.say(9, "写文件：过（没回执）"))
    d.take(88, 89)                                 # Text (empty), Set Clipboard
    d.say(10, "清剪贴板：过")
    d.add("conditional", GroupingIdentifier=d.ids[real[34]["WFWorkflowActionParameters"]["GroupingIdentifier"]],
          WFControlFlowMode=2)
    d.say(11, "走完了")

    for action in d.actions:
        parameters = action["WFWorkflowActionParameters"]
        if action["WFWorkflowActionIdentifier"] == PREFIX + "comment":
            parameters["WFCommentActionText"] = (
                "KE 诊 1（internal-qa#196）。不是产品的一部分。照 r8.3 首次运行那一支一步一步走，每步出一条通知。"
                "只读写 iCloud 云盘「快捷指令」文件夹里的 KE-diag-1-（这台设备的名字）.txt；不联网。")
        if action["WFWorkflowActionIdentifier"] == PREFIX + "gettext":
            value = parameters.get("WFTextActionText")
            if isinstance(value, dict) and value["Value"]["string"] == "KeepEssence-save-code-￼.txt":
                ((_, ref),) = value["Value"]["attachmentsByRange"].items()
                parameters["WFTextActionText"] = text(FILE_TEMPLATE, ref)
    return d


def check(d, workflow):
    names = [a["WFWorkflowActionIdentifier"].removeprefix(PREFIX) for a in d.actions]
    assert set(names) == {"gettext", "text.replace", "setvariable", "text.match", "conditional", "getdevicedetails",
                          "documentpicker.open", "comment", "getclipboard", "setitemname", "documentpicker.save",
                          "setclipboard", "notification"}, sorted(set(names))
    # Ifs open and close in order, each with its own id.
    stack = []
    for action in d.actions:
        if action["WFWorkflowActionIdentifier"] != PREFIX + "conditional":
            continue
        parameters = action["WFWorkflowActionParameters"]
        if parameters["WFControlFlowMode"] == 0:
            stack.append(parameters["GroupingIdentifier"])
        else:
            assert stack and stack[-1] == parameters["GroupingIdentifier"], parameters
            if parameters["WFControlFlowMode"] == 2:
                stack.pop()
    assert not stack, stack
    ids = [a["WFWorkflowActionParameters"]["UUID"] for a in d.actions]
    assert len(ids) == len(set(ids))
    # Every output named somewhere was made earlier in this piece.
    seen = set()

    def outputs(value):
        if isinstance(value, dict):
            if value.get("Type") == "ActionOutput":
                yield value["OutputUUID"]
            for v in value.values():
                yield from outputs(v)
        elif isinstance(value, list):
            for v in value:
                yield from outputs(v)

    for action in d.actions:
        for uid in outputs(action["WFWorkflowActionParameters"]):
            assert uid in seen, (action["WFWorkflowActionIdentifier"], uid)
        seen.add(action["WFWorkflowActionParameters"]["UUID"])
    # A notification is fixed words: a title and a body that are plain strings.
    for action in d.actions:
        if action["WFWorkflowActionIdentifier"] == PREFIX + "notification":
            parameters = action["WFWorkflowActionParameters"]
            assert isinstance(parameters["WFNotificationActionBody"], str) and parameters["WFNotificationActionTitle"] == NAME
    # The one file, by its own name; nothing of the product's file, no credential-shaped text.
    blob = plistlib.dumps(workflow, fmt=plistlib.FMT_XML).decode()
    assert "KeepEssence-save-code" not in blob and blob.count("KE-diag-1-") == 2, blob.count("KE-diag-1-")
    assert not SECRET_LIKE.search(blob)
    assert "http" not in blob.lower().replace("http://www.apple.com/dtds", "")
    for action in d.actions:
        parameters = action["WFWorkflowActionParameters"]
        if action["WFWorkflowActionIdentifier"] in (PREFIX + "documentpicker.open", PREFIX + "documentpicker.save",
                                                    PREFIX + "setitemname"):
            where = parameters.get("WFGetFilePath") or parameters.get("WFFileDestinationPath") or parameters.get("WFName")
            assert where["Value"]["string"] == "￼"
            assert list(where["Value"]["attachmentsByRange"].values()) == [{"Type": "Variable", "VariableName": "档"}]
    return names


if __name__ == "__main__":
    source = Path(sys.argv[1]).read_bytes()
    assert hashlib.sha256(source).hexdigest() == R83_UNSIGNED_SHA256, "not the unsigned r8.3 piece"
    r83 = plistlib.loads(source)
    d = build(r83["WFWorkflowActions"])
    workflow = {key: value for key, value in r83.items() if key != "WFWorkflowActions"}
    # The same settings as r8.3 (what it takes, where it shows); another colour, to tell it apart.
    workflow["WFWorkflowIcon"] = {"WFWorkflowIconStartColor": 4282601983, "WFWorkflowIconGlyphNumber": 59511}
    workflow["WFWorkflowActions"] = d.actions
    names = check(d, workflow)
    out = Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    file = out / f"{NAME}.unsigned.shortcut"
    file.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
    print(file.name, len(names), "actions,", len(file.read_bytes()), "bytes, sha256", hashlib.sha256(file.read_bytes()).hexdigest())
    for index, action in enumerate(d.actions):
        parameters = action["WFWorkflowActionParameters"]
        extra = ""
        if names[index] == "notification":
            extra = "  「" + parameters["WFNotificationActionBody"] + "」"
        elif names[index] == "conditional":
            extra = "  " + {0: "If", 1: "Otherwise", 2: "End If"}[parameters["WFControlFlowMode"]]
        print(f"{index:3d} {names[index]}{extra}")
