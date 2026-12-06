#!/usr/bin/env python3
"""The builder's simulation: runs the action list `ios/build.py` builds, action by action, against
a phone and a core that exist only in this script, and checks what each case must leave behind.

It is not an iPhone. It knows the actions the shortcut uses and nothing of iOS's own boxes
(folder, save to file, connect); what iOS does is measured on a simulator and on a phone. What it
does show is the shortcut's own logic: what is written and in which order, what is sent while the
phone holds no permission, what a refusal takes out, which box a run ends with.

    python3.11 ios/simulate.py            # every case, both shortcuts; exit 1 when one fails
    python3.11 ios/simulate.py -v name    # one case, with what each run did
"""
import datetime
import hashlib
import importlib.util
import json
import random
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlsplit

spec = importlib.util.spec_from_file_location("ke_build", Path(__file__).with_name("build.py"))
ke = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ke)

ORIGIN = ke.PRODUCTION


# ------------------------------------------------------------------------------ values
class File:
    def __init__(self, name, data):
        self.name, self.data = name, data if isinstance(data, bytes) else str(data).encode("utf-8")


def as_text(value):
    if value is None:
        return ""
    if isinstance(value, File):
        return value.data.decode("utf-8", "replace")
    if isinstance(value, list):
        return "\n".join(as_text(v) for v in value)
    if isinstance(value, (dict,)):
        return json.dumps(value, ensure_ascii=False)
    return str(value)


def has_value(value):
    """What Shortcuts' "has any value" says. A text that is empty still has a value, and so does the
    empty answer of a request (iOS 26.0 and 27.0 simulators); only nothing at all has none."""
    return value is not None and value != []


def pattern(icu):
    """An ICU pattern as Python reads it: \\z is \\Z, \\Q…\\E is the text itself."""
    out, rest = "", icu
    while r"\Q" in rest:
        before, _, after = rest.partition(r"\Q")
        quoted, _, rest = after.partition(r"\E")
        out += before + re.escape(quoted)
    out += rest
    return out.replace(r"\z", r"\Z")


def replacement(icu):
    return re.sub(r"\$([0-9])", r"\\g<\1>", icu.replace("\\", "\\\\"))


# ------------------------------------------------------------------------------ the core
class Core:
    """As much of core v1.24.1 as the shortcut talks to (src/handlers/devices.ts, items.ts, assets.ts)."""
    def __init__(self):
        self.codes, self.credentials, self.items, self.assets, self.answers = {}, {}, [], {}, {}
        self.requests = []          # every request the phone made: (method, path, authorised, body)
        self.script = []            # (test(method, path, body) → bool, answer text): forced answers
        self.rng = random.Random(7)
        self.over_quota = False

    def token(self, prefix):
        return prefix + "".join(self.rng.choice("ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789_-") for _ in range(43))

    @staticmethod
    def error(code):
        return json.dumps({"error": {"code": code, "message": code}})

    # what a person does on the approval page
    def allow(self, code):
        assert self.codes[code]["status"] == "pending", f"{code} is {self.codes[code]['status']}, cannot be allowed"
        self.codes[code]["status"] = "approved"

    def deny(self, code):
        assert self.codes[code]["status"] == "pending", f"{code} is {self.codes[code]['status']}, cannot be refused"
        self.codes[code]["status"] = "denied"

    def expire(self, code):
        if self.codes[code]["status"] == "pending":
            self.codes[code]["status"] = "expired"

    def revoke_all(self):
        self.credentials.clear()

    def urls(self):
        """What is in the account: the addresses of the links, `image` for a picture; in no order."""
        return sorted(item["url"] if item["kind"] == "link" else "image" for item in self.items)

    def http(self, method, url, headers, body, file):
        parts = urlsplit(url)
        assert f"{parts.scheme}://{parts.netloc}" == ORIGIN, f"a request left for {url}"
        path = parts.path
        bearer = (headers.get("Authorization") or "").removeprefix("Bearer ")
        self.requests.append((method, path, bearer in self.credentials, body if body is not None else (len(file.data) if file else None)))
        for test, answer in self.script:
            if test(method, path, body):
                return answer
        if path == "/v1/device-codes" and method == "POST":
            code = "-".join("".join(self.rng.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(3)) for _ in range(2))
            self.codes[code] = {"secret": self.token("kp_"), "status": "pending", "name": body.get("device_name")}
            return json.dumps({"code": code, "poll_secret": self.codes[code]["secret"], "expires_at": "…", "approve_url": f"{ORIGIN}/approve?code={code}"})
        found = re.fullmatch(r"/v1/device-codes/([A-Z0-9-]+)", path)
        if found and method == "GET":
            row = self.codes.get(found[1])
            if not row:
                return self.error("gone")
            if bearer != row["secret"]:
                return self.error("unauthorized")
            if row["status"] == "denied":
                return json.dumps({"status": "denied"})
            if row["status"] in ("used", "expired"):
                return self.error("gone")
            if row["status"] == "pending":
                return json.dumps({"status": "pending"})
            row["status"] = "used"
            credential = self.token("kd_")
            self.credentials[credential] = True
            return json.dumps({"status": "approved", "grant": {"credential": credential, "device": {"id": "dev_1", "tier": "save"}, "user": {"id": "usr_1"}}})
        found = re.fullmatch(r"/v1/uploads/(fil_[0-9]+)", path)
        if found and method == "PUT":
            asset = self.assets.get(found[1])
            if not asset or parse_qs(parts.query).get("sig") != ["s"]:
                return self.error("unauthorized")
            if asset["status"] != "pending":
                return self.error("conflict")
            asset["data"] = file.data
            # The signature is the credential of this one request.
            self.requests[-1] = (method, path, True, len(file.data))
            return ""
        if bearer not in self.credentials:
            return self.error("unauthorized")
        if path == "/v1/assets" and method == "POST":
            if body["bytes"] > 3145728:
                return self.error("too_large")
            for asset_id, asset in self.assets.items():
                if asset["sha"] == body["sha256"] and asset["status"] == "stored":
                    return json.dumps({"asset_id": asset_id, "status": "stored"})
            asset_id = f"fil_{len(self.assets) + 1}"
            if self.over_quota:
                self.assets[asset_id] = {"sha": body["sha256"], "bytes": body["bytes"], "status": "over_quota"}
                return json.dumps({"asset_id": asset_id, "status": "over_quota"})
            self.assets[asset_id] = {"sha": body["sha256"], "bytes": body["bytes"], "status": "pending"}
            return json.dumps({"asset_id": asset_id, "status": "upload", "upload_url": f"{ORIGIN}/v1/uploads/{asset_id}?u=usr_1&exp=1&sig=s", "expires_at": "…"})
        found = re.fullmatch(r"/v1/assets/(fil_[0-9]+)/complete", path)
        if found and method == "POST":
            asset = self.assets.get(found[1])
            if not asset:
                return self.error("not_found")
            if asset["status"] == "stored":
                return ""
            if "data" not in asset:
                return self.error("conflict")
            if len(asset["data"]) != asset["bytes"] or hashlib.sha256(asset["data"]).hexdigest() != asset["sha"]:
                return self.error("conflict")
            if not asset["data"].startswith(b"\xff\xd8"):
                return self.error("unsupported_type")
            asset["status"] = "stored"
            return ""
        if path == "/v1/items" and method == "POST":
            key = headers.get("Idempotency-Key")
            if not key:
                return self.error("idempotency_key_required")
            if key in self.answers:
                return self.answers[key]
            if body["kind"] == "link":
                port = urlsplit(body["url"]).netloc.rpartition(":")[2]
                if port.isdigit() and int(port) > 65535:
                    return self.error("bad_request")
                for item in self.items:
                    if item["kind"] == "link" and item["url"] == body["url"]:
                        answer = json.dumps({"status": "duplicate", "item_id": item["id"], "message_key": "duplicate"})
                        break
                else:
                    self.items.append({"id": f"itm_{len(self.items) + 1}", "kind": "link", "url": body["url"]})
                    answer = json.dumps({"status": "saved", "item_id": self.items[-1]["id"], "message_key": "saved"})
            else:
                asset = self.assets.get(body["asset_id"])
                if not asset or asset["status"] != "stored":
                    return self.error("bad_request")
                self.items.append({"id": f"itm_{len(self.items) + 1}", "kind": "image", "sha": asset["sha"]})
                answer = json.dumps({"status": "saved", "item_id": self.items[-1]["id"], "message_key": "saved", "image_stored": True})
            self.answers[key] = answer
            return answer
        return self.error("not_found")


# ------------------------------------------------------------------------------ the phone
class Ended(Exception):
    """The run is over: Exit, Stop and Output, iOS stopping it, or a menu that was dismissed."""
    def __init__(self, why, output=None):
        super().__init__(why)
        self.why, self.output = why, output


class Run:
    """What one run did, as a person and the phone's files saw it."""
    def __init__(self):
        self.boxes, self.menus, self.opened, self.writes, self.requests, self.ended = [], [], [], [], [], ""
        self.wrote_after_last_box = False
        self.queue_written_after_a_box = False
        self.had_credential = False
        self.sent = 0               # requests this run has made so far
        self.banners = []           # (title, words) of each notification this run showed
        self.asked_to_notify = 0    # times iPhone asked whether the shortcut may show notifications
        self.after_banner = []      # what the run still did after its banner, the write of banner.txt aside

    def __repr__(self):
        return (f"ended: {self.ended}\n  menus: {self.menus}\n  boxes: {self.boxes}\n  banners: {self.banners}\n  opened: {self.opened}\n"
                f"  writes: {self.writes}\n  requests: {[(m, p, a) for m, p, a, _ in self.requests]}")


class Phone:
    def __init__(self, core, variant="release"):
        self.core, self.variant = core, variant
        self.workflow = ke.build(ORIGIN, variant)
        self.tree = parse(self.workflow["WFWorkflowActions"])
        self.files = {}
        self.clipboard = ""
        self.online = True
        self.chinese = True
        self.now = datetime.datetime(2026, 12, 6, 9, 30, 0)
        self.rng = random.Random(11)
        self.shots = 0
        self.menu_answers = []      # for each menu in turn: an item's title, or None (tapped outside / swiped away)
        self.cut_after_writes = None  # iOS stops the run after this many writes (None: never)
        self.lose_input = 0         # the next n runs the shortcut starts on itself get no input
        self.boxes_allowed = 1      # boxes a run may show besides the one after a refusal
        self.input_lost = False     # the case where a run the shortcut started on itself got no input
        self.saves_that_fail = {}   # file name → how many times its Save File still ends without a file and without an error
        self.put_before_request = {}  # n → a record another run of the shortcut puts into queue.txt just before this run's n-th request
        self.moment = None          # a function giving what this phone writes for "now" in ISO 8601, when it is not the usual writing
        # Notifications of this shortcut: None (never asked), True (allowed), False (not allowed).
        # iPhone asks at the first one; `notify_answer` is what the person taps then. After
        # 「不允许」 iPhone stops the run at that action; iOS 27.0 asks again at every later one
        # (`asks_again`), iOS 26.0 does not and shows an error banner of its own instead.
        self.notifications = None
        self.notify_answer = "allow"
        self.asks_again = True

    # --- what a person does
    def share(self, url, **how):
        return self.start(url, **how)

    def tap(self, **how):
        """Back Tap, the Action button, a tap in the Shortcuts app: nothing is handed over."""
        return self.start(None, **how)

    def run_back(self, code, **how):
        """What the approval page does after 「允许」."""
        return self.start(f"keepessence-approve:{code}", **how)

    def start(self, given, menu=(), cut_after_writes=None):
        self.menu_answers = list(menu)
        self.cut_after_writes = cut_after_writes
        self.run = Run()
        before = len(self.core.requests)
        had_credential = re.match(ke.CREDENTIAL.replace(r"\z", r"\Z"), self.read("device.txt") or "") is not None
        try:
            execute(self, self.tree, {}, {}, given, self.run)
            self.run.ended = "the last action"
        except Ended as end:
            self.run.ended = end.why
        self.run.requests = self.core.requests[before:]
        self.run.had_credential = had_credential
        check_run(self, self.run)
        self.now += datetime.timedelta(minutes=1)
        return self.run

    # --- the files
    def put(self, line):
        """Another run of the shortcut, alive at the same time, adds a record to queue.txt."""
        held = self.read("queue.txt") or f"KE6Q\n{ke.QUEUE_HEAD}\n"
        self.files[f"{ke.FOLDER}/queue.txt"] = (held.rstrip("\n") + "\n" + line + "\n").encode("utf-8")

    def read(self, name):
        data = self.files.get(f"{ke.FOLDER}/{name}")
        return None if data is None else data.decode("utf-8", "replace")

    def records(self):
        queue = self.read("queue.txt")
        if queue is None:
            return []
        return [line for line in queue.split("\n")[2:] if line]

    def queued(self):
        """What waits on the phone: the address of a link, `screen` for a picture."""
        return [line.split(" ")[-1] if line.split(" ")[-1].startswith("http") else "screen" for line in self.records()]


def parse(actions):
    """The flat action list as blocks (the builder's own reading of it)."""
    return ke.blocks(actions)


def execute(phone, nodes, outputs, variables, given, run, nested=False):
    def ref(reference):
        kind = reference.get("Type")
        if kind == "ActionOutput":
            return outputs.get(reference["OutputUUID"])
        if kind == "Variable":
            return variables.get(reference["VariableName"])
        if kind == "ExtensionInput":
            return given
        raise AssertionError(f"a reference of an unknown kind: {reference}")

    def value(parameter):
        """A parameter as the action gets it: a text with its variables filled in, or the thing itself."""
        if isinstance(parameter, dict) and parameter.get("WFSerializationType") == "WFTextTokenString":
            string, places = parameter["Value"]["string"], parameter["Value"]["attachmentsByRange"]
            units = string.encode("utf-16-le")
            out, last = "", 0
            for place in sorted(places, key=lambda p: int(p[1:].split(",")[0])):
                at = int(place[1:].split(",")[0])
                out += units[last * 2:at * 2].decode("utf-16-le") + as_text(ref(places[place]))
                last = at + 1
            return out + units[last * 2:].decode("utf-16-le")
        if isinstance(parameter, dict) and parameter.get("WFSerializationType") == "WFTextTokenAttachment":
            return ref(parameter["Value"])
        if isinstance(parameter, dict) and parameter.get("WFSerializationType") == "WFDictionaryFieldValue":
            out = {}
            for item in parameter["Value"]["WFDictionaryFieldValueItems"]:
                inner = value(item["WFValue"])
                out[value(item["WFKey"])] = int(inner) if item["WFItemType"] == 3 else inner
            return out
        return parameter

    def wrote(name):
        run.writes.append(name)
        if run.banners and not name.startswith(f"{ke.BANNER_FILE}.txt"):
            run.after_banner.append(f"wrote {name}")
        # After a box only the file that says "this was said once" may be written (c7446546656).
        if run.boxes and not name.startswith("told-once-"):
            run.wrote_after_last_box = True
        if run.boxes and name.startswith("queue.txt"):
            run.queue_written_after_a_box = True
        if phone.cut_after_writes is not None and len(run.writes) >= phone.cut_after_writes and not nested:
            raise Ended("iOS stopped the run (cut for the case)")

    def act(action):
        kind = action["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.")
        p = action["WFWorkflowActionParameters"]
        out = None
        if run.banners and kind in ("documentpicker.open", "downloadurl", "openurl", "alert", "choosefrommenu", "notification"):
            run.after_banner.append(kind)
        if kind in ("comment", "nothing"):
            pass
        elif kind == "gettext":
            out = value(p["WFTextActionText"])
        elif kind == "setvariable":
            variables[p["WFVariableName"]] = value(p["WFInput"])
        elif kind == "text.match":
            found = [m.group(0) for m in re.finditer(pattern(value(p["WFMatchTextPattern"])), value(p["text"]))]
            out = found or None
        elif kind == "text.replace":
            text = value(p["WFInput"])
            if p.get("WFReplaceTextRegularExpression"):
                out = re.sub(pattern(value(p["WFReplaceTextFind"])), replacement(value(p["WFReplaceTextReplace"])), text)
            else:
                out = text.replace(value(p["WFReplaceTextFind"]), value(p["WFReplaceTextReplace"]))
        elif kind == "alert":
            run.boxes.append((value(p.get("WFAlertActionTitle", "")), value(p["WFAlertActionMessage"])))
            run.wrote_after_last_box = False
        elif kind == "notification":
            assert p.get("WFNotificationActionSound") is False, "the banner makes a sound"
            if phone.notifications is not True:
                if phone.notifications is None or phone.asks_again:
                    run.asked_to_notify += 1
                    phone.notifications = phone.notify_answer == "allow"
                if not phone.notifications:
                    raise Ended("iPhone stopped the run: this shortcut may not show notifications")
            run.banners.append((value(p.get("WFNotificationActionTitle", "")), value(p["WFNotificationActionBody"])))
        elif kind == "exit":
            raise Ended("exit")
        elif kind == "output":
            raise Ended("output", value(p["WFOutput"]))
        elif kind == "documentpicker.open":
            name = value(p["WFGetFilePath"])
            data = phone.files.get(name)
            out = None if data is None else File(name.rpartition("/")[2], data)
        elif kind == "setitemname":
            inner = value(p["WFInput"])
            out = File(value(p["WFName"]), inner.data if isinstance(inner, File) else as_text(inner))
        elif kind == "documentpicker.save":
            inner = value(p["WFInput"])
            name = value(p["WFFileDestinationPath"])
            if phone.saves_that_fail.get(name.rpartition("/")[2], 0) > 0:
                # Seen on the iOS 27.0 simulator: Save File ends without a file and without an error.
                phone.saves_that_fail[name.rpartition("/")[2]] -= 1
                out = None
            else:
                phone.files[name] = inner.data if isinstance(inner, File) else as_text(inner).encode("utf-8")
                out = File(name.rpartition("/")[2], phone.files[name])
            if not nested:
                wrote(name.rpartition("/")[2] + (" (its own Save File)" if out else " (its own Save File, NOT SAVED)"))
        elif kind == "urlencode":
            text = value(p["WFInput"])
            out = unquote(text) if p["WFEncodeMode"] == "Decode" else quote(text, safe="-._~")
        elif kind == "runworkflow":
            assert p["WFWorkflow"]["isSelf"], "the shortcut runs nothing but itself"
            order = as_text(value(p["WFInput"]))
            handed = order
            if phone.lose_input:
                phone.lose_input -= 1
                handed = None
            named = re.match(r"keepessence-write:[0-9]{27}%0A([a-z0-9.-]+)%0A", order)
            inner = Run()
            try:
                execute(phone, phone.tree, {}, {}, handed, inner, nested=True)
            except Ended as end:
                out = end.output
            run.boxes += inner.boxes
            run.menus += inner.menus
            run.opened += inner.opened
            wrote((named[1] if named else "?") + ("" if out == ke.RECEIPT else " (NO RECEIPT)"))
        elif kind == "date":
            out = phone.now
        elif kind == "format.date":
            if p.get("WFDateFormatStyle") == "ISO 8601":
                assert p.get("WFISO8601IncludeTime") is True
                out = phone.moment() if phone.moment else phone.now.strftime("%Y-%m-%dT%H:%M:%S+11:00")
            else:
                assert p["WFDateFormat"] == "EEEE"
                out = ("星期" + "一二三四五六日"[phone.now.weekday()]) if phone.chinese else phone.now.strftime("%A")
        elif kind == "number.random":
            out = phone.rng.randint(p["WFRandomNumberMinimum"], p["WFRandomNumberMaximum"])
        elif kind == "getclipboard":
            out = phone.clipboard
        elif kind == "takescreenshot":
            phone.shots += 1
            out = File("Screenshot.png", b"\xff\xd8 screen %d" % phone.shots)
        elif kind == "image.convert":
            inner = value(p["WFInput"])
            out = File("Screenshot.jpeg", inner.data) if isinstance(inner, File) else None
        elif kind == "properties.files":
            out = len(value(p["WFInput"]).data)
        elif kind == "format.filesize":
            out = str(value(p["WFFileSize"]))
        elif kind == "hash":
            out = hashlib.sha256(value(p["WFInput"]).data).hexdigest().upper()
        elif kind == "detect.dictionary":
            try:
                out = json.loads(as_text(value(p["WFInput"])))
            except ValueError:
                out = None
        elif kind == "getvalueforkey":
            inner = value(p["WFInput"])
            out = inner.get(p["WFDictionaryKey"]) if isinstance(inner, dict) else None
        elif kind == "downloadurl":
            run.sent += 1
            if run.sent in phone.put_before_request:
                phone.put(phone.put_before_request.pop(run.sent))
            if not phone.online:
                raise Ended("iOS stopped the run: no connection (iPhone's own words)")
            # The one request action: the method is a variable, the body is sent as a file, and a
            # JSON text with its Content-Type is a JSON body to the core. A GET sends no body.
            method = as_text(value(p.get("WFHTTPMethod", "GET")))
            headers = value(p.get("WFHTTPHeaders")) or {}
            payload = value(p["WFRequestVariable"]) if p.get("WFHTTPBodyType") == "File" else None
            body = file = None
            if method != "GET" and headers.get("Content-Type") == "application/json" and as_text(payload):
                body = json.loads(as_text(payload))
            elif method != "GET" and payload is not None:
                file = payload if isinstance(payload, File) else File("body", as_text(payload))
            out = phone.core.http(method, value(p["WFURL"]), headers, body, file)
        elif kind == "openurl":
            run.opened.append(value(p["WFInput"]))
        else:
            raise AssertionError(f"an action this script does not know: {kind}")
        outputs[p["UUID"]] = out

    def holds(action):
        p = action["WFWorkflowActionParameters"]
        left = ref(p["WFInput"]["Variable"]["Value"])
        condition = p["WFCondition"]
        if condition == 100:
            return has_value(left)
        if condition == 101:
            return not has_value(left)
        right = value(p.get("WFConditionalActionString", ""))
        # iPhone compares texts only. An If that asks whether a file or a picture "is", "is not" or
        # "contains" some words stops the run: "Please choose a value for each parameter in this
        # action." (iOS 27.0 simulator, 2026-12-06: the first candidate of r7.6 asked that of the
        # picture of the screen, so none of its runs could save the screen.)
        assert not isinstance(left, File), f"an If compares a file or a picture with a text ({condition}, {right!r}): iPhone stops the run here"
        if condition == 4:
            return as_text(left) == right
        if condition == 5:
            return as_text(left) != right
        if condition == 99:
            return right in as_text(left)
        raise AssertionError(f"a condition this script does not know: {condition}")

    def walk(nodes):
        for kind, action, parts in nodes:
            if kind == "action":
                act(action)
            elif kind == "conditional":
                if holds(action):
                    walk(parts[0][1])
                elif len(parts) > 1:
                    walk(parts[1][1])
            elif kind == "repeat.count":
                for _ in range(action["WFWorkflowActionParameters"]["WFRepeatCount"]):
                    walk(parts[0][1])
            elif kind == "choosefrommenu":
                p = action["WFWorkflowActionParameters"]
                run.menus.append((value(p["WFMenuPrompt"]), list(p["WFMenuItems"])))
                assert phone.menu_answers, f"a menu the case did not expect: {run.menus[-1]}"
                answer = phone.menu_answers.pop(0)
                if answer is None:
                    raise Ended("the menu was dismissed: iOS stopped the run")
                assert answer in p["WFMenuItems"], f"{answer!r} is not on the menu {p['WFMenuItems']}"
                # The blocks follow their openers: parts[i] closes with the case that opens parts[i + 1].
                titles = [None] + [closer.get("WFMenuItemTitle") for _, _, closer in parts[:-1]]
                walk(parts[titles.index(answer)][1])

    walk(nodes)


APPROVAL_ADDRESS = re.compile(
    re.escape(ORIGIN) + r"/approve\?code=[A-Z0-9]{3}-[A-Z0-9]{3}&from=shortcut&name=[%0-9A-F.a-zA-Z_-]+&v=706(&k=(link|image))?(&again=1)?(&keep=1)?")
# What the one request action may be asked to send, and nothing else.
REQUESTS = re.compile(r"(POST /v1/device-codes|GET /v1/device-codes/[A-Z0-9-]+|POST /v1/assets|PUT /v1/uploads/fil_[0-9]+|"
                      r"POST /v1/assets/fil_[0-9]+/complete|POST /v1/items)")


def check_run(phone, run):
    """What holds for every run, whatever the case."""
    # While the phone holds no permission, nothing of the queue is sent: only the two calls about
    # the code, the first with fixed words (internal-qa#155 c7443969756).
    for method, path, authorised, body in run.requests:
        assert REQUESTS.fullmatch(f"{method} {path}"), f"a request nobody asked for: {method} {path}"
        if authorised:
            continue
        if (method, path) == ("POST", "/v1/device-codes"):
            assert body == {"device_name": ke.DEVICE_NAME["zh" if phone.chinese else "en"], "client": "shortcut", "requested_tier": "save"}, body
        elif method == "GET" and re.fullmatch(r"/v1/device-codes/[A-Z0-9-]+", path):
            assert body is None
        else:
            # A request with a credential the server no longer takes is the one that finds that out.
            assert run.had_credential, f"sent without a permission: {method} {path}"
    for address in run.opened:
        assert APPROVAL_ADDRESS.fullmatch(address), f"the approval address carries more than flags: {address}"
    assert len(run.opened) <= 1
    if phone.variant == "release":
        counts = [box for box in run.boxes if box[1].startswith(ke.REFUSED_COUNT.split("￼")[0])]
        assert len(run.boxes) - len(counts) <= phone.boxes_allowed, f"more than one box in a run: {run.boxes}"
        assert all(title == "" for title, _ in run.boxes)
        # After a box the person has to tap, queue.txt is not written again.
        if run.boxes and not phone.input_lost:
            assert not run.queue_written_after_a_box, f"queue.txt written after a box: {run.writes}"
        # Write first, then show: nothing is written after the box a run ends with.
        if run.boxes and run.boxes[-1] not in counts and not phone.input_lost:
            assert not run.wrote_after_last_box, f"written after the box: {run.writes}"
    # The banner (internal-qa#152 c7450091911): one at most, silent, a fixed title, one of the fixed
    # sentences in the phone's language, never beside a box that has to be tapped, and after it
    # nothing but the write that says the first one went through.
    assert len(run.banners) <= 1, run.banners
    for title, words in run.banners:
        assert title == ke.BANNER_TITLE, title
        assert words in [ke.SAY[f"banner_{kind}"][0 if phone.chinese else 1] for kind in ke.BANNER_KINDS], words
        assert run.after_banner == [], f"after the banner: {run.after_banner}"
        if phone.variant == "release" and not phone.input_lost:
            assert not run.boxes, f"a box and a banner in one run: {run.boxes} {run.banners}"
        assert phone.read(f"{ke.BANNER_FILE}.txt") == f"{ke.BANNER_MARK} {ke.sequence(ke.REVISION)} through", phone.read(f"{ke.BANNER_FILE}.txt")
    assert run.asked_to_notify <= 1
    # The record of the run names the shortcut it is in.
    if phone.read("last.txt"):
        assert phone.read("last.txt").split("\n")[1] == f"指令：{ke.DEBUG_NAME if phone.variant == 'debug' else ke.RELEASE_NAME} {ke.REVISION}", phone.read("last.txt")
    # No record is in the queue twice, and every picture a record names is there.
    keys = [line.split(" ")[0] for line in phone.records()]
    assert len(keys) == len(set(keys)), "one record twice in the queue"
    for line in phone.records():
        assert re.match(ke.RECORD.replace(r"\z", r"\Z"), line), f"not a record: {line!r}"


# ------------------------------------------------------------------------------ the cases
L, M, N, P, K, X = (f"https://example.org/{name}" for name in "LMNPKX")
FIRST = "https://example.org/A-first"
GO, SKIP = ke.MENU_GO, ke.MENU_SKIP
CASES = {}


def case(function):
    CASES[function.__name__] = function
    return function


def code_of(run):
    assert run.opened, f"no approval page was opened\n{run}"
    return parse_qs(urlsplit(run.opened[0]).query)["code"][0]


def flags(run):
    """The flags on the approval address. The kind (k) is there only when the build puts it there."""
    query = parse_qs(urlsplit(run.opened[0]).query)
    assert ("k" in query) == ke.ADDRESS_KIND, query
    return {name: query[name][0] for name in ("again", "keep") if name in query}


def allowed_phone(core, variant):
    """A phone that has been through first use: one link saved, the permission on it."""
    phone = Phone(core, variant)
    opened = phone.share(FIRST, menu=[GO])
    core.allow(code_of(opened))
    back = phone.run_back(code_of(opened))
    assert phone.queued() == [] and core.urls() == [FIRST]
    # The run the page started shows the banner (iPhone asks once whether it may) and no box.
    assert said(back, variant) in ([], None) and banner(back) == the("shared") and back.asked_to_notify == 1, back
    return phone


def said(run, variant):
    """The sentences of a run's boxes (显示每一步 shows its own box, so only the daily one is read)."""
    return [message for _, message in run.boxes] if variant == "release" else None


def banner(run):
    """The words of the run's banner, or None."""
    return run.banners[0][1] if run.banners else None


def the(kind, english=False):
    """One of the banner's four sentences."""
    return ke.SAY[f"banner_{kind}"][1 if english else 0]


@case
def first_use_to_today(core, variant):
    """Never used: share → menu 「好，继续」 → approval page → 「允许」 → the page runs the shortcut back → in Today."""
    phone = Phone(core, variant)
    opened = phone.share(L, menu=[GO])
    assert [title for title, _ in opened.menus] == [ke.MENU_TITLE] and opened.menus[0][1] == [GO, SKIP]
    assert flags(opened) == {}, flags(opened)
    # Five writes before the page opens: the key, the record, its mark, the code with the list, the record of the run.
    assert opened.writes == ["key.txt (its own Save File)", "queue.txt", "queue.txt", "approval.txt", "last.txt"], opened.writes
    assert said(opened, variant) in ([], None)
    assert core.urls() == [] and phone.queued() == [L]
    code = code_of(opened)
    assert phone.read("approval.txt").split("\n")[3] == phone.records()[0].split(" ")[0]
    core.allow(code)
    back = phone.run_back(code)
    assert core.urls() == [L] and phone.queued() == []
    # The run the page started shows the banner after everything is written, and no box. It is
    # the first banner on this phone: iPhone asks once, "tried" is written before it and
    # "through" after it.
    assert said(back, variant) in ([], None) and banner(back) == the("shared") and back.asked_to_notify == 1, back
    assert back.writes == ["device.txt", "approval.txt", "queue.txt", "last.txt", "banner.txt", "banner.txt"], back.writes
    assert re.match(ke.CREDENTIAL.replace(r"\z", r"\Z"), phone.read("device.txt")) and phone.read("device.txt").endswith("\na")
    assert phone.read("approval.txt") == "—"
    # From now on: saved, the banner and no box; iPhone asks nothing; two writes of the queue and
    # the record of the run, and no write for the banner.
    again = phone.share(M)
    assert core.urls() == [L, M] and phone.queued() == [] and again.menus == [] and said(again, variant) in ([], None)
    assert banner(again) == the("shared") and again.asked_to_notify == 0, again
    assert again.writes == ["queue.txt", "queue.txt", "last.txt"], again.writes


@case
def first_use_not_now(core, variant):
    """The menu answered 「这次先不存」, tapped outside, swiped away: nothing is written, nothing is said; the next share asks again."""
    phone = Phone(core, variant)
    for answer in (SKIP, None, None):
        run = phone.share(L, menu=[answer])
        assert phone.files == {} and run.boxes == [] and run.writes == [] and run.requests == [] and run.opened == [], run
    opened = phone.share(L, menu=[GO])
    core.allow(code_of(opened))
    phone.run_back(code_of(opened))
    assert core.urls() == [L]


@case
def page_closed_then_another(core, variant):
    """「好，继续」, the approval page closed without a tap, another share: no menu, the same code, both under it; 「允许」 saves both."""
    phone = Phone(core, variant)
    first = phone.share(L, menu=[GO])
    second = phone.share(M)
    assert second.menus == [] and code_of(second) == code_of(first)
    assert len(phone.read("approval.txt").split("\n")[3].split(" ")) == 2
    assert "keep" not in flags(second) and "again" not in flags(second)
    core.allow(code_of(second))
    phone.run_back(code_of(second))
    assert core.urls() == [L, M] and phone.queued() == []


@case
def only_the_key(core, variant):
    """The folder holds key.txt and nothing else: no menu, the approval page, saved after 「允许」."""
    phone = Phone(core, variant)
    phone.share(L, menu=[GO], cut_after_writes=1)
    assert sorted(phone.files) == [f"{ke.FOLDER}/key.txt"]
    opened = phone.share(L)
    assert opened.menus == [] and flags(opened) == {}
    core.allow(code_of(opened))
    phone.run_back(code_of(opened))
    assert core.urls() == [L]


@case
def refused_then_another(core, variant):
    """(r) share L → 「拒绝」 → share M → 「允许」: only M; one record taken out, no box."""
    phone = Phone(core, variant)
    first = phone.share(L, menu=[GO])
    core.deny(code_of(first))
    second = phone.share(M)
    assert phone.queued() == [M] and said(second, variant) in ([], None), second.boxes
    assert code_of(second) != code_of(first) and "keep" not in flags(second)
    core.allow(code_of(second))
    phone.run_back(code_of(second))
    assert core.urls() == [M] and phone.queued() == []


@case
def refused_two_under_one_code(core, variant):
    """(u) L, page closed; M on the same page, 「拒绝」; share N: the box says 2, then the page; 「允许」: only N."""
    phone = Phone(core, variant)
    first = phone.share(L, menu=[GO])
    second = phone.share(M)
    core.deny(code_of(second))
    third = phone.share(N)
    if variant == "release":
        assert said(third, variant) == ["上次你点了「拒绝」，等着的 2 条按你的意思都没存。还想存哪一条，回去再存一次就好。"], third.boxes
    assert phone.queued() == [N] and code_of(third) != code_of(first)
    core.allow(code_of(third))
    phone.run_back(code_of(third))
    assert core.urls() == [N]


@case
def refused_same_address_again(core, variant):
    """(r′) share L → 「拒绝」 → share the same L → 「允许」: L, one copy."""
    phone = Phone(core, variant)
    first = phone.share(L, menu=[GO])
    core.deny(code_of(first))
    second = phone.share(L)
    assert phone.queued() == [L] and said(second, variant) in ([], None)
    core.allow(code_of(second))
    phone.run_back(code_of(second))
    assert core.urls() == [L] and phone.queued() == []


@case
def refused_same_address_offline(core, variant):
    """(r″) share L → 「拒绝」 → offline, the same L → online, share M (no box) → 「允许」: L and M."""
    phone = Phone(core, variant)
    first = phone.share(L, menu=[GO])
    core.deny(code_of(first))
    phone.online = False
    phone.share(L)
    phone.online = True
    third = phone.share(M)
    assert said(third, variant) in ([], None) and phone.queued() == [L, M], (third.boxes, phone.queued())
    core.allow(code_of(third))
    phone.run_back(code_of(third))
    assert core.urls() == [L, M]


@case
def page_open_then_offline(core, variant):
    """(v) L, page left open → offline P → online, 「拒绝」 on that page → share M: no box, no keep → 「允许」: P and M."""
    phone = Phone(core, variant)
    first = phone.share(L, menu=[GO])
    phone.online = False
    phone.share(P)
    phone.online = True
    core.deny(code_of(first))
    third = phone.share(M)
    assert said(third, variant) in ([], None) and "keep" not in flags(third)
    assert phone.queued() == [P, M]
    core.allow(code_of(third))
    phone.run_back(code_of(third))
    assert core.urls() == [M, P] and phone.queued() == []


@case
def offline_before_and_after_the_page(core, variant):
    """(v′) offline K → online L, page left open → offline P → 「拒绝」 → share M: box 2 + 「另有一条…」, no keep → 「允许」: P and M."""
    phone = Phone(core, variant)
    phone.online = False
    phone.share(K, menu=[GO])
    phone.online = True
    second = phone.share(L)
    phone.online = False
    phone.share(P)
    phone.online = True
    core.deny(code_of(second))
    fourth = phone.share(M)
    if variant == "release":
        assert said(fourth, variant) == ["上次你点了「拒绝」，等着的 2 条按你的意思都没存。还想存哪一条，回去再存一次就好。另有一条之前存的还在，没动。"], fourth.boxes
    assert "keep" not in flags(fourth) and phone.queued() == [P, M]
    core.allow(code_of(fourth))
    phone.run_back(code_of(fourth))
    assert core.urls() == [M, P]


@case
def reshared_while_the_page_is_open(core, variant):
    """Share L, page left open → share L again online (the page opens again) → 「拒绝」 → share M → 「允许」: only M; one taken out, no box."""
    phone = Phone(core, variant)
    first = phone.share(L, menu=[GO])
    second = phone.share(L)
    assert code_of(second) == code_of(first) and len(phone.records()) == 1
    core.deny(code_of(first))
    third = phone.share(M)
    assert said(third, variant) in ([], None) and phone.queued() == [M]
    core.allow(code_of(third))
    phone.run_back(code_of(third))
    assert core.urls() == [M]


@case
def lapsed_only_unmarked_clipboard(core, variant):
    """(i) The permission lapsed, the queue holds only unmarked records, first line 「剪贴板」, no link in the clipboard:
    no page, no code, the queue as it was to the letter; then share X: the page with again=1 and keep=1."""
    phone = allowed_phone(core, variant)
    phone.online = False
    phone.share(K)
    phone.online = True
    core.revoke_all()
    found_out = phone.share(L)          # the run that learns the permission is gone; L is marked, K is not
    core.deny(code_of(found_out))
    cleared = phone.share(M)            # takes L out; M is under the new code
    core.deny(code_of(cleared))
    phone.workflow["WFWorkflowActions"][1]["WFWorkflowActionParameters"]["WFTextActionText"] = "剪贴板"
    phone.clipboard = "https://example.org/in-the-clipboard"
    phone.tap()                         # takes M out (one, no box); the clipboard link is under a third code
    core.deny(code_of(phone.run))
    phone.clipboard = "nothing that is a link"
    before, codes = phone.read("queue.txt"), len(core.codes)
    # The start of the case: lapsed, only the unmarked K left… after one more run clears the clipboard link.
    phone.tap()
    start, codes = phone.read("queue.txt"), len(core.codes)
    assert phone.queued() == [K] and " - " in phone.records()[0] and phone.read("device.txt").startswith("KE6X")
    run = phone.tap()
    assert run.opened == [] and len(core.codes) == codes and phone.read("queue.txt") == start
    assert [path for _, path, _, _ in run.requests if path == "/v1/device-codes"] == []
    if variant == "release":
        assert said(run, variant) == [ke.NO_CLIP_LINK], run.boxes
    opened = phone.share(X)
    assert flags(opened) == {"again": "1", "keep": "1"}, flags(opened)


@case
def lapsed_only_unmarked_screen(core, variant):
    """(ii) The same start, the default 「画面」, a run with nothing handed over: one screen, marked, under the code;
    the page with again=1 and keep=1."""
    phone = allowed_phone(core, variant)
    phone.online = False
    phone.share(K)
    phone.online = True
    core.revoke_all()
    found_out = phone.share(L)
    core.deny(code_of(found_out))
    phone.workflow["WFWorkflowActions"][1]["WFWorkflowActionParameters"]["WFTextActionText"] = "剪贴板"
    phone.clipboard = "nothing that is a link"
    phone.tap()                          # takes L out; nothing of this run's: no page
    assert phone.queued() == [K] and phone.read("device.txt").startswith("KE6X") and phone.run.opened == []
    phone.workflow["WFWorkflowActions"][1]["WFWorkflowActionParameters"]["WFTextActionText"] = "画面"
    opened = phone.tap()
    assert flags(opened) == {"again": "1", "keep": "1"}, flags(opened)
    assert phone.queued() == [K, "screen"]
    marked = phone.records()[1].split(" ")
    assert marked[2] == "na" and phone.read("approval.txt").split("\n")[3] == marked[0]
    assert f"{ke.FOLDER}/screen1.jpg" in phone.files
    # 「允许」: both go in. No box: the banner, of the newest of them, the screen.
    core.allow(code_of(opened))
    back = phone.run_back(code_of(opened))
    assert core.urls() == sorted([K, FIRST, "image"]), core.urls()
    assert phone.queued() == [] and phone.files[f"{ke.FOLDER}/screen1.jpg"] == "—".encode()
    assert said(back, variant) in ([], None) and banner(back) == the("screen"), back


@case
def kept_offline_goes_in_next_time(core, variant):
    """Allowed; offline share L (iOS stops the run, the record is on the phone); online share M: both in Today, L first."""
    phone = allowed_phone(core, variant)
    phone.online = False
    cut = phone.share(L)
    assert "no connection" in cut.ended and phone.queued() == [L] and cut.boxes == []
    phone.online = True
    phone.share(M)
    assert [item["url"] for item in core.items] == [FIRST, L, M] and phone.queued() == [], "the kept one goes in first"


@case
def server_error_is_kept_behind(core, variant):
    """Core answers server_error for L: the record is kept and said so; the next share goes in first, L after it."""
    phone = allowed_phone(core, variant)
    core.script.append((lambda method, path, body: path == "/v1/items" and body.get("url") == L, core.error("server_error")))
    run = phone.share(L)
    assert phone.queued() == [L] and phone.records()[0].split(" ")[3] == "1"
    if variant == "release":
        assert said(run, variant) == [ke.KEPT], run.boxes
    second = phone.share(M)
    assert phone.queued() == [L] and core.urls() == sorted([FIRST, M]) and said(second, variant) in ([], None)
    assert [path for _, path, _, _ in second.requests] == ["/v1/items", "/v1/items"]
    assert second.requests[0][3]["url"] == M, "the record that failed before goes after this run's"
    core.script.clear()
    phone.share(N)
    assert phone.queued() == [] and core.urls() == sorted([FIRST, L, M, N])


@case
def refused_link_is_over(core, variant):
    """Core refuses the link (bad_request): out of the queue, the box, and the next share goes in."""
    phone = allowed_phone(core, variant)
    run = phone.share("https://example.com:99999/a")
    assert phone.queued() == []
    if variant == "release":
        assert said(run, variant) == [ke.REFUSED_LINK], run.boxes
    phone.share(M)
    assert core.urls() == sorted([FIRST, M])


@case
def not_a_link_and_no_screen_words(core, variant):
    """What is not a public web link is said and nothing is kept."""
    phone = allowed_phone(core, variant)
    run = phone.share("ftp://example.org/x")
    assert phone.queued() == [] and len(core.items) == 1
    if variant == "release":
        assert said(run, variant) == [ke.NO_LINK]


@case
def what_is_not_a_link_never_enters_the_queue(core, variant):
    """What is handed over and is no public web link never becomes a record (c7448305089, 给 KE coder 1).
    The queue empty: no request at all, queue.txt as it was, the box. Two records waiting: only those two
    are sent; what was handed over is in no request and not in queue.txt; the box."""
    handed = "ftp://example.org/never-a-record"
    phone = allowed_phone(core, variant)
    before = phone.read("queue.txt")
    run = phone.share(handed)
    assert run.requests == [], run
    assert phone.read("queue.txt") == before, phone.read("queue.txt")
    if variant == "release":
        assert said(run, variant) == [ke.NO_LINK], run.boxes
    a, b = "https://example.org/waits-1", "https://example.org/waits-2"
    kept_offline(phone, a, b)
    assert phone.queued() == [a, b]
    run = phone.share(handed)
    saves = [body.get("url") for method, path, _, body in run.requests if method == "POST" and path == "/v1/items"]
    assert saves == [a, b], run
    assert all("never-a-record" not in json.dumps([method, path, body], ensure_ascii=False) for method, path, _, body in run.requests), run
    assert "never-a-record" not in (phone.read("queue.txt") or ""), phone.read("queue.txt")
    assert phone.queued() == [] and core.urls() == [FIRST, a, b], (phone.queued(), core.urls())
    if variant == "release":
        assert len(run.boxes) == 1 and said(run, variant)[0].startswith(ke.NO_LINK), run.boxes


@case
def screen_saved_and_picture_overwritten(core, variant):
    """Allowed, nothing handed over: the screen goes through the upload and is saved; the picture on the phone is overwritten."""
    phone = allowed_phone(core, variant)
    run = phone.tap()
    assert [item["kind"] for item in core.items] == ["link", "image"] and phone.queued() == []
    assert phone.files[f"{ke.FOLDER}/screen1.jpg"] == "—".encode()
    assert [path.split("/")[2] for _, path, _, _ in run.requests] == ["assets", "uploads", "assets", "items"]
    # No box: the banner says a picture of the screen was saved, this time and every time.
    assert said(run, variant) in ([], None) and banner(run) == the("screen"), run
    again = phone.tap()
    assert said(again, variant) in ([], None) and banner(again) == the("screen"), again


@case
def upgrade_from_r75(core, variant):
    """(x), by its files: r7.5 never allowed, A kept (pending.txt, KE3A code) → r7.6: share B → the page with keep=1 →
    「拒绝」 → share C (no box) → 「允许」: A and C, not B."""
    phone = Phone(core, variant)
    old = core.http("POST", f"{ORIGIN}/v1/device-codes", {}, {"device_name": "KeepEssence iPhone 快捷指令", "client": "shortcut", "requested_tier": "save"}, None)
    core.requests.clear()
    old = json.loads(old)
    phone.files = {
        f"{ke.FOLDER}/key.txt": f"「存入 KeepEssence」在这部 iPhone 上自用的编号，请不要改动。\nKE5K\n{'1' * 27}".encode(),
        f"{ke.FOLDER}/pending.txt": f"KE3Q\n{'2' * 27}\nshare\nhttps://example.org/A".encode(),
        f"{ke.FOLDER}/approval.txt": f"KE3A\n{old['code']}\n{old['poll_secret']}".encode(),
        f"{ke.FOLDER}/device.txt": "—".encode(),
        f"{ke.FOLDER}/last.txt": "KE3L\n…".encode(),
    }
    opened = phone.share("https://example.org/B")
    assert opened.menus == [] and code_of(opened) == old["code"] and flags(opened) == {"keep": "1"}, flags(opened)
    assert phone.queued() == ["https://example.org/A", "https://example.org/B"] and phone.read("pending.txt") == "—"
    core.deny(old["code"])
    third = phone.share("https://example.org/C")
    assert said(third, variant) in ([], None) and phone.queued() == ["https://example.org/A", "https://example.org/C"]
    assert core.urls() == []
    core.allow(code_of(third))
    phone.run_back(code_of(third))
    assert core.urls() == ["https://example.org/A", "https://example.org/C"]


@case
def kept_then_allowed_then_lapsed_then_refused(core, variant):
    """(y) K kept without a permission → 「允许」 → cut off after the permission arrived and before K went up →
    the permission lapses → share X → the page → 「拒绝」: K is still there."""
    phone = Phone(core, variant)
    opened = phone.share(K, menu=[GO])
    core.allow(code_of(opened))
    phone.run_back(code_of(opened), cut_after_writes=1)       # device.txt is written, then the run is cut
    assert phone.read("device.txt").startswith("KE3D") and phone.queued() == [K] and core.urls() == []
    core.revoke_all()
    again = phone.share(X)
    assert flags(again) == {"again": "1", "keep": "1"}, flags(again)
    core.deny(code_of(again))
    phone.workflow["WFWorkflowActions"][1]["WFWorkflowActionParameters"]["WFTextActionText"] = "剪贴板"
    phone.clipboard = ""
    phone.tap()
    assert phone.queued() == [K], phone.queued()


@case
def a_run_started_to_save_a_file_gets_no_input(core, variant):
    """The run this shortcut started on itself to save queue.txt got no input. It cannot know what it was started
    for and takes itself for an ordinary run (with 「剪贴板」 and nothing in the clipboard it says so and keeps
    nothing); no receipt comes back, the save is tried once more, lands, and the link goes in."""
    phone = allowed_phone(core, variant)
    phone.lose_input = 1
    phone.workflow["WFWorkflowActions"][1]["WFWorkflowActionParameters"]["WFTextActionText"] = "剪贴板"
    phone.clipboard = ""
    phone.boxes_allowed = 2
    phone.input_lost = True
    run = phone.share(L)
    assert run.writes[:2] == ["queue.txt (NO RECEIPT)", "queue.txt"], run.writes
    assert core.urls() == sorted([FIRST, L]) and phone.queued() == []


@case
def a_save_that_ends_without_a_file_stops_the_run(core, variant):
    """Save File ended without a file and without an error (iOS 27.0 simulator, the privacy box answered minutes
    later): no receipt, the run stops before anything is sent, and what r7.5 left is not thrown away."""
    phone = Phone(core, variant)
    phone.files = {
        f"{ke.FOLDER}/key.txt": f"{ke.KEY_NOTE}\nKE5K\n{'1' * 27}".encode(),
        f"{ke.FOLDER}/pending.txt": f"KE3Q\n{'2' * 27}\nshare\nhttps://example.org/A".encode(),
    }
    phone.saves_that_fail = {"queue.txt": 9}
    run = phone.share(L)
    assert run.writes == ["queue.txt (NO RECEIPT)", "queue.txt (NO RECEIPT)"] and run.requests == [] and run.opened == [], run
    assert phone.read("pending.txt").startswith("KE3Q") and phone.read("queue.txt") is None
    if variant == "release":
        assert said(run, variant) == [ke.FALLBACK]
    # The next run finds everything as it was and goes through.
    # The first save of all fails once (the question about it was answered late): the second try lands.
    phone.saves_that_fail = {"queue.txt": 1}
    opened = phone.share(L)
    assert opened.writes[:2] == ["queue.txt (NO RECEIPT)", "queue.txt"], opened.writes
    assert phone.queued() == ["https://example.org/A", L] and phone.read("pending.txt") == "—"
    core.allow(code_of(opened))
    phone.run_back(code_of(opened))
    assert core.urls() == sorted(["https://example.org/A", L])


@case
def first_use_key_not_saved(core, variant):
    """First use, 「好，继续」, and the key's Save File ends without a file: the run stops there, nothing else is written."""
    phone = Phone(core, variant)
    phone.saves_that_fail = {"key.txt": 1}
    run = phone.share(L, menu=[GO])
    assert phone.files == {} and run.requests == [] and run.opened == [], run
    if variant == "release":
        assert said(run, variant) == [ke.FALLBACK]


@case
def first_line_in_english_or_chinese(core, variant):
    """The first line: Screen / Clipboard / Ask in any letter case mean 画面 / 剪贴板 / 询问; blanks around it are dropped;
    anything else, and nothing, mean 画面 (c7447155134, nine words)."""
    def taken(word):
        """What a run with nothing handed over does with this first line, on a phone that holds a permission."""
        phone = allowed_phone(Core(), variant)
        phone.workflow["WFWorkflowActions"][1]["WFWorkflowActionParameters"]["WFTextActionText"] = word
        phone.clipboard = "https://example.org/in-the-clipboard"
        run = phone.tap(menu=[ke.MENU_CANCEL])
        shown = re.search(r"^预设：(.*)$", phone.read("last.txt") or "", re.M)
        if run.menus:
            return "询问", None
        if phone.shots:
            return "画面", shown[1]
        assert phone.core.urls() == sorted([FIRST, phone.clipboard]), phone.core.urls()
        return "剪贴板", shown[1]

    for word, means, shown in (("Clipboard", "剪贴板", "剪贴板"), ("clipboard ", "剪贴板", "剪贴板"), ("ASK", "询问", None),
                               ("Screen", "画面", "画面"), ("剪贴板", "剪贴板", "剪贴板"), ("询问", "询问", None),
                               ("画面", "画面", "画面"), ("", "画面", "预设无效，按画面"), ("xyz", "画面", "预设无效，按画面")):
        assert taken(word) == (means, shown), (word, taken(word))


@case
def on_an_english_system(core, variant):
    """Any system that is not Chinese: the menus, the first line of key.txt and the device's name are the English ones;
    the Chinese menus are never shown."""
    phone = Phone(core, variant)
    phone.chinese = False
    skipped = phone.share(L, menu=[ke.MENU_SKIP_EN])
    assert skipped.menus == [(ke.MENU_TITLE_EN, [ke.MENU_GO_EN, ke.MENU_SKIP_EN])] and phone.files == {} and skipped.boxes == []
    opened = phone.share(L, menu=[ke.MENU_GO_EN])
    assert phone.read("key.txt").split("\n")[0] == ke.KEY_NOTE_EN
    assert core.codes[code_of(opened)]["name"] == ke.DEVICE_NAME["en"]
    core.allow(code_of(opened))
    phone.run_back(code_of(opened))
    assert core.urls() == [L]
    phone.workflow["WFWorkflowActions"][1]["WFWorkflowActionParameters"]["WFTextActionText"] = "Ask"
    phone.clipboard = "https://example.org/in-the-clipboard"
    run = phone.tap(menu=[ke.MENU_LINK_EN])
    assert run.menus == [(f"{ke.ASK_TITLE_EN}\n{ke.ASK_CLIP_EN}{phone.clipboard}", [ke.MENU_LINK_EN, ke.MENU_SCREEN_EN, ke.MENU_CANCEL_EN])], run.menus
    assert phone.clipboard in core.urls()
    phone.clipboard = "not a link"
    run = phone.tap(menu=[ke.MENU_SCREEN_EN])
    assert run.menus == [(ke.ASK_TITLE_EN, [ke.MENU_SCREEN_EN, ke.MENU_CANCEL_EN])] and "image" in core.urls(), run.menus
    before = (list(core.items), phone.read("queue.txt"))
    run = phone.tap(menu=[ke.MENU_CANCEL_EN])
    assert (list(core.items), phone.read("queue.txt")) == before and run.boxes == []
    # The same on a Chinese system, in Chinese.
    chinese = allowed_phone(Core(), variant)
    chinese.workflow["WFWorkflowActions"][1]["WFWorkflowActionParameters"]["WFTextActionText"] = "询问"
    chinese.clipboard = "https://example.org/in-the-clipboard"
    run = chinese.tap(menu=[ke.MENU_LINK])
    assert run.menus == [(f"{ke.ASK_TITLE}\n{ke.ASK_CLIP}{chinese.clipboard}", [ke.MENU_LINK, ke.MENU_SCREEN, ke.MENU_CANCEL])], run.menus
    assert chinese.read("key.txt").split("\n")[0] == ke.KEY_NOTE


# A record another run of the shortcut put into queue.txt while this run was between its first read
# and one of its writes: every write reads the file again right before it and changes only the lines
# this run dealt with, so that record is still there afterwards (internal-qa#155 c7447009201).
PUT = f"555000111222333444555666777 share - 0 2026-12-06T09:00 0 - {X}"


@case
def put_in_meanwhile_survives_the_write_after_the_pass(core, variant):
    """With a permission: X is put in just before this run's save request; the write at the end of the pass keeps it."""
    phone = allowed_phone(core, variant)
    phone.put_before_request = {1: PUT}
    run = phone.share(L)
    assert core.urls() == sorted([FIRST, L]) and phone.queued() == [X], (core.urls(), phone.records())
    assert said(run, variant) in ([], None), run.boxes
    # X goes in with the next thing saved.
    phone.share(M)
    assert core.urls() == sorted([FIRST, L, M, X]) and phone.queued() == []


@case
def put_in_meanwhile_survives_the_write_after_a_refusal(core, variant):
    """「拒绝」 learned at the next run: X is put in just before that run asks the code; taking L out keeps X."""
    phone = Phone(core, variant)
    first = phone.share(L, menu=[GO])
    core.deny(code_of(first))
    phone.put_before_request = {1: PUT}
    second = phone.share(M)
    assert sorted(phone.queued()) == sorted([M, X]), phone.records()
    # X is under no code: it does not wait for this nod, and the page is told so.
    assert flags(second).get("keep") == "1", flags(second)
    core.allow(code_of(second))
    phone.run_back(code_of(second))
    assert core.urls() == sorted([M, X]) and phone.queued() == []


@case
def put_in_meanwhile_survives_the_mark_of_the_second_round(core, variant):
    """The credential is turned back in this run: X is put in just before the request that finds out; the pass's write and the mark's write keep it."""
    phone = allowed_phone(core, variant)
    core.revoke_all()
    phone.put_before_request = {1: PUT}
    run = phone.share(L)
    assert sorted(phone.queued()) == sorted([L, X]), phone.records()
    marks = {line.split(" ")[-1]: line.split(" ")[2] for line in phone.records()}
    assert marks[L].startswith("n") and marks[X] == "-", marks
    assert flags(run) == {"again": "1", "keep": "1"}, flags(run)
    core.allow(code_of(run))
    phone.run_back(code_of(run))
    assert core.urls() == sorted([FIRST, L, X]) and phone.queued() == []


# ---- the days of a record (c7435344353, c7435470457, c7435498263, c7436005350)
BAD = "https://example.org/bad"
DAYS = [f"https://example.org/day{n}" for n in range(1, 9)]


def refuses(core, code, where=lambda method, path, body: method == "POST" and path == "/v1/items" and body.get("url") == BAD):
    core.script.append((where, Core.error(code)))


def record_of(phone, body):
    """The record whose address (or picture file) is `body`: (failed before, kept when, days used, days counted)."""
    for line in phone.records():
        words = line.split(" ")
        if words[-1] == body:
            return words[3], words[4], words[5], words[6]
    return None


def next_day(phone):
    phone.now += datetime.timedelta(days=1)


@case
def a_date_of_another_shape_is_no_date(core, variant):
    """What the phone writes for the day goes into a record only in the digits 0–9 with a year 20xx (c7448305089):
    2026-12-06T10:15 is kept; a Buddhist year, a year 0008 and other digits leave the record without a date."""
    for written, kept in (("2026-12-06T10:15:00+11:00", "2026-12-06T10:15"), ("2569-12-06T10:15:00+07:00", "-"),
                          ("0008-12-06T10:15:00+09:00", "-"), ("٢٠٢٦-١٢-٠٦T١٠:١٥:٠٠+٠٣:٠٠", "-")):
        inner = Core()
        phone = allowed_phone(inner, variant)
        phone.moment = lambda written=written: written
        phone.online = False
        phone.share(L)
        assert record_of(phone, L)[1] == kept, (written, phone.records())
        # A day that is not a day is never counted as a day of use either: the queue's line keeps the day it had.
        assert phone.read("queue.txt").split("\n")[1].split(" ")[0] == "2026-12-06", phone.read("queue.txt")


@case
def over_on_the_third_day_a_failure_counted(core, variant):
    """Core says no to one link every time (`conflict`). A failure counts on a day only when another link went in
    before it in the same run; once a day; on the third such day the record is taken out."""
    phone = allowed_phone(core, variant)
    refuses(core, "conflict")
    phone.share(BAD)
    # Alone in its run: nothing to compare with, not counted. Kept, and marked as failed.
    assert record_of(phone, BAD) == ("1", "2026-12-06T09:32", "0", "-"), phone.records()
    phone.share(DAYS[0])
    assert record_of(phone, BAD)[3] == "2026-12-06" and DAYS[0] in core.urls()
    # More runs on the same day: still one day.
    phone.share(DAYS[1])
    assert record_of(phone, BAD)[2:] == ("0", "2026-12-06")
    next_day(phone)
    phone.share(DAYS[2])
    assert record_of(phone, BAD)[2:] == ("01", "2026-12-06,2026-12-07"), phone.records()
    # A day on which nothing else is saved does not count, but is a day of use.
    next_day(phone)
    phone.share(BAD)
    assert record_of(phone, BAD)[2:] == ("011", "2026-12-06,2026-12-07"), phone.records()
    next_day(phone)
    over = phone.share(DAYS[3])
    assert phone.queued() == [] and BAD not in core.urls() and DAYS[3] in core.urls(), phone.records()
    after = phone.share(DAYS[4])
    assert phone.queued() == [] and said(after, variant) in ([], None), after.boxes


@case
def our_side_failing_never_counts(core, variant):
    """`server_error` and `rate_limited` are our side: four days beside links that go in, and the record is still kept, no day on it."""
    for code in ("server_error", "rate_limited"):
        inner = Core()
        phone = allowed_phone(inner, variant)
        refuses(inner, code)
        phone.share(BAD)
        for day in range(4):
            next_day(phone)
            run = phone.share(DAYS[day])
            # On the third day of use since it was kept, and only then, the run says it is still being tried.
            assert said(run, variant) in ([ke.SAY["c_lead_one"][0]] if day == 2 else [], None), (day, run.boxes)
        assert record_of(phone, BAD) == ("1", "2026-12-06T09:32", "0111", "-"), (code, phone.records())
        # Put right: it goes in with the next run.
        inner.script.clear()
        phone.share(DAYS[5])
        assert BAD in inner.urls() and phone.queued() == []


@case
def a_screen_is_not_compared_with_a_link(core, variant):
    """Every picture's check answers `conflict`, links go in: across four days no picture is over; put right, both go in."""
    phone = allowed_phone(core, variant)
    refuses(core, "conflict", lambda method, path, body: method == "POST" and path.endswith("/complete"))
    phone.tap()
    next_day(phone)
    phone.tap()
    for day in range(4):
        next_day(phone)
        phone.share(DAYS[day])
    assert phone.queued() == ["screen", "screen"] and all(line.split(" ")[6] == "-" for line in phone.records()), phone.records()
    core.script.clear()
    phone.share(DAYS[5])
    assert phone.queued() == [] and core.urls().count("image") == 2, core.urls()


@case
def alone_in_the_queue_never_counts(core, variant):
    """Only the refused link is there and nothing else is saved on those days: four days, no day counted, never over."""
    phone = allowed_phone(core, variant)
    refuses(core, "conflict")
    phone.share(BAD)
    for _ in range(4):
        next_day(phone)
        phone.share(BAD)
    assert record_of(phone, BAD) == ("1", "2026-12-06T09:32", "0111", "-"), phone.records()


# ---- what a run says at its end: one box, built in one place (the second version)
def say(key, english=False, **fill):
    """A sentence of the table as a Chinese (or English) phone shows it."""
    sentence = ke.SAY[key][1 if english else 0]
    for name, value in fill.items():
        sentence = sentence.replace("{" + name + "}", str(value))
    return sentence


def kept_offline(phone, *addresses):
    """Shares made without a connection: iPhone stops each run; the records are in the queue."""
    phone.online = False
    for address in addresses:
        assert phone.share(address).boxes == []
    phone.online = True


def mark(phone, name):
    return phone.read(f"{name}.txt")


@case
def a_save_without_a_link_shows_the_banner_every_time(core, variant):
    """What was said once in a box (D) is the banner now: every run that saved the screen because no link was handed
    over shows 「截屏已存入」, there is no box and no said-once file (internal-qa#152 c7450091911, c7450385763). A kept
    one that goes in with it, none left: still no box, the banner of what this run itself saved."""
    phone = allowed_phone(core, variant)
    first = phone.tap()
    assert said(first, variant) in ([], None) and banner(first) == the("screen"), first
    assert first.writes[-1] == "last.txt" and mark(phone, ke.MARK_DEFAULT) is None, first.writes
    assert banner(phone.tap()) == the("screen")
    kept_offline(phone, K)
    again = phone.tap()
    assert said(again, variant) in ([], None) and banner(again) == the("screen"), again
    assert phone.queued() == [] and K in core.urls() and mark(phone, ke.MARK_DEFAULT) is None


@case
def the_clipboard_link_first_and_again(core, variant):
    """First line 剪贴板: the save shows the banner 「剪贴板已存入」; the same link once more shows 「这个之前已经存过了」
    (nothing was saved again), every time; no box and no mark either time."""
    phone = allowed_phone(core, variant)
    phone.workflow["WFWorkflowActions"][1]["WFWorkflowActionParameters"]["WFTextActionText"] = "剪贴板"
    phone.clipboard = "https://example.org/in-the-clipboard"
    first = phone.tap()
    assert said(first, variant) in ([], None) and banner(first) == the("clipboard"), first
    for _ in range(2):
        again = phone.tap()
        assert said(again, variant) in ([], None) and banner(again) == the("before"), again
        assert again.writes[-1] == "last.txt"
    assert core.urls().count(phone.clipboard) == 1


@case
def kept_ones_go_in_with_the_next_save(core, variant):
    """A: what was kept goes in with the next save. All of it, none left: no box, the run's banner stands for it and it
    counts as told. Part of it: the box says so after 「这次的已经存好了。」 and there is no banner (it counts as
    「还在接着试」 having been said: the family of words changes to B, until none is left)."""
    phone = allowed_phone(core, variant)
    kept_offline(phone, K)
    run = phone.share(L)
    assert said(run, variant) in ([], None) and banner(run) == the("shared"), run
    assert phone.read("queue.txt").split("\n")[1].split(" ")[2] == "0", phone.read("queue.txt")
    assert said(phone.share(M), variant) in ([], None)
    kept_offline(phone, N, P)
    run = phone.share(DAYS[0])
    assert said(run, variant) in ([], None) and banner(run) == the("shared") and phone.queued() == [], run
    # Part: one of two goes in, the other meets our own failure and stays.
    kept_offline(phone, BAD, X)
    refuses(core, "server_error")
    run = phone.share(DAYS[1])
    assert said(run, variant) in ([say("a_lead_part_one", N=2)], None) and banner(run) is None, run
    assert run.writes[-1] == "told-once-waiting.txt" and mark(phone, ke.MARK_WAITING).startswith(say("told_once_line1"))
    # The one still there goes in: none is left, so no box; the banner, and the mark is emptied before it.
    core.script.clear()
    run = phone.share(DAYS[2])
    assert said(run, variant) in ([], None) and banner(run) == the("shared"), run
    assert mark(phone, ke.MARK_WAITING) == "—" and run.writes[-1] == "last.txt", run.writes
    kept_offline(phone, DAYS[3])
    run = phone.share(DAYS[4])
    assert said(run, variant) in ([], None) and banner(run) == the("shared"), run


@case
def this_one_kept_and_earlier_ones_in(core, variant):
    """This run's own record meets a failure and is kept while an earlier kept one goes in: its 「这次的…留着」 form, then
    the earlier one without 「也」. Alone, the sentence is the plain one."""
    phone = allowed_phone(core, variant)
    refuses(core, "server_error")
    alone = phone.share(BAD)
    assert said(alone, variant) in ([say("kept_alone_not_now")], None), alone.boxes
    phone = allowed_phone(Core(), variant)
    kept_offline(phone, K)
    refuses(phone.core, "server_error")
    run = phone.share(BAD)
    assert said(run, variant) in ([say("kept_this_not_now") + say("a_all_one")], None), run.boxes
    assert phone.queued() == [BAD] and K in phone.core.urls()


@case
def this_one_over_and_earlier_ones_in(core, variant):
    """What was handed over is not a link: its own sentence first, untouched; an earlier kept one that went in is one
    more row at the end."""
    phone = allowed_phone(core, variant)
    kept_offline(phone, K)
    run = phone.share("just some words, no link")
    assert said(run, variant) in ([say("over_not_a_link") + "\n" + say("over_tail_a_all_one")], None), run.boxes
    assert K in core.urls() and phone.queued() == []
    alone = phone.share("just some words, no link")
    assert said(alone, variant) in ([say("over_not_a_link")], None), alone.boxes


@case
def what_went_in_untold_is_told_later(core, variant):
    """A pass the server stops after an earlier record went in says nothing about it (no permission): the count of
    the untold is kept in the queue's line and told by a later run, in a first line when that run's own record is over."""
    phone = allowed_phone(core, variant)
    kept_offline(phone, K, BAD)
    refuses(core, "unauthorized")
    stopped = phone.share(L)
    assert K in core.urls() and sorted(phone.queued()) == sorted([BAD, L])
    assert phone.read("queue.txt").split("\n")[1].split(" ")[2] == "01", phone.read("queue.txt")
    assert said(stopped, variant) in ([], None), stopped.boxes
    core.script.clear()
    core.allow(code_of(stopped))
    back = phone.run_back(code_of(stopped))
    assert said(back, variant) in ([], None) and banner(back) == the("shared") and phone.queued() == [], back
    assert phone.read("queue.txt").split("\n")[1].split(" ")[2] == "01"
    late = phone.share("just some words, no link")
    assert said(late, variant) in ([say("first_line_late_one") + "\n" + say("over_not_a_link")], None), late.boxes
    assert phone.read("queue.txt").split("\n")[1].split(" ")[2] == "0"
    assert said(phone.share("just some words, no link"), variant) in ([say("over_not_a_link")], None)


@case
def the_end_is_said_beside_a_save(core, variant):
    """到头: a record that is over by its days is said in the run that takes it out: one link (its address as a box
    shows it), then several in rows with the ending that fits them. A run whose own record is kept cannot say it:
    the record stays, uncounted that day, and ends in a later run."""
    phone = allowed_phone(core, variant)
    refuses(core, "conflict")
    phone.share(BAD)
    for day in range(2):
        phone.share(DAYS[day])
        next_day(phone)
    # The third counted day would be today (a kept link goes in before it), but this run's own record is kept: the
    # box cannot say an end, so there is none today and today is not counted.
    kept_offline(phone, K)
    refuses(core, "server_error", lambda method, path, body: method == "POST" and path == "/v1/items" and body.get("url") == X)
    waits = phone.share(X)
    assert sorted(phone.queued()) == sorted([BAD, X]) and len(record_of(phone, BAD)[3].split(",")) == 2, phone.records()
    # One of the two earlier ones went in (K), the other is still there: "part", which counts as 「还在接着试」 said.
    assert said(waits, variant) in ([say("kept_this_not_now") + say("after_kept_a_part_one", N=2)], None), waits.boxes
    core.script.pop()
    over = phone.share(DAYS[3])
    # Now it ends, beside this run's save; X, kept by the run before, goes in: the merged box, in B's words.
    expected = say("merged_lead_b_one") + "\n" + say("merged_rest_one_link", address="example.org/bad")
    assert said(over, variant) in ([expected], None), over.boxes
    assert phone.queued() == [] and X in core.urls()
    # And alone: nothing else went in.
    other = allowed_phone(Core(), variant)
    refuses(other.core, "conflict")
    other.share(BAD)
    for day in range(3):
        last = other.share(DAYS[day])
        if day < 2:
            next_day(other)
    assert said(last, variant) in ([say("end_single_link", address="example.org/bad")], None), last.boxes


@case
def two_ends_and_a_picture(core, variant):
    """Two links and a picture are over on the same day: the opening with the number, a row for each in the order
    the queue held them, and the ending for links and pictures together; the picture's file is emptied."""
    phone = allowed_phone(core, variant)
    second = "https://example.org/bad-too?q=%E4%BD%A0%E5%A5%BD"
    core.script.append((lambda method, path, body: method == "POST" and path == "/v1/items" and body.get("url") in (BAD, second), Core.error("conflict")))
    refuses(core, "conflict", lambda method, path, body: method == "POST" and path.endswith("/complete"))
    phone.tap()                       # the picture: its check fails, for this first one only (from here on by its bytes)
    first = hashlib.sha256(b"\xff\xd8 screen 1").hexdigest()
    core.script[-1] = (lambda method, path, body: method == "POST" and path.endswith("/complete") and core.assets[path.split("/")[3]]["sha"] == first, Core.error("conflict"))
    phone.share(BAD)
    phone.share(second)
    for day in range(3):
        # A kept link and this run's picture go in before the three: the comparison for both kinds, on three days.
        kept_offline(phone, DAYS[day])
        run = phone.tap()
        if day < 2:
            next_day(phone)
    rows = ["· 12月6日存的画面", "· example.org/bad", "· example.org/bad-too?q=你好"]
    # (B's words: the runs of the days before said "part of them went in", which counts as 「还在接着试」 said.)
    expected = say("merged_lead_b_one") + "\n" + say("merged_rest_open_many", M=3) + "\n" + "\n".join(rows) + "\n" + say("end_multi_close_both")
    if variant == "release":
        assert said(run, variant) == [expected], run.boxes
    assert phone.queued() == [] and phone.files[f"{ke.FOLDER}/screen1.jpg"] == "—".encode()
    # Two links alone, nothing else to tell: the plain box with its ending for links.
    other = allowed_phone(Core(), variant)
    other.core.script.append((lambda method, path, body: method == "POST" and path == "/v1/items" and body.get("url") in (BAD, second), Core.error("conflict")))
    other.share(BAD)
    other.share(second)
    for day in range(3):
        last = other.share(DAYS[day])
        if day < 2:
            next_day(other)
    expected = say("end_multi_open", N=2) + "\n· example.org/bad\n· example.org/bad-too?q=你好\n" + say("end_multi_close_links")
    assert said(last, variant) in ([expected], None), last.boxes


@case
def some_in_and_one_over(core, variant):
    """The merged box: a kept one goes in and another is over in the same run, beside this run's own save."""
    phone = allowed_phone(core, variant)
    refuses(core, "conflict")
    phone.share(BAD)
    for day in range(2):
        phone.share(DAYS[day])
        next_day(phone)
    kept_offline(phone, K)
    run = phone.share(DAYS[2])
    expected = say("merged_lead_a_one") + "\n" + say("merged_rest_one_link", address="example.org/bad")
    assert said(run, variant) in ([expected], None), run.boxes
    assert phone.queued() == [] and K in core.urls()


@case
def an_earlier_link_refused_for_good(core, variant):
    """An earlier kept link the server will not take whatever is tried: said beside this run's own save, alone or
    with kept ones that went in (the "new cell"). Beside a run that is itself kept it waits."""
    refused = "https://example.org:99999/refused"
    phone = allowed_phone(core, variant)
    kept_offline(phone, refused)
    run = phone.share(L)
    assert said(run, variant) in ([say("over_earlier_link_lead")], None), run.boxes
    assert phone.queued() == []
    kept_offline(phone, K, refused)
    run = phone.share(M)
    assert said(run, variant) in ([say("over_newcell_a_link_one")], None), run.boxes
    kept_offline(phone, refused)
    refuses(core, "server_error")
    waits = phone.share(BAD)
    assert said(waits, variant) in ([say("kept_alone_not_now")], None) and refused in phone.queued()
    core.script.clear()
    run = phone.share(N)
    # The one that waited is refused again and said now; BAD, kept by the run before, goes in.
    assert said(run, variant) in ([say("over_newcell_a_link_one")], None), run.boxes
    assert phone.queued() == []


@case
def still_being_tried_is_said_once(core, variant):
    """C: said once, when an earlier record has seen three days of use; as the last paragraph of a box the run shows
    anyway, without the promise. The mark is a file; deleted, the sentence is said once more (c7446734014)."""
    phone = allowed_phone(core, variant)
    refuses(core, "server_error")
    phone.share(BAD)
    for day in range(2):
        next_day(phone)
        assert said(phone.share(DAYS[day]), variant) in ([], None)
    next_day(phone)
    run = phone.share("just some words, no link")
    assert said(run, variant) in ([say("over_not_a_link") + "\n\n" + say("c_tail_one")], None), run.boxes
    assert run.writes[-1] == "told-once-waiting.txt"
    assert said(phone.share(DAYS[2]), variant) in ([], None)
    del phone.files[f"{ke.FOLDER}/{ke.MARK_WAITING}.txt"]
    before = phone.read("queue.txt").split("\n")[2:]
    run = phone.share(DAYS[3])
    assert said(run, variant) in ([say("c_lead_one")], None), run.boxes
    assert phone.read("queue.txt").split("\n")[2:] == before and mark(phone, ke.MARK_WAITING) is not None
    assert said(phone.share(DAYS[4]), variant) in ([], None)


@case
def the_boxes_in_english(core, variant):
    """On a system that is not Chinese every box and every banner is the English sentence, numbers and dates the
    English way."""
    phone = allowed_phone(core, variant)
    phone.chinese = False
    run = phone.tap()
    assert said(run, variant) in ([], None) and banner(run) == the("screen", True) == "Screenshot saved", run
    kept_offline(phone, K, N, BAD)
    refuses(core, "server_error")
    run = phone.share(L)
    assert said(run, variant) in ([say("a_lead_part_many", True, N=3, M=2)], None), run.boxes
    core.script.clear()
    run = phone.share(L)
    assert said(run, variant) in ([], None) and banner(run) == the("before", True) == "This was already saved", run
    run = phone.share("just some words, no link")
    assert said(run, variant) in ([say("over_not_a_link", True)], None), run.boxes
    # A picture that is over by its days: the date in English.
    second = hashlib.sha256(b"\xff\xd8 screen 2").hexdigest()
    refuses(core, "conflict", lambda method, path, body: method == "POST" and path.endswith("/complete") and core.assets[path.split("/")[3]]["sha"] == second)
    phone.tap()
    for day in range(3):
        run = phone.tap()
        if day < 2:
            next_day(phone)
    assert said(run, variant) in ([say("end_single_screen_dated", True, date="December 6")], None), run.boxes
    core.script.clear()
    kept_offline(phone, K + "-2")
    refuses(core, "server_error")
    run = phone.share(BAD)
    assert said(run, variant) in ([say("kept_this_not_now", True) + " " + say("a_all_one", True)], None), run.boxes


MARK_OF_THE_BANNER = f"{ke.BANNER_MARK} {ke.sequence(ke.REVISION)}"


@case
def the_banner_names_the_kind_and_nothing_else(core, variant):
    """A run that saved shows one banner: a link handed over, the clipboard's link, a picture of the screen, or that
    the server had it already. English on an English phone. Never a box beside it; never a banner beside a box
    (kept, refused); iPhone is asked nothing after the first one (internal-qa#152 c7450091911, c7450259421)."""
    phone = allowed_phone(core, variant)
    run = phone.share(L)
    assert banner(run) == the("shared") == "分享的链接已存入" and said(run, variant) in ([], None) and run.asked_to_notify == 0, run
    run = phone.share(L)
    assert banner(run) == the("before") == "这个之前已经存过了" and core.urls().count(L) == 1, run
    run = phone.tap()
    assert banner(run) == the("screen") == "截屏已存入", run
    phone.workflow["WFWorkflowActions"][1]["WFWorkflowActionParameters"]["WFTextActionText"] = "剪贴板"
    phone.clipboard = "https://example.org/copied"
    run = phone.tap()
    assert banner(run) == the("clipboard") == "剪贴板已存入", run
    phone.chinese = False
    for address, kind, words in ((M, "shared", "Shared link saved"), (M, "before", "This was already saved")):
        run = phone.share(address)
        assert banner(run) == the(kind, True) == words, run
    phone.clipboard = "https://example.org/copied-2"
    run = phone.tap()
    assert banner(run) == the("clipboard", True) == "Clipboard saved", run
    # A box: no banner. Kept (our side fails), over (the server refuses the link).
    refuses(core, "server_error")
    run = phone.share(BAD)
    assert banner(run) is None and len(run.boxes) == 1, run
    core.script.clear()
    refuses(core, "bad_request", lambda method, path, body: method == "POST" and path == "/v1/items" and body.get("url") == X)
    run = phone.share(X)
    assert banner(run) is None and len(run.boxes) == 1, run


@case
def notifications_refused_once_are_never_asked_for_again(core, variant):
    """「不允许」 at the first banner: iPhone stops the run there, after everything was written, so the save is in the
    account and only the banner is missing. The mark says "tried" and not "through": no later run of this version
    sends a notification, so iPhone neither asks again (27.0 would, each time) nor shows its own error (26.0), and
    every save goes in as before (c7450091911 硬线 1, 2; c7450259421 row 3)."""
    for asks_again in (True, False):
        inner = Core()
        phone = Phone(inner, variant)
        phone.notify_answer, phone.asks_again = "deny", asks_again
        opened = phone.share(L, menu=[GO])
        inner.allow(code_of(opened))
        back = phone.run_back(code_of(opened))
        assert back.ended.startswith("iPhone stopped the run") and back.asked_to_notify == 1 and back.banners == [], back
        assert inner.urls() == [L] and phone.queued() == [] and phone.read("approval.txt") == "—"
        assert back.writes == ["device.txt", "approval.txt", "queue.txt", "last.txt", "banner.txt"], back.writes
        assert phone.read("banner.txt") == f"{MARK_OF_THE_BANNER} tried"
        assert phone.read("last.txt").split("\n")[-1] == "结果：saved_earlier", phone.read("last.txt")
        for n, address in enumerate((M, N, M)):
            run = phone.share(address)
            assert run.asked_to_notify == 0 and run.banners == [] and said(run, variant) in ([], None), run
            assert run.ended == "exit" and run.writes == ["queue.txt", "queue.txt", "last.txt"], run
        assert inner.urls() == sorted([L, M, N]) and phone.read("banner.txt") == f"{MARK_OF_THE_BANNER} tried"
        # What has to be tapped is still shown.
        refuses(inner, "server_error")
        assert len(phone.share(BAD).boxes) == 1


@case
def a_later_version_tries_the_banner_once_more(core, variant):
    """The mark goes with the version: "tried" (or "through") written by another build is no mark of this one, which
    tries once: iPhone asks (it was 「不允许」 before), and with 「允许」 this time the banner is shown from then on.
    Anything else in the file is no mark either."""
    for left in (f"{ke.BANNER_MARK} {ke.sequence(ke.REVISION) - 1} tried", f"{ke.BANNER_MARK} {ke.sequence(ke.REVISION) + 1} through", "—", "something else"):
        inner = Core()
        phone = allowed_phone(inner, variant)
        phone.files[f"{ke.FOLDER}/banner.txt"] = left.encode("utf-8")
        phone.notifications = False
        run = phone.share(L)
        assert run.asked_to_notify == 1 and banner(run) == the("shared"), (left, run)
        assert run.writes == ["queue.txt", "queue.txt", "last.txt", "banner.txt", "banner.txt"], run.writes
        again = phone.share(M)
        assert again.asked_to_notify == 0 and banner(again) == the("shared") and again.writes == ["queue.txt", "queue.txt", "last.txt"], again


@case
def no_banner_while_its_mark_cannot_be_written(core, variant):
    """"Tried" could not be written (Save File ended without a file): no notification is sent in that run, because a
    「不允许」 would then leave no trace and iPhone would ask at every save. The save itself goes in; the next run,
    in which the mark can be written, shows the first banner."""
    phone = Phone(core, variant)
    opened = phone.share(L, menu=[GO])
    core.allow(code_of(opened))
    phone.saves_that_fail["banner.txt"] = 1
    back = phone.run_back(code_of(opened))
    assert back.asked_to_notify == 0 and back.banners == [] and back.ended == "exit", back
    assert back.writes[-1] == "banner.txt (NO RECEIPT)" and phone.read("banner.txt") is None, back.writes
    assert core.urls() == [L] and phone.queued() == []
    run = phone.share(M)
    assert run.asked_to_notify == 1 and banner(run) == the("shared") and phone.read("banner.txt") == f"{MARK_OF_THE_BANNER} through", run


@case
def the_run_the_page_starts_names_the_newest_that_went_in(core, variant):
    """Only earlier records went in (the run the approval page starts is handed nothing new): the banner names the
    kind of the newest of them. The pass takes the ones that failed before last, and those are older: a picture of
    the screen kept now and the clipboard's link that failed before → 「截屏已存入」. Nothing went in: no banner."""
    phone = allowed_phone(core, variant)
    phone.workflow["WFWorkflowActions"][1]["WFWorkflowActionParameters"]["WFTextActionText"] = "剪贴板"
    phone.clipboard = BAD
    refuses(core, "server_error")
    assert len(phone.tap().boxes) >= 1 and phone.queued() == [BAD]
    assert phone.records()[0].split(" ")[1:4:2] == ["clipboard", "1"], phone.records()
    core.script.clear()
    phone.workflow["WFWorkflowActions"][1]["WFWorkflowActionParameters"]["WFTextActionText"] = "画面"
    core.revoke_all()
    opened = phone.tap()
    assert phone.queued() == ["screen", BAD] and opened.banners == [], (phone.queued(), opened)
    core.allow(code_of(opened))
    back = phone.run_back(code_of(opened))
    assert phone.queued() == [] and BAD in core.urls() and "image" in core.urls(), core.urls()
    assert said(back, variant) in ([], None) and banner(back) == the("screen"), back
    # The page runs the shortcut back once more with the same code (a second tap): nothing to save, no banner, no box.
    once_more = phone.run_back(code_of(opened))
    assert once_more.banners == [] and said(once_more, variant) in ([], None), once_more


def approval_page(code="ABC-DEF"):
    """The address of our own approval page as the shortcut opens it (and as Safari hands it back)."""
    return f"{ORIGIN}/approve?code={code}&from=shortcut&name={quote(ke.RELEASE_NAME, safe='')}&v={ke.sequence(ke.REVISION)}"


@case
def our_own_approval_page_is_no_link_to_save(core, variant):
    """What is handed over is the address of our own approval page (shared again while it is open, or the back of
    the phone tapped on it): the run keeps no record of its own and goes on with what waits (cto 15:40, web#154
    c7451699810). A picture of the screen waits for the nod, then the page's address is handed over: nothing is
    added; after 「允许」 only that picture goes in."""
    phone = Phone(core, variant)
    opened = phone.tap(menu=[GO])
    code = code_of(opened)
    assert phone.queued() == ["screen"] and core.urls() == []
    again = phone.share(approval_page(code))
    assert phone.queued() == ["screen"] and len(phone.records()) == 1, phone.records()
    assert said(again, variant) in ([], None) and again.banners == [] and again.menus == [], again
    assert all("approve" not in json.dumps(body, ensure_ascii=False) for _, _, _, body in again.requests), again
    for code_now in {code, code_of(again) if again.opened else code}:
        core.allow(code_now)
    back = phone.run_back(code_of(again) if again.opened else code)
    assert core.urls() == ["image"] and phone.queued() == [], (core.urls(), phone.queued())
    assert said(back, variant) in ([], None) and banner(back) == the("screen"), back


@case
def our_own_approval_page_with_nothing_waiting_ends_at_once(core, variant):
    """The page's address handed over and nothing waits: nothing is written, nothing is sent, nothing is said. On a
    phone that never used the shortcut (no menu, no key), on one that holds its permission, and on one whose
    permission was taken back (no page, no code). Other addresses of ours are links like any other."""
    fresh = Phone(Core(), variant)
    run = fresh.share(approval_page())
    assert run.menus == [] and run.writes == [] and run.requests == [] and run.boxes == [] and run.banners == [] and run.ended == "exit", run
    assert fresh.files == {}, fresh.files
    phone = allowed_phone(core, variant)
    before = dict(phone.files)
    for address in (approval_page(), f"{ORIGIN}/approve", f"{ORIGIN}/approve#x", f"  {ORIGIN}/approve/?code=ABC-DEF  "):
        run = phone.share(address)
        assert run.writes == [] and run.requests == [] and run.boxes == [] and run.banners == [] and run.opened == [], (address, run)
    assert phone.files == before and core.urls() == [FIRST]
    core.revoke_all()
    found_out = phone.share(L)
    core.deny(code_of(found_out))
    phone.share(M)
    core.deny(code_of(phone.run))
    phone.workflow["WFWorkflowActions"][1]["WFWorkflowActionParameters"]["WFTextActionText"] = "剪贴板"
    phone.clipboard = "no link here"
    phone.tap()
    assert phone.queued() == [] and phone.read("device.txt").startswith("KE6X"), (phone.queued(), phone.read("device.txt"))
    before = dict(phone.files)
    run = phone.share(approval_page())
    assert run.writes == [] and run.requests == [] and run.opened == [] and run.boxes == [], run
    assert phone.files == before
    # Not our approval page: saved as the link it is.
    other = allowed_phone(Core(), variant)
    for address in (f"{ORIGIN}/approved", f"{ORIGIN}/", "https://www.keepessence.app/", "https://example.org/approve?code=ABC-DEF"):
        run = other.share(address)
        assert banner(run) == the("shared") and address in other.core.urls(), (address, run)


@case
def our_own_approval_page_and_a_kept_link(core, variant):
    """The phone holds its permission and one link waits: the page's address is handed over, the link that waited
    goes in and nothing else does; the banner names it (this run was handed nothing new to save)."""
    phone = allowed_phone(core, variant)
    kept_offline(phone, K)
    run = phone.share(approval_page())
    assert core.urls() == sorted([FIRST, K]) and phone.queued() == [], (core.urls(), phone.queued())
    assert [body.get("url") for method, path, _, body in run.requests if method == "POST" and path == "/v1/items"] == [K], run
    assert said(run, variant) in ([], None) and banner(run) == the("shared"), run
    assert phone.read("last.txt").split("\n")[3] == "入口：交来的是批准页", phone.read("last.txt")
    # What this run made up is not counted as "went in and was not told": the banner stood for it, and no later box
    # tells it again (the run the approval page starts has always been so).
    assert phone.read("queue.txt").split("\n")[1].split(" ")[2] == "0", phone.read("queue.txt")
    late = phone.share("just some words, no link")
    assert said(late, variant) in ([say("over_not_a_link")], None), late.boxes


# ---- the queue is full (result queue_full): r7.6 as it is, pinned. A known gap; r7.7 decides what to say.
# cto, web#154 c7452424000 and internal-qa#152 c7452396025: the queue holds 30 records and 9 pictures at most. What is
# handed over when it is full is not kept, and words of ours say so only where a pass over the queue ends with a box.
FULL = [f"https://example.org/full-{n}" for n in range(1, ke.QUEUE_RECORDS + 3)]


def stopped_by_the_phone(run):
    return run.ended.startswith("iOS stopped the run: no connection") and run.boxes == [] and run.banners == []


@case
def queue_full_without_a_connection(core, variant):
    """No connection, the 31st link and the 10th picture: iPhone stops the run as it did the thirty (nine) before,
    no box of ours, the queue still holds 30 records (9 pictures), and the one handed over is not among them."""
    phone = allowed_phone(core, variant)
    phone.online = False
    for address in FULL[:ke.QUEUE_RECORDS]:
        assert stopped_by_the_phone(phone.share(address))
    assert phone.queued() == FULL[:ke.QUEUE_RECORDS]
    run = phone.share(FULL[ke.QUEUE_RECORDS])
    assert stopped_by_the_phone(run), run
    assert phone.queued() == FULL[:ke.QUEUE_RECORDS] and phone.read("last.txt").split("\n")[-1] != "结果：queue_full"
    screens = allowed_phone(Core(), variant)
    screens.online = False
    for _ in range(9):
        assert stopped_by_the_phone(screens.tap())
    before = dict(screens.files)
    run = screens.tap()
    assert stopped_by_the_phone(run), run
    assert screens.queued() == ["screen"] * 9 and {name: data for name, data in screens.files.items() if name.endswith(".jpg")} == \
        {name: data for name, data in before.items() if name.endswith(".jpg")}


@case
def queue_full_then_connected(core, variant):
    """Connected again, the first thing handed over: the thirty that waited go in, the one handed over does not (the
    queue was full when it came). The box is the fallback sentence and, on the next line, that the 30 kept before
    went in. Handed over once more it goes in. The same with nine pictures."""
    phone = allowed_phone(core, variant)
    phone.online = False
    for address in FULL[:ke.QUEUE_RECORDS]:
        phone.share(address)
    phone.online = True
    run = phone.share(FULL[ke.QUEUE_RECORDS])
    assert said(run, variant) in ([say("over_fallback") + "\n" + say("over_tail_a_all_many", N=ke.QUEUE_RECORDS)], None) and run.banners == [], run
    assert phone.read("last.txt").split("\n")[-1] == "结果：queue_full"
    assert core.urls() == sorted([FIRST] + FULL[:ke.QUEUE_RECORDS]) and phone.queued() == []
    again = phone.share(FULL[ke.QUEUE_RECORDS])
    assert banner(again) == the("shared") and FULL[ke.QUEUE_RECORDS] in core.urls(), again
    inner = Core()
    screens = allowed_phone(inner, variant)
    screens.online = False
    for _ in range(9):
        screens.tap()
    screens.online = True
    run = screens.tap()
    assert said(run, variant) in ([say("over_fallback") + "\n" + say("over_tail_a_all_many", N=9)], None) and run.banners == [], run
    assert [item["kind"] for item in inner.items].count("image") == 9 and screens.queued() == []


@case
def queue_full_before_the_nod(core, variant):
    """「允许」 was never tapped and thirty wait: the 31st opens the approval page as the others did, no box, and is
    not in the queue (the page's words that it is kept for you are not true of it). After 「允许」 the account holds
    the first thirty."""
    phone = Phone(core, variant)
    run = phone.share(FULL[0], menu=[GO])
    for address in FULL[1:ke.QUEUE_RECORDS]:
        run = phone.share(address)
        assert len(run.opened) == 1 and said(run, variant) in ([], None)
    run = phone.share(FULL[ke.QUEUE_RECORDS])
    assert len(run.opened) == 1 and said(run, variant) in ([], None) and run.banners == [], run
    assert phone.queued() == FULL[:ke.QUEUE_RECORDS] and core.urls() == []
    code = code_of(run)
    core.allow(code)
    back = phone.run_back(code)
    assert core.urls() == sorted(FULL[:ke.QUEUE_RECORDS]) and phone.queued() == [], core.urls()
    assert said(back, variant) in ([], None) and banner(back) == the("shared"), back


@case
def queue_full_while_the_server_says_no(core, variant):
    """The server answers every save with an error of its own side and thirty wait: the 31st is not kept and the
    box is the fallback sentence, each time it is handed over again."""
    phone = allowed_phone(core, variant)
    core.script.append((lambda method, path, body: method == "POST" and path == "/v1/items", Core.error("server_error")))
    for address in FULL[:ke.QUEUE_RECORDS]:
        phone.share(address)
    assert phone.queued() == FULL[:ke.QUEUE_RECORDS]
    for _ in range(2):
        run = phone.share(FULL[ke.QUEUE_RECORDS])
        assert said(run, variant) in ([say("over_fallback")], None) and run.banners == [], run
        assert sorted(phone.queued()) == sorted(FULL[:ke.QUEUE_RECORDS]) and core.urls() == [FIRST]
        assert phone.read("last.txt").split("\n")[-1] == "结果：queue_full"


def main():
    wanted = [name for name in sys.argv[1:] if not name.startswith("-")]
    verbose = "-v" in sys.argv
    failed = 0
    for name, function in CASES.items():
        if wanted and name not in wanted:
            continue
        for variant in ("release", "debug"):
            try:
                core = Core()
                function(core, variant)
                print(f"ok    {variant:7} {name}")
            except (AssertionError, KeyError, TypeError, IndexError, AttributeError) as problem:
                failed += 1
                print(f"FAIL  {variant:7} {name}: {str(problem)[:700]}")
                if verbose:
                    raise
    print(f"{failed} failed" if failed else "all cases hold")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
