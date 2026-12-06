#!/usr/bin/env python3
"""A twin of KE 量 12 for a SIMULATOR only, to look at how its banner is laid out: the same piece without its two
Vibrate Device actions (a simulator has no vibrator: the first Vibrate Device stops the whole run with iPhone's
own box "This action is not compatible with this iPhone", so KE 量 12 itself never gets to its banner there).
Everything else, the notification with its title and body above all, is taken from make12.py as it is.
NOT the piece that is handed over, not for a phone, not put on the branch as a signed file.

usage: make12_layout.py <out folder>"""
import plistlib
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import make12  # noqa: E402

if __name__ == "__main__":
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    workflow, names = make12.build()
    kept = [a for a in workflow["WFWorkflowActions"] if a["WFWorkflowActionIdentifier"] != "is.workflow.actions.vibrate"]
    assert len(workflow["WFWorkflowActions"]) - len(kept) == 2
    assert kept[-1] == workflow["WFWorkflowActions"][-1]          # the same notification, word for word
    workflow["WFWorkflowActions"] = kept
    file = out / "KE 量 12 版面.unsigned.shortcut"
    file.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
    print(file.name, len(kept), "actions:", ", ".join(a["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.") for a in kept))
