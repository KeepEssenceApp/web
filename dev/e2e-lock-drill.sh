#!/usr/bin/env bash
# The drill of dev/e2e-lock.sh (web#433): runs that are only `sleep`, started side by side, against a lock of the
# drill's own in a temporary directory. No browser, no port, the machine's real queue is not touched, and the hour
# is not in it (the runs of 1. to 5. have a clock of the drill's own, see "The clock of 1. to 5." below; web#492),
# so it can be run at any hour, on any machine with flock(1) and GNU date; `check` of ci.yml runs it, and stops it
# at a minute. About 15 s. It sets KE_E2E_LOCK=1, so with CI set it still goes through the lock (only 5. looks at
# what CI alone does).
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
#   5. with KE_E2E_LOCK=0, and with CI set, the command runs at once and nothing is written;
#   and every run of 1. to 5. came at 12:00 in Sydney, by the drill's clock, whatever the machine's says (web#492).
# And the night (web#442), 02:00 to 03:40 in Sydney, with a clock that is told where to start (KE_E2E_LOCK_NOW, a
# moment given in UTC, so that the hour in Sydney is the script's own reckoning): nobody waits for 03:40 here, the
# clocks start seconds before the moment that matters. These runs have a lock each and go on beside 2. to 5.
# A clock told to start at :56 may show :57 at once (it starts within a second, not on it): the numbers allow it.
# And the lock writes whole seconds: a run that came just before a second turned and got the lock just after it has
# 1 for its waited seconds. So "did not wait" (A, N, Q, R, S) is 0 or 1, not 0 alone (web#447).
#   6. in the stretch, without the mark: held, and it goes at 03:40 (started at 03:39:56, it gets the lock at
#      03:40:00 and its waited seconds say 4);
#   7. in the stretch, with KE_E2E_NIGHTLY=1: it runs at once, past a held run that came before it and stays held;
#   8. outside the stretch (01:59:50, 03:40:00) nothing is held; and by Sydney's clock, not by a fixed offset: the
#      same moment in UTC that is 02:00 there in December (held) is 01:00 there in July (not held), and 02:00 there
#      in July is held;
#   9. a run that got the lock at 01:59:58 runs on across 02:00 to its end; the one behind it, whose turn comes at
#      02:00:01, is held.
#  10. the lock held while holder has no line (it is changing hands, or it was taken without the script): a waiter
#      and --status say that no name is there, and the shell's "No such file or directory" does not come out
#      (web#476).
set -u
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export KE_E2E_LOCK_DIR=$tmp/lock KE_E2E_LOCK=1
unset KE_E2E_LOCK_WAIT KE_E2E_LOCK_HELD KE_E2E_WHO KE_E2E_NIGHTLY KE_E2E_LOCK_NOW
# The clock of 1. to 5. (web#492). Their runs read the machine's clock, and from 02:00 to 03:40 in Sydney the lock
# holds a run until 03:40: a pull request's `check` that began in that stretch sat in 1. until then. So these runs
# have a clock of the drill's own, that starts at noon in Sydney when the drill begins and goes on from there at
# the usual pace: a `date` first on PATH that, asked what the moment is, says the machine's moment and the same
# number of seconds more (or fewer) for every run, and is the machine's `date` when it is asked about a moment it
# is given (-d, -r). TZ, so that the moments the runs write are read as Sydney's, as 6. to 10.'s are.
# Not KE_E2E_LOCK_NOW, which 6. to 10. are told: the lock works out how far that is from the machine's clock when
# a run starts, each run for itself and in whole seconds. Given the same number, A, B and C, who start a second
# and half a second apart, have three clocks that far apart; given each the number of the moment it starts at,
# two are still a second apart when a second turns between the drill's reading of the clock and the run's. And 1.
# lays one run's moments beside another's ("B got the lock when A had ended, not before").
machine_path=$PATH
machine_date=$(command -v date)
ahead=$(( $(date -u -d 2026-12-17T01:00:00Z +%s) - $(date +%s) ))
mkdir "$tmp/clock"
cat > "$tmp/clock/date" << EOF
#!/bin/sh
for a in "\$@"; do case \$a in -d* | --date* | -r* | --reference*) exec "$machine_date" "\$@" ;; esac; done
now=\$("$machine_date" +%s.%N)
exec "$machine_date" -d "@\$(( \${now%.*} + $ahead )).\${now#*.}" "\$@"
EOF
chmod +x "$tmp/clock/date"
export TZ=Australia/Sydney
PATH=$tmp/clock:$PATH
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
hold "A did not wait and ran 4 s" '[ "$(field A 4)" -le 1 ] && [ "$(field A 5)" -ge 4 ] && [ "$(field A 5)" -le 6 ]'
hold "B waited for A (3 s, a little more on a slow machine) and ran 2 s" '[ "$(field B 4)" -ge 2 ] && [ "$(field B 4)" -le 6 ] && [ "$(field B 5)" -ge 2 ] && [ "$(field B 5)" -le 4 ]'
hold "B got the lock when A had ended, not before" '[ ! "$(field B 2)" \< "$(field A 3)" ]'
hold "C, who came last, got the lock when B had ended" '[ ! "$(field C 2)" \< "$(field B 3)" ] && [ "$(field C 4)" -ge 4 ]'
hold "all three ended with 0" '[ "$(field A 6)$(field B 6)$(field C 6)" = 000 ]'

# The night's runs, 6. to 9.: each with a lock of its own ($tmp/n6 …) and what it printed in $tmp/n6.out …, started
# here, when 1. is over (its numbers are the ones a busy machine moves), and read at the end. at <moment in UTC>: the seconds since 1970 the clock of a run is to start at.
at() { date -u -d "$1" +%s; }
# nrun <n> <who> <moment in UTC> <seconds it runs> [VARIABLE=value …]
# None waits more than 8 s: a run that a fault in the script holds when it should not leaves with 75 and the drill
# is red, it does not sit here until 03:40.
nrun() {
  local n=$1 who=$2 from=$3 secs=$4; shift 4
  env TZ=Australia/Sydney KE_E2E_LOCK_DIR="$tmp/n$n" KE_E2E_WHO="$who" KE_E2E_LOCK_NOW="$(at "$from")" KE_E2E_LOCK_WAIT=8 "$@" \
    bash dev/e2e-lock.sh sh -c "echo '$who begins'; sleep $secs; echo '$who ends'"
  echo "$who: exit $?"
}
(
  # On the machine's `date`, as they were: each of these runs is told where its clock starts, and what is not told
  # (10.'s --status) says one line more in the night's stretch, which nothing here looks at.
  PATH=$machine_path
  nrun 6 P 2026-12-17T16:39:56Z 1 > "$tmp/n6.out" 2>&1 &
  { nrun 7 X 2026-12-17T15:30:00Z 0 KE_E2E_LOCK_WAIT=4 & sleep 0.5; nrun 7 N 2026-12-17T15:30:00Z 1 KE_E2E_NIGHTLY=1; wait; } > "$tmp/n7.out" 2>&1 &
  {
    nrun 8 Q 2026-12-17T14:59:50Z 0
    nrun 8 R 2026-12-17T16:40:00Z 0
    nrun 8 S 2026-07-17T15:00:00Z 0
    nrun 8 T 2026-12-17T15:00:00Z 0 KE_E2E_LOCK_WAIT=2
    nrun 8 U 2026-07-17T16:00:00Z 0 KE_E2E_LOCK_WAIT=2
  } > "$tmp/n8.out" 2>&1 &
  { nrun 9 V 2026-12-17T14:59:58Z 3 & sleep 0.5; nrun 9 W 2026-12-17T14:59:58Z 0 KE_E2E_LOCK_WAIT=5; wait; } > "$tmp/n9.out" 2>&1 &
  # 10.: the lock taken without the script (flock on the file, no line in holder) for 2 s; Y waits 1 s at most.
  {
    mkdir -p "$tmp/n10/queue"
    ( exec 9>> "$tmp/n10/lock"; flock 9; sleep 2 ) &
    sleep 0.3
    nrun 10 Y 2026-12-17T05:00:00Z 0 KE_E2E_LOCK_WAIT=1
    KE_E2E_LOCK_DIR="$tmp/n10" bash dev/e2e-lock.sh --status
    wait
  } > "$tmp/n10.out" 2>&1 &
  wait
) &
night=$!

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
hold "every run of 1. to 5. came at 12:00 in Sydney: they were on the drill's clock, not the machine's" '[ "$(tail -n +2 "$runs" | cut -f1 | cut -c12-16 | sort -u)" = 12:00 ]'

wait "$night"
# said <n> <words>: what the runs of <n> printed has these words.
said() { grep -q -F -e "$2" "$tmp/n$1.out"; }
# hm <who> <column>: the hour, minute and second of that column (a moment) of the line of <who>.
hm() { field "$1" "$2" | cut -c12-19; }
shown() { runs=$tmp/n$1/runs.tsv; echo "-- what the runs printed"; cat "$tmp/n$1.out"; echo "-- runs.tsv"; cat "$runs"; }

echo "== 6. the night, without the mark: P comes at 03:39:56 in Sydney"
shown 6
hold "P was held and told so, and until when" 'said 6 "held for the night" && said 6 "goes at 03:40"'
hold "P got the lock at 03:40, not before, and ran to its end" '[ ! "$(hm P 2)" \< 03:40:00 ] && [ "$(hm P 2)" \< 03:40:03 ] && [ "$(field P 6)" = 0 ]'
hold "the held seconds are in P's waited seconds (4; 3 when its clock showed :57 at once)" '[ "$(field P 4)" -ge 3 ] && [ "$(field P 4)" -le 5 ]'

echo "== 7. the night, with the mark: X (no mark) comes at 02:30, N (KE_E2E_NIGHTLY=1) half a second after"
shown 7
hold "N did not wait, got the lock at 02:30 and ended with 0" '[ "$(field N 4)" -le 1 ] && [ "$(hm N 2)" \< 02:30:03 ] && [ ! "$(hm N 2)" \< 02:30:00 ] && [ "$(field N 6)" = 0 ]'
hold "X, in front of N, was held the whole time: it never ran and left with 75 after N had ended" 'said 7 "X: exit 75" && ! said 7 "X begins" && [ "$(field X 6)" = left-queue ] && [ ! "$(field X 3)" \< "$(field N 3)" ]'

echo "== 8. outside the stretch, and by Sydney's clock"
shown 8
hold "Q at 01:59:50 and R at 03:40:00 did not wait" '[ "$(field Q 4)" -le 1 ] && [ "$(field R 4)" -le 1 ] && [ "$(field Q 6)$(field R 6)" = 00 ] && [ "$(hm R 2 | cut -c1-5)" = 03:40 ]'
hold "S, in July at the moment that is 02:00 in December, is at 01:00 and did not wait" '[ "$(hm S 2 | cut -c1-5)" = 01:00 ] && [ "$(field S 4)" -le 1 ] && [ "$(field S 6)" = 0 ]'
hold "T at 02:00:00 in December and U at 02:00:00 in July were held (75, never ran)" 'said 8 "T: exit 75" && said 8 "U: exit 75" && ! said 8 "T begins" && ! said 8 "U begins" && [ "$(hm T 1 | cut -c1-5)$(hm U 1 | cut -c1-5)" = 02:0002:00 ] && [ "$(grep -c "^e2e-lock: held for the night" "$tmp/n8.out")" = 2 ]'

echo "== 9. across 02:00: V gets the lock at 01:59:58 and runs 3 s; W comes half a second after V"
shown 9
hold "V got the lock before 02:00, ran its 3 s across it and ended with 0 after 02:00" '[ "$(hm V 2)" \< 02:00:00 ] && [ ! "$(hm V 3)" \< 02:00:00 ] && [ "$(field V 5)" -ge 3 ] && [ "$(field V 5)" -le 5 ] && [ "$(field V 6)" = 0 ] && said 9 "V ends"'
hold "W, whose turn came after 02:00, was held: it never ran, and left with 75 when the lock had been free for seconds" 'said 9 "W: exit 75" && ! said 9 "W begins" && said 9 "held for the night" && [ "$(field W 6)" = left-queue ] && [ ! "$(field W 3)" \< "$(field V 3)" ]'

echo "== 10. the lock is held and holder has no line: the waiter and --status say so, and the shell says nothing"
shown 10
hold "Y waited, was told that the lock is held by a run without a line, and left with 75" 'said 10 "Y: exit 75" && ! grep -q "^Y begins" "$tmp/n10.out" && said 10 "the lock is held by a run that has no line in" && [ "$(field Y 6)" = left-queue ]'
hold "--status says the same" 'said 10 "held by a run that has no line in"'
hold "nothing of the shell came out (No such file or directory)" '! said 10 "No such file" && ! grep -q "^dev/e2e-lock.sh: line" "$tmp/n10.out"'

[ "$red" = 0 ] && echo "the drill passed" || echo "the drill is RED"
exit "$red"
