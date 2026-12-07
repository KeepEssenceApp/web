#!/usr/bin/env python3
"""web#190: the readings of measure.mjs as lines of text.
  table.py <shots dir> phone <tag>        which tabs stand on which line, and how far each line reaches, per page
  table.py <shots dir> same <tagA> <tagB> which readings differ between two builds (boxes and computed values)
"""
import json, sys
d = sys.argv[1]
def load(tag): return json.load(open(f"{d}/{tag}.json"))
def key(r): return (r["lang"], r["kind"], r["width"], r["page"])
if sys.argv[2] == "phone":
    for r in load(sys.argv[3])["runs"]:
        if r["kind"] != "phone": continue
        b = r["bar"]; lines = {}
        for t in r["tabs"]: lines.setdefault(t["line"], []).append(t)
        s = [" + ".join(f"{t['text']}{'*' if t['current'] else ''} {t['width']}" for t in lines[k]) + f" → {round(lines[k][-1]['right'] - b['left'], 2)}" for k in sorted(lines)]
        print(r["lang"], r["width"], r["page"].ljust(10), f"bar {b['width']}×{b['height']}", f"inside {b['scrollWidth']}/{b['clientWidth']}", "|", " ‖ ".join(s))
elif sys.argv[2] == "same":
    a = {key(r): r for r in load(sys.argv[3])["runs"]}; b = {key(r): r for r in load(sys.argv[4])["runs"]}
    for k in a:
        ra, rb = a[k], b[k]; diff = []
        for f in ("left", "right", "top", "bottom", "width", "height"):
            if ra["bar"][f] != rb["bar"][f]: diff.append(f"bar.{f} {ra['bar'][f]}→{rb['bar'][f]}")
        for ta, tb in zip(ra["tabs"], rb["tabs"]):
            for f in ("left", "right", "top", "bottom", "line", "weight", "color", "under"):
                if ta[f] != tb[f]: diff.append(f"{ta['text']}.{f} {ta[f]}→{tb[f]}")
        print(*k, "same" if not diff else f"{len(diff)} differ: " + "; ".join(diff[:6]) + (" …" if len(diff) > 6 else ""))
