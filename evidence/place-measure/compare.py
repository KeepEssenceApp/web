#!/usr/bin/env python3
"""Compare a re-issued measuring piece with the one it replaces, action by action, and render the new
notification body with sample values. usage: compare.py <old folder> <new folder> <number>..."""
import plistlib
import sys
from pathlib import Path

O = "￼"
SAMPLE = {"Formatted Date": None, "Updated Text": None}


def load(folder, number):
    return plistlib.loads((Path(folder) / f"KE 量 {number}.unsigned.shortcut").read_bytes())


def render(body, actions, samples):
    made = {a["WFWorkflowActionParameters"]["UUID"]: i for i, a in enumerate(actions)}
    string, marks = body["Value"]["string"], body["Value"]["attachmentsByRange"]
    units = string.encode("utf-16-le")
    out, index = [], 0
    for position in range(len(units) // 2):
        char = units[position * 2:position * 2 + 2].decode("utf-16-le")
        if char == O:
            ref = marks[f"{{{position}, 1}}"]
            out.append(samples[index](made[ref["OutputUUID"]], actions))
            index += 1
        else:
            out.append(char)
    assert index == len(marks) == len(samples), (index, len(marks), len(samples))
    return "".join(out)


def name_of(i, actions):
    return actions[i]["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.")


def what(i, actions):
    """A word for what the action at i gives, from how it was made."""
    a = actions[i]["WFWorkflowActionParameters"]
    n = name_of(i, actions)
    if n == "format.date":
        return f"<clock#{sum(1 for j in range(i + 1) if name_of(j, actions) == 'format.date')}>"
    if n == "text.replace":
        return f"<replace {a['WFReplaceTextFind']} after action {i}>"
    return f"<{n}#{i}>"


for number in sys.argv[3:]:
    old, new = load(sys.argv[1], number), load(sys.argv[2], number)
    a, b = old["WFWorkflowActions"], new["WFWorkflowActions"]
    assert {k: v for k, v in old.items() if k != "WFWorkflowActions"} == {k: v for k, v in new.items() if k != "WFWorkflowActions"}, "settings differ"
    assert len(a) == len(b), "number of actions differs"
    changed = []
    for i, (x, y) in enumerate(zip(a, b)):
        assert x["WFWorkflowActionIdentifier"] == y["WFWorkflowActionIdentifier"], i
        px, py = x["WFWorkflowActionParameters"], y["WFWorkflowActionParameters"]
        assert px["UUID"] == py["UUID"], i
        for key in sorted(set(px) | set(py)):
            if px.get(key) != py.get(key):
                changed.append((i, name_of(i, a), key, px.get(key), py.get(key)))
    print(f"== KE 量 {number}: {len(a)} actions, same kinds, same order, same ids, same entry settings; parameters that differ: {len(changed)}")
    for i, kind, key, was, now in changed:
        if key == "WFNotificationActionBody":
            print(f"   action {i + 1} ({kind}) {key}:")
            print(f"     was {was['Value']['string'].replace(O, '{}')}")
            print(f"     now {now['Value']['string'].replace(O, '{}')}")
            print("     now, by what each mark points at: " + render(now, b, [what] * len(now['Value']['attachmentsByRange'])))
        else:
            print(f"   action {i + 1} ({kind}) {key}: was {was!r} now {now!r}")
    assert all(key in ("WFNotificationActionBody", "WFReplaceTextFind") for *_, key, _, _ in changed), "something else changed"
    assert sum(key == "WFNotificationActionBody" for *_, key, _, _ in changed) == 1
    assert sum(key == "WFReplaceTextFind" for *_, key, _, _ in changed) == 1
    last = b[-1]["WFWorkflowActionParameters"]
    assert name_of(len(b) - 1, b) == "notification" and last["WFNotificationActionTitle"] == f"KE 量 {number}" and last["WFNotificationActionSound"] is False
    body = last["WFNotificationActionBody"]["Value"]["string"]
    assert body.startswith("[") and body.count("[") == 1 and body.count("]") == 1 and "空括号" not in body and "到了" not in body
