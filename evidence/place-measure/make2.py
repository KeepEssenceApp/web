#!/usr/bin/env python3
"""Two more throw-away measuring shortcuts for the 12 Pro (KE v2 cto, 2026-12-07 00:1x AEDT: "save where you
are, speak only by a notification"). Never part of the product, never in public/ios, latest.json or a PR.

KE 量 1-5 take nothing from the share sheet or the screen. These two DO: they are in the share sheet and receive
what is on the screen, with the same two kinds the product piece receives (an address, a Safari page). Each does
ONE thing after that and ends with Show Notification. The question they answer: in a run that was handed Safari's
content, does reading a file, or writing one, wait for the Shortcuts app to come to the front. (KE 量 6 and 7, by
another session, measure the network request and "run itself to write"; these two are the plain file actions.)

  KE 量 8   reads On My iPhone › KE-measure › m4.txt (the file KE 量 4 makes; never writes)
  KE 量 9   writes On My iPhone › KE-measure › m9.txt directly (its own text: the time; nothing of what was
            handed over, and it does not run itself)

The notification of each: the time at the first action, the time before the notification, whether anything was
handed over, and what the step gave. A run that only goes on after Shortcuts came to the front shows it in the
two times; a run that was started again from the top shows a first time later than the tap.

usage: make2.py <out folder>"""
import plistlib
import sys
import uuid
from pathlib import Path

# On My iPhone, as r7.5 writes it (web 27128108, ios/build.py LOCAL_FILES) and as KE 量 4 does.
LOCAL_FILES = {"fileLocation": {"WFFileLocationType": "LocalStorage",
                                "fileProviderDomainID": "com.apple.FileProvider.LocalStorage",
                                "crossDeviceItemID": "", "relativeSubpath": ""},
               "filename": "File Provider Storage", "displayName": "On My iPhone"}
LOCAL_FOLDER = "KE-measure"
READ_FILE = "m4.txt"                     # made by KE 量 4
WRITE_FILE = "m9.txt"
INPUT = {"Type": "ExtensionInput"}
# What the product piece receives (r7.5, r7.6): the share sheet and the screen; an address or a Safari page.
TYPES = ["ActionExtension", "ReceivesOnScreenContent"]
INPUT_CLASSES = ["WFURLContentItem", "WFSafariWebPageContentItem"]
NUMBERS = (8, 9)


def text(template, *refs):
    """A text with references in it, as the Shortcuts editor writes one."""
    positions = [len(template[:i].encode("utf-16-le")) // 2 for i, c in enumerate(template) if c == "￼"]
    return {"Value": {"string": template, "attachmentsByRange": {
        f"{{{p}, 1}}": ref for p, ref in zip(positions, refs, strict=True)
    }}, "WFSerializationType": "WFTextTokenString"}


def attachment(ref):
    return {"Value": ref, "WFSerializationType": "WFTextTokenAttachment"}


class Piece:
    def __init__(self, number):
        self.number = number
        self.actions = []

    def add(self, action, output=None, **parameters):
        uid = str(uuid.uuid5(uuid.NAMESPACE_URL, f"keepessence/measure-3/{self.number}/{len(self.actions)}/{action}")).upper()
        self.actions.append({"WFWorkflowActionIdentifier": f"is.workflow.actions.{action}",
                             "WFWorkflowActionParameters": {"UUID": uid, **parameters}})
        return {"Type": "ActionOutput", "OutputUUID": uid, "OutputName": output}

    def val(self, value):
        return self.add("gettext", "Text", WFTextActionText=value)

    def replace(self, source, pattern, replacement):
        return self.add("text.replace", "Updated Text", WFInput=source, WFReplaceTextFind=pattern,
                        WFReplaceTextReplace=replacement, WFReplaceTextRegularExpression=True,
                        WFReplaceTextCaseSensitive=True)

    def first(self, ref, count):
        """The first `count` characters of a text (all of it when it is shorter)."""
        return self.replace(text("￼", ref), rf"\A([\s\S]{{0,{count}}})[\s\S]*\z", "$1")

    def clock(self):
        now = self.add("date", "Date", WFDateActionMode="Current Date")
        return self.add("format.date", "Formatted Date", WFDate=text("￼", now), WFDateFormatStyle="Custom",
                        WFDateFormat="HH:mm:ss")

    def handed(self):
        """「有」 when anything was handed over, nothing when not. Looked at after the step, so the step itself
        is the first thing the run does after the clock."""
        return self.replace(text("￼", INPUT), r"\A[\s\S]+\z", "有")

    def notify(self, started, result):
        self.add("notification", WFNotificationActionTitle=f"KE 量 {self.number}", WFNotificationActionSound=False,
                 WFNotificationActionBody=text("起 ￼ 到 ￼｜交来：[￼]（空括号＝没交来）｜￼",
                                               started, self.clock(), self.handed(), result))

    def workflow(self):
        return {
            "WFWorkflowClientVersion": "2607.1.3",
            "WFWorkflowMinimumClientVersion": 900,
            "WFWorkflowMinimumClientVersionString": "900",
            "WFWorkflowIcon": {"WFWorkflowIconStartColor": 4282601983, "WFWorkflowIconGlyphNumber": 59511},
            "WFWorkflowImportQuestions": [],
            "WFWorkflowTypes": TYPES,
            "WFWorkflowInputContentItemClasses": INPUT_CLASSES,
            "WFWorkflowHasShortcutInputVariables": True,
            "WFWorkflowOutputContentItemClasses": [],
            "WFWorkflowHasOutputFallback": False,
            "WFWorkflowActions": self.actions,
        }


def build(number):
    p = Piece(number)
    started = p.clock()
    if number == 8:
        got = p.add("documentpicker.open", "File", WFFile=LOCAL_FILES, WFGetFilePath=f"{LOCAL_FOLDER}/{READ_FILE}",
                    WFShowFilePicker=False, WFFileErrorIfNotFound=False)
        p.notify(started, p.val(text("读到文件：[￼]（空括号＝没读到；这个文件是量 4 建的）", p.first(p.val(text("￼", got)), 40))))
    elif number == 9:
        made = p.val(text(f"KE 量 {number} 写的小文件，起于 ￼", started))
        named = p.add("setitemname", "Renamed Item", WFInput=attachment(made), WFName=WRITE_FILE)
        p.add("documentpicker.save", WFInput=attachment(named), WFAskWhereToSave=False, WFSaveFileOverwrite=True,
              WFFolder=LOCAL_FILES, WFFileDestinationPath=f"{LOCAL_FOLDER}/{WRITE_FILE}")
        p.notify(started, p.val(f"写文件这一步过了（「我的 iPhone」› {LOCAL_FOLDER} › {WRITE_FILE}，里面是「起」的钟点）"))
    return p.workflow()


def references(value):
    """Every reference to the input or to an action's output inside a parameter."""
    if isinstance(value, dict):
        if value.get("Type") in ("ActionOutput", "ExtensionInput"):
            yield value
        else:
            for inner in value.values():
                yield from references(inner)
    elif isinstance(value, list):
        for inner in value:
            yield from references(inner)


def check(number, workflow):
    actions = workflow["WFWorkflowActions"]
    names = [a["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.") for a in actions]
    # One path, one notification, at the end; the first two actions are the clock.
    assert names[-1] == "notification" and names.count("notification") == 1, names
    assert names[:2] == ["date", "format.date"], names
    assert "conditional" not in names and "runworkflow" not in names, names
    outside = {"downloadurl", "documentpicker.open", "documentpicker.save", "getclipboard", "openurl", "runworkflow",
               "takescreenshot", "alert", "choosefrommenu", "ask", "showresult"}
    allowed = {8: {"documentpicker.open"}, 9: {"documentpicker.save"}}[number]
    assert set(names) & outside == allowed, (number, set(names) & outside)
    assert sum(name in outside for name in names) == 1, names
    # Nothing looks at what was handed over before the step.
    step = next(i for i, name in enumerate(names) if name in outside)
    before = [ref for a in actions[:step] for ref in references(a["WFWorkflowActionParameters"]) if ref["Type"] == "ExtensionInput"]
    assert not before, (number, before)
    # What was handed over never reaches the file action.
    made = {a["WFWorkflowActionParameters"]["UUID"]: (name, a["WFWorkflowActionParameters"]) for a, name in zip(actions, names)}

    def carries(ref):
        if ref["Type"] == "ExtensionInput":
            return True
        parameters = made[ref["OutputUUID"]][1]
        return any(carries(inner) for inner in references({k: v for k, v in parameters.items() if k != "UUID"}))

    for a, name in zip(actions, names):
        if name in outside:
            touched = any(carries(ref) for ref in references({k: v for k, v in a["WFWorkflowActionParameters"].items() if k != "UUID"}))
            assert not touched, (number, name)
    assert workflow["WFWorkflowTypes"] == TYPES and workflow["WFWorkflowInputContentItemClasses"] == INPUT_CLASSES
    assert not workflow["WFWorkflowImportQuestions"]
    return names


if __name__ == "__main__":
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    for number in NUMBERS:
        workflow = build(number)
        names = check(number, workflow)
        file = out / f"KE 量 {number}.unsigned.shortcut"
        file.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
        print(file.name, len(names), "actions:", ", ".join(names))
