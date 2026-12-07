#!/usr/bin/env python3
"""web#190: the pictures for the pull request, made from what measure.mjs took.

  make-evidence.py <shots dir> <out dir>

From <shots>/main (main 9147917c, "before") and <shots>/branch (this branch, "after"):
  - the top of the phone's screen (down to 300 CSS px) for the pages 用户体验 is to look at;
  - what is drawn under the current page's tab, each device pixel drawn as 4 × 4, so the lines can be counted;
  - a computer at 761 px in English, whole.
Phone pictures are a Pixel 7's (2.625 device pixels to a CSS pixel); 320 is the same phone made narrower.
Nothing here measures: the numbers are measure.mjs's, the cases are e2e/web-190.spec.ts.
"""
import json, os, sys
from PIL import Image

shots, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
DPR = 2.625
runs = {tag: json.load(open(f"{shots}/{tag}.json"))["runs"] for tag in ("main", "branch")}
NAME = {"main": "before", "branch": "after"}

def reading(tag, lang, width, page):
    return next(r for r in runs[tag] if r["kind"] == "phone" and r["lang"] == lang and r["width"] == width and r["page"] == page)

def top(tag, lang, width, page):
    """The top of the phone's screen: the page's heading, the tab bar and the start of the page."""
    im = Image.open(f"{shots}/{tag}/{lang}-{width}-{page}.png")
    im.crop((0, 0, im.width, min(im.height, round(300 * DPR)))).save(f"{out}/{lang}-{width}-{page}-{NAME[tag]}.png", optimize=True)

def bar(tag, lang, width, page):
    """What is drawn under the current page's tab: its first 80 CSS px, from 16 px above its lower edge to 6 px below
    it, each device pixel drawn as 4 × 4 so the lines can be counted."""
    r = reading(tag, lang, width, page)
    t = next(x for x in r["tabs"] if x["current"])
    im = Image.open(f"{shots}/{tag}/{lang}-{width}-{page}.png")
    box = (int((t["left"] - 10) * DPR), int((t["bottom"] - 16) * DPR), int((t["left"] + 70) * DPR), int((t["bottom"] + 6) * DPR) + 1)
    c = im.crop(box)
    c.resize((c.width * 4, c.height * 4), Image.Resampling.NEAREST).save(f"{out}/line-x4-{lang}-{width}-{page}-{NAME[tag]}.png", optimize=True)

# What 用户体验 is to look at (the ticket's list), after; and the same page before, where "before" is the report.
for lang, width, page in [("en", 412, "assistants"), ("en", 412, "notify"), ("en", 320, "assistants"), ("en", 320, "notify"), ("en", 320, "account"), ("zh", 320, "notify"), ("zh", 320, "account"), ("zh", 412, "notify")]:
    top("branch", lang, width, page)
for lang, width, page in [("en", 412, "notify"), ("en", 320, "notify"), ("zh", 320, "notify"), ("zh", 412, "notify")]:
    top("main", lang, width, page)
# The line under the current page's tab, enlarged: on the bar's last line and on a line above it; Chinese before and after.
for tag, lang, width, page in [("branch", "en", 412, "assistants"), ("branch", "en", 412, "notify"), ("branch", "zh", 412, "notify"), ("main", "zh", 412, "notify")]:
    bar(tag, lang, width, page)
# A computer's narrow window in English: one row that scrolled, now two lines.
for tag in ("main", "branch"):
    Image.open(f"{shots}/{tag}/en-761-notify.png").save(f"{out}/en-761-notify-computer-{NAME[tag]}.png", optimize=True)
print(len(os.listdir(out)), "pictures in", out)
