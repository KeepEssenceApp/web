#!/usr/bin/env python3
"""Five throw-away measuring shortcuts for the 12 Pro (KE v2 cto, 2026-12-06 23:2x AEDT). Never part of the
product, never in public/ios, latest.json or a PR.

Each one does ONE thing a "save where you are" shortcut would need, and ends with Show Notification, with what it
read written into the notification. They take nothing from the share sheet or the screen, so only that one thing
is measured.

  KE 量 1   Get Contents of URL: GET https://keepessence.app/v1/meta
  KE 量 2   the same, plus a text that is typed in the import question
  KE 量 3   reads a small file in iCloud Drive › Shortcuts (r5–r7.4's way of reading); makes it when it is not there
  KE 量 4   reads a small file in On My iPhone (r7.5's way of reading); makes it when it is not there
  KE 量 5   reads the clipboard

usage: make.py <out folder>"""
import plistlib
import sys
import uuid
from pathlib import Path

META = "https://keepessence.app/v1/meta"
# On My iPhone, as r7.5 writes it (web 27128108, ios/build.py LOCAL_FILES).
LOCAL_FILES = {"fileLocation": {"WFFileLocationType": "LocalStorage",
                                "fileProviderDomainID": "com.apple.FileProvider.LocalStorage",
                                "crossDeviceItemID": "", "relativeSubpath": ""},
               "filename": "File Provider Storage", "displayName": "On My iPhone"}
CLOUD_FILE = "KE-measure-3.txt"          # iCloud Drive › Shortcuts › KE-measure-3.txt
LOCAL_FOLDER = "KE-measure"              # On My iPhone › KE-measure › m4.txt
LOCAL_FILE = "m4.txt"
NOT_TYPED = "（没填）"
QUESTION = "量 2：随便填几个字（比如 abc123），通知里会带出来。"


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
        self.questions = []

    def add(self, action, output=None, **parameters):
        uid = str(uuid.uuid5(uuid.NAMESPACE_URL, f"keepessence/measure-2/{self.number}/{len(self.actions)}/{action}")).upper()
        self.actions.append({"WFWorkflowActionIdentifier": f"is.workflow.actions.{action}",
                             "WFWorkflowActionParameters": {"UUID": uid, **parameters}})
        return {"Type": "ActionOutput", "OutputUUID": uid, "OutputName": output}

    def val(self, value):
        return self.add("gettext", "Text", WFTextActionText=value)

    def first(self, ref, count):
        """The first `count` characters of a text (all of it when it is shorter)."""
        return self.add("text.replace", "Updated Text", WFInput=text("￼", ref),
                        WFReplaceTextFind=rf"\A([\s\S]{{0,{count}}})[\s\S]*\z", WFReplaceTextReplace="$1",
                        WFReplaceTextRegularExpression=True, WFReplaceTextCaseSensitive=True)

    def notify(self, body):
        self.add("notification", WFNotificationActionTitle=f"KE 量 {self.number}", WFNotificationActionBody=body,
                 WFNotificationActionSound=False)

    def fetch(self):
        """GET /v1/meta, nothing sent with it; the first 40 characters of what came back."""
        got = self.add("downloadurl", "Contents of URL", WFURL=META, WFHTTPMethod="GET")
        return self.first(self.val(text("￼", got)), 40)

    def stamp(self):
        now = self.add("date", "Date", WFDateActionMode="Current Date")
        return self.add("format.date", "Formatted Date", WFDate=text("￼", now), WFDateFormatStyle="Custom",
                        WFDateFormat="yyyy-MM-dd HH:mm:ss")

    def file(self, open_parameters, save_parameters, name, where):
        """Get File first. Something in it: the notification shows its first 40 characters. Nothing: the file is
        made here, and the notification says so; the next run reads it."""
        got = self.add("documentpicker.open", "File", WFShowFilePicker=False, WFFileErrorIfNotFound=False, **open_parameters)
        gid = str(uuid.uuid5(uuid.NAMESPACE_URL, f"keepessence/measure-2/{self.number}/if")).upper()
        self.add("conditional", GroupingIdentifier=gid, WFControlFlowMode=0, WFCondition=100,
                 WFInput={"Type": "Variable", "Variable": attachment(got)})
        self.notify(text("读到文件：[￼]", self.first(self.val(text("￼", got)), 40)))
        self.add("conditional", GroupingIdentifier=gid, WFControlFlowMode=1)
        made = self.val(text(f"KE 量 {self.number} 的小文件，建于 ￼", self.stamp()))
        named = self.add("setitemname", "Renamed Item", WFInput=attachment(made), WFName=name)
        self.add("documentpicker.save", WFInput=attachment(named), WFAskWhereToSave=False, WFSaveFileOverwrite=True,
                 **save_parameters)
        self.notify(f"{where}原来没有这个文件，这一趟建好了。再叫起一次就是读。")
        self.add("conditional", GroupingIdentifier=gid, WFControlFlowMode=2)

    def workflow(self):
        return {
            "WFWorkflowClientVersion": "2607.1.3",
            "WFWorkflowMinimumClientVersion": 900,
            "WFWorkflowMinimumClientVersionString": "900",
            "WFWorkflowIcon": {"WFWorkflowIconStartColor": 4282601983, "WFWorkflowIconGlyphNumber": 59511},
            "WFWorkflowImportQuestions": self.questions,
            # Nothing is taken from the share sheet or the screen.
            "WFWorkflowTypes": [],
            "WFWorkflowInputContentItemClasses": [],
            "WFWorkflowHasShortcutInputVariables": False,
            "WFWorkflowOutputContentItemClasses": [],
            "WFWorkflowHasOutputFallback": False,
            "WFWorkflowActions": self.actions,
        }


def build(number):
    p = Piece(number)
    if number == 1:
        p.notify(text("联网读到：[￼]（空括号＝没读到）", p.fetch()))
    elif number == 2:
        # The first action is the one the import question fills (r7–r7.4 asked their preset this way).
        typed = p.val(NOT_TYPED)
        p.questions.append({"ActionIndex": 0, "Category": "Parameter", "ParameterKey": "WFTextActionText",
                            "DefaultValue": NOT_TYPED, "Text": QUESTION})
        p.notify(text("导入时填的字：[￼]｜联网读到：[￼]（空括号＝没读到）", typed, p.fetch()))
    elif number == 3:
        # No location given: the Shortcuts folder of iCloud Drive, as r5–r7.4 read and wrote (web 35aa221c).
        p.file({"WFGetFilePath": CLOUD_FILE}, {"WFFileDestinationPath": CLOUD_FILE}, CLOUD_FILE, "iCloud 云盘的 Shortcuts 文件夹里")
    elif number == 4:
        p.file({"WFFile": LOCAL_FILES, "WFGetFilePath": f"{LOCAL_FOLDER}/{LOCAL_FILE}"},
               {"WFFolder": LOCAL_FILES, "WFFileDestinationPath": f"{LOCAL_FOLDER}/{LOCAL_FILE}"}, LOCAL_FILE, "「我的 iPhone」里")
    elif number == 5:
        clip = p.add("getclipboard", "Clipboard")
        p.notify(text("剪贴板前 20 个字：[￼]（空括号＝没读到或是空的）", p.first(p.val(text("￼", clip)), 20)))
    return p.workflow()


if __name__ == "__main__":
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    for number in range(1, 6):
        workflow = build(number)
        actions = workflow["WFWorkflowActions"]
        # Every piece ends with Show Notification on every path; nothing but the named action touches the outside.
        names = [a["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.") for a in actions]
        assert names[-1] == "notification" or names[-2:] == ["notification", "conditional"], names
        outside = {"downloadurl", "documentpicker.open", "documentpicker.save", "getclipboard", "openurl", "runworkflow",
                   "takescreenshot", "alert", "choosefrommenu", "ask"}
        allowed = {1: {"downloadurl"}, 2: {"downloadurl"}, 3: {"documentpicker.open", "documentpicker.save"},
                   4: {"documentpicker.open", "documentpicker.save"}, 5: {"getclipboard"}}[number]
        assert set(names) & outside == allowed, (number, set(names) & outside)
        assert (len(workflow["WFWorkflowImportQuestions"]) == 1) == (number == 2)
        file = out / f"KE 量 {number}.unsigned.shortcut"
        file.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
        print(file.name, len(actions), "actions:", ", ".join(names))
