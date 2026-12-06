#!/usr/bin/env python3
"""Read-only: take the workflow out of a signed .shortcut (AEA1, signed, not encrypted) and say whether it is
the unsigned build beside it. Nothing is imported into Shortcuts.
usage: inside.py <signed folder> <unsigned folder> <work dir> <number>..."""
import hashlib
import plistlib
import struct
import subprocess
import sys
from pathlib import Path

signed, unsigned, work = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
work.mkdir(parents=True, exist_ok=True)
for number in sys.argv[4:]:
    src = signed / f"KE 量 {number}.shortcut"
    data = src.read_bytes()
    assert data[:4] == b"AEA1", data[:4]
    auth = struct.unpack("<I", data[8:12])[0]
    head = plistlib.loads(data[12:12 + auth])
    raw, aar, out = work / f"{number}.lzfse", work / f"{number}.aar", work / f"{number}-out"
    raw.write_bytes(data[auth + 0x495C:])
    subprocess.run(["compression_tool", "-decode", "-a", "lzfse", "-i", str(raw), "-o", str(aar)], check=True)
    out.mkdir(exist_ok=True)
    subprocess.run(["aa", "extract", "-i", str(aar), "-d", str(out)], check=True, capture_output=True)
    files = [f for f in sorted(out.rglob("*")) if f.is_file()]
    assert len(files) == 1, files
    inner = plistlib.loads(files[0].read_bytes())
    built = plistlib.loads((unsigned / f"KE 量 {number}.unsigned.shortcut").read_bytes())
    # Signing itself adds WFQuickActionSurfaces (empty) and writes its own client version; nothing else may differ.
    assert inner.pop("WFQuickActionSurfaces", []) == []
    inner["WFWorkflowClientVersion"] = built["WFWorkflowClientVersion"]
    same = inner == built
    body = inner["WFWorkflowActions"][-1]["WFWorkflowActionParameters"]["WFNotificationActionBody"]["Value"]["string"]
    print(f"KE 量 {number}.shortcut  {len(data)} bytes  sha256 {hashlib.sha256(data).hexdigest()}  certificates {len(head.get('SigningCertificateChain', []))}"
          f"  inside = the unsigned build: {same}  actions {len(inner['WFWorkflowActions'])}  body: {body.replace(chr(0xfffc), '{}')}")
    assert same
