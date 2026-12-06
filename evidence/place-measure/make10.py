#!/usr/bin/env python3
"""One more throw-away measuring shortcut for the 12 Pro (KE v2 cto, 2026-12-07 about 00:40 AEDT, item 7 of the
letter that makes the "personal piece": no file is read or written, the credential is in the piece). Never part of
the product, never in public/ios, latest.json or a PR.

  KE 量 10  reads the clipboard, takes its first 20 characters, percent-encodes them, sends
            GET https://keepessence.app/v1/meta?p=<those characters> and ends with Show Notification.

(cto's letter calls it 「KE 量 8」; that name was already handed over for the piece that reads a file.) It takes
nothing from the share sheet or the screen, reads and writes no file and does not run itself: it is the personal
piece's "a link copied, one press" path with everything else left out. What it measures on the phone: how many of
iPhone's boxes that path shows, with which words, over which app, and whether the notification comes while the
person stays where they were. KE 量 6 (workspace-96, web 5001d3d2) is the same for "a page on the screen".

The notification was made SHORT on 2026-12-07 02:30 AEDT (KE v2 cto: a banner on iOS 27.0 shows two lines, and
the measuring may not open the banner or Notification Centre). The reading that matters comes first, in the one
pair of square brackets at the very front; what the request gave back is cut to 12 characters and comes last; no
explaining words:
    [<the 20 characters that were sent>] 起 HH:mm:ss 到 HH:mm:ss 回 <12 characters>
「起」 is the time at the first action, 「到」 the time before the notification. Empty brackets: the clipboard was not
read, or was empty. Nothing after 「回」: the request gave nothing back. Its name and its actions are as before.

usage: make10.py <out folder>"""
import plistlib
import sys
import uuid
from pathlib import Path

NUMBER = 10
REQUEST = "https://keepessence.app/v1/meta?p=￼"


def text(template, *refs):
    """A text with references in it, as the Shortcuts editor writes one."""
    positions = [len(template[:i].encode("utf-16-le")) // 2 for i, c in enumerate(template) if c == "￼"]
    return {"Value": {"string": template, "attachmentsByRange": {
        f"{{{p}, 1}}": ref for p, ref in zip(positions, refs, strict=True)
    }}, "WFSerializationType": "WFTextTokenString"}


def build():
    actions = []

    def add(action, output=None, **parameters):
        uid = str(uuid.uuid5(uuid.NAMESPACE_URL, f"keepessence/measure-4/{NUMBER}/{len(actions)}/{action}")).upper()
        actions.append({"WFWorkflowActionIdentifier": f"is.workflow.actions.{action}",
                        "WFWorkflowActionParameters": {"UUID": uid, **parameters}})
        return {"Type": "ActionOutput", "OutputUUID": uid, "OutputName": output}

    def first(ref, count):
        return add("text.replace", "Updated Text", WFInput=text("￼", ref),
                   WFReplaceTextFind=rf"\A([\s\S]{{0,{count}}})[\s\S]*\z", WFReplaceTextReplace="$1",
                   WFReplaceTextRegularExpression=True, WFReplaceTextCaseSensitive=True)

    def clock():
        now = add("date", "Date", WFDateActionMode="Current Date")
        return add("format.date", "Formatted Date", WFDate=text("￼", now), WFDateFormatStyle="Custom",
                   WFDateFormat="HH:mm:ss")

    started = clock()
    copied = first(add("getclipboard", "Clipboard"), 20)
    sent = add("urlencode", "URL Encoded Text", WFInput=text("￼", copied), WFEncodeMode="Encode")
    got = add("downloadurl", "Contents of URL", WFURL=text(REQUEST, sent), WFHTTPMethod="GET")
    back = first(add("gettext", "Text", WFTextActionText=text("￼", got)), 12)
    add("notification", WFNotificationActionTitle=f"KE 量 {NUMBER}", WFNotificationActionSound=False,
        WFNotificationActionBody=text("[￼] 起 ￼ 到 ￼ 回 ￼", copied, started, clock(), back))
    names = [a["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.") for a in actions]
    # One path; the clipboard is read once, one request, one notification at the end; no file, no run of itself.
    assert names == ["date", "format.date", "getclipboard", "text.replace", "urlencode", "downloadurl", "gettext",
                     "text.replace", "date", "format.date", "notification"], names
    return {
        "WFWorkflowClientVersion": "2607.1.3",
        "WFWorkflowMinimumClientVersion": 900,
        "WFWorkflowMinimumClientVersionString": "900",
        "WFWorkflowIcon": {"WFWorkflowIconStartColor": 4282601983, "WFWorkflowIconGlyphNumber": 59511},
        "WFWorkflowImportQuestions": [],
        # Nothing is taken from the share sheet or the screen.
        "WFWorkflowTypes": [],
        "WFWorkflowInputContentItemClasses": [],
        "WFWorkflowHasShortcutInputVariables": False,
        "WFWorkflowOutputContentItemClasses": [],
        "WFWorkflowHasOutputFallback": False,
        "WFWorkflowActions": actions,
    }, names


if __name__ == "__main__":
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    workflow, names = build()
    file = out / f"KE 量 {NUMBER}.unsigned.shortcut"
    file.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
    print(file.name, len(names), "actions:", ", ".join(names))
