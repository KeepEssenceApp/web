#!/usr/bin/env python3
"""web#212: put the frames of each picture case side by side, each under a line that says which moment it is, with
one line at the foot that says what the case itself recorded (<name>-<project>.json): what the core answered, and what
the page said.
    python3 -I compose.py <frames dir> <out dir>
Uses ImageMagick (`magick`). Nothing is drawn onto the frames themselves: the words stand above and below them.
Before a picture is made, what its captions say is checked against the record (CHECKS): a caption that the record
does not bear out stops the script.
(workspace-be, 2026-12-08; the layout is workspace-c6's and workspace-e8's compose.py for PR web#199's pictures, so
that the three pictures of that route read alike.)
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
    "zh": {"failed": "出错了，请稍后再试。", "not_saved": "没存入：出错了，请稍后再试。", "saved": "已存入。", "not_yet": "这台设备还没开通知。", "me": "通知我", "cores": "核心出了问题。"},
    "en": {"failed": "Something went wrong. Try again later.", "not_saved": "Not saved: Something went wrong. Try again later.", "saved": "Saved.",
           "not_yet": "Notifications are not turned on for this device yet.", "me": "Notify me", "cores": "Something went wrong in the core."},
}

MOMENTS = {
    "core-answers-wrong": {
        "zh": {
            "title": "核心答错（交订阅那一下，核心回 500，回话里带着它自己那一句「核心出了问题。」）：按了「通知我」，在浏览器的框里点「允许」",
            "a": "① 点了「允许」：页面上方说一次「出错了，请稍后再试。」，不是回话里那一句；这台设备仍读「这台设备还没开通知。」，「通知我」又能按",
            "b": "② 几秒后（浏览器的问话也返回了）：那句收走了，没有第二句，也没有再交一次；「通知我」仍能按",
        },
        "en": {
            "title": "The core answers wrong (the hand-in is answered 500, and the answer carries the core's own sentence “Something went wrong in the core.”): “Notify me” pressed, and Allow chosen in the browser's box",
            "a": "① Allow chosen: “Something went wrong. Try again later.” once, at the top of the page, and not the sentence in the answer; this device still reads “Notifications are not turned on for this device yet.”, and “Notify me” can be pressed again",
            "b": "② Seconds later (the browser's question has given back): the sentence is gone, no second one, nothing handed in again; “Notify me” can still be pressed",
        },
    },
    "save-failed": {
        "zh": {
            "title": "存入失败（存这一条时核心回 500，回话里带着它自己那一句「核心出了问题。」）：在「今天」的框里打了一段字，点「存入」",
            "a": "① 点了「存入」：框下面那一行读「没存入：出错了，请稍后再试。」，不是回话里那一句；打的字还在框里，「存入」还能按",
            "b": "② 没有重打，再点一次「存入」（这一回核心照常回答）：框收起来了，页面上方说「已存入。」",
        },
        "en": {
            "title": "A save that fails (the core answers the save with 500, and the answer carries the core's own sentence “Something went wrong in the core.”): something typed into the box on Today, and Save pressed",
            "a": "① Save pressed: the line under the box reads “Not saved: Something went wrong. Try again later.”, and not the sentence in the answer; what was typed is still in the box, and Save can be pressed",
            "b": "② Nothing typed again, Save pressed once more (the core answers as usual this time): the box is put away, and the top of the page says “Saved.”",
        },
    },
}


def pressable(f, word):
    return [(b["word"], b["disabled"], b["waiting"]) for b in f["buttons"]] == [(word, False, False)]


# What each caption says, as the record must have it. `w` are the words of the frame's language.
CHECKS = {
    "core-answers-wrong": {
        "a": lambda f, w: f["top"] == [w["failed"]] and f["topIsRed"] == 1 and f["column"] == [] and f["line"] == w["not_yet"] and pressable(f, w["me"]) and f["coresSentenceOnPage"] is False,
        "b": lambda f, w: f["top"] == [] and f["column"] == [] and f["line"] == w["not_yet"] and pressable(f, w["me"]) and f["coresSentenceOnPage"] is False,
    },
    "save-failed": {
        "a": lambda f, w: f["sheetOpen"] is True and f["line"] == [w["not_saved"]] and f["lineIsRed"] == 1 and f["typedOnPage"] is True and f["saveCanBePressed"] is True and f["top"] == []
        and f["coresSentenceOnPage"] is False,
        "b": lambda f, w: f["sheetOpen"] is False and f["top"] == [w["saved"]] and f["topIsRed"] == 0 and f["coresSentenceOnPage"] is False,
    },
}


def checks_whole(scene, facts, w):
    """What the foot says, as the record must have it."""
    first = facts["answered"][0]
    assert first == {"status": 500, "body": {"error": {"code": "server_error", "message": w["cores"]}}}, f"what the core answered: {first}"
    if scene == "core-answers-wrong":
        assert [(x["where"], x["text"]) for x in facts["told"]] == [("top", w["failed"])], f"said in all: {facts['told']}"
        assert len(facts["answered"]) == 1
        assert sum(1 for c in facts["calls"] if c.startswith("PUT ")) == 1
    else:
        assert [a["status"] for a in facts["answered"]] == [500, 201]
        it = facts["items"]
        assert it["afterFailure"] == it["before"] and it["afterSave"] == it["before"] + 1, it


def magick(*args: str) -> None:
    subprocess.run(["magick", *args], check=True)


def width_of(path: Path) -> int:
    return int(subprocess.run(["magick", "identify", "-format", "%w", str(path)], check=True, capture_output=True, text=True).stdout)


def height_of(path: Path) -> int:
    return int(subprocess.run(["magick", "identify", "-format", "%h", str(path)], check=True, capture_output=True, text=True).stdout)


def label(text: str, width: int, size: int, out: Path, pad: int = 10) -> None:
    if not any("一" <= ch <= "鿿" for ch in text):
        text = text.replace("“", '"').replace("”", '"')
    else:
        # A Chinese line is broken where it is full, not at the few spaces that stand around a figure or a Latin word.
        text = text.replace(" ", chr(0xA0))
    magick("-background", PAPER, "-fill", INK, "-font", FONT, "-pointsize", str(size), "-size", f"{width}x", f"caption:{text}",
           "-bordercolor", PAPER, "-border", f"0x{pad}", str(out))


def foot(scene: str, facts: dict, lang: str) -> str:
    first = facts["answered"][0]
    came = f"{first['status']} " + json.dumps(first["body"], ensure_ascii=False, separators=(",", ":"))
    if scene == "core-answers-wrong":
        x = facts["told"][0]
        shown = (x["went"] - x["came"]) / 1000
        puts = sum(1 for c in facts["calls"] if c.startswith("PUT "))
        did = facts["did"]
        if lang == "zh":
            return (f"用例自己记下的：交订阅那一下，替身回的是 {came}（真核心自己出错时回的就是这一份，按页面要的语言给句子）。"
                    f"从点「允许」到最后一格，页面一共说了 1 句：「{x['text']}」（页面上方，停留 {shown:.1f} 秒）；回话里那一句两格里都不在页面上。"
                    f"浏览器的问话 {did.get('ask')} 次，订阅 {did.get('subscribe')} 次，交订阅的请求发起 {puts} 次。"
                    "替身的推送层和替身的核心回话，Playwright 的 Chromium，手机宽（Pixel 7）；不是真机，也没有连真核心。")
        return (f"As the case itself recorded: the hand-in was answered {came} (what the real core answers when it fails itself, with its sentence in the language the page asked for). "
                f"From Allow to the last frame the page said 1 sentence in all: \"{x['text']}\" (top of the page, shown for {shown:.1f} s); the sentence in the answer is on the page in neither frame. "
                f"The browser's question: {did.get('ask')}; subscribed: {did.get('subscribe')}; hand-in requests started: {puts}. "
                "Stand-in push layer and a stand-in answer of the core's, Playwright's Chromium, phone width (Pixel 7); not a real phone, and no real core.")
    it = facts["items"]
    if lang == "zh":
        return (f"用例自己记下的：第一次点「存入」，核心回的是 {came}（假核心自己出错时回的，和真核心同一份，按页面要的语言给句子）；回话里那一句两格里都不在页面上；"
                f"账户里的条目数没变（{it['before']} → {it['afterFailure']}）。第二次点「存入」核心回 {facts['answered'][1]['status']}，条目数 {it['afterSave']}。"
                "假核心（dev/fake-core.mjs），Playwright 的 Chromium，手机宽（Pixel 7）；不是真机，也没有连真核心。")
    return (f"As the case itself recorded: at the first press of Save the core answered {came} (what the fake core answers when it fails itself, the same as the real core, with its sentence in the language the page asked for); "
            f"the sentence in the answer is on the page in neither frame; the account held as many entries as before ({it['before']} → {it['afterFailure']}). "
            f"At the second press the core answered {facts['answered'][1]['status']}, and the account held {it['afterSave']}. "
            "Fake core (dev/fake-core.mjs), Playwright's Chromium, phone width (Pixel 7); not a real phone, and no real core.")


def main() -> None:
    frames, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    records = sorted(frames.glob("*-phone.json")) + sorted(frames.glob("*-desktop.json"))
    assert records, "no records"
    for record in records:
        facts = json.loads(record.read_text())
        name, lang, project = facts["name"], facts["lang"], facts["project"]
        scene = name[: -len(lang) - 1]
        words, w = MOMENTS[scene][lang], WORDS[lang]
        letters = [f["frame"] for f in facts["frames"]]
        assert letters == sorted(CHECKS[scene]), f"{record.name}: frames {letters}"
        for f in facts["frames"]:
            assert CHECKS[scene][f["frame"]](f, w), f"{record.name}: the record does not bear out caption {f['frame']}: {json.dumps(f, ensure_ascii=False)}"
        checks_whole(scene, facts, w)
        scale = "60%" if project == "phone" else "62%"
        gap = 24
        with tempfile.TemporaryDirectory() as tmp:
            t = Path(tmp)
            smalls, caps = [], []
            for f in facts["frames"]:
                letter = f["frame"]
                src = frames / f"{name}-{project}-{letter}.png"
                small = t / f"{letter}-small.png"
                magick(str(src), "-resize", scale, "-bordercolor", RULE, "-border", "1", str(small))
                cap = t / f"{letter}-cap.png"
                label(words[letter], width_of(small), 25, cap)
                smalls.append(small)
                caps.append(cap)
            # The captions of one row are as high as the tallest of them, each starting at the top: the frames stand
            # on one line.
            tallest = max(height_of(c) for c in caps)
            cells = []
            for i, (small, cap) in enumerate(zip(smalls, caps)):
                wd = width_of(small)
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
            wd = width_of(row)
            head = t / "head.png"
            label(words["title"], wd, 34, head, 16)
            base = t / "foot.png"
            label(foot(scene, facts, lang), wd, 22, base, 16)
            final = out / f"{name}-{project}.png"
            magick(str(head), str(row), str(base), "-background", PAPER, "-gravity", "west", "-append", "-bordercolor", PAPER, "-border", "28", "-strip", str(final))
            print(final.name, subprocess.run(["magick", "identify", "-format", "%wx%h", str(final)], capture_output=True, text=True).stdout)


if __name__ == "__main__":
    main()
