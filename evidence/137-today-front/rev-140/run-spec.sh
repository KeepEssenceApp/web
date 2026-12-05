#!/bin/zsh
# web#140 revision: runs e2e cases from the fix's worktree against a fake core of its own.
# Usage: run-spec.sh before|after <name-of-log> [playwright args...]
#   before: the build of f5054f61 kept in ./before (port 8841);  after: the worktree's own dist (port 8842).
set -u
WT=~/keepessence/web-wt/coder-137-b9
W="$RUN_DIR"  # a folder outside the repository: before/ (a copy of dist/ and dev/fake-core.mjs of f5054f61) and out/
which=$1; name=$2; shift 2
if [ "$which" = before ]; then PORT=8841; CORE="$W/before/dev/fake-core.mjs"; else PORT=8842; CORE="$WT/dev/fake-core.mjs"; fi
PORT=$PORT node "$CORE" > "$W/out/fake-$name.log" 2>&1 &
FAKE_PID=$!
trap 'kill $FAKE_PID 2>/dev/null' EXIT
for i in {1..40}; do curl -sf "http://127.0.0.1:$PORT/v1/meta" >/dev/null && break; sleep 0.5; done
cd "$WT" || exit 2
{ echo "which=$which port=$PORT"; git rev-parse HEAD; git status --short; curl -s "http://127.0.0.1:$PORT/" | grep -o 'assets/index-[A-Za-z0-9_-]*\.js'; } > "$W/out/$name.head.txt"
BASE_URL="http://127.0.0.1:$PORT" FAKE=1 npx playwright test --output="$W/out/results-$name" "$@" > "$W/out/$name.log" 2>&1
code=$?
echo "exit $code" >> "$W/out/$name.log"
exit $code
