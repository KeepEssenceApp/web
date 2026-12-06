#!/usr/bin/env python3
"""Two throw-away measuring shortcuts for the 12 Pro (KE v2 cto, 2026-12-07 about 00:30 AEDT: "the first thing
that touches what was handed over is the request; a file only when the request cannot go out"). Never part of
the product, never in public/ios, latest.json or a PR.

Both are in the share sheet and receive what is on the screen, with the entry settings of the published
fallback piece (web ios/build_web.py: an address, a Safari page, a text). Both take the first web address out
of what was handed over, percent-encode it, send GET https://keepessence.app/v1/meta?p=<address> and end with
Show Notification. They differ in ONE step:

  KE 量 6   nothing between "percent-encode" and the request. No file is read or written; it does not run
            itself.
  KE 量 7   between "percent-encode" and the request it runs ITSELF once, and that inner run writes the
            address into On My iPhone › KE-measure › m7.txt: r7.5 / r7.6's way of writing a file (web
            feat/shortcut-r76 b7d58834 ios/build.py `persist` and "the entrance"), everything else left out
            (no key, no file is read).

The notification of KE 量 7: 「到了：」 and the first 30 characters of what the request gave back; the time at
the first action, after the run of itself and before the notification (HH:mm:ss); the first 30 characters of the
address that was taken; what the inner run answered (KE7W when Save File gave the saved file back).

The notification of KE 量 6 was made SHORT on 2026-12-07 02:30 AEDT (KE v2 cto: a banner on iOS 27.0 shows two
lines, and the measuring may not open the banner or Notification Centre). The reading that matters comes first, in
the one pair of square brackets at the very front; what the request gave back is cut to 12 characters and comes
last; no explaining words:
    [<the first 30 characters of the address that was taken>] 起 HH:mm:ss 到 HH:mm:ss 回 <12 characters>
「起」 is the time at the first action, 「到」 the time before the notification. Empty brackets: nothing was handed
over. Nothing after 「回」: the request gave nothing back. Its name and its actions are as before; KE 量 7 is not
touched (it is not measured any more) and this script still builds it byte for byte as it was.

usage: make67.py <out folder>"""
import plistlib
import sys
import uuid
from contextlib import contextmanager
from pathlib import Path

REQUEST = "https://keepessence.app/v1/meta?p=￼"
INPUT = {"Type": "ExtensionInput"}
# The published fallback piece's entry settings (web ios/build_web.py TYPES, INPUT_CLASSES).
TYPES = ["ActionExtension", "ReceivesOnScreenContent"]
INPUT_CLASSES = ["WFURLContentItem", "WFSafariWebPageContentItem", "WFStringContentItem"]
# The list of addresses as text is one address a line: the first is kept (web ios/build_web.py FIRST).
FIRST = r"\A\s*(\S*)[\s\S]*\z"
# On My iPhone, as r7.5 writes it (web 27128108, ios/build.py LOCAL_FILES) and as KE 量 4, 8 and 9 do.
LOCAL_FILES = {"fileLocation": {"WFFileLocationType": "LocalStorage",
                                "fileProviderDomainID": "com.apple.FileProvider.LocalStorage",
                                "crossDeviceItemID": "", "relativeSubpath": ""},
               "filename": "File Provider Storage", "displayName": "On My iPhone"}
LOCAL_FOLDER = "KE-measure"
WRITE_FILE = "m7.txt"
# The entrance of KE 量 7, as r7.6 has it: the run that asks hands itself "<scheme>:<percent-encoded text>";
# the run that receives it saves the file, answers RECEIPT and ends.
SCHEME = "ke-measure-write"
ENTRANCE = rf"(?i){SCHEME}"
WRITE = rf"\A{SCHEME}:([\s\S]{{1,18000}})\z"
RECEIPT = "KE7W"
# "Run Shortcut" with isSelf runs the shortcut it is in, whatever it is called in the library (r7.6).
SELF = "00000000-0000-0000-0000-000000000000"
NUMBERS = (6, 7)
OUTSIDE = {"downloadurl", "documentpicker.open", "documentpicker.save", "getclipboard", "openurl", "runworkflow",
           "takescreenshot", "alert", "choosefrommenu", "ask", "showresult", "showwebpage"}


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
        self.name = f"KE 量 {number}"
        self.actions = []

    def uid(self, key):
        return str(uuid.uuid5(uuid.NAMESPACE_URL, f"keepessence/measure-4/{self.number}/{len(self.actions)}/{key}")).upper()

    def add(self, action, output=None, **parameters):
        uid = self.uid(action)
        self.actions.append({"WFWorkflowActionIdentifier": f"is.workflow.actions.{action}",
                             "WFWorkflowActionParameters": {"UUID": uid, **parameters}})
        return {"Type": "ActionOutput", "OutputUUID": uid, "OutputName": output}

    def val(self, value):
        return self.add("gettext", "Text", WFTextActionText=value)

    def replace(self, source, pattern, replacement):
        return self.add("text.replace", "Updated Text", WFInput=source, WFReplaceTextFind=pattern,
                        WFReplaceTextReplace=replacement, WFReplaceTextRegularExpression=True,
                        WFReplaceTextCaseSensitive=True)

    def match(self, ref, pattern):
        return self.add("text.match", "Matches", text=text("￼", ref), WFMatchTextPattern=pattern,
                        WFMatchTextCaseSensitive=True)

    @contextmanager
    def when(self, ref):
        """If `ref` has any value (r7.6's `when`)."""
        gid = self.uid("if")
        self.add("conditional", GroupingIdentifier=gid, WFControlFlowMode=0, WFCondition=100,
                 WFInput={"Type": "Variable", "Variable": attachment(ref)})
        yield
        self.add("conditional", GroupingIdentifier=gid, WFControlFlowMode=2)

    def first(self, ref, count):
        """The first `count` characters of a text (all of it when it is shorter)."""
        return self.replace(text("￼", ref), rf"\A([\s\S]{{0,{count}}})[\s\S]*\z", "$1")

    def clock(self):
        now = self.add("date", "Date", WFDateActionMode="Current Date")
        return self.add("format.date", "Formatted Date", WFDate=text("￼", now), WFDateFormatStyle="Custom",
                        WFDateFormat="HH:mm:ss")

    def entrance(self):
        """KE 量 7 only. A run that was handed an order of its own saves the file, answers and ends (r7.6's
        entrance without the key: this piece keeps one file, and only on a test phone)."""
        asked = self.val(text("￼", INPUT))
        with self.when(self.match(asked, ENTRANCE)):
            with self.when(self.match(asked, WRITE)):
                order = self.val(text("￼", self.add("urlencode", "URL Encoded Text", WFEncodeMode="Decode",
                                                    WFInput=text("￼", self.replace(text("￼", asked), WRITE, "$1")))))
                named = self.add("setitemname", "Renamed Item", WFInput=attachment(order), WFName=WRITE_FILE)
                saved = self.add("documentpicker.save", "Saved File", WFInput=attachment(named), WFAskWhereToSave=False,
                                 WFFolder=LOCAL_FILES, WFFileDestinationPath=f"{LOCAL_FOLDER}/{WRITE_FILE}",
                                 WFSaveFileOverwrite=True)
                with self.when(saved):
                    self.add("output", WFOutput=text(RECEIPT), WFNoOutputSurfaceBehavior="Do Nothing")
            self.add("exit")

    def write_through_itself(self, encoded):
        """KE 量 7 only: r7.6's `persist`. Gives what the inner run answered."""
        ran = self.add("runworkflow", "Shortcut Result",
                       WFWorkflow={"isSelf": True, "workflowIdentifier": SELF, "workflowName": self.name},
                       WFWorkflowName=self.name, WFInput=attachment(self.val(text(f"{SCHEME}:￼", encoded))))
        return self.val(text("￼", ran))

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
            # KE 量 7: the run that saves the file answers the run that asked (r7.6).
            "WFWorkflowOutputContentItemClasses": ["WFStringContentItem"] if self.number == 7 else [],
            "WFWorkflowHasOutputFallback": False,
            "WFWorkflowActions": self.actions,
        }


def build(number):
    p = Piece(number)
    started = p.clock()
    if number == 7:
        p.entrance()
    # The input is given as a text: handed over as a bare reference, Get URLs from Input finds nothing in a page.
    links = p.add("detect.link", "URLs", WFInput=text("￼", INPUT))
    address = p.replace(text("￼", links), FIRST, "$1")
    encoded = p.add("urlencode", "URL Encoded Text", WFInput=text("￼", address), WFEncodeMode="Encode")
    receipt = wrote = None
    if number == 7:
        receipt = p.write_through_itself(encoded)
        wrote = p.clock()
    got = p.add("downloadurl", "Contents of URL", WFURL=text(REQUEST, encoded), WFHTTPMethod="GET")
    answer = p.first(p.val(text("￼", got)), 12 if number == 6 else 30)
    ended = p.clock()
    shown = p.first(address, 30)
    if number == 6:
        body = text("[￼] 起 ￼ 到 ￼ 回 ￼", shown, started, ended, answer)
    else:
        body = text("到了：[￼]｜起 ￼ 写后 ￼ 到 ￼｜取到的网址：[￼]｜写文件回执：[￼]（KE7W＝写成了；空括号＝没有）",
                    answer, started, wrote, ended, shown, receipt)
    p.add("notification", WFNotificationActionTitle=p.name, WFNotificationActionBody=body, WFNotificationActionSound=False)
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
    made = {a["WFWorkflowActionParameters"]["UUID"]: a["WFWorkflowActionParameters"] for a in actions}

    def own(parameters):
        return {k: v for k, v in parameters.items() if k != "UUID"}

    def carries(ref):
        """Whether what was handed over can be inside this value."""
        if ref["Type"] == "ExtensionInput":
            return True
        return any(carries(inner) for inner in references(own(made[ref["OutputUUID"]])))

    def touched(index):
        return any(carries(ref) for ref in references(own(actions[index]["WFWorkflowActionParameters"])))

    # Every reference is to something made earlier.
    seen = set()
    for a in actions:
        for ref in references(own(a["WFWorkflowActionParameters"])):
            assert ref["Type"] == "ExtensionInput" or ref["OutputUUID"] in seen, (number, a["WFWorkflowActionIdentifier"])
        seen.add(a["WFWorkflowActionParameters"]["UUID"])
    # The clock first; one notification, the last action; one request, and the address is in it.
    assert names[:2] == ["date", "format.date"], names
    assert names[-1] == "notification" and names.count("notification") == 1, names
    assert names.count("downloadurl") == 1, names
    request = names.index("downloadurl")
    assert touched(request), "what was handed over does not get to the request"
    assert actions[request]["WFWorkflowActionParameters"]["WFURL"]["Value"]["string"] == REQUEST
    assert actions[request]["WFWorkflowActionParameters"]["WFHTTPMethod"] == "GET"
    assert workflow["WFWorkflowTypes"] == TYPES and workflow["WFWorkflowInputContentItemClasses"] == INPUT_CLASSES
    assert not workflow["WFWorkflowImportQuestions"] and "WFWorkflowNoInputBehavior" not in workflow
    if number == 6:
        # No file, no run of itself, no If: the request is the first action that leaves the shortcut.
        assert set(names) & OUTSIDE == {"downloadurl"}, set(names) & OUTSIDE
        assert "conditional" not in names and "exit" not in names and "output" not in names, names
    else:
        assert set(names) & OUTSIDE == {"downloadurl", "runworkflow", "documentpicker.save"}, set(names) & OUTSIDE
        assert names.count("runworkflow") == 1 and names.count("documentpicker.save") == 1, names
        run, save, leave = names.index("runworkflow"), names.index("documentpicker.save"), names.index("exit")
        # The inner run's branch comes first and ends the run; the run of itself is before the request and
        # carries the address; the file is written only inside the inner run's branch.
        assert save < leave < run < request, names
        assert touched(run) and touched(save)
        assert actions[run]["WFWorkflowActionParameters"]["WFWorkflow"]["isSelf"] is True
        depth, inside = 0, []
        for i, a in enumerate(actions):
            if names[i] == "conditional":
                depth += {0: 1, 2: -1}[a["WFWorkflowActionParameters"]["WFControlFlowMode"]]
            inside.append(depth)
        assert inside[save] == 2 and inside[leave] == 1 and inside[run] == 0 and inside[request] == 0, inside
    return names


def main_flow(names):
    """The actions outside the inner run's branch, without the run of itself and its clock."""
    if "exit" in names:
        names = names[:2] + names[names.index("exit") + 2:]          # the branch ends: exit, End If
        run = names.index("runworkflow")
        names = names[:run - 1] + names[run + 4:]                    # Text, Run Shortcut, Text, Date, Format Date
    return names


if __name__ == "__main__":
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    flows = {}
    for number in NUMBERS:
        workflow = build(number)
        names = check(number, workflow)
        flows[number] = main_flow(names)
        file = out / f"KE 量 {number}.unsigned.shortcut"
        file.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
        print(file.name, len(names), "actions:", ", ".join(names))
    # KE 量 7 is KE 量 6 with the one step put in.
    assert flows[6] == flows[7], (flows[6], flows[7])
    print("main flow of both:", ", ".join(flows[6]))
