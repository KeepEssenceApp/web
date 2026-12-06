#!/usr/bin/env python3
"""Get a save-only device credential for the personal piece (ios/build_inplace.py), without anybody but the
account's owner touching the account.

    python3.11 ios/save_credential.py <file outside the repository>

What it does: asks the core for a short code (POST /v1/device-codes, client `shortcut`, tier `save`; such a
code lasts 60 minutes), prints the address of the approval page and when the code runs out, and waits. The
owner opens that address where they are signed in and taps Allow. The core hands the credential over ONCE,
to the first poll after that; this script writes it straight into the file (made with mode 600, written
whole or not at all) and prints only that it did. The credential, the poll secret and the core's answers are
never printed and never logged. Stopped or timed out before the nod: nothing is written; start again (and
remove the device in the account's device list if it was allowed after all).

The file is what `build_inplace.py --credential-file` takes. The credential stops working when the device is
removed in the device list, or when it has not been used for 90 days."""
import argparse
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
from build_inplace import CREDENTIAL, PRODUCTION, inside_repository  # noqa: E402

# How the device is named in the account's device list: the owner must know it again there, to remove it.
DEVICE_NAME = "iPhone 快捷指令（只存入）"
EVERY = 3  # seconds between two polls


def call(url, method="GET", body=None, bearer=None):
    """The JSON of an answer and its status. Nothing of either is ever printed by this script."""
    request = urllib.request.Request(url, method=method, data=None if body is None else json.dumps(body).encode(),
                                     headers={"Accept": "application/json", "User-Agent": "keepessence-save-credential",
                                              **({"Content-Type": "application/json"} if body is not None else {}),
                                              **({"Authorization": f"Bearer {bearer}"} if bearer else {})})
    try:
        with urllib.request.urlopen(request, timeout=20) as answer:
            status, raw = answer.status, answer.read()
    except urllib.error.HTTPError as answer:
        status, raw = answer.code, answer.read()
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


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("output", type=Path, help="the file the credential is written to (not inside this repository)")
    parser.add_argument("--origin", default=PRODUCTION, help="the core that is asked")
    parser.add_argument("--name", default=DEVICE_NAME, help="how the device is named in the account's device list")
    parser.add_argument("--wait", type=int, default=60, metavar="MINUTES", help="how long to wait for the nod (the code itself lasts 60)")
    args = parser.parse_args()
    origin = args.origin.rstrip("/")
    file = args.output
    if inside_repository(file):
        sys.exit("not started: the credential is not written inside the repository")
    if file.exists():
        sys.exit(f"not started: {file} is there already; move it away first (one file, one credential)")
    if not file.parent.is_dir():
        sys.exit(f"not started: there is no folder {file.parent}")
    if not 1 <= len(args.name) <= 60:
        sys.exit("not started: the device's name is 1 to 60 characters")
    status, made = call(f"{origin}/v1/device-codes", "POST", {"device_name": args.name, "client": "shortcut", "requested_tier": "save"})
    code, secret = made.get("code"), made.get("poll_secret")
    if status != 201 or not isinstance(code, str) or not isinstance(secret, str):
        sys.exit(f"no code: the core answered {status}")
    # The two things that may be seen: the page's address (not a credential) and when the code runs out.
    print(f"批准页（请账户的主人在已登录的地方打开，点「允许」）：\n  {made.get('approve_url') or f'{origin}/approve?code={code}'}")
    print(f"设备列表里的名字：{args.name}\n这个码到 {made.get('expires_at', '?')} 为止。等着……（Ctrl-C 可以停，停了什么都不写）", flush=True)
    until = time.monotonic() + args.wait * 60
    try:
        while time.monotonic() < until:
            time.sleep(EVERY)
            status, answer = call(f"{origin}/v1/device-codes/{code}", bearer=secret)
            state = answer.get("status")
            if status == 200 and state == "approved":
                credential = (answer.get("grant") or {}).get("credential")
                if not isinstance(credential, str) or not re.fullmatch(CREDENTIAL, credential):
                    sys.exit("allowed, but what came back is not a device credential: nothing written. "
                             "Remove the device in the device list and start again.")
                keep(file, credential)
                print(f"已批准。凭据已写进 {file}（只有本用户读得到），这里不显示。")
                return
            if status == 200 and state == "denied":
                sys.exit("拒绝了：什么都没写。")
            if status == 410:
                sys.exit("这个码过期了，或者已经被领走：什么都没写。要是已经点过「允许」，请在设备列表里移除那台设备，再重新来。")
            if not (status == 200 and state == "pending"):
                # The core is busy, or something else answered: the code is still good, ask again.
                print(f"（核心答 {status}，接着等）", flush=True)
    except KeyboardInterrupt:
        sys.exit("\n停了：什么都没写。要是之后又点了「允许」，请在设备列表里移除那台设备。")
    sys.exit("等到头了：什么都没写。要是之后又点了「允许」，请在设备列表里移除那台设备。")


if __name__ == "__main__":
    main()
