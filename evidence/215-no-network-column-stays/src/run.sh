#!/bin/zsh
# web#215 (workspace-4a, 2026-12-08; after workspace-be's run.sh for web#212): type check, build, own fake core on its own port, then the browser case files
# named on the command line, on both screens (phone width only with KE215_PROJECTS=phone).
#   run.sh <checkout> <port> <ABS log file> <case files...>
# Start through ke-ms-heavy/heavy.sh. The case files are written out in the command and taken here with "$@", so
# that the lock script's clipboard guard can read what will run. With KE215_SHOTS set (an ABS directory), the cases
# that take pictures write them there. With KE215_GREP set, only the cases whose title matches it are run.
set -u
wt="$1"; port="$2"; out="$3"; shift 3
cd "$wt" || exit 2
fc=""
trap '[ -n "$fc" ] && kill $fc 2>/dev/null; exit 130' INT TERM HUP
echo "== $(date '+%Y-%m-%d %H:%M:%S %Z') head $(git rev-parse HEAD), uncommitted: $(git status --short | tr '\n' ' ')" > "$out"
echo "== files: $*" >> "$out"
echo "== type check" >> "$out"; npm run typecheck >> "$out" 2>&1 || { echo "type check failed" >> "$out"; exit 1; }
echo "== build" >> "$out"; npm run build >> "$out" 2>&1 || { echo "build failed" >> "$out"; exit 1; }
[ -z "$(lsof -nP -iTCP:$port -sTCP:LISTEN 2>/dev/null)" ] || { echo "port $port is taken: not started" >> "$out"; exit 1; }
PORT=$port node dev/fake-core.mjs > "${out:r}-fake.log" 2>&1 &
fc=$!
up=0
for i in {1..60}; do curl -fsS "http://127.0.0.1:$port/v1/meta" >/dev/null 2>&1 && { up=1; break; }; sleep 0.25; done
[ $up -eq 1 ] || { kill $fc 2>/dev/null; echo "fake core did not come up" >> "$out"; exit 1; }
which="${KE215_GREP:-.}"   # a pattern for -g; "." is every case
[ -n "${KE215_SHOTS:-}" ] && mkdir -p "$KE215_SHOTS"
if [ "${KE215_PROJECTS:-both}" = "phone" ]; then
  echo "== browser cases ($which), phone width only" >> "$out"
  KE_SHOTS="${KE215_SHOTS:-}" BASE_URL="http://127.0.0.1:$port" FAKE=1 npx playwright test "$@" -g "$which" --project=phone >> "$out" 2>&1
else
  echo "== browser cases ($which), both screens" >> "$out"
  KE_SHOTS="${KE215_SHOTS:-}" BASE_URL="http://127.0.0.1:$port" FAKE=1 npx playwright test "$@" -g "$which" >> "$out" 2>&1
fi
st=$?
kill $fc 2>/dev/null; wait $fc 2>/dev/null
sleep 1
echo "== status $st at $(date '+%Y-%m-%d %H:%M:%S %Z'); port $port after: $(lsof -nP -iTCP:$port -sTCP:LISTEN 2>/dev/null | tail -n +2 | wc -l | tr -d ' ') listener(s)" >> "$out"
grep -E "^\s+[0-9]+ (passed|failed|skipped|flaky|did not run)" "$out"
exit $st
