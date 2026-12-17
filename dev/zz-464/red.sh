#!/usr/bin/env bash
# NOT FOR MERGE (web#464). A run that has to be red, and red for the reason of web#464: a day wanted, the next day got.
# red.sh <label> <at> <playwright args…>
label=$1
if bash dev/zz-464/run.sh "$@"; then echo "[$label] was GREEN: expected red"; exit 1; fi
grep -q 'Expected: "2026-12-16"' zz-out/$label.log && grep -q 'Received: "2026-12-17"' zz-out/$label.log || { echo "[$label] red, but not a day apart"; cat zz-out/$label.log; exit 1; }
grep -Eq "^\s+1 failed" zz-out/$label.log || { echo "[$label] not exactly one red"; exit 1; }
echo "[$label] RED as expected: one case, a day apart"
