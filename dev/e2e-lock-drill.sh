#!/usr/bin/env bash
# The drill of dev/e2e-lock.sh (web#433): runs that are only `sleep`, started side by side, against a lock of the
# drill's own in a temporary directory. No browser, no port, and the machine's real queue is not touched, so it can
# be run at any hour, on any machine with flock(1); `check` of ci.yml runs it. About 20 s.
#
#   bash dev/e2e-lock-drill.sh
#
# It prints what each run printed and the lines the runs left in runs.tsv, and holds:
#   1. three started within a second and a half run one after the other, in the order they came; none runs while
#      another does; each one's two numbers (seconds waited, seconds run) are what the clock says;
#   2. a holder killed outright (SIGKILL) leaves the lock free, even with what it had started still alive: the next
#      gets it without anyone clearing anything;
#   3. a waiter with KE_E2E_LOCK_WAIT leaves the queue past it, with code 75 and a line that says so;
#   4. a command under the lock that comes to the lock again runs at once;
#   5. with KE_E2E_LOCK=0, and with CI set, the command runs at once and nothing is written.
set -u
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export KE_E2E_LOCK_DIR=$tmp/lock KE_E2E_LOCK=1
unset KE_E2E_LOCK_WAIT KE_E2E_LOCK_HELD KE_E2E_WHO
runs=$KE_E2E_LOCK_DIR/runs.tsv
red=0
hold() { if eval "$2"; then echo "ok    $1"; else echo "RED   $1"; red=1; fi; }
# field <who> <column>: that column of the line whose "who" begins with <who>.
field() { awk -F'\t' -v who="$1 @" -v col="$2" 'index($7, who) == 1 { print $col }' "$runs"; }
task() { KE_E2E_WHO=$1 bash dev/e2e-lock.sh sh -c "echo \"\$(date +%T) $1 begins\"; sleep $2; echo \"\$(date +%T) $1 ends\""; }

echo "== 1. A (4 s), B a second later (2 s), C half a second after B (1 s)"
task A 4 & sleep 1; task B 2 & sleep 0.5; task C 1 &
sleep 0.5; bash dev/e2e-lock.sh --status
wait
echo "-- $runs"; cat "$runs"
hold "three lines" '[ "$(tail -n +2 "$runs" | wc -l)" = 3 ]'
hold "A did not wait and ran 4 s" '[ "$(field A 4)" = 0 ] && [ "$(field A 5)" -ge 4 ] && [ "$(field A 5)" -le 6 ]'
hold "B waited for A (3 s, a little more on a slow machine) and ran 2 s" '[ "$(field B 4)" -ge 2 ] && [ "$(field B 4)" -le 6 ] && [ "$(field B 5)" -ge 2 ] && [ "$(field B 5)" -le 4 ]'
hold "B got the lock when A had ended, not before" '[ ! "$(field B 2)" \< "$(field A 3)" ]'
hold "C, who came last, got the lock when B had ended" '[ ! "$(field C 2)" \< "$(field B 3)" ] && [ "$(field C 4)" -ge 4 ]'
hold "all three ended with 0" '[ "$(field A 6)$(field B 6)$(field C 6)" = 000 ]'

echo "== 2. the holder is killed outright; the next one gets the lock"
KE_E2E_WHO=D bash dev/e2e-lock.sh sleep 30 & d=$!
sleep 1
left=$(pgrep -P "$d" sleep)
kill -9 "$d"
task E 1
hold "E waited no more than 2 s and ended with 0, while what D had started was still there" '[ "$(field E 4)" -le 2 ] && [ "$(field E 6)" = 0 ] && kill -0 "$left"'
kill "$left"
hold "D, killed outright, left no line" '[ -z "$(field D 1)" ]'

echo "== 3. a waiter that waits 1 s at most, behind a run of 3 s"
task F 3 & sleep 0.5
KE_E2E_WHO=G KE_E2E_LOCK_WAIT=1 bash dev/e2e-lock.sh echo "G ran: it should not have"; g=$?
wait
hold "G left with 75 and its line says left-queue" '[ "$g" = 75 ] && [ "$(field G 6)" = left-queue ] && [ "$(field G 5)" = - ]'

echo "== 4. under the lock, to the lock again"
KE_E2E_WHO=H bash dev/e2e-lock.sh bash dev/e2e-lock.sh echo "H's inner command ran"
hold "one line for H, ended with 0" '[ "$(field H 6)" = 0 ]'

echo "== 5. off"
lines=$(wc -l < "$runs")
out=$(KE_E2E_LOCK=0 bash dev/e2e-lock.sh echo straight; env -u KE_E2E_LOCK CI=true bash dev/e2e-lock.sh echo straight)
hold "KE_E2E_LOCK=0 and CI=true: the command ran both times and no line was written" '[ "$out" = "straight
straight" ] && [ "$(wc -l < "$runs")" = "$lines" ]'

echo "-- $runs"; cat "$runs"
[ "$red" = 0 ] && echo "the drill passed" || echo "the drill is RED"
exit "$red"
