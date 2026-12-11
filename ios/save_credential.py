#!/usr/bin/env python3
"""Get a save-only device credential for the personal piece (ios/build_inplace.py), without anybody but the
account's owner touching the account.

    python3.11 ios/save_credential.py <file outside any git checkout>
    python3.11 ios/save_credential.py --disconnect <that file>
    python3.11 ios/save_credential.py --self-test

What it does: asks the core for a short code (POST /v1/device-codes, client `shortcut`, tier `save`; such a
code lasts 60 minutes), prints the address of the approval page and when the code runs out, and waits. The
owner opens that address where they are signed in and taps Allow. The core hands the credential over ONCE,
to the first poll after that; this script writes it straight into the file (made with mode 600, written
whole or not at all) and prints only that it did. The credential, the poll secret and the core's answers are
never printed and never logged.

The request that is out is noted beside the credential file, in `<file>.pending` (mode 600): the short code
and the poll secret, without which nobody can collect what was allowed. So a run that was stopped, was
killed or waited to its end has not lost the request: run the SAME command again and it goes on waiting for
that one; it does not ask for a new code. While it waits, a core that cannot be reached or does not answer
in time is asked again, not given up on. The note is deleted when the request is over: the credential is
written, the owner said no, or the core says the code is gone (run out, or collected). To give a request up
before that, delete the note, and remove the device in the account's device list if Allow was tapped.

The file is what `build_inplace.py --credential-file` takes. The credential stops working when the device is
removed in the device list, or when it has not been used for 90 days.

`--disconnect` is the way out when the device cannot be removed in the device list: the device takes itself
away with its own credential (DELETE /v1/devices/me; the save tier is enough), and the same credential is
then tried once more. Only 204 and then 401 count as disconnected. The credential is read from the file: it
is never an argument and never printed. The file is left where it is.

Where what is secret goes: the credential and the poll secret are sent to the core that is asked (this site,
or a port of this Mac in a test; no other `--origin` is taken) and nowhere else. An answer that points to
another address (301, 302, 303, 307, 308) is not followed: it counts as no answer, so the wait goes on and a
disconnect is not taken as done. The credential file and the note are not written inside a git checkout or
worktree, this one or any other."""
import argparse
import fcntl
import http.client
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import time
import urllib.error
import urllib.request

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_inplace import CREDENTIAL, PRODUCTION, checkout_of, own_origin  # noqa: E402

# How the device is named in the account's device list: the owner must know it again there, to remove it.
DEVICE_NAME = "iPhone 快捷指令（只存入）"
EVERY = 3  # seconds between two polls
PATIENCE = 20  # seconds an answer may take
NOTE = ".pending"  # added to the credential file's name: the note of the request that is out


class Stay(urllib.request.HTTPRedirectHandler):
    """No answer is followed to another address. urllib would go there by itself and take the Authorization
    header along (to another host too, and from https to http)."""
    def redirect_request(self, *arguments):
        return None


ASK = urllib.request.build_opener(Stay)


def call(url, method="GET", body=None, bearer=None):
    """The status of an answer and its JSON; `(None, {})` when no answer came (not connected, cut off, too
    slow, or pointing to another address: that is not the core's answer and is not followed). Nothing of
    either is ever printed by this script."""
    request = urllib.request.Request(url, method=method, data=None if body is None else json.dumps(body).encode(),
                                     headers={"Accept": "application/json", "User-Agent": "keepessence-save-credential",
                                              **({"Content-Type": "application/json"} if body is not None else {}),
                                              **({"Authorization": f"Bearer {bearer}"} if bearer else {})})
    try:
        try:
            with ASK.open(request, timeout=PATIENCE) as answer:
                status, raw = answer.status, answer.read()
        except urllib.error.HTTPError as answer:
            status, raw = answer.code, answer.read()
    except (OSError, http.client.HTTPException):
        return None, {}
    if 300 <= status < 400:
        return None, {}
    try:
        return status, json.loads(raw.decode("utf-8")) if raw else {}
    except ValueError:
        return status, {}


def keep(file, credential):
    """Write the credential into `file`, whole or not at all, readable by this user only."""
    handle, temporary = tempfile.mkstemp(dir=file.parent, prefix=".credential-")
    try:
        os.fchmod(handle, 0o600)
        with os.fdopen(handle, "w", encoding="utf-8") as out:
            out.write(credential + "\n")
        os.replace(temporary, file)
    except BaseException:
        Path(temporary).unlink(missing_ok=True)
        raise


def take(note):
    """Open the note of the request that is out (an empty one is made when there is none) for this run alone:
    while one run waits on a request, a second run of the command does not start."""
    while True:
        try:
            handle = os.open(note, os.O_RDWR | os.O_CREAT, 0o600)
        except OSError:
            sys.exit(f"not started: {note} cannot be opened or made")
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            os.close(handle)
            sys.exit(f"not started: another run of this command is waiting on the request in {note}; leave it to that one")
        try:
            if os.fstat(handle).st_ino == os.stat(note).st_ino:
                os.fchmod(handle, 0o600)
                return handle
        except FileNotFoundError:
            pass
        os.close(handle)  # that request was finished, and its note deleted, between the two steps: look again


def noted(handle):
    """What the note holds: `None` when it is empty (no request went out), `False` when it is not a note of
    this script's, else the request."""
    raw = os.pread(handle, 1 << 16, 0)
    if not raw.strip():
        return None
    try:
        asked = json.loads(raw.decode("utf-8"))
    except ValueError:
        return False
    whole = isinstance(asked, dict) and all(isinstance(asked.get(key), str) and asked[key]
                                            for key in ("origin", "name", "code", "poll_secret", "approve_url", "expires_at"))
    return asked if whole else False


def disconnect(origin, file):
    """The device takes itself away with the credential in `file`, and the credential is tried once more."""
    try:
        credential = file.read_text(encoding="utf-8").strip()
    except (OSError, ValueError):
        sys.exit(f"not started: {file} cannot be read")
    if not re.fullmatch(CREDENTIAL, credential):
        sys.exit(f"not started: {file} does not hold a device credential")
    first, _ = call(f"{origin}/v1/devices/me", "DELETE", bearer=credential)
    print(f"DELETE /v1/devices/me：{first or '没有回答'}", flush=True)
    second, _ = call(f"{origin}/v1/devices/me", bearer=credential)
    print(f"GET /v1/devices/me（同一把凭据）：{second or '没有回答'}")
    if (first, second) != (204, 401):
        sys.exit("不是 204 和 401 这两个数：当作没有断开。")
    print("断开了：这把凭据不能再用了。设备列表里那一行，请再读回一次。")


def main(arguments=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("output", type=Path, nargs="?", help="the file the credential is written to (not inside a git checkout)")
    parser.add_argument("--origin", default=PRODUCTION, help="the core that is asked: this site, or http://127.0.0.1:<port> in a test")
    parser.add_argument("--name", default=DEVICE_NAME, help="how the device is named in the account's device list")
    parser.add_argument("--wait", type=float, default=60, metavar="MINUTES", help="how long this run waits for the nod (the code itself lasts 60)")
    parser.add_argument("--disconnect", action="store_true",
                        help="the device takes itself away with the credential in the file: 204, then 401 with the same credential")
    parser.add_argument("--self-test", action="store_true", help="run the asking, the waiting and the disconnecting against a stand-in core")
    args = parser.parse_args(arguments)
    if args.self_test:
        sys.exit(1 if self_test() else 0)
    if args.output is None:
        parser.error("say which file the credential is written to")
    file, origin = args.output, args.origin.rstrip("/")
    if not own_origin(origin):
        sys.exit(f"not started: a credential is asked of {PRODUCTION} or of a port of this Mac (http://127.0.0.1:<port>), and sent to no other")
    if args.disconnect:
        return disconnect(origin, file)
    note = file.with_name(file.name + NOTE)
    if checkout_of(file):
        sys.exit(f"not started: the credential is not written inside a git checkout ({checkout_of(file)})")
    if file.exists():
        sys.exit(f"not started: {file} is there already; move it away first (one file, one credential)"
                 + (f". {note} is there too: if {file.name} is what that request brought, delete the note" if note.exists() else ""))
    if not file.parent.is_dir():
        sys.exit(f"not started: there is no folder {file.parent}")
    if not 1 <= len(args.name) <= 60:
        sys.exit("not started: the device's name is 1 to 60 characters")
    handle = take(note)
    try:
        wait(origin, args.name, args.wait, file, note, handle)
    finally:
        os.close(handle)


def wait(origin, name, minutes, file, note, handle):
    """Ask for a code, or go on with the one the note holds; then wait for the nod and write the credential."""
    asked = noted(handle)
    if asked is False:
        sys.exit(f"not started: {note} is not a note this script wrote. Look at it; delete it to start over "
                 "(and remove the device in the device list if Allow was tapped)")
    if asked:
        # A request is out already. Its poll secret goes only to the core that gave it, under the name it was asked with.
        if asked["origin"] != origin or asked["name"] != name:
            sys.exit(f"not started: {note} holds a request to {asked['origin']} under the name {asked['name']}, not this one. "
                     "Run that command again to go on with it; to give it up, delete the note "
                     "(and remove the device in the device list if Allow was tapped)")
        print("接着等上一次发出的申请，这一次没有发新的。")
    else:
        status, made = call(f"{origin}/v1/device-codes", "POST", {"device_name": name, "client": "shortcut", "requested_tier": "save"})
        code, secret = made.get("code"), made.get("poll_secret")
        if status != 201 or not isinstance(code, str) or not isinstance(secret, str):
            note.unlink(missing_ok=True)
            sys.exit(f"no code: the core answered {status}" if status else "no code: the core could not be reached")
        asked = {"origin": origin, "name": name, "code": code, "poll_secret": secret,
                 "approve_url": made.get("approve_url") or f"{origin}/approve?code={code}", "expires_at": str(made.get("expires_at") or "?")}
        try:
            os.ftruncate(handle, 0)
            os.pwrite(handle, json.dumps(asked, ensure_ascii=False).encode("utf-8") + b"\n", 0)
            os.fsync(handle)
        except OSError:
            # Not noted, so not shown either: nobody can allow a page they have not seen, and the code runs out by itself.
            note.unlink(missing_ok=True)
            sys.exit(f"no code kept: the request could not be noted in {note}, so its page is not shown")
    code, secret = asked["code"], asked["poll_secret"]
    # The two things that may be seen: the page's address (not a credential) and when the code runs out.
    print(f"批准页（请账户的主人在已登录的地方打开，点「允许」）：\n  {asked['approve_url']}")
    print(f"设备列表里的名字：{name}\n这个码到 {asked['expires_at']} 为止。等着……"
          "（停了、断了都不要紧：再跑同一条命令就接着等，不会发新的申请）", flush=True)
    left = (f"凭据还没写。再跑同一条命令就接着等这一个申请，不会发新的；不要它了就删掉 {note}"
            "（要是已经点过「允许」，请在设备列表里移除那台设备）。")
    until = time.monotonic() + minutes * 60
    trouble = None  # what was last said about the core: one line when it changes, not one per poll
    try:
        while True:
            status, answer = call(f"{origin}/v1/device-codes/{code}", bearer=secret)
            state = answer.get("status")
            if status == 200 and state == "approved":
                # The core gives it once: whatever came, this request is over. The note goes last, so that a run
                # cut off between the two steps leaves both files to be seen, not neither.
                credential = (answer.get("grant") or {}).get("credential")
                if not isinstance(credential, str) or not re.fullmatch(CREDENTIAL, credential):
                    note.unlink(missing_ok=True)
                    sys.exit("allowed, but what came back is not a device credential: nothing written. "
                             "Remove the device in the device list and start again.")
                try:
                    keep(file, credential)
                except OSError:
                    note.unlink(missing_ok=True)
                    sys.exit(f"allowed, but the credential could not be written into {file}: it is lost (the core gives it once). "
                             "Remove the device in the device list and start again.")
                note.unlink(missing_ok=True)
                print(f"已批准。凭据已写进 {file}（只有本用户读得到），这里不显示。")
                return
            if status == 200 and state == "denied":
                note.unlink(missing_ok=True)
                sys.exit("拒绝了：什么都没写。")
            if status == 410:
                note.unlink(missing_ok=True)
                sys.exit("这个码过期了，或者已经被领走：什么都没写。要是已经点过「允许」，请在设备列表里移除那台设备，再重新来。")
            # Still waiting for the nod; or the core could not be reached, was too slow, is busy, or something
            # else answered. The code is as good as it was: ask again.
            now = None if status == 200 and state == "pending" else status or "no answer"
            if now != trouble:
                print("（核心又答话了，接着等）" if now is None else "（没连上核心，接着等）" if status is None else f"（核心答 {status}，接着等）", flush=True)
                trouble = now
            if time.monotonic() >= until:
                break
            time.sleep(EVERY)
    except KeyboardInterrupt:
        sys.exit("\n停了：" + left)
    sys.exit("等到头了：" + left)


# --------------------------------------------------------------------------------------------- self-test
def self_test():
    """The asking, the waiting and the disconnecting against a stand-in core in this process, and a second
    stand-in that is somewhere else: nothing must ever reach it. One line per case; returns how many failed."""
    import contextlib
    import http.server
    import io
    import signal
    import socket
    import stat
    import threading

    global EVERY, PATIENCE
    # Started from a job in the background, Python finds Ctrl-C ignored and leaves it so: the case that stops a
    # run with it would wait for ever. For the length of this test Ctrl-C is what it is at a keyboard.
    interrupt = signal.signal(signal.SIGINT, signal.default_int_handler)
    credential = "kd_" + "c" * 40
    core = {}  # what the stand-in core is told to do, and what it has seen
    elsewhere = []  # every request that reached the other stand-in, with what it carried

    class Answering(http.server.BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            pass

        def answer(self, status, body=None, location=None):
            data = b"" if body is None else json.dumps(body).encode()
            self.send_response(status)
            if location:
                self.send_header("Location", location)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    class Elsewhere(Answering):
        """Another host. Were it asked, it would say what the script hopes to hear: the device is gone, the
        request is allowed and here is a credential."""
        def seen(self):
            self.rfile.read(int(self.headers.get("Content-Length") or 0))
            elsewhere.append((self.command, self.path, self.headers.get("Authorization")))

        def do_GET(self):
            self.seen()
            if "device-codes" in self.path:
                return self.answer(200, {"status": "approved", "grant": {"credential": "kd_" + "e" * 40, "device": {}, "user": {}}})
            self.answer(401, {"error": {"code": "unauthorized"}})

        def do_DELETE(self):
            self.seen()
            self.answer(204)

        def do_POST(self):
            self.seen()
            self.answer(201, {"code": "ELS-234", "poll_secret": "ps_elsewhere", "expires_at": "2026-12-07T05:00:00Z"})

    class Core(Answering):
        def sent_away(self):
            """Answer with a pointer to the other stand-in, when the core is told to for this kind of request."""
            status = core["away"].get(self.command)
            if status:
                self.answer(status, location=f"{there}/elsewhere{self.path}")
            return bool(status)

        def do_POST(self):
            self.rfile.read(int(self.headers.get("Content-Length") or 0))
            core["asked"] += 1
            if self.sent_away():
                return
            if core["mood"] == "no code":
                return self.answer(503, {"error": {"code": "server_error"}})
            self.answer(201, {"code": "ABC-234", "poll_secret": "ps_secret", "expires_at": "2026-12-07T05:00:00Z",
                              "approve_url": f"http://{self.headers['Host']}/approve?code=ABC-234"})

        def mine(self):
            return self.path == "/v1/devices/me" and self.headers.get("Authorization") == f"Bearer {credential}" and core["device"]

        def do_DELETE(self):
            if self.sent_away():
                return
            if not self.mine():
                return self.answer(401, {"error": {"code": "unauthorized"}})
            core["device"] = core["mood"] == "stays"  # a core that says 204 and still knows the device
            self.answer(204)

        def do_GET(self):
            if self.path == "/v1/devices/me":
                if self.sent_away():
                    return
                return self.answer(200, {"device": {}, "user": {}}) if self.mine() else self.answer(401, {"error": {"code": "unauthorized"}})
            core["polled"] += 1
            if self.headers.get("Authorization") != "Bearer ps_secret" or self.path != "/v1/device-codes/ABC-234":
                return self.answer(401, {"error": {"code": "unauthorized"}})
            if core["trouble"]:
                kind = core["trouble"].pop(0)
                if kind == "cut":  # the connection is closed without an answer
                    self.close_connection = True
                    return
                if kind == "slow":  # the answer comes later than the script waits for one
                    time.sleep(PATIENCE * 3)
                    return self.answer(200, {"status": "pending"})
                if kind == "half":  # an answer that breaks off
                    self.send_response(200)
                    self.send_header("Content-Length", "500")
                    self.end_headers()
                    self.wfile.write(b'{"status":')
                    self.close_connection = True
                    return
                if kind == "ctrl-c":  # the person at the keyboard stops the run
                    os.kill(os.getpid(), signal.SIGINT)
                    return self.answer(200, {"status": "pending"})
                if kind in (301, 302, 303, 307, 308):  # an answer that points to another host
                    return self.answer(kind, location=f"{there}/elsewhere{self.path}")
                return self.answer(kind, {"error": {"code": "server_error"}})
            if core["polled"] < core["after"]:
                return self.answer(200, {"status": "pending"})
            mood = core["mood"]
            if mood == "allow" and not core["given"]:
                core["given"] = True
                return self.answer(200, {"status": "approved", "grant": {"credential": core["hands"], "device": {}, "user": {}}})
            if mood == "deny":
                return self.answer(200, {"status": "denied"})
            if mood in ("allow", "gone"):
                return self.answer(410, {"error": {"code": "gone"}})
            self.answer(200, {"status": "pending"})

    class Quiet(http.server.ThreadingHTTPServer):
        def handle_error(self, request, client_address):  # an answer written after the script stopped listening for it
            pass

    server, other = Quiet(("127.0.0.1", 0), Core), Quiet(("127.0.0.1", 0), Elsewhere)
    for one in (server, other):
        threading.Thread(target=one.serve_forever, daemon=True).start()
    here, there = f"http://127.0.0.1:{server.server_port}", f"http://127.0.0.1:{other.server_port}"
    with socket.socket() as taken:  # a port of this Mac where nothing listens
        taken.bind(("127.0.0.1", 0))
        nowhere = f"http://127.0.0.1:{taken.getsockname()[1]}"
    every, patience = EVERY, PATIENCE
    EVERY, PATIENCE = 0.01, 0.3
    failures = 0

    def fresh(mood="allow", after=3, trouble=(), hands=credential, away=None):
        core.update(mood=mood, after=after, trouble=list(trouble), hands=hands, asked=0, polled=0, given=False, device=True, away=away or {})
        elsewhere.clear()

    def run(folder, *more, origin=here, name="a test piece"):
        """One run of the command in `folder`: what it printed, and what it ended with (`None`: it returned)."""
        printed = io.StringIO()
        try:
            with contextlib.redirect_stdout(printed):
                main([str(folder / "credential"), "--origin", origin, "--name", name, "--wait", "0.1", *more])
            ending = None
        except SystemExit as ended:
            ending = str(ended.code)
        return printed.getvalue(), ending

    def case(name, check):
        nonlocal failures
        with tempfile.TemporaryDirectory() as made:
            folder = Path(made)
            try:
                check(folder, folder / "credential", folder / ("credential" + NOTE))
                print(f"ok    {name}")
            except AssertionError as wrong:
                failures += 1
                print(f"FAIL  {name}: {wrong}")

    def written(file, note):
        assert file.read_text() == credential + "\n", "the credential is not in the file as it came"
        assert stat.S_IMODE(file.stat().st_mode) == 0o600, "the credential file is not mode 600"
        assert not note.exists(), "the note is still there"

    def stopped_run(folder, file, note):
        """A run that asked, was stopped while waiting, and left its note."""
        fresh(mood="wait", trouble=["ctrl-c"])
        printed, ending = run(folder)
        assert ending and ending.startswith("\n停了") and str(note) in ending, (printed, ending)
        assert not file.exists() and stat.S_IMODE(note.stat().st_mode) == 0o600, "after a stop: no credential, a note of mode 600"
        held = json.loads(note.read_text())
        assert (held["code"], held["poll_secret"], held["origin"], held["name"]) == ("ABC-234", "ps_secret", here, "a test piece")

    def allowed(folder, file, note):
        fresh()
        printed, ending = run(folder)
        assert ending is None and "已批准" in printed and "批准页" in printed and "这个码到 2026-12-07T05:00:00Z" in printed, (printed, ending)
        assert credential not in printed and "ps_secret" not in printed, "a secret was printed"
        written(file, note)
        assert core["asked"] == 1

    def stopped(folder, file, note):
        stopped_run(folder, file, note)
        core.update(mood="allow", after=0)  # Allow is tapped while nothing runs
        printed, ending = run(folder)
        assert ending is None and "已批准" in printed and "接着等上一次发出的申请" in printed and "/approve?code=ABC-234" in printed, (printed, ending)
        written(file, note)
        assert core["asked"] == 1, f"{core['asked']} codes were asked for"

    def waited_out(folder, file, note):
        fresh(mood="wait")
        printed, ending = run(folder, "--wait", "0")
        assert ending and ending.startswith("等到头了") and note.exists() and not file.exists(), (printed, ending)
        core.update(mood="allow", after=0)
        printed, ending = run(folder)
        assert ending is None and core["asked"] == 1, (printed, ending)
        written(file, note)

    def unreachable(folder, file, note):
        fresh(after=8, trouble=["cut", "cut", "slow", "half", 502, 502])
        printed, ending = run(folder)
        assert ending is None and "已批准" in printed, (printed, ending)
        assert printed.count("没连上核心") == 1 and printed.count("核心答 502") == 1 and printed.count("核心又答话了") == 1, printed
        written(file, note)
        assert core["asked"] == 1

    def refused(folder, file, note):
        fresh(mood="deny")
        printed, ending = run(folder)
        assert ending and ending.startswith("拒绝了") and not file.exists() and not note.exists(), (printed, ending)

    def gone(folder, file, note):
        fresh(mood="gone")
        printed, ending = run(folder)
        assert ending and "过期了" in ending and not file.exists() and not note.exists(), (printed, ending)

    def not_a_credential(folder, file, note):
        fresh(hands="something else")
        printed, ending = run(folder)
        assert ending and ending.startswith("allowed, but") and not file.exists() and not note.exists(), (printed, ending)

    def no_code(folder, file, note):
        fresh(mood="no code")
        printed, ending = run(folder)
        assert ending == "no code: the core answered 503" and "批准页" not in printed and not any(folder.iterdir()), (printed, ending)
        fresh()
        printed, ending = run(folder, origin=nowhere)
        assert ending == "no code: the core could not be reached" and "批准页" not in printed and not any(folder.iterdir()), (printed, ending)
        assert core["asked"] == 0

    def second_run(folder, file, note):
        stopped_run(folder, file, note)
        held = take(note)  # as if the first run were still waiting
        try:
            printed, ending = run(folder)
            assert ending and ending.startswith("not started: another run") and "批准页" not in printed, (printed, ending)
            assert (core["asked"], core["polled"]) == (1, 1), "something was sent"
        finally:
            os.close(held)
        core.update(mood="allow", after=0)
        printed, ending = run(folder)
        assert ending is None and core["asked"] == 1, (printed, ending)
        written(file, note)

    def another_command(folder, file, note):
        stopped_run(folder, file, note)
        before = (core["asked"], core["polled"], note.read_bytes())
        for more in ({"name": "another name"}, {"origin": there}):
            printed, ending = run(folder, **more)
            assert ending and ending.startswith("not started") and str(note) in ending and "批准页" not in printed, (printed, ending)
        assert before == (core["asked"], core["polled"], note.read_bytes()) and not elsewhere, "something was sent, or the note was touched"

    def strange_note(folder, file, note):
        fresh()
        note.write_text("not a note")
        printed, ending = run(folder)
        assert ending and ending.startswith("not started") and note.read_text() == "not a note" and core["asked"] == 0, (printed, ending)
        note.write_text("\n")  # a run that was killed before the core answered its request: nothing is out
        printed, ending = run(folder)
        assert ending is None and core["asked"] == 1, (printed, ending)
        written(file, note)

    def file_there(folder, file, note):
        fresh()
        file.write_text("something\n")
        printed, ending = run(folder)
        assert ending and ending.startswith("not started") and core["asked"] == 0, (printed, ending)
        assert file.read_text() == "something\n" and not note.exists(), "the file was touched, or a note was made"

    def disconnected(folder, file, note):
        fresh()
        file.write_text(credential + "\n")
        printed, ending = run(folder, "--disconnect")
        assert ending is None and "DELETE /v1/devices/me：204" in printed and "（同一把凭据）：401" in printed and "断开了" in printed, (printed, ending)
        assert credential not in printed and file.read_text() == credential + "\n" and not note.exists(), "the credential was printed, or the file touched"
        assert (core["asked"], core["polled"], core["device"]) == (0, 0, False)

    def not_disconnected(folder, file, note):
        fresh(mood="stays")  # 204, and the credential still works
        file.write_text(credential + "\n")
        printed, ending = run(folder, "--disconnect")
        assert ending and "当作没有断开" in ending and "：204" in printed and "：200" in printed, (printed, ending)
        fresh()
        core["device"] = False  # a credential the core does not know (any more): 401 and 401 are not the two numbers
        printed, ending = run(folder, "--disconnect")
        assert ending and "当作没有断开" in ending and printed.count("：401") == 2, (printed, ending)
        printed, ending = run(folder, "--disconnect", origin=nowhere)
        assert ending and "当作没有断开" in ending and printed.count("没有回答") == 2 and credential not in printed + ending, (printed, ending)

    def nothing_to_disconnect(folder, file, note):
        fresh()
        printed, ending = run(folder, "--disconnect")
        assert ending and ending.startswith("not started") and core["device"], (printed, ending)
        file.write_text("not a credential\n")
        printed, ending = run(folder, "--disconnect")
        assert ending and ending.startswith("not started") and core["device"] and "not a credential" not in printed + ending, (printed, ending)

    def pointed_away_while_waiting(folder, file, note):
        fresh(after=7, trouble=[302, 307, 301, 308, 303])
        printed, ending = run(folder)
        assert ending is None and "已批准" in printed and printed.count("没连上核心") == 1 and printed.count("核心又答话了") == 1, (printed, ending)
        assert not elsewhere, f"the poll secret went elsewhere: {elsewhere}"
        written(file, note)  # the credential the core gave, not the one the other host would have given
        assert core["asked"] == 1

    def pointed_away_when_asking(folder, file, note):
        for status in (301, 302, 303, 307, 308):
            fresh(away={"POST": status})
            printed, ending = run(folder)
            assert ending == "no code: the core could not be reached" and "批准页" not in printed and not any(folder.iterdir()), (status, printed, ending)
            assert core["asked"] == 1 and not elsewhere, f"{status}: the request went elsewhere: {elsewhere}"

    def pointed_away_when_disconnecting(folder, file, note):
        file.write_text(credential + "\n")
        # The device is taken away (204); the second question is sent elsewhere, where a 401 would be said.
        fresh(away={"GET": 302})
        printed, ending = run(folder, "--disconnect")
        assert ending and "当作没有断开" in ending and "DELETE /v1/devices/me：204" in printed and "（同一把凭据）：没有回答" in printed, (printed, ending)
        assert not elsewhere and credential not in printed + ending, f"the credential went elsewhere, or was printed: {elsewhere}"
        # The first request is sent elsewhere, where a 204 would be said: the device is still the core's.
        for status in (307, 308, 302):
            fresh(away={"DELETE": status})
            printed, ending = run(folder, "--disconnect")
            assert ending and "当作没有断开" in ending and "DELETE /v1/devices/me：没有回答" in printed and "（同一把凭据）：200" in printed, (status, printed, ending)
            assert not elsewhere and core["device"], f"{status}: the credential went elsewhere: {elsewhere}"

    def another_site(folder, file, note):
        fresh()
        for origin in ("https://elsewhere.example", "http://keepessence.app", "https://keepessence.app.elsewhere.example", there + "/v1",
                       there.replace("127.0.0.1", "localhost"), there.replace("http://", "https://"), "http://127.0.0.1"):
            printed, ending = run(folder, origin=origin)
            assert ending and ending.startswith("not started: a credential is asked of") and printed == "" and not any(folder.iterdir()), (origin, printed, ending)
        file.write_text(credential + "\n")
        for origin in ("https://elsewhere.example", there + "/v1", there.replace("127.0.0.1", "localhost")):
            printed, ending = run(folder, "--disconnect", origin=origin)
            assert ending and ending.startswith("not started: a credential is asked of") and printed == "", (origin, printed, ending)
        assert (core["asked"], core["polled"], core["device"]) == (0, 0, True) and not elsewhere, f"something was sent: {elsewhere}"

    def in_a_checkout(folder, file, note):
        fresh()
        for kind in ("folder", "file"):
            checkout = folder / f"checkout-{kind}"
            (checkout / "private").mkdir(parents=True)
            (checkout / ".git").mkdir() if kind == "folder" else (checkout / ".git").write_text("gitdir: /somewhere/else/.git/worktrees/wt\n")
            printed, ending = run(checkout / "private")
            assert ending and ending.startswith("not started: the credential is not written inside a git checkout") and printed == "", (kind, printed, ending)
            assert not any((checkout / "private").iterdir()) and core["asked"] == 0, "a file was made, or a code asked for"

    try:
        case("asked, allowed, written; nothing secret printed", allowed)
        case("stopped while waiting, allowed, the same command again: collected, no second request", stopped)
        case("waited to the end, allowed, the same command again: collected, no second request", waited_out)
        case("cut off, too slow, half an answer, 502 while waiting: goes on, says each once", unreachable)
        case("refused: nothing written, the note goes", refused)
        case("the code is gone: nothing written, the note goes", gone)
        case("allowed, but no device credential came: nothing written, the note goes", not_a_credential)
        case("no code (503; a core that cannot be reached): no page shown, nothing left behind", no_code)
        case("a second run while one waits: not started, nothing sent", second_run)
        case("another name or another core while a request is out: not started, nothing sent, the note untouched", another_command)
        case("a note that is not this script's is left alone; an empty one means nothing went out", strange_note)
        case("the credential file is there already: not started, nothing sent", file_there)
        case("disconnect: 204, then 401 with the same credential; the credential is not printed, the file is left", disconnected)
        case("disconnect that did not take (204 then 200; 401 and 401; no answer): says the numbers, ends with 1", not_disconnected)
        case("disconnect with no file, or a file without a credential: not started, nothing sent", nothing_to_disconnect)
        case("pointed to another host while waiting (301, 302, 303, 307, 308): not followed, the wait goes on, nothing reaches that host", pointed_away_while_waiting)
        case("pointed to another host when asking for a code: no code, nothing reaches that host", pointed_away_when_asking)
        case("disconnect pointed to another host, at the first request or the second: not taken as done, nothing reaches that host", pointed_away_when_disconnecting)
        case("another site, another name for this Mac, a path after the origin: not started, nothing sent (asking and disconnecting)", another_site)
        case("the credential file inside a checkout or a worktree: not started, nothing made, nothing sent", in_a_checkout)
    finally:
        EVERY, PATIENCE = every, patience
        server.shutdown()
        other.shutdown()
        if interrupt is not None:
            signal.signal(signal.SIGINT, interrupt)
    print(f"{failures} failed" if failures else "all ok")
    return failures


if __name__ == "__main__":
    main()
