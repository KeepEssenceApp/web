#!/usr/bin/env python3
"""web#190: what is drawn under the current page's tab, row by row.

  pixels.py <shots dir> <tag> [<tag> ...]

Reads the small pictures measure.mjs took (under-<lang>-<width>-<page>.png: from 10 px above the tab's lower edge to
6 px below it) and says, for the column of device pixels at the middle of the tab, how many rows in a run have which
colour. One line per picture, so two builds can be compared with diff.
"""
import sys, glob, os
from PIL import Image

def runs(path):
    im = Image.open(path).convert("RGB")
    w, h = im.size
    x = w // 2
    out, last, n = [], None, 0
    for y in range(h):
        c = "#%02x%02x%02x" % im.getpixel((x, y))
        if c == last:
            n += 1
        else:
            if last is not None:
                out.append(f"{n}×{last}")
            last, n = c, 1
    out.append(f"{n}×{last}")
    return f"{w}x{h}", out

d = sys.argv[1]
for tag in sys.argv[2:]:
    for p in sorted(glob.glob(os.path.join(d, tag, "under-*.png"))):
        size, r = runs(p)
        print(tag, os.path.basename(p)[6:-4], size, " ".join(r))
