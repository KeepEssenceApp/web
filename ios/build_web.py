#!/usr/bin/env python3
"""Build 「存入 KeepEssence」 as the shortcut that saves through the web page (r7.8, mark `web-save`).

What the share sheet or the screen hands over is put into the address of this site's `/save` page, and the
page saves it with the session the browser is signed in with. The shortcut itself is ten actions in a
straight line: it reads and writes no file, fetches nothing, shows no alert, notification, question or
menu, asks nothing on import, never runs itself, and has no "If". The last action opens

    https://keepessence.app/save#u=<address>&t=<title>&x=<text>&s=sc

with every value percent-encoded by "URL Encode" (so `&`, `=`, `#`, `%` and `+` inside a value never
reach the address as they are) and empty where there is nothing:

    u  the first web address found in what came (Get URLs from Input); empty when there is none
    t  the name iOS gives what came, only when what came is that one address and nothing else, and the
       name is not itself an address (a page shared from Safari is named by its title; a page read from
       the screen is named by its address)
    x  what came, as text, cut after TEXT_CUT characters; the page leaves it out when it is the address
       in `u` letter for letter
    s  always `sc`: the page counts the save under the shortcut's own entry

With nothing handed over all three are empty, and the page says that nothing came. Everything a person
reads is on the page: a run where the page does not come up has nothing to fall back on.

`ios/build.py` builds the earlier shortcut (r7.5), which saves by itself as a device of the account; it
is not changed and no longer writes latest.json. This script does both for the published file:

    python3.11 ios/build_web.py --sign public/ios                # build, check, sign: public/ios/存入 KeepEssence.shortcut
    python3.11 ios/build_web.py --latest public/ios/latest.json  # rewrite latest.json from the signed file
    python3.11 ios/build_web.py --latest --check public/ios/latest.json
    python3.11 ios/build_web.py --self-test                      # the address each kind of input gives

A build for any other origin is a test piece: it is named 「KE 网页存（测试）」 and never goes into public/."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import secrets
import subprocess
import sys
import uuid
from urllib.parse import quote, urlsplit

# The sequence number, the iCloud link file and the file format are the earlier builder's: one copy of each.
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import ICLOUD_LINK, LATEST_SCHEMA, icloud_link, sequence  # noqa: E402
from signature import certificates, for_anyone  # noqa: E402

PRODUCTION = "https://keepessence.app"
# The name the published file is imported under. The site's download address and "save a first one" are
# written for this name, so the shortcut that saves by itself and this one are never in a library together.
NAME = "存入 KeepEssence"
# Every build that does not open PRODUCTION. It can sit beside the published one without being taken for it.
TEST_NAME = "KE 网页存（测试）"
MARK = "web-save"
REVISION = "r7.8"
RELEASED = "2026-12-06"
# Settled by KE v2 用户体验 (2026-12-06). True as long as every run ends by opening the page.
NOTES = {
    "zh": ["每次存完，都会打开一页告诉你存上了没有。"],
    "en": ["After each save, a page opens to tell you whether it was saved."],
}
# How latest.json says that the published shortcut saves through the page (read by src/install-entry.ts).
WAY = "web"
# The one action that leaves the shortcut: "openurl" (Open URLs) or "showwebpage" (Show Web Page).
LAST = "openurl"
LAST_ACTIONS = {
    "openurl": lambda address: {"WFInput": address},
    "showwebpage": lambda address: {"WFURL": address, "WFEnterSafariReader": False},
}
# The page takes the first 2000 characters of `x` and says so when there were more. One more than that is
# sent, so the page can still tell a text that was cut from one that fits.
TEXT_CUT = 2001
ADDRESS = "{origin}/save#u=\ufffc&t=\ufffc&x=\ufffc&s=sc"
# What a shortcut that shows nothing of its own and touches nothing is made of.
ALLOWED = ("comment", "text.replace", "detect.link", "urlencode") + tuple(LAST_ACTIONS)
TYPES = ["ActionExtension", "ReceivesOnScreenContent"]
INPUT_CLASSES = ["WFURLContentItem", "WFSafariWebPageContentItem", "WFStringContentItem"]

INPUT = {"Type": "ExtensionInput"}
INPUT_NAME = {"Type": "ExtensionInput",
              "Aggrandizements": [{"Type": "WFPropertyVariableAggrandizement", "PropertyName": "Name"}]}
TRIM = r"\A\s+|\s+\z"
# The list of addresses as text is one address a line: the first is kept.
FIRST = r"\A\s*(\S*)[\s\S]*\z"
# Three lines are given: the first address, what came, and its name. When what came is that address and
# nothing else, and the name is not an address, the first two lines are taken away and the name is left.
# Anything else (no address, more than the address, a name that is an address, no name) leaves nothing.
# The name must be all that is left, on one line: with the address on the first line of what came and more
# text under it, the rest of the text would otherwise be taken for the name.
TITLE = r"(?i)\A(?:([^\n]+)\n\1\n(?!\s*https?://)(?=[^\n]*\z)|[\s\S]*\z)"
CUT = rf"\A([\s\S]{{0,{TEXT_CUT}}})[\s\S]*\z"


def text(template, *refs):
    """A text with references in it, as the Shortcuts editor writes one."""
    positions = [len(template[:i].encode("utf-16-le")) // 2 for i, c in enumerate(template) if c == "\ufffc"]
    return {"Value": {"string": template, "attachmentsByRange": {
        f"{{{p}, 1}}": ref for p, ref in zip(positions, refs, strict=True)
    }}, "WFSerializationType": "WFTextTokenString"}


def name_for(origin):
    return NAME if origin == PRODUCTION else TEST_NAME


def build(origin=PRODUCTION, last=LAST):
    actions = []

    def add(action, output=None, **parameters):
        uid = str(uuid.uuid5(uuid.NAMESPACE_URL, f"keepessence/{MARK}/{len(actions)}/{action}")).upper()
        actions.append({"WFWorkflowActionIdentifier": f"is.workflow.actions.{action}",
                        "WFWorkflowActionParameters": {"UUID": uid, **parameters}})
        return {"Type": "ActionOutput", "OutputUUID": uid, "OutputName": output}

    def replace(source, pattern, replacement):
        return add("text.replace", "Updated Text", WFInput=source, WFReplaceTextFind=pattern,
                   WFReplaceTextReplace=replacement, WFReplaceTextRegularExpression=True, WFReplaceTextCaseSensitive=True)

    def encode(ref):
        return add("urlencode", "URL Encoded Text", WFInput=text("\ufffc", ref), WFEncodeMode="Encode")

    add("comment", WFCommentActionText=f"KeepEssence {MARK} {REVISION}\n"
        "把交来的网址或文字放进 KeepEssence 网页的地址里，由网页存入。这条指令自己不读写文件、不联网、不提示。")
    came = replace(text("\ufffc", INPUT), TRIM, "")
    # The input is given as a text: handed over as a bare reference, Get URLs from Input finds nothing in a page.
    links = add("detect.link", "URLs", WFInput=text("\ufffc", INPUT))
    first = replace(text("\ufffc", links), FIRST, "$1")
    title = replace(text("\ufffc\n\ufffc\n\ufffc", first, came, INPUT_NAME), TITLE, "")
    cut = replace(text("\ufffc", came), CUT, "$1")
    u, t, x = encode(first), encode(title), encode(cut)
    add(last, **LAST_ACTIONS[last](text(ADDRESS.format(origin=origin), u, t, x)))
    return {
        "WFWorkflowClientVersion": "2607.1.3",
        "WFWorkflowMinimumClientVersion": 900,
        "WFWorkflowMinimumClientVersionString": "900",
        # The test piece is blue, so the two are told apart in a library that holds both.
        "WFWorkflowIcon": {"WFWorkflowIconStartColor": 4292093695 if origin == PRODUCTION else 463140863,
                           "WFWorkflowIconGlyphNumber": 59511},
        "WFWorkflowImportQuestions": [],
        "WFWorkflowTypes": TYPES,
        "WFWorkflowInputContentItemClasses": INPUT_CLASSES,
        "WFWorkflowHasShortcutInputVariables": True,
        "WFWorkflowOutputContentItemClasses": [],
        "WFWorkflowHasOutputFallback": False,
        "WFWorkflowActions": actions,
    }


def references(value):
    """Every reference to an action's output or to the input inside a parameter."""
    if isinstance(value, dict):
        if value.get("Type") in ("ActionOutput", "ExtensionInput", "Variable"):
            yield value
        else:
            for inner in value.values():
                yield from references(inner)
    elif isinstance(value, list):
        for inner in value:
            yield from references(inner)


def check(workflow, origin, last=LAST):
    """Refuse a build that could show something of its own, touch a file or the network, or open any
    address other than the one this script says. Raises ValueError with what is wrong."""
    wrong = []
    actions = workflow["WFWorkflowActions"]
    kinds = [a["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.") for a in actions]
    for kind in kinds:
        if kind not in ALLOWED:
            wrong.append(f"action {kind} is not one this shortcut may hold")
    if [k for k in kinds if k in LAST_ACTIONS] != [last] or kinds[-1] != last:
        wrong.append(f"the shortcut must end with one {last} and hold no other action that leaves it")
    if workflow["WFWorkflowImportQuestions"]:
        wrong.append("it asks something on import")
    if "WFWorkflowNoInputBehavior" in workflow:
        wrong.append("it sets what the system does when nothing is handed over")
    if workflow["WFWorkflowTypes"] != TYPES or workflow["WFWorkflowInputContentItemClasses"] != INPUT_CLASSES:
        wrong.append("it does not receive what was agreed (share sheet and screen; addresses, Safari pages, text)")
    made = {}
    for action, kind in zip(actions, kinds):
        parameters = action["WFWorkflowActionParameters"]
        for ref in references(parameters):
            if ref["Type"] == "Variable":
                wrong.append(f"{kind} reads a variable")
            elif ref["Type"] == "ActionOutput" and ref["OutputUUID"] not in made:
                wrong.append(f"{kind} reads the output of an action that does not come before it")
        made[parameters["UUID"]] = kind
    # The address: this origin, this shape, and nothing in it that did not come out of URL Encode.
    final = actions[-1]["WFWorkflowActionParameters"]
    address = final.get("WFInput") or final.get("WFURL") or {}
    value = address.get("Value", {})
    if value.get("string") != ADDRESS.format(origin=origin):
        wrong.append(f"the address is not {ADDRESS.format(origin=origin)!r}")
    for ref in value.get("attachmentsByRange", {}).values():
        if ref.get("Type") != "ActionOutput" or made.get(ref.get("OutputUUID")) != "urlencode":
            wrong.append("a value goes into the address without being percent-encoded")
    if len(value.get("attachmentsByRange", {})) != 3:
        wrong.append("the address does not carry exactly u, t and x")
    parsed = urlsplit(origin)
    if origin != PRODUCTION and not (parsed.scheme in ("http", "https") and parsed.hostname and parsed.path in ("", "/")
                                     and not parsed.query and not parsed.fragment and parsed.username is None):
        wrong.append(f"{origin!r} is not an origin")
    if wrong:
        raise ValueError("; ".join(dict.fromkeys(wrong)))


# ---------------------------------------------------------------------------------------------- self-test
# What the ten actions give for an input, worked out here as iOS does it as far as that is known. Two
# things are stand-ins and are settled on a device, not here: which addresses Get URLs from Input finds
# (here: http(s) addresses up to the next white space) and which characters URL Encode leaves alone
# (here: letters, digits and - . _ ~).
def _python(pattern):
    return pattern.replace(r"\z", r"\Z")


def run(workflow, came="", name=""):
    """The address the shortcut opens when iOS hands over `came` (as text) under `name`."""
    outputs = {}

    def value(parameter):
        if isinstance(parameter, str):
            return parameter
        inner = parameter["Value"]
        parts, refs = inner["string"].split("\ufffc"), list(inner["attachmentsByRange"].values())
        out = parts[0]
        for ref, part in zip(refs, parts[1:], strict=True):
            if ref["Type"] == "ExtensionInput":
                out += name if ref.get("Aggrandizements") else came
            else:
                out += outputs[ref["OutputUUID"]]
            out += part
        return out

    for action in workflow["WFWorkflowActions"]:
        kind = action["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.")
        p = action["WFWorkflowActionParameters"]
        if kind == "comment":
            continue
        if kind == "text.replace":
            replacement = re.sub(r"\$(\d)", r"\\\1", p["WFReplaceTextReplace"])
            outputs[p["UUID"]] = re.sub(_python(p["WFReplaceTextFind"]), replacement, value(p["WFInput"]))
        elif kind == "detect.link":
            outputs[p["UUID"]] = "\n".join(re.findall(r"https?://\S+", value(p["WFInput"])))
        elif kind == "urlencode":
            outputs[p["UUID"]] = quote(value(p["WFInput"]), safe="")
        elif kind in LAST_ACTIONS:
            return value(p.get("WFInput") or p["WFURL"])
    raise ValueError("the shortcut opens nothing")


def self_test():
    piece = build()
    check(piece, PRODUCTION)
    base = f"{PRODUCTION}/save#"
    long_text = "长" * 2500
    cases = [
        ("nothing handed over", "", "", "u=&t=&x=&s=sc"),
        ("a page shared from Safari, Chinese title", "https://example.com/a", "中文标题 & 更多",
         "u=https%3A%2F%2Fexample.com%2Fa&t=%E4%B8%AD%E6%96%87%E6%A0%87%E9%A2%98%20%26%20%E6%9B%B4%E5%A4%9A"
         "&x=https%3A%2F%2Fexample.com%2Fa&s=sc"),
        ("the page on screen (named by its address)", "https://example.com/a", "https://example.com/a",
         "u=https%3A%2F%2Fexample.com%2Fa&t=&x=https%3A%2F%2Fexample.com%2Fa&s=sc"),
        ("an address with & # ? = % +", "https://example.com/p?a=1&b=2%20c+d#part", "",
         "u=https%3A%2F%2Fexample.com%2Fp%3Fa%3D1%26b%3D2%2520c%2Bd%23part&t="
         "&x=https%3A%2F%2Fexample.com%2Fp%3Fa%3D1%26b%3D2%2520c%2Bd%23part&s=sc"),
        ("text with line breaks, no address", "第一行\n第二行 a&b=c#d", "第一行",
         "u=&t=&x=%E7%AC%AC%E4%B8%80%E8%A1%8C%0A%E7%AC%AC%E4%BA%8C%E8%A1%8C%20a%26b%3Dc%23d&s=sc"),
        ("text around an address", "看看这个 https://example.com/a 不错", "看看这个",
         "u=https%3A%2F%2Fexample.com%2Fa&t=&x=%E7%9C%8B%E7%9C%8B%E8%BF%99%E4%B8%AA%20https%3A%2F%2Fexample.com%2Fa"
         "%20%E4%B8%8D%E9%94%99&s=sc"),
        ("two addresses: the first", "https://one.example/ https://two.example/", "",
         "u=https%3A%2F%2Fone.example%2F&t=&x=https%3A%2F%2Fone.example%2F%20https%3A%2F%2Ftwo.example%2F&s=sc"),
        ("a long text is cut", long_text, "", f"u=&t=&x={quote('长' * TEXT_CUT, safe='')}&s=sc"),
        ("white space around what came", "  https://example.com/a \n", "Title",
         "u=https%3A%2F%2Fexample.com%2Fa&t=Title&x=https%3A%2F%2Fexample.com%2Fa&s=sc"),
        # The address on the first line and more text under it: the text is no title, whatever the name is.
        ("an address, then text under it; named by the address", "https://example.com/a\n好文章 推荐", "https://example.com/a",
         "u=https%3A%2F%2Fexample.com%2Fa&t=&x=https%3A%2F%2Fexample.com%2Fa%0A%E5%A5%BD%E6%96%87%E7%AB%A0%20%E6%8E%A8%E8%8D%90&s=sc"),
        ("an address, then text under it; named by the text", "https://example.com/a\n好文章 推荐", "好文章",
         "u=https%3A%2F%2Fexample.com%2Fa&t=&x=https%3A%2F%2Fexample.com%2Fa%0A%E5%A5%BD%E6%96%87%E7%AB%A0%20%E6%8E%A8%E8%8D%90&s=sc"),
        ("an address, then text under it; no name", "https://example.com/a\n好文章 推荐", "",
         "u=https%3A%2F%2Fexample.com%2Fa&t=&x=https%3A%2F%2Fexample.com%2Fa%0A%E5%A5%BD%E6%96%87%E7%AB%A0%20%E6%8E%A8%E8%8D%90&s=sc"),
        ("the address twice, on two lines", "https://example.com/a\nhttps://example.com/a", "Title",
         "u=https%3A%2F%2Fexample.com%2Fa&t=&x=https%3A%2F%2Fexample.com%2Fa%0Ahttps%3A%2F%2Fexample.com%2Fa&s=sc"),
        ("a title of two lines is no title", "https://example.com/a", "One\nTwo",
         "u=https%3A%2F%2Fexample.com%2Fa&t=&x=https%3A%2F%2Fexample.com%2Fa&s=sc"),
    ]
    failed = 0
    for label, came, name, wanted in cases:
        got = run(piece, came, name)
        ok = got == base + wanted
        failed += not ok
        print(("ok   " if ok else "FAIL ") + label)
        if not ok:
            print(f"     wanted {base + wanted}\n     got    {got}")
    # The checks themselves: each of these builds must be refused.
    for label, spoil in [
        ("an alert", lambda w: w["WFWorkflowActions"].insert(1, {"WFWorkflowActionIdentifier": "is.workflow.actions.alert",
                                                                 "WFWorkflowActionParameters": {"UUID": "X"}})),
        ("a second way out", lambda w: w["WFWorkflowActions"].insert(1, dict(w["WFWorkflowActions"][-1]))),
        ("an import question", lambda w: w["WFWorkflowImportQuestions"].append({})),
        ("another address", lambda w: w["WFWorkflowActions"][-1]["WFWorkflowActionParameters"]["WFInput"]["Value"]
            .__setitem__("string", "https://example.com/save#u=\ufffc&t=\ufffc&x=\ufffc&s=sc")),
        ("a value that is not encoded", lambda w: (lambda refs: refs.__setitem__(next(iter(refs)), INPUT))(
            w["WFWorkflowActions"][-1]["WFWorkflowActionParameters"]["WFInput"]["Value"]["attachmentsByRange"])),
    ]:
        spoiled = build()
        spoil(spoiled)
        try:
            check(spoiled, PRODUCTION)
        except ValueError:
            print("ok   refused: " + label)
        else:
            failed += 1
            print("FAIL not refused: " + label)
    return failed


# ---------------------------------------------------------------------------------------------- signing
def sign(folder, origin, last):
    """Build, check and sign into `folder`. The file name, which is the name the shortcut is imported
    under, is decided here from the origin and by nothing else. The signed file is there under that name,
    looked at, or nothing signed by this run is there at all: whatever goes wrong after the signing, a file
    that was there before is as it was."""
    workflow = build(origin, last)
    check(workflow, origin, last)
    name = name_for(origin)
    if origin != PRODUCTION and "public" in folder.resolve().parts:
        raise ValueError("a test piece does not go under public/")
    folder.mkdir(parents=True, exist_ok=True)
    unsigned = folder / f"{name}.unsigned.shortcut"
    signed = folder / f"{name}.shortcut"
    # `shortcuts` writes under a name of this run's own, and the file gets its name when it has been looked
    # at (as in ios/build_inplace.py). What is deleted after an error is this run's and nothing else, and it
    # is deleted in one place, for every error: not in the branch of one of them.
    making = folder / f".{secrets.token_hex(8)}.signing.shortcut"
    unsigned.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
    try:
        subprocess.run(["shortcuts", "sign", "--mode", "anyone", "--input", str(unsigned), "--output", str(making)],
                       check=True, capture_output=True)
        data = making.read_bytes()
        subjects = certificates(data)
        # Signed for anyone: three certificates of Apple's, the first named by a number and not by a person
        # (ios/signature.py reads them field by field, as OpenSSL or as LibreSSL writes them).
        if not for_anyone(subjects):
            raise ValueError(f"the signature is not Apple's three certificates: {subjects}")
        making.chmod(0o644)
        os.replace(making, signed)
    finally:
        making.unlink(missing_ok=True)
        if origin == PRODUCTION:
            # Only the signed file is published.
            unsigned.unlink(missing_ok=True)
    return signed, len(data), hashlib.sha256(data).hexdigest(), len(workflow["WFWorkflowActions"])


# ------------------------------------------------------------------------------- self-test of the signing
def signing_test():
    """sign() with stand-ins for `shortcuts` and `openssl` on the PATH (ios/build_inplace.py's: one copy of
    them; no Mac is needed, nothing is signed for real and nothing goes online). What is checked is what is
    in the folder afterwards, above all after each way the signing can go wrong. One line per case; returns
    how many failed."""
    import stat
    import tempfile
    from build_inplace import OPENSSL_STAND_IN, SIGNER_STAND_IN

    published = f"{NAME}.shortcut"
    failed = 0

    def case(label, check_it):
        nonlocal failed
        try:
            check_it()
            print("ok   " + label)
        except AssertionError as wrong:
            failed += 1
            print(f"FAIL {label}: {wrong}")

    def refused(action, words):
        try:
            action()
        except (ValueError, subprocess.CalledProcessError) as problem:
            assert words in str(problem), f"refused with {str(problem)!r}, not with {words!r}"
            return
        raise AssertionError("it went through")

    with tempfile.TemporaryDirectory() as made:
        top = Path(made).resolve()
        both, lone = top / "bin", top / "bin-without-openssl"
        for folder, programs in ((both, {"shortcuts": SIGNER_STAND_IN, "openssl": OPENSSL_STAND_IN}), (lone, {"shortcuts": SIGNER_STAND_IN})):
            folder.mkdir()
            for program, source in programs.items():
                (folder / program).write_text(source.format(python=sys.executable, there=str(top)), encoding="utf-8")
                (folder / program).chmod(0o755)
        # Under this mask `shortcuts` makes a file only this user can read: the published file is 644 all the same.
        path, mask = os.environ.get("PATH", ""), os.umask(0o077)
        counter = iter(range(1000))

        def attempt(mood, folder, programs=both):
            (top / "mood").write_text(mood)
            os.environ["PATH"] = str(programs)
            return sign(folder, PRODUCTION, LAST)

        def left(folder):
            return sorted(file.name for file in folder.iterdir()) if folder.is_dir() else []

        def good():
            folder = top / f"out-{next(counter)}"
            file, size, digest, count = attempt("good", folder)
            assert left(folder) == [published] and file == folder / published, f"left: {left(folder)}"
            data = file.read_bytes()
            assert data[:4] == b"AEA1" and (size, digest, count) == (len(data), hashlib.sha256(data).hexdigest(), 10)
            assert stat.S_IMODE(file.stat().st_mode) == 0o644, "the signed file is not of mode 644"

        def goes_wrong(mood, words, programs=both):
            def check_it():
                # In an empty folder: nothing is left. Beside a file signed before: that file is as it was.
                folder = top / f"out-{next(counter)}"
                refused(lambda: attempt(mood, folder, programs), words)
                assert left(folder) == [], f"left behind: {left(folder)}"
                (folder / published).write_bytes(b"the file that was there before")
                refused(lambda: attempt(mood, folder, programs), words)
                assert left(folder) == [published], f"left behind: {left(folder)}"
                assert (folder / published).read_bytes() == b"the file that was there before", "the file that was there before was touched"
            return check_it

        def replaced():
            folder = top / f"out-{next(counter)}"
            folder.mkdir()
            (folder / published).write_bytes(b"the file that was there before")
            attempt("good", folder)
            assert left(folder) == [published] and (folder / published).read_bytes()[:4] == b"AEA1", "the file that was there before was not replaced"

        def test_piece():
            # A build for another origin is not published: its unsigned build stays beside it, as it always did.
            origin = "http://127.0.0.1:8791"
            unsigned, signed = f"{TEST_NAME}.unsigned.shortcut", f"{TEST_NAME}.shortcut"
            folder = top / f"out-{next(counter)}"
            os.environ["PATH"] = str(both)
            for mood, words in (("the signing fails", "shortcuts"), ("a person", "not Apple's three certificates")):
                (top / "mood").write_text(mood)
                refused(lambda: sign(folder, origin, LAST), words)
                assert left(folder) == [unsigned], f"{mood}: left {left(folder)}"
                assert plistlib.loads((folder / unsigned).read_bytes()) == build(origin, LAST), f"{mood}: the unsigned build is not the build"
            (top / "mood").write_text("good")
            file, size, digest, count = sign(folder, origin, LAST)
            assert left(folder) == sorted([signed, unsigned]) and file == folder / signed and file.read_bytes()[:4] == b"AEA1", f"left: {left(folder)}"
            assert plistlib.loads((folder / unsigned).read_bytes()) == build(origin, LAST), "the unsigned build is not the build"

        def command_line():
            """The script as it is run: what it says is what is on the disk."""
            folder = top / f"out-{next(counter)}"
            for mood, words in (("no chain", "not written: the head of the signed file"), ("a person", "not written: the signature is not Apple's three certificates")):
                (top / "mood").write_text(mood)
                ran = subprocess.run([sys.executable, "-B", __file__, "--sign", str(folder)], capture_output=True, text=True, env={**os.environ, "PATH": str(both)})
                assert ran.returncode == 1 and ran.stderr.startswith(words) and ran.stdout == "", (mood, ran.returncode, ran.stdout, ran.stderr)
                assert "Traceback" not in ran.stderr and left(folder) == [], (mood, ran.stderr, left(folder))
            (top / "mood").write_text("good")
            ran = subprocess.run([sys.executable, "-B", __file__, "--sign", str(folder)], capture_output=True, text=True, env={**os.environ, "PATH": str(both)})
            assert ran.returncode == 0 and ran.stdout.split("\n")[0] == str(folder / published) and left(folder) == [published], (ran.returncode, ran.stdout, ran.stderr)

        try:
            case("signed: only the signed file stays, under the name it is published by, of mode 644", good)
            case("`shortcuts sign` fails: nothing signed is left, a file that was there before is as it was", goes_wrong("the signing fails", "shortcuts"))
            case("openssl ends with 1: nothing signed is left, a file that was there before is as it was", goes_wrong("openssl fails", "openssl could not read"))
            case("no openssl on the PATH: nothing signed is left, a file that was there before is as it was", goes_wrong("good", "openssl could not be run", lone))
            case("the head of the signed file carries no chain of certificates: nothing signed is left, a file that was there before is as it was",
                 goes_wrong("no chain", "does not carry a chain"))
            case("signed in a person's name: nothing signed is left, a file that was there before is as it was", goes_wrong("a person", "not Apple's three certificates"))
            case("a file that was there before is replaced when the signing works", replaced)
            case("a test piece (another origin): the unsigned build stays when the signing goes wrong and nothing signed is left; signed, it stays beside the signed file", test_piece)
            case("the script as it is run: `not written` and 1 when nothing signed is there, the file's name and 0 when it is", command_line)
        finally:
            os.environ["PATH"] = path
            os.umask(mask)
    return failed


# ---------------------------------------------------------------------------------------------- latest.json
def latest(folder, link_file=ICLOUD_LINK):
    """What latest.json says about the signed file in `folder` (public/ios)."""
    file = folder / f"{NAME}.shortcut"
    data = file.read_bytes()
    if data[:4] != b"AEA1":
        raise ValueError(f"{file} is not a signed shortcut (python3.11 ios/build_web.py --sign {folder})")
    for other in sorted(folder.glob("*.shortcut")):
        if other != file:
            raise ValueError(f"{other} is published beside {file.name}: only that one file goes out")
    link = icloud_link(link_file, REVISION)
    return {
        "schema": LATEST_SCHEMA,
        "revision": REVISION,
        "seq": sequence(REVISION),
        "released": RELEASED,
        "release": {"path": f"/ios/{NAME}.shortcut", "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()},
        **({"icloud": link} if link else {}),
        "way": WAY,
        "notes": NOTES,
    }


def latest_text(folder, link_file=ICLOUD_LINK):
    return json.dumps(latest(folder, link_file), ensure_ascii=False, indent=2) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("output", type=Path, nargs="?",
                        help="a folder (the unsigned build, or with --sign the signed file, is written there under "
                             "the shortcut's own name), or with --latest the latest.json to write")
    parser.add_argument("--origin", default=PRODUCTION,
                        help=f"the site whose /save page is opened; anything but {PRODUCTION} makes the test piece")
    parser.add_argument("--last", choices=tuple(LAST_ACTIONS), default=LAST, help="the action that opens the page")
    parser.add_argument("--sign", action="store_true", help="sign the build for anyone (macOS, `shortcuts sign`)")
    parser.add_argument("--latest", action="store_true", help="build nothing: write latest.json for the signed file beside it")
    parser.add_argument("--check", action="store_true", help="with --latest, write nothing: fail unless latest.json is right")
    parser.add_argument("--self-test", action="store_true", help="print the address each kind of input gives, and fail on a wrong one")
    args = parser.parse_args()
    if args.self_test:
        sys.exit(1 if self_test() + signing_test() else 0)
    if args.output is None:
        parser.error("say where to write")
    if args.check and not args.latest:
        parser.error("--check goes with --latest")
    origin = args.origin.rstrip("/")
    try:
        if args.latest:
            if origin != PRODUCTION or args.last != LAST or args.sign:
                parser.error("--latest describes the published file as it is; it takes no --origin, --last or --sign")
            wanted = latest_text(args.output.parent)
            if not args.check:
                args.output.write_text(wanted, encoding="utf-8")
            elif not args.output.is_file() or args.output.read_text(encoding="utf-8") != wanted:
                sys.exit(f"{args.output} does not say what the signed file in {args.output.parent} is; "
                         f"run: python3.11 ios/build_web.py --latest {args.output}")
        elif args.sign:
            file, size, digest, count = sign(args.output, origin, args.last)
            print(f"{file}\n{count} actions, last {args.last}, opens {origin}/save\n{size} bytes\nsha256 {digest}")
        else:
            workflow = build(origin, args.last)
            check(workflow, origin, args.last)
            args.output.mkdir(parents=True, exist_ok=True)
            file = args.output / f"{name_for(origin)}.unsigned.shortcut"
            file.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
            print(f"{file}\n{len(workflow['WFWorkflowActions'])} actions, last {args.last}, opens {origin}/save")
    except (OSError, ValueError, subprocess.CalledProcessError) as problem:
        sys.exit(f"not written: {problem}")
