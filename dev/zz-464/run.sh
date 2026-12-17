#!/usr/bin/env bash
# NOT FOR MERGE (web#464). run.sh <label> <ISO instant the clock of node starts at | real> <playwright args…>
# Date.now() of the test runner, its workers and the fake core is moved by one offset; the browser's clock is not.
set -u
label=$1; at=$2; shift 2
mkdir -p zz-out
if [ "$at" = real ]; then shift_ms=0; else shift_ms=$(( $(date -d "$at" +%s%3N) - $(date +%s%3N) )); fi
export KE_SHIFT_MS=$shift_ms
[ "$shift_ms" = 0 ] || export NODE_OPTIONS="--require $PWD/dev/zz-464/preload.cjs"
PORT=8964 node dev/fake-core.mjs > zz-out/$label.fake.log 2>&1 &
fake=$!
for i in $(seq 100); do curl -sf http://127.0.0.1:8964/v1/meta > /dev/null && break; sleep 0.1; done
echo "[$label] clock starts at $at (shift $shift_ms ms); real $(date -u +%FT%TZ)"
npx playwright test -c pw.464.config.ts --output zz-out/pw-$label --workers=1 --retries=0 --reporter=list "$@" > zz-out/$label.log 2>&1
code=$?
kill $fake 2>/dev/null; wait $fake 2>/dev/null
grep -E "✘|^\s+[0-9]+\) |Expected:|Received:|^\s+[0-9]+ (passed|failed|skipped|flaky|did not run)" zz-out/$label.log | sort -u | cut -c1-260
echo "[$label] exit $code"
return $code 2>/dev/null || exit $code
