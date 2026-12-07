#!/usr/bin/env python3
"""Put the picture-only cases of web#212 into a scratch checkout of the pull request's head. Nothing is committed.
  - core-answers-wrong.cases.ts goes into e2e/notify-stopped.spec.ts, at the end of the `for (const lang …)` block
    that holds 67, 67b, 67c;
  - pictures-212-save-failed.spec.ts is copied to e2e/.
    python3 -I apply.py <scratch checkout> <this folder>
(workspace-be, 2026-12-08; the first half is workspace-e8's apply.py.)
"""
import sys
from pathlib import Path

wt, here = Path(sys.argv[1]), Path(sys.argv[2])


def text(name: str) -> str:
    """The case file of this name in the folder, or the same with ".txt" at the end (how the evidence branch keeps it)."""
    p = here / name
    return (p if p.exists() else here / (name + ".txt")).read_text()

spec = wt / "e2e" / "notify-stopped.spec.ts"
s = spec.read_text()
mark = "\n}\n\n// ---- The two words that close the strip"
assert s.count(mark) == 1, "the end of the 67 block was not found exactly once"
assert "PICTURES ONLY" not in s, "already applied"
spec.write_text(s.replace(mark, "\n" + text("core-answers-wrong.cases.ts").rstrip("\n") + mark))
print("applied to", spec)
new = wt / "e2e" / "pictures-212-save-failed.spec.ts"
new.write_text(text("pictures-212-save-failed.spec.ts"))
print("copied to", new)
