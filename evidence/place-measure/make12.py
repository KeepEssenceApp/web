#!/usr/bin/env python3
"""One more throw-away measuring shortcut for the 12 Pro (KE v2 cto, 2026-12-07 about 01:42 AEDT, item 2 of the
letter about the personal piece: what to do when notifications are switched off). Never part of the product, never
in public/ios, latest.json or a PR.

  KE 量 12  Vibrate Device, then GET https://keepessence.app/v1/meta?p=12a, then Vibrate Device again, then
            GET https://keepessence.app/v1/meta?p=12b, and ends with Show Notification (without sound).

The two Vibrate Device actions stand for the two the personal piece would hold if it spoke by a pulse as well
(one where a save went through, one where it did not). Here both run in every run, with one request between them,
so that they can be told apart by feel: two pulses, a second or so apart, both BEFORE the banner. What it measures
on the phone: whether the phone vibrates at all when a shortcut that was started over another app asks for it;
whether it does with the ring switch on silent; and whether the run goes on to the requests and the banner while the
person stays in the app they were in (a file read does not: internal-qa#132 c7458356677).

It takes nothing from the share sheet or the screen, reads no clipboard, reads and writes no file and does not run
itself. What goes to the site: two GETs of the public /v1/meta, with `p=12a` and `p=12b`.

The notification was made SHORT on 2026-12-07 02:30 AEDT (KE v2 cto: a banner on iOS 27.0 shows two lines, and
the measuring may not open the banner or Notification Centre). The reading that matters, the three times, comes
first, in the one pair of square brackets at the very front; what the second request gave back is cut to 12
characters and comes last; no explaining words:
    [起 HH:mm:ss 第一下后 HH:mm:ss 第二下后 HH:mm:ss] 回 <12 characters>
「起」 is the time at the first action, 「第一下后」 the time after the first pulse and its request, 「第二下后」 the
time after the second pulse and its request (before the notification). Nothing after 「回」: the second request
gave nothing back. Its name and its actions are as before.

usage: make12.py <out folder>"""
import plistlib
import sys
import uuid
from pathlib import Path

NUMBER = 12
REQUEST = "https://keepessence.app/v1/meta?p=12"


def text(template, *refs):
    """A text with references in it, as the Shortcuts editor writes one."""
    positions = [len(template[:i].encode("utf-16-le")) // 2 for i, c in enumerate(template) if c == "\ufffc"]
    return {"Value": {"string": template, "attachmentsByRange": {
        f"{{{p}, 1}}": ref for p, ref in zip(positions, refs, strict=True)
    }}, "WFSerializationType": "WFTextTokenString"}


def build():
    actions = []

    def add(action, output=None, **parameters):
        uid = str(uuid.uuid5(uuid.NAMESPACE_URL, f"keepessence/measure-6/{NUMBER}/{len(actions)}/{action}")).upper()
        actions.append({"WFWorkflowActionIdentifier": f"is.workflow.actions.{action}",
                        "WFWorkflowActionParameters": {"UUID": uid, **parameters}})
        return {"Type": "ActionOutput", "OutputUUID": uid, "OutputName": output}

    def first(ref, count):
        return add("text.replace", "Updated Text", WFInput=text("\ufffc", ref),
                   WFReplaceTextFind=rf"\A([\s\S]{{0,{count}}})[\s\S]*\z", WFReplaceTextReplace="$1",
                   WFReplaceTextRegularExpression=True, WFReplaceTextCaseSensitive=True)

    def clock():
        now = add("date", "Date", WFDateActionMode="Current Date")
        return add("format.date", "Formatted Date", WFDate=text("\ufffc", now), WFDateFormatStyle="Custom",
                   WFDateFormat="HH:mm:ss")

    started = clock()
    add("vibrate")
    add("downloadurl", "Contents of URL", WFURL=REQUEST + "a", WFHTTPMethod="GET")
    between = clock()
    add("vibrate")
    got = add("downloadurl", "Contents of URL", WFURL=REQUEST + "b", WFHTTPMethod="GET")
    back = first(add("gettext", "Text", WFTextActionText=text("\ufffc", got)), 12)
    add("notification", WFNotificationActionTitle=f"KE 量 {NUMBER}", WFNotificationActionSound=False,
        WFNotificationActionBody=text("[起 \ufffc 第一下后 \ufffc 第二下后 \ufffc] 回 \ufffc",
                                      started, between, clock(), back))
    names = [a["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.") for a in actions]
    # One path: a pulse, a request, a pulse, a request, one notification at the end; no clipboard, no file, no run of itself.
    assert names == ["date", "format.date", "vibrate", "downloadurl", "date", "format.date", "vibrate", "downloadurl", "gettext",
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
