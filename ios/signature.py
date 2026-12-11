#!/usr/bin/env python3
"""What `shortcuts sign --mode anyone` put at the head of a signed shortcut, and whether it is what that mode
must give. One copy, for ios/build_web.py (the published piece) and ios/build_inplace.py (the personal one).
For the personal one also: by which of its two ways `shortcuts sign` signed a file (signed_how()).

A signed shortcut is an Apple Encrypted Archive: `AEA1`, a length, and a property list that carries the chain
of certificates (DER). Their subjects are printed by `openssl x509 -subject`, and openssl is whichever one the
PATH gives: OpenSSL (Homebrew, Linux) or LibreSSL (macOS's own /usr/bin/openssl). They do not write a subject
the same way, so it is asked for in one form (RFC 2253) and read field by field, never as a line to search in:

    OpenSSL, its own way       subject=CN=<number>, O=Apple Inc., C=US
    OpenSSL 1.1, its own way   subject=C = US, O = Apple Inc., CN = <number>
    LibreSSL, its own way      subject= /CN=<number>/O=Apple Inc./C=US
    both, -nameopt RFC2253     subject=C=US,O=Apple Inc.,CN=<number>      (LibreSSL: a blank after `subject=`)

fields() reads all four. Nothing here is a check of the signature itself: it tells a file signed for anyone
(Apple's three certificates, the signer's named by a number) from one signed in a person's name."""
import plistlib
import re
import struct
import subprocess

ORGANISATION = "Apple Inc."
# How Apple names the certificate a shortcut is signed with for anyone: a number, not a person.
NUMBER = r"[0-9a-f]{32}"


def certificates(data):
    """The subjects of the certificates in the head of a signed shortcut, the signer's first, each as openssl
    printed it. ValueError when `data` is not a signed shortcut, or its head or a certificate cannot be read."""
    if data[:4] != b"AEA1":
        raise ValueError("not a signed shortcut")
    try:
        size = struct.unpack_from("<I", data, 8)[0]
        chain = plistlib.loads(data[12:12 + size])["SigningCertificateChain"]
        ders = [bytes(der) for der in chain]
    except Exception:  # bytes that were never looked at before: whatever goes wrong, the head cannot be read
        raise ValueError("the head of the signed file does not carry a chain of certificates") from None
    subjects = []
    for der in ders:
        try:
            printed = subprocess.run(["openssl", "x509", "-inform", "DER", "-noout", "-subject", "-nameopt", "RFC2253"],
                                     input=der, capture_output=True, check=True).stdout
        except subprocess.CalledProcessError:
            raise ValueError("openssl could not read a certificate of the signature") from None
        except OSError as problem:
            raise ValueError(f"openssl could not be run ({problem.strerror or problem}): the signature was not looked at") from None
        subjects.append(printed.decode("utf-8", errors="replace").strip())
    return subjects


def signed_how(data):
    """By which of the two ways `shortcuts sign` has a file was signed, told by the NAMES of the entries in its
    head alone; no value of the head is read, kept or given back. "on this Mac": `--mode people-who-know-me`,
    the head carries the certificates of the Apple account signed in on the Mac that signed
    (`AppleIDCertificateChain`, beside it that account's validation record). "by Apple": `--mode anyone`,
    Apple's own chain (`SigningCertificateChain`). `None`: neither, or both. ValueError when `data` is not a
    signed shortcut or its head cannot be read."""
    if data[:4] != b"AEA1":
        raise ValueError("not a signed shortcut")
    try:
        size = struct.unpack_from("<I", data, 8)[0]
        head = plistlib.loads(data[12:12 + size])
    except Exception:  # as in certificates(): whatever goes wrong, the head cannot be read
        raise ValueError("the head of the signed file cannot be read") from None
    names = set(head) if isinstance(head, dict) else set()  # a list of these names is not a head that holds them
    account, apple = "AppleIDCertificateChain" in names, "SigningCertificateChain" in names
    return "on this Mac" if account and not apple else "by Apple" if apple and not account else None


def _split(words, separator):
    """`words` cut at every `separator` that is neither escaped with a backslash nor inside double quotes."""
    parts, part, quoted, escaped = [], "", False, False
    for character in words:
        if escaped:
            part, escaped = part + character, False
        elif character == "\\":
            part, escaped = part + character, True
        elif character == '"':
            part, quoted = part + character, not quoted
        elif character == separator and not quoted:
            parts.append(part)
            part = ""
        else:
            part += character
    return parts + [part]


def _plain(value):
    """A value without its quotes and escapes (`\\,` is a comma, `\\C3\\A9` the two bytes of é)."""
    value = value.strip()
    if len(value) >= 2 and value[0] == value[-1] == '"':
        value = value[1:-1]
    out = bytearray()
    index = 0
    while index < len(value):
        if value[index] == "\\" and re.fullmatch(r"[0-9A-Fa-f]{2}", value[index + 1:index + 3]):
            out.append(int(value[index + 1:index + 3], 16))
            index += 3
        elif value[index] == "\\" and index + 1 < len(value):
            out += value[index + 1].encode("utf-8")
            index += 2
        else:
            out += value[index].encode("utf-8")
            index += 1
    return out.decode("utf-8", errors="replace")


def fields(subject):
    """The (name, value) pairs of a subject as `openssl x509 -subject` printed it, in the order they stand;
    `None` when it is not one line of that kind. See the top of this file for the ways it is written."""
    found = re.fullmatch(r"subject=\s*(\S.*)", subject.strip())
    if not found:
        return None
    words = found.group(1)
    if words.startswith("/"):
        # LibreSSL's own way. A value may hold a slash; a new field starts only where `/name=` stands.
        parts = re.split(r"/(?=[A-Za-z][A-Za-z0-9.]*=)", words[1:])
    else:
        parts = [one for several in _split(words, ",") for one in _split(several, "+")]
    pairs = []
    for part in parts:
        name, equals, value = part.partition("=")
        if not equals or not re.fullmatch(r"[A-Za-z][A-Za-z0-9.]*", name.strip()):
            return None
        pairs.append((name.strip(), value if words.startswith("/") else _plain(value)))
    return pairs


def for_anyone(subjects):
    """Whether these are the certificates of a file signed for anyone: three of them, each of the organisation
    Apple Inc. and of no other, and the signer's (the first) named by a number and by nothing else. A field
    that stands twice counts as not known: a name with `CN=…` written inside another field is not a name."""
    read = [fields(subject) for subject in subjects]
    if len(read) != 3 or any(pairs is None for pairs in read):
        return False

    def values(pairs, name):
        return [value for field, value in pairs if field == name]

    signer = values(read[0], "CN")
    return all(values(pairs, "O") == [ORGANISATION] for pairs in read) and len(signer) == 1 and bool(re.fullmatch(NUMBER, signer[0]))


def self_test():
    """The reading of a subject, with the lines each openssl writes and lines made to mislead. One line per
    case; returns how many failed. No openssl is run."""
    number = "0123456789abcdef" * 2
    above = ["subject=C=US,O=Apple Inc.,OU=Apple Certification Authority,CN=Apple System Integration CA 4",
             "subject=C=US,O=Apple Inc.,OU=Apple Certification Authority,CN=Apple Root CA - G3"]
    cases = [
        ("RFC 2253 as OpenSSL writes it, the name last", f"subject=C=US,O=Apple Inc.,CN={number}", True),
        ("RFC 2253 as LibreSSL writes it, a blank after subject=", f"subject= C=US,O=Apple Inc.,CN={number}", True),
        ("OpenSSL's own way, the name first", f"subject=CN={number}, OU=Some Unit, O=Apple Inc., C=US", True),
        ("OpenSSL's own way, the name last", f"subject=C=US, O=Apple Inc., CN={number}", True),
        ("OpenSSL 1.1's own way, blanks around =", f"subject=C = US, O = Apple Inc., CN = {number}", True),
        ("LibreSSL's own way, slashes", f"subject= /CN={number}/O=Apple Inc./C=US", True),
        ("slashes, the name last", f"subject=/C=US/O=Apple Inc./OU=Some Unit/CN={number}", True),
        ("a person's name, the number written inside another field", f"subject=CN=A Person, OU=CN={number}, O=Apple Inc.", False),
        ("the same with slashes", f"subject=/CN=A Person/OU=CN={number}/O=Apple Inc.", False),
        ("slashes, a second name after a slash inside a field", f"subject=/CN=A Person/OU=x/CN={number}/O=Apple Inc.", False),
        ("a person's name", "subject=CN=A Person,O=Apple Inc.,C=US", False),
        ("the number and a person's name in one field", f"subject=C=US,O=Apple Inc.,CN={number} A Person", False),
        ("another organisation that has Apple Inc. in its name", f"subject=C=US,O=Not Apple Inc.,CN={number}", False),
        ("Apple Inc. inside another field, another organisation", f"subject=C=US,OU=O=Apple Inc.,O=Someone Else,CN={number}", False),
        ("two organisations", f"subject=C=US,O=Apple Inc.,O=Someone Else,CN={number}", False),
        ("an escaped comma does not start a field", f"subject=C=US,O=Apple Inc.,OU=a\\,O=b,CN={number}", True),
        ("a quoted comma does not start a field", f'subject=C = US, O = Apple Inc., OU = "a, CN = x", CN = {number}', True),
        ("not a subject line", f"CN={number},O=Apple Inc.", False),
        ("nothing", "", False),
    ]
    failed = 0
    for name, signer, expected in cases:
        ok = for_anyone([signer] + above) is expected
        failed += not ok
        print(("ok   " if ok else "FAIL ") + f"signer's subject, {name}: {'signed for anyone' if expected else 'refused'}")
    for name, subjects in (("two certificates", [cases[0][1], above[0]]), ("four certificates", [cases[0][1]] + above + above[:1]),
                           ("a certificate above the signer's that is not Apple's", [cases[0][1], above[0], "subject=C=US,O=Someone Else,CN=A Root"])):
        ok = not for_anyone(subjects)
        failed += not ok
        print(("ok   " if ok else "FAIL ") + f"{name}: refused")
    return failed


if __name__ == "__main__":
    import sys
    sys.exit(1 if self_test() else 0)
