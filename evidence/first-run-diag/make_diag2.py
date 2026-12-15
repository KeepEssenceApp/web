#!/usr/bin/env python3
"""「KE 诊 2a / 2b / 2c / 2d」: four ONE-ACTION throw-away shortcuts for the 12 Pro (internal-qa#196, 2026-12-15).
Never part of the product, never in public/ios, latest.json or a PR.

Why: 「KE 诊 1」 ran three times on the 12 Pro (iOS 27.0) and its tile never showed a progress arc, and its first
notification (`00`) never came. Its action #0 IS that notification; the only thing the run waits for before the
first action is its own input: a piece that is set to "Receive What's On Screen" and is started with no input
asks for what is on screen first (WorkflowKit, iOS 27.0 24A434: -[WFWorkflowController _run] ->
resolveWorkflowInputWithCompletion: -> getOnScreenContentForInputContentClasses:completionHandler:, then
setInput: and _step). 诊 1 carries that setting because it copies r8.3's settings.

So two things are left to tell apart, one factor each, with the tile itself as the reading (it goes back to the
Play sign when the run ends; no notification is needed to see that):

             action                    "Receive What's On Screen"
  2a  Text (fixed word)                 off      the plain case: does any run end on this phone today?
  2b  Text (fixed word)                 ON       only the fetch of what is on screen
  2c  Show Notification `00 开始`        off      only the notification
  2d  Show Notification `00 开始`        ON       both = the head of 诊 1 (a spare: only if a, b and c all end)

Everything else is r8.3's own settings (share sheet, the two accepted kinds, the versions). Fixed words only: no
file, no clipboard, no request, no device name.

usage: make_diag2.py <unsigned r8.3 piece> <out folder>"""
import hashlib
import plistlib
import re
import sys
import uuid
from pathlib import Path

R83_UNSIGNED_SHA256 = "34a81e5c520eb43bc574a68415d6a455fb8500246e23910f2959a2afd078e97b"
PREFIX = "is.workflow.actions."
ON_SCREEN = "ReceivesOnScreenContent"
SECRET_LIKE = re.compile(r"kd_[A-Za-z0-9_-]{32,64}")
WORD = "KE-diag-2"
SAYS = "00 开始"
# name, the one action, on-screen setting, tile colour (none of them 诊 1's red or r8.3's green)
PIECES = [
    ("KE 诊 2a", "gettext", False, 463140863),
    ("KE 诊 2b", "gettext", True, 4274264319),
    ("KE 诊 2c", "notification", False, 3679049983),
    ("KE 诊 2d", "notification", True, 2846468607),
]


def action(name, kind):
    uid = str(uuid.uuid5(uuid.NAMESPACE_URL, f"keepessence/diag-2/{name}/{kind}")).upper()
    if kind == "gettext":
        parameters = {"UUID": uid, "WFTextActionText": WORD}
    else:
        parameters = {"UUID": uid, "WFNotificationActionTitle": name, "WFNotificationActionBody": SAYS,
                      "WFNotificationActionSound": False}
    return {"WFWorkflowActionIdentifier": PREFIX + kind, "WFWorkflowActionParameters": parameters}


def build(settings, name, kind, on_screen, colour):
    workflow = dict(settings)
    types = [t for t in settings["WFWorkflowTypes"] if t != ON_SCREEN]
    workflow["WFWorkflowTypes"] = types + [ON_SCREEN] if on_screen else types
    workflow["WFWorkflowIcon"] = {"WFWorkflowIconStartColor": colour, "WFWorkflowIconGlyphNumber": 59511}
    workflow["WFWorkflowActions"] = [action(name, kind)]
    return workflow


def check(settings, workflow, kind, on_screen):
    (only,) = workflow["WFWorkflowActions"]
    assert only["WFWorkflowActionIdentifier"] == PREFIX + kind
    assert all(isinstance(v, (str, bool)) for v in only["WFWorkflowActionParameters"].values())
    # r8.3's settings, but for the one setting under test and the colour.
    for key, value in settings.items():
        if key == "WFWorkflowTypes":
            assert (ON_SCREEN in workflow[key]) is on_screen
            assert [t for t in workflow[key] if t != ON_SCREEN] == [t for t in value if t != ON_SCREEN]
        elif key != "WFWorkflowIcon":
            assert workflow[key] == value, key
    assert set(workflow) == set(settings) | {"WFWorkflowActions"}
    blob = plistlib.dumps(workflow, fmt=plistlib.FMT_XML).decode()
    assert not SECRET_LIKE.search(blob) and "KeepEssence" not in blob
    assert "http" not in blob.lower().replace("http://www.apple.com/dtds", "")


if __name__ == "__main__":
    source = Path(sys.argv[1]).read_bytes()
    assert hashlib.sha256(source).hexdigest() == R83_UNSIGNED_SHA256, "not the unsigned r8.3 piece"
    r83 = plistlib.loads(source)
    settings = {key: value for key, value in r83.items() if key != "WFWorkflowActions"}
    assert ON_SCREEN in settings["WFWorkflowTypes"], settings["WFWorkflowTypes"]
    out = Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    for name, kind, on_screen, colour in PIECES:
        workflow = build(settings, name, kind, on_screen, colour)
        check(settings, workflow, kind, on_screen)
        file = out / f"{name}.unsigned.shortcut"
        file.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
        print(f"{file.name}: 1 action ({kind}), types {workflow['WFWorkflowTypes']}, {len(file.read_bytes())} bytes, "
              f"sha256 {hashlib.sha256(file.read_bytes()).hexdigest()}")
