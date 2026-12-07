#!/usr/bin/env python3
"""web#190: the numbers the pull request quotes, from the readings of measure.mjs.  figures.py <shots dir>"""
import json, sys
d = sys.argv[1]
runs = {t: json.load(open(f"{d}/{t}.json"))["runs"] for t in ("main", "branch")}
def rd(tag, lang, kind, width, page): return next(r for r in runs[tag] if (r["lang"], r["kind"], r["width"], r["page"]) == (lang, kind, width, page))
def row(r):
    b = r["bar"]
    return f"bar {b['width']} × {b['height']} at left {b['left']}; tab lefts " + ", ".join(str(t["left"]) for t in r["tabs"]) + "; tab rights " + ", ".join(str(t["right"]) for t in r["tabs"])
for lang, kind, width in [("zh", "phone", 412), ("zh", "computer", 800), ("en", "computer", 800), ("zh", "computer", 1280), ("en", "computer", 1280)]:
    for page in ("assistants", "notify"):
        a, b = rd("main", lang, kind, width, page), rd("branch", lang, kind, width, page)
        print(lang, kind, width, page, "| main:", row(a)); print(" " * 8, "same here" if row(a) == row(b) else "HERE: " + row(b))
        if kind == "computer" and width == 1280: print(" " * 8, "tab tops main", [t["top"] for t in a["tabs"]], "here", [t["top"] for t in b["tabs"]])
for tag in ("main", "branch"):
    r = rd(tag, "zh", "phone", 412, "notify"); t = next(x for x in r["tabs"] if x["current"]); o = next(x for x in r["tabs"] if not x["current"])
    print(tag, "current tab:", t["weight"], t["color"], t["under"], "| another:", o["weight"], o["color"], o["under"], "| bar overflow", r["bar"]["overflow"], "inside", r["bar"]["scrollWidth"], r["bar"]["clientWidth"], r["bar"]["scrollHeight"], r["bar"]["clientHeight"], "moved", r["bar"]["moved"], r["bar"]["movedY"], "| faces", r.get("faces"))
    r = rd(tag, "en", "phone", 412, "notify"); print(tag, "en faces", r.get("faces"), "bar inside", r["bar"]["scrollWidth"], r["bar"]["clientWidth"], "moved", r["bar"]["moved"])
for width in (412, 320):
    for page in ("assistants", "rules", "devices", "calendar", "notify", "account"):
        r = rd("main", "en", "phone", width, page); b = r["bar"]
        print("main en", width, page, "row reaches", round(r["tabs"][-1]["right"] - b["left"], 2), "of", b["width"], "| shown up to", [t["text"] for t in r["tabs"] if t["left"] < b["right"]][-1], "| current", next(t["text"] for t in r["tabs"] if t["current"]), "at", next((round(t["left"]-b["left"],1), round(t["right"]-b["left"],1)) for t in r["tabs"] if t["current"]))
for page in ("assistants", "notify"):
    for tag in ("main", "branch"):
        r = rd(tag, "en", "computer", 761, page); b = r["bar"]
        print(tag, "en computer 761", page, "bar", b["width"], "×", b["height"], "lines", [t["line"] for t in r["tabs"]], "row reaches", round(max(t["right"] for t in r["tabs"]) - b["left"], 1))
