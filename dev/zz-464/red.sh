#!/usr/bin/env bash
# NOT FOR MERGE (web#464). A run that has to be red, and red for the reason of web#464: one case, a day wanted and the
# day after it got. red.sh <label> <at> <playwright args…>
label=$1
if bash dev/zz-464/run.sh "$@"; then echo "[$label] was GREEN: expected red"; exit 1; fi
want=$(grep -m1 -oP 'Expected: "\K\d{4}-\d{2}-\d{2}(?=")' zz-out/$label.log); got=$(grep -m1 -oP 'Received: "\K\d{4}-\d{2}-\d{2}(?=")' zz-out/$label.log)
[ -n "$want" ] && [ "$(date -ud "$want +1 day" +%F)" = "$got" ] || { echo "[$label] red, but not a day apart"; cat zz-out/$label.log; exit 1; }
grep -Eq "^\s+1 failed" zz-out/$label.log || { echo "[$label] not exactly one red"; exit 1; }
echo "[$label] RED as expected: one case, wanted $want, got $got"
