#!/usr/bin/env python3
"""web#215: put the frames of each scene side by side, each under a line that says which moment it is, with one line
at the foot that says how the frames were taken.
    python3 -I compose.py <frames dir> <out dir> [project]
Uses ImageMagick (`magick`). Nothing is drawn onto the frames themselves: the words stand above and below them.
Before a picture is made, what its captions say is checked against what the case itself wrote down beside each frame
(`<frame>-<project>.json`, written by `shot` in e2e/web-215.spec.ts): a caption that the record does not bear out
stops the script.
(workspace-4a, 2026-12-08; the layout is workspace-be's compose.py for web#212, which is workspace-c6's and
workspace-e8's for PR web#199, so that the pictures of these tickets read alike.)
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

# PingFang is not a file ImageMagick can read on this Mac; Hiragino Sans GB has the Chinese and the Latin letters.
FONT = "/System/Library/Fonts/Hiragino Sans GB.ttc"
INK, PAPER, RULE = "#1f1d1b", "#ffffff", "#c9c4bd"

WORDS = {
    "zh": {"heading": "通知", "offline": "连不上，请稍后再试。", "not_yet": "这台设备还没开通知。", "can": "这台设备收得到通知。", "me": "通知我", "again": "再试一次", "unread": "暂时没连上。你存的东西都还在。", "retrying": "正在重试…",
           "one_more": "设置里已经打开了，还差最后一下。", "connect": "接上通知", "devices": "设备", "last": "这是最后一台管理档的设备，不能降档或撤销。"},
    "en": {"heading": "Notifications", "offline": "No connection. Try again later.", "not_yet": "Notifications are not turned on for this device yet.", "can": "This device can receive notifications.",
           "me": "Notify me", "again": "Try again", "unread": "Couldn't connect just now. Everything you saved is still here.", "retrying": "Trying again…", "one_more": "It's on in settings — one more step.", "connect": "Connect notifications", "devices": "Devices",
           "last": "This is the last device with the manage tier. It cannot be lowered or revoked."},
}

# scene -> the frames it is made of (the names `shot` was given, without the language), in order
SCENES = {
    "no-network": ["215-no-network-{lang}-a", "215-no-network-{lang}-b", "215-no-network-{lang}-c"],
    "entered-no-network": ["215-entered-no-network-{lang}-a", "215-entered-no-network-{lang}-b", "215-entered-no-network-{lang}-c"],
    "look-no-network": ["215-look-no-network-{lang}-a"],
    "devices": ["215-devices-{lang}-a", "215-devices-{lang}-b"],
}

MOMENTS = {
    "no-network": {
        "zh": {
            "title": "断网时在「通知」里按「通知我」，在浏览器的框里点「允许」（改了之后）",
            "a": "① 刚按完：页面上方说一次「连不上，请稍后再试。」；这一栏原样在：标题、开关、「这台设备还没开通知。」、「通知我」，钮能按；栏里没有那一句",
            "b": "② 几秒后：上方那一句收走了，屏上哪里都没有它；这一栏还是原样，「通知我」能按",
            "c": "③ 网回来，没离开这一页，再按一次「通知我」：接上了，读「这台设备收得到通知。」",
        },
        "en": {
            "title": "No network, “Notify me” pressed in Notifications, and Allow chosen in the browser's box (after the change)",
            "a": "① Just pressed: “No connection. Try again later.” once, at the top of the page; the column is as it was: heading, switch, “Notifications are not turned on for this device yet.”, “Notify me”, which can be pressed; the sentence is not in the column",
            "b": "② Seconds later: the sentence at the top is gone and is nowhere on the screen; the column is still as it was, and “Notify me” can be pressed",
            "c": "③ The network is back, the page not left, “Notify me” pressed again: connected, and it reads “This device can receive notifications.”",
        },
    },
    "entered-no-network": {
        "zh": {
            "title": "断网时进「通知」这一页，这一栏一次都没读出来（只有这时才出这一句和这个钮；字是用户体验给的，web#215 c7493014909）",
            "a": "① 进来时没网：一句「暂时没连上。你存的东西都还在。」，次要文字色，不是红的；底下一个钮「再试一次」，能按",
            "b": "② 网回来，按了「再试一次」，还在读的那一会儿：钮上是「正在重试…」，按不了；那一句还在",
            "c": "③ 读出来了：标题、开关、「这台设备还没开通知。」、「通知我」都在，那一句和那个钮不在了",
        },
        "en": {
            "title": "Notifications entered with no network, and the column was never read (the one time this sentence and this button are there; the words are user experience's, web#215 comment 7493014909)",
            "a": "① Entered with no network: one sentence, “Couldn't connect just now. Everything you saved is still here.”, in the quiet colour, not in red; one button under it, “Try again”, which can be pressed",
            "b": "② The network is back, “Try again” pressed, while it is still reading: the button reads “Trying again…” and cannot be pressed; the sentence is still there",
            "c": "③ Read: the heading, the switch, “Notifications are not turned on for this device yet.” and “Notify me” are there; the sentence and the button are gone",
        },
    },
    "look-no-network": {
        "zh": {
            "title": "按过「通知我」、在浏览器的框里点了「不允许」；去浏览器的设置里打开了通知，回到这一页的那一刻没网（没按任何钮）",
            "a": "① 回到最前：「还差最后一下」那一格在，「接上通知」能按；这一栏没有变成错句，页面上方什么都没说",
        },
        "en": {
            "title": "“Notify me” pressed and “do not allow” chosen in the browser's box; then notifications allowed in the browser's settings, and no network at the moment the page is back at the front (nothing pressed)",
            "a": "① Back at the front: the “one more step” cell is there and “Connect notifications” can be pressed; the column is not the error sentence, and nothing is said at the top",
        },
    },
    "devices": {
        "zh": {
            "title": "「设备」那一栏：改一台设备的权限没办成，随后重读列表也没读到",
            "a": "① 核心不让把最后一台管理档的设备降档，重读列表的那一次在路上丢了：列表在，那一行底下说着原因",
            "b": "② 整个断网时改另一台设备的权限：列表在，那一行说「连不上，请稍后再试。」，只此一处",
        },
        "en": {
            "title": "The Devices column: a change of a device's permission that did not go through, and the read of the list that follows did not get through either",
            "a": "① The core refuses to lower the last device with the manage tier, and the read of the list is lost on the way: the list is there, and the reason is said under that row",
            "b": "② The whole network gone and another device's permission changed: the list is there, and that row says “No connection. Try again later.”, in that one place",
        },
    },
}


def button(f, word):
    """The button with that word is on the page, can be pressed and is not waiting."""
    return any(b["word"] == word and not b["disabled"] and not b["waiting"] for b in f["buttons"])


def column(f, w):
    """The Notifications column is there and is not the error sentence."""
    return f["red"] == [] and w["heading"] in f["headings"] and button(f, w["heading"])


# What each caption says, as the record must have it. `w` are the words of the frame's language.
CHECKS = {
    "no-network": {
        "a": lambda f, w: f["top"] == [w["offline"]] and column(f, w) and f["line"] == w["not_yet"] and button(f, w["me"]),
        "b": lambda f, w: f["top"] == [] and column(f, w) and f["line"] == w["not_yet"] and button(f, w["me"]),
        "c": lambda f, w: column(f, w) and f["line"] == w["can"] and not any(b["word"] == w["me"] for b in f["buttons"]),
    },
    "entered-no-network": {
        "a": lambda f, w: f["red"] == [] and f["unread"] == [w["unread"]] and f["top"] == [] and f["line"] is None and [b["word"] for b in f["buttons"]] == [w["again"]] and button(f, w["again"]),
        "b": lambda f, w: f["red"] == [] and f["unread"] == [w["unread"]] and [(b["word"], b["disabled"], b["waiting"]) for b in f["buttons"]] == [(w["retrying"], True, True)],
        "c": lambda f, w: column(f, w) and f["unread"] == [] and f["line"] == w["not_yet"] and button(f, w["me"]) and not any(b["word"] in (w["again"], w["retrying"]) for b in f["buttons"]),
    },
    "look-no-network": {
        "a": lambda f, w: f["top"] == [] and column(f, w) and f["line"] == w["one_more"] and button(f, w["connect"]),
    },
    "devices": {
        "a": lambda f, w: f["red"] == [] and w["devices"] in f["headings"] and f["devices"] > 1 and f["reasons"] == [w["last"]],
        "b": lambda f, w: f["red"] == [] and w["devices"] in f["headings"] and f["devices"] > 1 and f["reasons"] == [w["offline"]] and f["top"] == [],
    },
}

FOOT = {
    "zh": "每一格是用例 e2e/web-215.spec.ts 自己拍的，格上的话对着用例在同一刻记下的页面内容核过（{cases}）。断网＝浏览器整个离线，读这台设备的那一次（GET /v1/devices/me）也发不出去。"
          "推送层是替身，核心是假核心（dev/fake-core.mjs），Playwright 的 Chromium，手机宽（Pixel 7）；不是真机，也不是真的飞行模式。",
    "en": "Each frame was taken by the case file e2e/web-215.spec.ts itself, and each caption was checked against what the case wrote down of the page at that moment ({cases}). No network = the browser offline as a whole, so the read of this device (GET /v1/devices/me) does not get out either. "
          "Stand-in push layer, the fake core (dev/fake-core.mjs), Playwright's Chromium, phone width (Pixel 7); not a real phone, and not a real flight mode.",
}
CASES = {
    "no-network": {"zh": "①② 是第 1 条，③ 是第 2 条：同样的步骤，接着网回来再按一次", "en": "① and ② are case 1, ③ is case 2: the same steps, then the network back and the button pressed again"},
    "entered-no-network": {"zh": "第 4 条", "en": "case 4"},
    "look-no-network": {"zh": "第 3b 条", "en": "case 3b"},
    "devices": {"zh": "第 5 条", "en": "case 5"},
}


def magick(*args: str) -> None:
    subprocess.run(["magick", *args], check=True)


def size_of(path: Path, what: str) -> int:
    return int(subprocess.run(["magick", "identify", "-format", what, str(path)], check=True, capture_output=True, text=True).stdout)


def label(text: str, width: int, size: int, out: Path, pad: int = 10) -> None:
    if not any("一" <= ch <= "鿿" for ch in text):
        text = text.replace("“", '"').replace("”", '"')
    else:
        # A Chinese line is broken where it is full, not at the few spaces that stand around a figure or a Latin word.
        text = text.replace(" ", chr(0xA0))
    magick("-background", PAPER, "-fill", INK, "-font", FONT, "-pointsize", str(size), "-size", f"{width}x", f"caption:{text}",
           "-bordercolor", PAPER, "-border", f"0x{pad}", str(out))


def main() -> None:
    frames, out = Path(sys.argv[1]), Path(sys.argv[2])
    project = sys.argv[3] if len(sys.argv) > 3 else "phone"
    out.mkdir(parents=True, exist_ok=True)
    for scene, names in SCENES.items():
        for lang in ("zh", "en"):
            words, w = MOMENTS[scene][lang], WORDS[lang]
            letters = "abc"[: len(names)]
            for letter, name in zip(letters, names):
                record = frames / f"{name.format(lang=lang)}-{project}.json"
                f = json.loads(record.read_text())
                assert CHECKS[scene][letter](f, w), f"{record.name}: the record does not bear out caption {letter}: {json.dumps(f, ensure_ascii=False)}"
            scale, gap = ("60%" if project == "phone" else "50%"), 24
            with tempfile.TemporaryDirectory() as tmp:
                t = Path(tmp)
                smalls, caps = [], []
                for letter, name in zip(letters, names):
                    src = frames / f"{name.format(lang=lang)}-{project}.png"
                    small = t / f"{letter}-small.png"
                    magick(str(src), "-resize", scale, "-bordercolor", RULE, "-border", "1", str(small))
                    cap = t / f"{letter}-cap.png"
                    label(words[letter], size_of(small, "%w"), 25, cap)
                    smalls.append(small)
                    caps.append(cap)
                # The captions of one row are as high as the tallest of them, each starting at the top: the frames
                # stand on one line.
                tallest = max(size_of(c, "%h") for c in caps)
                cells = []
                for i, (small, cap) in enumerate(zip(smalls, caps)):
                    wd = size_of(small, "%w")
                    even = t / f"{i}-cap-even.png"
                    magick(str(cap), "-background", PAPER, "-gravity", "north", "-extent", f"{wd}x{tallest}", str(even))
                    cell = t / f"{i}.png"
                    args = [str(even), str(small), "-background", PAPER, "-gravity", "west", "-append"]
                    if i < len(smalls) - 1:
                        # room to the right of every frame but the last
                        args += ["-gravity", "east", "-splice", f"{gap}x0"]
                    magick(*args, str(cell))
                    cells.append(str(cell))
                row = t / "row.png"
                magick(*cells, "-background", PAPER, "+append", str(row))
                # A scene of one frame is as wide as two, so that its title and foot do not stand in a narrow strip.
                wd = max(size_of(row, "%w"), 2 * size_of(smalls[0], "%w") + gap)
                head = t / "head.png"
                label(words["title"], wd, 34, head, 16)
                base = t / "foot.png"
                label(FOOT[lang].format(cases=CASES[scene][lang]), wd, 22, base, 16)
                final = out / f"{scene}-{lang}-{project}.png"
                magick(str(head), str(row), str(base), "-background", PAPER, "-gravity", "west", "-append", "-bordercolor", PAPER, "-border", "28", "-strip", str(final))
                print(final.name, subprocess.run(["magick", "identify", "-format", "%wx%h", str(final)], capture_output=True, text=True).stdout)


if __name__ == "__main__":
    main()
