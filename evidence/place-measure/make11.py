#!/usr/bin/env python3
"""One more throw-away measuring shortcut for the 12 Pro (KE v2 cto, 2026-12-07 about 00:48 AEDT, item 3 of the
fifth letter about the personal piece). Never part of the product, never in public/ios, latest.json or a PR.

  KE 量 11  takes the screen, makes it smaller as the personal piece does (longer edge 1600, a JPEG of quality
            0.7; the picture is never written to a file), reads its size in bytes and its SHA-256, sends
            GET https://keepessence.app/v1/meta?p=<the size> and ends with Show Notification.

It takes nothing from the share sheet or the screen content, reads the clipboard not at all, reads and writes no
file and does not run itself: it is the personal piece's "nothing to take: the screen" path up to its first
request, with the same actions in the same order (web ios/build_inplace.py). What it measures on the phone:
whether taking the screen, making it smaller, and reading its size and hash run to the end while the person stays
in the app they were in, and which of iPhone's boxes show on the way.

The notification was made SHORT on 2026-12-07 02:30 AEDT (KE v2 cto: a banner on iOS 27.0 shows two lines, and
the measuring may not open the banner or Notification Centre). The reading that matters comes first, in the one
pair of square brackets at the very front; what the request gave back is cut to 12 characters and comes last; no
explaining words:
    [<the size in bytes> <the first 8 characters of the hash>] 起 HH:mm:ss 量完 HH:mm:ss 到 HH:mm:ss 回 <12 characters>
「起」 is the time at the first action, 「量完」 the time after the size and the hash were read (before the request),
「到」 the time before the notification. Brackets with only the blank in them: neither was read. Nothing after
「回」: the request gave nothing back. Its name and its actions are as before.

usage: make11.py <out folder>"""
import plistlib
import sys
import uuid
from pathlib import Path

NUMBER = 11
REQUEST = "https://keepessence.app/v1/meta?p=￼"
LONG_EDGE, QUALITY = 1600, 0.7


def text(template, *refs):
    """A text with references in it, as the Shortcuts editor writes one."""
    positions = [len(template[:i].encode("utf-16-le")) // 2 for i, c in enumerate(template) if c == "￼"]
    return {"Value": {"string": template, "attachmentsByRange": {
        f"{{{p}, 1}}": ref for p, ref in zip(positions, refs, strict=True)
    }}, "WFSerializationType": "WFTextTokenString"}


def attachment(ref):
    return {"Value": ref, "WFSerializationType": "WFTextTokenAttachment"}


def build():
    actions = []

    def add(action, output=None, **parameters):
        uid = str(uuid.uuid5(uuid.NAMESPACE_URL, f"keepessence/measure-5/{NUMBER}/{len(actions)}/{action}")).upper()
        actions.append({"WFWorkflowActionIdentifier": f"is.workflow.actions.{action}",
                        "WFWorkflowActionParameters": {"UUID": uid, **parameters}})
        return {"Type": "ActionOutput", "OutputUUID": uid, "OutputName": output}

    def replace(ref, find, put):
        return add("text.replace", "Updated Text", WFInput=text("￼", ref), WFReplaceTextFind=find,
                   WFReplaceTextReplace=put, WFReplaceTextRegularExpression=True, WFReplaceTextCaseSensitive=True)

    def clock():
        now = add("date", "Date", WFDateActionMode="Current Date")
        return add("format.date", "Formatted Date", WFDate=text("￼", now), WFDateFormatStyle="Custom",
                   WFDateFormat="HH:mm:ss")

    started = clock()
    shot = add("takescreenshot", "Screenshot")
    smaller = add("image.resize", "Resized Image", WFImage=attachment(shot), WFImageResizeKey="Longest Edge",
                  WFImageResizeLength=LONG_EDGE)
    jpeg = add("image.convert", "Converted Image", WFInput=attachment(smaller), WFImageFormat="JPEG",
               WFImageCompressionQuality=QUALITY, WFImagePreserveMetadata=False)
    details = add("properties.files", "File Size", WFInput=attachment(jpeg), WFContentItemPropertyName="File Size")
    size = replace(add("format.filesize", "Formatted File Size", WFFileSize=attachment(details), WFFileSizeFormat="Bytes",
                       WFFileSizeIncludeUnits=False), r"[^0-9]", "")
    digest = add("hash", "Hash", WFInput=attachment(jpeg), WFHashType="SHA256")
    mark = replace(add("gettext", "Text", WFTextActionText=text("￼", digest)), r"\A([\s\S]{0,8})[\s\S]*\z", "$1")
    measured = clock()
    got = add("downloadurl", "Contents of URL", WFURL=text(REQUEST, size), WFHTTPMethod="GET")
    back = replace(add("gettext", "Text", WFTextActionText=text("￼", got)), r"\A([\s\S]{0,12})[\s\S]*\z", "$1")
    add("notification", WFNotificationActionTitle=f"KE 量 {NUMBER}", WFNotificationActionSound=False,
        WFNotificationActionBody=text("[￼ ￼] 起 ￼ 量完 ￼ 到 ￼ 回 ￼",
                                      size, mark, started, measured, clock(), back))
    names = [a["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.") for a in actions]
    # One path: the screen once, one request, one notification at the end; no file, no clipboard, no run of itself.
    assert names == ["date", "format.date", "takescreenshot", "image.resize", "image.convert", "properties.files",
                     "format.filesize", "text.replace", "hash", "gettext", "text.replace", "date", "format.date",
                     "downloadurl", "gettext", "text.replace", "date", "format.date", "notification"], names
    return {
        "WFWorkflowClientVersion": "2607.1.3",
        "WFWorkflowMinimumClientVersion": 900,
        "WFWorkflowMinimumClientVersionString": "900",
        "WFWorkflowIcon": {"WFWorkflowIconStartColor": 4282601983, "WFWorkflowIconGlyphNumber": 59511},
        "WFWorkflowImportQuestions": [],
        # Nothing is taken from the share sheet or the screen content.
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
