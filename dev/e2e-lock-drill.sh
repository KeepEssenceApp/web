#!/usr/bin/env bash
# The drill of dev/e2e-lock.sh (web#433): runs that are only `sleep`, started side by side, against a lock of the
# drill's own in a temporary directory. No browser, no port, the machine's real queue is not touched, and the hour
# is not in it (the runs of 1. to 5. have a clock of the drill's own, see "The clock of 1. to 5." below; web#492),
# so it can be run at any hour, on any machine with flock(1) and GNU date; `check` of ci.yml runs it, and stops it
# at a minute. About 20 s. It sets KE_E2E_LOCK=1, so with CI set it still goes through the lock (only 5. looks at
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
#      (web#476). The waiter has 8 s for it, and the lock is kept until both have spoken (web#514).
# And in parts (web#508), each with a lock of its own and a clock that is told where to start, beside 2. to 5.:
#  11. a run in three parts gives the lock up after a part to the one who waits, and has it back after: a short
#      run that came during part 1 runs between parts 1 and 2, one that came during part 2 between 2 and 3;
#      runs.tsv, events.tsv and suites.tsv say so (two givings up, how long each), and holder says the part and
#      when the lock is expected to be free;
#  12. nobody waits: the three parts run one after the other, the lock is kept, each part has its number;
#  13. the night, a run in parts with KE_E2E_NIGHTLY=1: it keeps the lock between its parts, even from another
#      run with the mark; and one whose part ends at 03:40:01 gives the lock up again, to the run that was held;
#  14. the night, a run in parts without the mark that had the lock before 02:00: it keeps it while only runs
#      without the mark wait (they are held), and gives it up to a run with the mark, after which its next part
#      is held;
#  15. a part that ends with 2 ends the run there; with KE_E2E_LOCK=0 the parts run one after the other and
#      nothing is written.
# And what is written of each turn, and the word to a turn that is over its time (web#610), each with a lock of its
# own, on the drill's clock of 1. to 5., beside 2. to 5.:
#  16. three short runs, one after the other: each has its line in holds.tsv, with the moment it came, the moment
#      it got the lock, the moment it gave it up, and the seconds it registered: told (KE_E2E_EXPECT), taken from
#      the last run of the same command, or nothing;
#  17. a turn that has the lock for more than twice the seconds it registered and more than the two minutes (here
#      2 s, KE_E2E_OVERDUE_MIN) is told once, and the one who is next in the queue once; the one behind that is not
#      told; nothing is said after the lock was given up, and the marks are gone. More than twice but not the two
#      minutes, the two minutes but not twice: nobody is told. In parts, the part that is over. A turn that
#      registered nothing (web#639) is told once, and the next in the queue once, when it has had the lock for more
#      than the thirty minutes (here 2 s, KE_E2E_OVERDUE_NONE), and not before; that line is not for a turn that
#      registered a number;
#  18. a holder killed outright: the lock is free as before, and its turn has a line in holds.tsv that says
#      not-released, written by --status, or by the next who takes the lock; the watch it left says nothing.
# And the script of a run, copied as the run comes into the queue (web#722), each case with a lock of its own, on
# the drill's clock, beside 2. to 5. Nothing here sleeps a number of seconds and takes another run to be somewhere
# by then: the run that has the lock keeps it until the drill says so, and the script that runs goes on when the
# drill says so.
#  19. a run whose command is a shell's script runs the script as it was when the run came into the queue: job.sh
#      is written anew, where it is, while FZ waits behind FA, and again while FZ runs it, and FZ runs the first
#      to its end; the next run of job.sh runs what it has become. While FZ waits its copy is under frozen/, the
#      same bytes, with the file's permissions less those to write. A run that left the queue takes its copy with
#      it; the copy of a run killed outright is taken away by the next who has the lock; in the end frozen/ is
#      empty. The records have the command as it was given, and the line "queued" says of the copy. In parts, and
#      started as a file that can be executed: both parts are of the one copy. A script named by a link: the copy
#      is a file of its own, with the permissions of the file the link is to. A script with $0 in its text, and
#      any script with KE_E2E_FREEZE=0, is run where it is. A directory of the run's own pid that a killed run
#      left is replaced; one that is someone's is left alone, and the script is run where it is. A file that reads
#      otherwise before and after it was copied is copied again, and run where it is when it does so twice. A
#      command that is no script leaves no frozen/, and its line "queued" is as it was.
# And the lock script itself, written anew where it is while its runs are on their way (web#722), with a lock of its
# own, on the drill's clock, beside 2. to 5., and nothing in it sleeps a number of seconds either. The script of the
# checkout is not written: the runs are started from copies of it in the drill's temporary directory, and those are.
#  20. a run in three parts whose lock script is written anew, in place, while the run waits for its first turn,
#      again while its first part runs, and again while it waits between two parts: every part runs to its end, the
#      run ends with its code, and nothing of what the file has become is read. A run without parts whose lock
#      script is written anew while it waits: the same. And a run whose lock script is written anew when its shell
#      has begun it and the run is not in the queue yet (at the moment the lock asks git where the checkout is: the
#      drill's own `git` stands first on that run's PATH and does the writing): the same. runs.tsv, events.tsv,
#      holds.tsv and suites.tsv say what they say of the same runs with the lock script left alone (20t.).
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
# Where one run has to be somewhere before the next step (it has the lock, its part has begun), the drill looks
# until it is there, and does not sleep a number of seconds and take it to be there (web#514: on a slow runner it
# was not, and a part was red that had nothing wrong).
# till <seconds> <command …>: looks every tenth of a second until the command is true; false when it never was.
till() { local n=$(( $1 * 10 )); shift; until "$@"; do n=$((n - 1)); [ "$n" -gt 0 ] || return 1; sleep 0.1; done; }
# await <what> <command …>: till 20, and a line that begins with RED when it never was. In 1. to 5. the caller
# sets red; what the runs of 6. to 15. printed is looked through for that line at the end.
await() { local what=$1; shift; till 20 "$@" || { echo "RED   the drill looked for 20 s and it never was so: $what"; return 1; }; }
# has_lock <lock's directory> <who>: holder has the line of <who>, who has the lock now.
has_lock() { awk -F'\t' -v who="$2 @" 'index($4, who) == 1 { found = 1 } END { exit !found }' "$1/holder" 2>/dev/null; }
# happened <lock's directory> <who> <event> [<part>]: events.tsv has that line.
happened() { awk -F'\t' -v who="$2 @" -v e="$3" -v p="${4:-}" 'index($4, who) == 1 && $2 == e && (p == "" || $5 == p) { found = 1 } END { exit !found }' "$1/events.tsv" 2>/dev/null; }
# taken <file>: the lock on that file is someone's.
taken() { [ -e "$1" ] && ! flock -n "$1" true 2>/dev/null; }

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
# prun <n> <who> <moment in UTC> <parts> <seconds a part runs> [VARIABLE=value …]: the same, in parts.
prun() {
  local n=$1 who=$2 from=$3 parts=$4 secs=$5; shift 5
  env TZ=Australia/Sydney KE_E2E_LOCK_DIR="$tmp/n$n" KE_E2E_WHO="$who" KE_E2E_LOCK_NOW="$(at "$from")" KE_E2E_LOCK_WAIT=8 "$@" \
    bash dev/e2e-lock.sh --parts "$parts" sh -c "echo \"$who part \$KE_E2E_PART of \$KE_E2E_PARTS begins\"; sleep $secs; echo \"$who part \$KE_E2E_PART ends\""
  echo "$who: exit $?"
}
(
  # On the machine's `date`, as they were: each of these runs is told where its clock starts, and what is not told
  # (10.'s --status) says one line more in the night's stretch, which nothing here looks at.
  PATH=$machine_path
  nrun 6 P 2026-12-17T16:39:56Z 1 > "$tmp/n6.out" 2>&1 &
  { nrun 7 X 2026-12-17T15:30:00Z 0 KE_E2E_LOCK_WAIT=4 & await "X is in the queue" happened "$tmp/n7" X queued; nrun 7 N 2026-12-17T15:30:00Z 1 KE_E2E_NIGHTLY=1; wait; } > "$tmp/n7.out" 2>&1 &
  {
    nrun 8 Q 2026-12-17T14:59:50Z 0
    nrun 8 R 2026-12-17T16:40:00Z 0
    nrun 8 S 2026-07-17T15:00:00Z 0
    nrun 8 T 2026-12-17T15:00:00Z 0 KE_E2E_LOCK_WAIT=2
    nrun 8 U 2026-07-17T16:00:00Z 0 KE_E2E_LOCK_WAIT=2
  } > "$tmp/n8.out" 2>&1 &
  { nrun 9 V 2026-12-17T14:59:58Z 3 & await "V has the lock" has_lock "$tmp/n9" V; nrun 9 W 2026-12-17T14:59:58Z 0 KE_E2E_LOCK_WAIT=5; wait; } > "$tmp/n9.out" 2>&1 &
  # 10.: the lock taken without the script (flock on the file, no line in holder), and kept until Y has left and
  # --status has spoken (half a minute at most), not for a number of seconds. Y comes when the lock is seen to be
  # taken, and waits 8 s at most, as the other runs here do. It says who has the lock at its first look, and it has
  # that look only when its seconds have not run out before it: they are whole seconds, so the 1 s it had until
  # web#514 was anything from nothing to a second, and when the second turned between its coming and its first
  # look, it left without the sentence. With 8 it leaves without it only when it took 7 s to come to that look.
  {
    mkdir -p "$tmp/n10/queue"
    ( exec 9>> "$tmp/n10/lock"; flock 9; till 30 test -e "$tmp/n10.over" ) &
    await "the lock of 10. is taken" taken "$tmp/n10/lock"
    nrun 10 Y 2026-12-17T05:00:00Z 0
    KE_E2E_LOCK_DIR="$tmp/n10" bash dev/e2e-lock.sh --status
    : > "$tmp/n10.over"
    wait
  } > "$tmp/n10.out" 2>&1 &
  # 11.: Z in three parts of 3 s; K comes during part 1 (half a second after Z is seen to have the lock for it), L
  # during part 2 (half a second after part 2 is seen to have it; K has run by then).
  {
    prun 11 Z 2026-12-17T05:00:00Z 3 3 KE_E2E_EXPECT=3,3,3 & await "Z's part 1 has the lock" has_lock "$tmp/n11" Z; sleep 0.5
    KE_E2E_LOCK_DIR="$tmp/n11" KE_E2E_LOCK_NOW="$(at 2026-12-17T05:00:01Z)" bash dev/e2e-lock.sh --status > "$tmp/n11.status" 2>&1
    nrun 11 K 2026-12-17T05:00:01Z 1 & await "Z's part 2 has the lock" happened "$tmp/n11" Z locked 2/3; sleep 0.5
    nrun 11 L 2026-12-17T05:00:05Z 1
    wait
  } > "$tmp/n11.out" 2>&1 &
  prun 12 I 2026-12-17T05:00:00Z 3 0 > "$tmp/n12.out" 2>&1 &
  # 13.: NS (the mark, two parts of 2 s) at 02:30, M (the mark) when NS has the lock; NT (the mark, two parts of
  # 3 s) at 03:39:58, O (no mark) when NT has the lock. The next run is started when the line "locked" of the
  # first is in events.tsv, here and for UT of 14., and not as soon as holder has the first: the lock writes holder
  # and only some steps later that line, and the next run's line "queued" is to stand below it (web#745).
  { prun 13 NS 2026-12-17T15:30:00Z 2 2 KE_E2E_NIGHTLY=1 & await "NS's part 1 has the lock and its line locked is written" happened "$tmp/n13" NS locked 1/2; nrun 13 M 2026-12-17T15:30:00Z 0 KE_E2E_NIGHTLY=1; wait; } > "$tmp/n13.out" 2>&1 &
  { prun 13b NT 2026-12-17T16:39:58Z 2 3 KE_E2E_NIGHTLY=1 & await "NT's part 1 has the lock and its line locked is written" happened "$tmp/n13b" NT locked 1/2; nrun 13b O 2026-12-17T16:39:58Z 0; wait; } > "$tmp/n13b.out" 2>&1 &
  # 14.: US (no mark, two parts of 3 s) at 01:59:58, UW (no mark) when US has the lock, 6 s at most; and UT (no
  # mark, two parts of 3 s) at 01:59:58, MW (the mark) when UT has the lock: UT is stopped when it has been held 4 s.
  { prun 14 US 2026-12-17T14:59:58Z 2 3 & await "US has the lock" has_lock "$tmp/n14" US; nrun 14 UW 2026-12-17T14:59:58Z 0 KE_E2E_LOCK_WAIT=6; wait; } > "$tmp/n14.out" 2>&1 &
  {
    timeout 8 env TZ=Australia/Sydney KE_E2E_LOCK_DIR="$tmp/n14b" KE_E2E_WHO=UT KE_E2E_LOCK_NOW="$(at 2026-12-17T14:59:58Z)" \
      bash dev/e2e-lock.sh --parts 2 sh -c 'echo "UT part $KE_E2E_PART begins"; sleep 3' &
    await "UT's part 1 has the lock and its line locked is written" happened "$tmp/n14b" UT locked 1/2; nrun 14b MW 2026-12-17T14:59:58Z 0 KE_E2E_NIGHTLY=1; wait
  } > "$tmp/n14b.out" 2>&1 &
  # 15.: the second of three parts ends with 2.
  {
    env KE_E2E_LOCK_DIR="$tmp/n15" KE_E2E_WHO=J KE_E2E_LOCK_NOW="$(at 2026-12-17T05:00:00Z)" bash dev/e2e-lock.sh --parts 3 sh -c 'echo "J part $KE_E2E_PART begins"; [ "$KE_E2E_PART" != 2 ]  || exit 2'
    echo "J: exit $?"
    KE_E2E_LOCK=0 KE_E2E_LOCK_DIR="$tmp/n15off" bash dev/e2e-lock.sh --parts 3 sh -c 'echo "off part $KE_E2E_PART of $KE_E2E_PARTS"'
    echo "off: exit $?"
  } > "$tmp/n15.out" 2>&1 &
  wait
) &
night=$!

# 16. to 18. (web#610): on the drill's clock, as 1. to 5. are (the moments of two runs are laid side by side), each
# with a lock of its own, beside 2. to 5.; read at the end.
# lrun <n> <who> [VARIABLE=value …] <command …>: a run through the lock of <n>; what it printed is in n<n>.<who>.out.
lrun() { local n=$1 who=$2; shift 2; env KE_E2E_LOCK_DIR="$tmp/n$n" KE_E2E_WHO="$who" KE_E2E_LOCK_WAIT=20 "$@" > "$tmp/n$n.$who.out" 2>&1; echo "$who: exit $?" >> "$tmp/n$n.$who.out"; }
# killed <n> <who> <seconds to wait after>: a run of `sleep 30` through the lock of <n>, registered for 1 s, killed
# outright when it has the lock and its command is there; the command is stopped after it.
killed() {
  local k c
  env KE_E2E_LOCK_DIR="$tmp/n$1" KE_E2E_WHO="$2" KE_E2E_EXPECT=1 KE_E2E_OVERDUE_MIN=2 bash dev/e2e-lock.sh sleep 30 > "$tmp/n$1.$2.out" 2>&1 & k=$!
  await "$2 has the lock and has started its command" eval "has_lock '$tmp/n$1' $2 && pgrep -P $k -f '^sleep 30\$' > /dev/null"
  c=$(pgrep -P "$k" -f '^sleep 30$')
  kill -9 "$k"; wait "$k" 2>/dev/null
  kill "$c"
  sleep "$3"
}
(
  {
    lrun 16 B1 KE_E2E_EXPECT=2 bash dev/e2e-lock.sh sleep 1
    lrun 16 B2 bash dev/e2e-lock.sh sleep 1
    lrun 16 B3 bash dev/e2e-lock.sh sleep 0.5
  } > "$tmp/n16.out" 2>&1 &
  {
    lrun 17 OV KE_E2E_EXPECT=1 KE_E2E_OVERDUE_MIN=2 bash dev/e2e-lock.sh sleep 6 & await "OV has the lock" has_lock "$tmp/n17" OV
    lrun 17 W1 KE_E2E_OVERDUE_MIN=2 bash dev/e2e-lock.sh true & await "W1 is in the queue" happened "$tmp/n17" W1 queued
    lrun 17 W2 KE_E2E_OVERDUE_MIN=2 bash dev/e2e-lock.sh true
    wait
    ls "$tmp/n17" > "$tmp/n17.ls"
  } > "$tmp/n17.out" 2>&1 &
  # U1 and U2 registered a number: the line of a turn without one (1 s here) is not theirs. U3 registered nothing:
  # its line is the thirty minutes, as they are, and the two minutes (1 s here) are not its line.
  lrun 17b U1 KE_E2E_EXPECT=1 KE_E2E_OVERDUE_NONE=1 bash dev/e2e-lock.sh sleep 4 &
  lrun 17c U2 KE_E2E_EXPECT=3 KE_E2E_OVERDUE_MIN=2 KE_E2E_OVERDUE_NONE=1 bash dev/e2e-lock.sh sleep 4 &
  lrun 17d U3 KE_E2E_OVERDUE_MIN=1 bash dev/e2e-lock.sh sleep 3 &
  # 17f. (web#639): NO registered nothing and has the lock 5 s, the thirty minutes are 2 s; NW and NV wait.
  {
    lrun 17f NO KE_E2E_OVERDUE_NONE=2 bash dev/e2e-lock.sh sleep 5 & await "NO has the lock" has_lock "$tmp/n17f" NO
    lrun 17f NW KE_E2E_OVERDUE_NONE=2 bash dev/e2e-lock.sh true & await "NW is in the queue" happened "$tmp/n17f" NW queued
    lrun 17f NV KE_E2E_OVERDUE_NONE=2 bash dev/e2e-lock.sh sleep 0.1
    wait
    ls "$tmp/n17f" > "$tmp/n17f.ls"
  } > "$tmp/n17f.out" 2>&1 &
  lrun 17e PP KE_E2E_EXPECT=1,1 KE_E2E_OVERDUE_MIN=2 bash dev/e2e-lock.sh --parts 2 sh -c '[ "$KE_E2E_PART" = 2 ] || sleep 4' &
  {
    killed 18 KD 4
    KE_E2E_LOCK_DIR="$tmp/n18" bash dev/e2e-lock.sh --status > "$tmp/n18.status" 2>&1
    lrun 18 NX bash dev/e2e-lock.sh true
    ls "$tmp/n18" > "$tmp/n18.ls"
  } > "$tmp/n18.out" 2>&1 &
  { killed 18b KE 0; lrun 18b NY bash dev/e2e-lock.sh true; } > "$tmp/n18b.out" 2>&1 &
  # 19. (web#722): the scripts are the drill's own, in $tmp/s19; what the drill itself says here goes to g19*.out. job.sh, once begun, goes on when n19.mid is there
  # (20 s at most); part.sh, in its first part, writes itself anew; self.sh has $0 in it; quit.sh and dead.sh are
  # never to run. cksum in $tmp/torn says another number for the first of the three readings of a copying, for the
  # first KE_DRILL_TORN copyings of a run: the file reads as if it had been written while it was copied.
  s=$tmp/s19
  mkdir "$s" "$tmp/torn"
  cat > "$s/job.sh" << EOF
echo "v1 begins with \$# words: \$*"
n=0; until [ -e "$tmp/n19.mid" ] || [ \$n -gt 200 ]; do sleep 0.1; n=\$((n + 1)); done
echo "v1 ends"
exit 3
EOF
  chmod 640 "$s/job.sh"; cp "$s/job.sh" "$s/job.v1"
  cat > "$s/part.sh" << EOF
#!/bin/sh
echo "part \$KE_E2E_PART is of v1"
[ "\$KE_E2E_PART" != 1 ] || echo 'echo "part \$KE_E2E_PART is of v2"' > "$s/part.sh"
EOF
  chmod 750 "$s/part.sh"
  printf '%s\n' 'echo "quit.sh ran: it should not have"' > "$s/quit.sh"
  printf '%s\n' 'echo "dead.sh ran: it should not have"' > "$s/dead.sh"
  printf '%s\n' 'echo "self.sh is $0"' > "$s/self.sh"
  printf '%s\n' 'echo "plain.sh ran"' > "$s/plain.sh"
  # mode.sh is started by a link to it, lnk.sh, and says of its copy (the only one in frozen/ of 19b while it runs).
  printf '%s\n' 'c=$(echo "$KE_E2E_LOCK_DIR"/frozen/[0-9]*/lnk.sh); [ -L "$c" ] && k="a link" || k="a file of its own"' 'echo "mode.sh ran: its copy is $k with permissions $(stat -c %a "$c")"' > "$s/mode.sh"
  chmod 640 "$s/mode.sh"; ln -s mode.sh "$s/lnk.sh"
  cat > "$tmp/torn/cksum" << EOF
#!/bin/sh
n=\$(cat "\$KE_DRILL_TORN_N" 2> /dev/null || echo 0); n=\$((n + 1)); echo "\$n" > "\$KE_DRILL_TORN_N"
if [ \$((n % 3)) = 1 ] && [ \$n -le \$((KE_DRILL_TORN * 3)) ]; then cat > /dev/null; echo "1 1"; else exec "$(command -v cksum)" "\$@"; fi
EOF
  chmod +x "$tmp/torn/cksum"
  {
    # FA has the lock until the drill puts n19.go there (30 s at most). FZ comes with job.sh and waits.
    lrun 19 FA bash dev/e2e-lock.sh sh -c "n=0; until [ -e '$tmp/n19.go' ] || [ \$n -gt 300 ]; do sleep 0.1; n=\$((n + 1)); done" & await "FA has the lock" has_lock "$tmp/n19" FA
    lrun 19 FZ bash dev/e2e-lock.sh bash "$s/job.sh" one "two words" & await "FZ is in the queue" happened "$tmp/n19" FZ queued
    # While FZ waits: its copy is looked at, and job.sh is written anew where it is (the same file, other words).
    c=$(echo "$tmp"/n19/frozen/[0-9]*/job.sh)
    { cmp "$c" "$s/job.v1" && echo "the copy is job.sh as it was"; stat -c 'permissions %a' "$c" "${c%/*}" "$tmp/n19/frozen"; } > "$tmp/n19.copy" 2>&1
    printf '%s\n' 'echo "v2 runs"' 'echo "v2 has a line more than v1 had at this place"' 'exit 0' > "$s/job.sh"
    # FQ waits 1 s at most behind them and leaves with 75. (Its copy is not looked for while it waits: a second
    # that turns as it comes has it gone at its first look. The line "queued" says where the copy was.)
    lrun 19 FQ KE_E2E_LOCK_WAIT=1 bash dev/e2e-lock.sh bash "$s/quit.sh"
    ls "$tmp"/n19/frozen/* > "$tmp/n19.ls.left" 2>&1
    # FK is killed outright in the queue: its copy stays, nobody has had the lock since. What FK had started (its
    # half a second of sleep between two looks) may hold the copy's directory a moment longer: FA is told to end
    # when it is nobody's.
    env KE_E2E_LOCK_DIR="$tmp/n19" KE_E2E_WHO=FK bash dev/e2e-lock.sh bash "$s/dead.sh" > "$tmp/n19.FK.out" 2>&1 & fk=$!
    await "FK is in the queue" happened "$tmp/n19" FK queued
    kill -9 "$fk"; wait "$fk" 2> /dev/null
    k=$(echo "$tmp"/n19/frozen/[0-9]*/dead.sh)
    await "FK's copy is nobody's" eval "! taken '${k%/*}'"
    ls "$tmp"/n19/frozen/* > "$tmp/n19.ls.killed" 2>&1
    : > "$tmp/n19.go"
    # FZ has the lock and its script has begun: job.sh is written anew again, and the script is told to go on.
    await "FZ's script has begun" grep -q "^v1 begins" "$tmp/n19.FZ.out"
    ls "$tmp"/n19/frozen/* > "$tmp/n19.ls.running" 2>&1
    printf '%s\n' 'echo "v3 runs with $# words: $*"' 'exit 0' > "$s/job.sh"
    : > "$tmp/n19.mid"
    wait
    lrun 19 FY bash dev/e2e-lock.sh bash "$s/job.sh" three
    ls -A "$tmp/n19/frozen" > "$tmp/n19.ls.end" 2>&1
  } > "$tmp/g19.out" 2>&1 &
  {
    lrun 19b FP bash dev/e2e-lock.sh --parts 2 "$s/part.sh"
    lrun 19b FS bash dev/e2e-lock.sh bash "$s/self.sh"
    lrun 19b FN KE_E2E_FREEZE=0 bash dev/e2e-lock.sh bash "$s/plain.sh"
    lrun 19b FL bash dev/e2e-lock.sh bash "$s/lnk.sh"
    # FO: frozen/<its pid> is there before it, as a run of that pid that was killed outright would have left it.
    lrun 19b FO bash -c 'd=$KE_E2E_LOCK_DIR/frozen/$$; mkdir -p "$d" && echo "left behind" > "$d/left.sh"; exec bash dev/e2e-lock.sh bash "$1"' - "$s/plain.sh"
    lrun 19b FT PATH="$tmp/torn:$PATH" KE_DRILL_TORN=1 KE_DRILL_TORN_N="$tmp/n19b.FT.n" bash dev/e2e-lock.sh bash "$s/plain.sh"
    lrun 19b FU PATH="$tmp/torn:$PATH" KE_DRILL_TORN=2 KE_DRILL_TORN_N="$tmp/n19b.FU.n" bash dev/e2e-lock.sh bash "$s/plain.sh"
    ls -A "$tmp/n19b/frozen" > "$tmp/n19b.ls.end" 2>&1
  } > "$tmp/g19b.out" 2>&1 &
  {
    # FH: frozen/<its pid> is there before it and someone holds it (for 2 s, and FH comes when it is seen held).
    lrun 19c FH bash -c 'd=$KE_E2E_LOCK_DIR/frozen/$$; mkdir -p "$d" && echo theirs > "$d/theirs.sh"; { flock "$d" sleep 2 & } 2> /dev/null; n=0; while flock -n "$d" true && [ $n -lt 100 ]; do sleep 0.05; n=$((n + 1)); done; exec bash dev/e2e-lock.sh bash "$1"' - "$s/plain.sh"
    ls "$tmp"/n19c/frozen/* > "$tmp/n19c.ls.end" 2>&1
  } > "$tmp/g19c.out" 2>&1 &
  # 20. (web#722): GB (no parts), GP (three parts) and GS (no parts) are started from a copy each of the lock script,
  # in $tmp/s20, and GA, who has the lock before GP and GS, from the checkout's. A part of GP and the command of GS
  # go on when the drill has put the file of their name beside the lock's directory (20 s at most); GP's first part
  # ends with 1, its others with 0, GS with 4, GB with 5. What the drill itself says here goes to g20*.out.
  # GB has $tmp/s20/bin first on its PATH, and the `git` in it is the drill's. The lock asks git one thing, where
  # the checkout is, when its shell has begun the script and before the run comes into the queue: at that moment
  # this one writes the lock script named in KE_DRILL_ANEW anew (from <its name>.new, made before), says beside the
  # lock's directory what it did and whether the lock had a record yet, and answers as where there is no git (1).
  mkdir "$tmp/s20" "$tmp/s20/bin"
  cat > "$tmp/s20/bin/git" << 'EOF'
#!/bin/sh
[ "$*" = "rev-parse --show-toplevel" ] || exit 1
if [ -e "$KE_E2E_LOCK_DIR/events.tsv" ]; then r="the lock had a record already"; else r="the lock had no record yet"; fi
if [ -n "${KE_DRILL_ANEW:-}" ]; then
  cat "$KE_DRILL_ANEW.new" > "$KE_DRILL_ANEW"
  echo "asked where the checkout is: the lock script was written anew, $r"
else
  echo "asked where the checkout is: the lock script was left alone, $r"
fi > "$KE_E2E_LOCK_DIR.asked"
exit 1
EOF
  chmod +x "$tmp/s20/bin/git"
  on20='n=0; until [ -e "$KE_E2E_LOCK_DIR.$0" ] || [ $n -gt 200 ]; do sleep 0.1; n=$((n + 1)); done'
  part20='echo "GP part $KE_E2E_PART of $KE_E2E_PARTS begins"; n=0; until [ -e "$KE_E2E_LOCK_DIR.part$KE_E2E_PART" ] || [ $n -gt 200 ]; do sleep 0.1; n=$((n + 1)); done; echo "GP part $KE_E2E_PART ends"; [ "$KE_E2E_PART" != 1 ]'
  # anew <file> <which time>: the file is written anew where it is (`cat … >` it: the same file, no other is put in
  # its place), other words from its first byte on and no shorter than it was: two lines over and over, the first
  # says which writing it is of, the second ends the shell with 97. A shell that reads on in the file, from whatever
  # place in it, comes to them (the end of a word first, perhaps: that is no command, and the shell goes on).
  # words <file> <which time>: those words, in <file>.new.
  words() {
    awk -v n="$(wc -c < "$1")" -v k="$2" 'BEGIN { a = "echo reread-of-the-lock-script-written-anew-" k; for (i = 0; i * (length(a) + 9) <= n; i++) { print a; print "exit 97" } }' > "$1.new"
  }
  anew() { words "$1" "$2"; cat "$1.new" > "$1"; }
  # rw20 <n> <1: the copies are written anew, 0: they are left alone>: the same runs, the same steps.
  rw20() {
    local n=$1 w=$2 d=$tmp/n$1 gp=$tmp/s20/$1.parts.sh gs=$tmp/s20/$1.single.sh gb=$tmp/s20/$1.before.sh ga=
    cp dev/e2e-lock.sh "$gp"; cp dev/e2e-lock.sh "$gs"; cp dev/e2e-lock.sh "$gb"
    stat -c %i "$gp" "$gs" "$gb" > "$d.files"
    # GB comes first and alone, and has ended before the others come: its lock script is written (by the drill's
    # git, see above) between its first line and its coming into the queue.
    [ "$w" = 0 ] || { words "$gb" 0; ga=$gb; }
    lrun "$n" GB PATH="$tmp/s20/bin:$PATH" KE_DRILL_ANEW="$ga" bash "$gb" sh -c 'echo "GB ran"; exit 5'
    # GA has the lock until <n>.go is there. GP comes and waits for its first turn, GS behind it: both are written.
    lrun "$n" GA bash dev/e2e-lock.sh sh -c "$on20" go &
    await "GA has the lock" happened "$d" GA locked \
      && { lrun "$n" GP bash "$gp" --parts 3 sh -c "$part20" & await "GP is in the queue" happened "$d" GP queued 1/3; } \
      && { lrun "$n" GS bash "$gs" sh -c "echo 'GS begins'; $on20; echo 'GS ends'; exit 4" single & await "GS is in the queue behind GP" happened "$d" GS queued; } \
      && { [ "$w" = 0 ] || { anew "$gp" 1; anew "$gs" 1; }; : > "$d.go"
        # GP has the lock and its part 1 has begun (or GP is gone: nothing more is waited for): written again.
        await "GP's part 1 has begun, or GP has ended" grep -q -e "^GP part 1 of 3 begins" -e "^GP: exit" "$tmp/n$n.GP.out"; } \
      && { [ "$w" = 0 ] || anew "$gp" 2; : > "$d.part1"
        # Part 1 has ended, the lock went to GS and GP is in the queue for its part 2: written a third time.
        await "GP waits for its part 2, or has ended" eval "happened '$d' GP queued 2/3 || grep -q '^GP: exit' '$tmp/n$n.GP.out'"; } \
      && { [ "$w" = 0 ] || anew "$gp" 3; }
    # GS is told to end, and parts 2 and 3 of GP have nothing to wait for (and nobody waits on, whatever went wrong).
    : > "$d.go"; : > "$d.part1"; : > "$d.single"; : > "$d.part2"; : > "$d.part3"
    wait
    # The three files in the end: which they are, and what a shell that is started on them now says (asked about
    # this lock, not the one of 1. to 5.: left alone, as those of 20t. are, they are the lock script and look).
    stat -c %i "$gp" "$gs" "$gb" >> "$d.files"
    for f in "$gp" "$gs" "$gb"; do KE_E2E_LOCK_DIR=$d bash "$f" --status; echo "exit $?"; done >> "$d.files" 2>&1
  }
  rw20 20 1 > "$tmp/g20.out" 2>&1 &
  rw20 20t 0 > "$tmp/g20t.out" 2>&1 &
  wait
) &

echo "== 2. the holder is killed outright; the next one gets the lock"
KE_E2E_WHO=D bash dev/e2e-lock.sh sleep 30 & d=$!
# D has the lock and its `sleep 30` is there (the lock's own half a second of sleep, between two looks, is not it).
await "D has the lock and has started its command" eval 'has_lock "$KE_E2E_LOCK_DIR" D && pgrep -P "$d" -f "^sleep 30$" > /dev/null' || red=1
left=$(pgrep -P "$d" -f '^sleep 30$')
kill -9 "$d"
task E 1
hold "E waited no more than 2 s and ended with 0, while what D had started was still there" '[ "$(field E 4)" -le 2 ] && [ "$(field E 6)" = 0 ] && kill -0 "$left"'
kill "$left"
hold "D, killed outright, left no line" '[ -z "$(field D 1)" ]'

echo "== 3. a waiter that waits 1 s at most, behind a run of 3 s"
task F 3 & await "F has the lock" has_lock "$KE_E2E_LOCK_DIR" F || red=1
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
hold "what the drill looked for among the runs of 6. to 15. was there every time" '! grep -h "^RED   the drill looked for" "$tmp"/n*.out'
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

# pf <who> <part> <column>: that column of the line of that part of the run in parts of <who>.
pf() { awk -F'\t' -v who="$1 @" -v p="[part $2/" -v col="$3" 'index($7, who) == 1 && index($9, p) == 1 { print $col }' "$runs"; }
# suite <who> <column>: that column of the line of <who> in suites.tsv.
suite() { awk -F'\t' -v who="$1 @" -v col="$2" 'index($11, who) == 1 { print $col }' "$(dirname "$runs")/suites.tsv"; }
pshown() { shown "$1"; echo "-- events.tsv"; cat "$tmp/n$1/events.tsv"; echo "-- suites.tsv"; cat "$tmp/n$1/suites.tsv" 2>/dev/null; }

# The runs of one case have a clock each, told where to start, and two of them may be a second apart: so what came
# before what is read from events.tsv, where every line was written when it happened, top to bottom.
# ev <n> <who> <event> [<part>]: the number of the first line in the events of <n> that is that event of <who>.
ev() { awk -F'\t' -v who="$2 @" -v e="$3" -v p="${4:-}" 'index($4, who) == 1 && $2 == e && (p == "" || $5 == p) { print NR; exit }' "$tmp/n$1/events.tsv"; }
# order <n> <who> <event> [<part>] , …: these lines are all there, each below the one before it.
order() {
  local n=$1 last=0 at; shift
  while [ $# -gt 0 ]; do
    local who=$1 e=$2 p=; shift 2
    case ${1:-,} in ,) ;; *) p=$1; shift ;; esac
    [ "${1:-}" = , ] && shift
    at=$(ev "$n" "$who" "$e" "$p")
    [ -n "$at" ] && [ "$at" -gt "$last" ] || return 1
    last=$at
  done
}

echo "== 11. in parts: Z has three parts of 3 s; K comes during part 1, L during part 2"
pshown 11
echo "-- --status during part 1"; cat "$tmp/n11.status"
hold "five lines in runs.tsv, in the order they ended: Z's part 1, K, Z's part 2, L, Z's part 3" '[ "$(tail -n +2 "$runs" | awk -F"\t" "{ split(\$7, w, \" \"); split(\$9, c, \" \"); printf \"%s%s \", w[1], (c[1] == \"[part\" ? c[2] : \"\") }")" = "Z1/3] K Z2/3] L Z3/3] " ]'
hold "events.tsv: K came while part 1 ran, got the lock when part 1 had ended and gave it back before part 2 began" 'order 11 Z locked 1/3 , K queued , Z part-ended 1/3 , Z released 1/3 , K locked , K released , Z locked 2/3'
hold "events.tsv: L came while part 2 ran and had the lock between parts 2 and 3" 'order 11 Z locked 2/3 , L queued , Z part-ended 2/3 , Z released 2/3 , L locked , L released , Z locked 3/3 , Z part-ended 3/3 , Z run-ended'
hold "K waited no longer than what was left of part 1, L than part 2 (a part is 3 s)" '[ "$(field K 4)" -le 4 ] && [ "$(field L 4)" -le 4 ]'
hold "every part ran its 3 s and ended with 0, and so did the run" '[ "$(pf Z 1 6)$(pf Z 2 6)$(pf Z 3 6)" = 000 ] && [ "$(pf Z 1 5)" -ge 3 ] && [ "$(pf Z 3 5)" -le 5 ] && said 11 "Z: exit 0" && said 11 "Z part 3 of 3 begins"'
hold "suites.tsv: three parts of three, the lock given up twice, a second or two each time, never kept" '[ "$(suite Z 4)/$(suite Z 5)" = 3/3 ] && [ "$(suite Z 6)" = 2 ] && [ "$(suite Z 7)" -ge 1 ] && [ "$(suite Z 7)" -le 5 ] && [ "$(suite Z 8 | tr -cd , | wc -c)" = 1 ] && [ "$(suite Z 9)" = - ] && [ "$(suite Z 10)" = 0 ]'
hold "the seconds waited by parts 2 and 3 are the seconds the lock was away" '[ "$(( $(pf Z 2 4) + $(pf Z 3 4) ))" = "$(suite Z 7)" ]'
hold "while part 1 ran, --status said the part and when the lock is expected to be free" 'grep -q "part 1 of 3 (it gives the lock up between its parts), expected to be free at 16:00:0[34]" "$tmp/n11.status"'

echo "== 12. in parts, nobody waits"
pshown 12
hold "three parts, one after the other, each told its number" 'said 12 "I part 1 of 3 begins" && said 12 "I part 2 of 3 begins" && said 12 "I part 3 of 3 begins" && said 12 "I: exit 0"'
hold "the lock was never given up, and kept twice with nobody waiting" '[ "$(suite I 6)" = 0 ] && [ "$(suite I 8)" = - ] && [ "$(suite I 9)" = night:0,nobody-waited:2 ] && [ "$(grep -c "	kept	" "$tmp/n12/events.tsv")" = 2 ]'

echo "== 13. the night, in parts with the mark: NS at 02:30 keeps the lock from M, who has the mark too"
pshown 13
# M has the lock when NS's last part has ended: the line "part-ended" of that part is written before the lock is
# given up. NS's lines "released" and "run-ended" are written after that, the second as the run leaves, and M's
# line "locked" may stand above them: so "run-ended" is looked for, wherever it stands (web#755).
hold "NS kept the lock between its parts for the night, and M, who waited from part 1 on, ran when NS had ended" '[ "$(suite NS 6)" = 0 ] && [ "$(suite NS 9)" = night:1,nobody-waited:0 ] && order 13 NS locked 1/2 , M queued , NS kept 1/2 , NS locked 2/2 , NS part-ended 2/2 , M locked && happened "$tmp/n13" NS run-ended && [ "$(field M 6)" = 0 ] && said 13 "NS: exit 0"'
echo "== 13b. NT's part 1 ends at 03:40:01: the lock goes to O, who was held"
pshown 13b
hold "O, held until 03:40, ran between NT's two parts" '[ "$(suite NT 6)" = 1 ] && order 13b NT locked 1/2 , O queued , NT released 1/2 , O locked , O released , NT locked 2/2 && [ ! "$(hm O 2)" \< 03:40:00 ] && said 13b "held for the night"'

echo "== 14. the night, in parts without the mark: US had the lock at 01:59:58; UW, without the mark, waits"
pshown 14
hold "US kept the lock at 02:00:01 and ran its second part; UW was held and left with 75" '[ "$(suite US 6)" = 0 ] && [ "$(suite US 9)" = night:1,nobody-waited:0 ] && [ "$(pf US 2 6)" = 0 ] && said 14 "UW: exit 75" && ! said 14 "UW begins"'
echo "== 14b. UT had the lock at 01:59:58; MW, with the mark, waits"
pshown 14b
hold "UT gave the lock up to MW, and its second part was held: it never began" '[ "$(field MW 6)" = 0 ] && order 14b UT locked 1/2 , MW queued , UT released 1/2 , MW locked , MW released , UT left-queue 2/2 && ! said 14b "UT part 2 begins" && [ "$(pf UT 2 6)" = left-queue ] && [ "$(suite UT 4)/$(suite UT 5)" = 1/2 ] && [ "$(suite UT 6)" = 1 ] && case $(suite UT 8) in *+) true ;; *) false ;; esac'

echo "== 15. a part that ends with 2; and the lock off"
pshown 15
hold "J's run ended with 2 after part 2, and part 3 did not begin" 'said 15 "J: exit 2" && said 15 "J part 2 begins" && ! said 15 "J part 3 begins" && [ "$(suite J 4)/$(suite J 5)" = 2/3 ] && [ "$(suite J 10)" = 2 ]'
hold "with KE_E2E_LOCK=0 the three parts ran and nothing was written" 'said 15 "off part 3 of 3" && said 15 "off: exit 0" && [ ! -e "$tmp/n15off" ]'

# hf <n> <who> <column> [<part>]: that column of the line of <who> (of that part) in the holds.tsv of <n>.
hf() { awk -F'\t' -v who="$2 @" -v col="$3" -v p="${4:-}" 'index($9, who) == 1 && (p == "" || $11 == p) { print $col }' "$tmp/n$1/holds.tsv"; }
# told <n> <who>: how many times that run was told that it is over its time; next <n> <who>: … that the run in front is.
told() { grep -c "^e2e-lock: over its time: this run has had the lock" "$tmp/n$1.$2.out"; }
next() { grep -c "^e2e-lock: the run that has the lock is over its time" "$tmp/n$1.$2.out"; }
# Of a turn that is over its time, the line overdue (of the run that has the lock) is above the line overdue-next
# (of the run that is next), and 17. and 17f. hold that with order, by where the two lines stand in events.tsv and
# nothing else. Two processes write them, and the lock puts one before the other (web#722): the watch of the turn
# writes its line, whole, and only then leaves the mark that the next run has to see before it writes its own. With
# the mark left first (as it was) the next run's line could come to stand above, a few times in a thousand, and
# for that web#736 let either be the upper one within one second: that is taken back here.
# The seconds the two lines say are not held to an order: each writer read its clock before it wrote, and the next
# run's reading can be the second before the watch's.
# secs <moment>: seconds since 1970 of a moment as the lock writes it.
secs() { date -d "$1" +%s; }
hshown() { echo "-- what the runs printed"; cat "$tmp"/n"$1".*.out; echo "-- holds.tsv"; cat "$tmp/n$1/holds.tsv"; echo "-- events.tsv"; cat "$tmp/n$1/events.tsv"; }
moment='^2026-12-17T12:0[0-9]:[0-9][0-9][+]1100$'

echo "== 16. what is written of each turn: three short runs, one after the other"
hshown 16
hold "three lines in holds.tsv, each with the moment it came, got the lock and gave it up" '[ "$(tail -n +2 "$tmp/n16/holds.tsv" | wc -l)" = 3 ] && [ "$(tail -n +2 "$tmp/n16/holds.tsv" | cut -f1-3 | tr "\t" "\n" | grep -c -E "$moment")" = 9 ]'
hold "each got the lock no earlier than it came, gave it up no earlier than that, and no earlier than the one before gave it up" '[ ! "$(hf 16 B1 2)" \< "$(hf 16 B1 1)" ] && [ ! "$(hf 16 B1 3)" \< "$(hf 16 B1 2)" ] && [ ! "$(hf 16 B2 2)" \< "$(hf 16 B1 3)" ] && [ ! "$(hf 16 B3 2)" \< "$(hf 16 B2 3)" ] && [ ! "$(hf 16 B3 3)" \< "$(hf 16 B3 2)" ]'
hold "B1 registered the 2 s it was told (KE_E2E_EXPECT); B2, told nothing, what the same command took the last time; B3, a command that never ran, nothing" '[ "$(hf 16 B1 4)/$(hf 16 B1 5)" = 2/KE_E2E_EXPECT ] && [ "$(hf 16 B2 4)/$(hf 16 B2 5)" = "$(runs=$tmp/n16/runs.tsv; field B1 5)/last-run" ] && [ "$(hf 16 B3 4)/$(hf 16 B3 5)" = -/- ]'
hold "the seconds each had the lock are what its moments say, none was told anything, all ended with 0" '[ "$(hf 16 B1 6)" = "$(( $(secs "$(hf 16 B1 3)") - $(secs "$(hf 16 B1 2)") ))" ] && [ "$(hf 16 B1 7)$(hf 16 B2 7)$(hf 16 B3 7)" = "---" ] && [ "$(hf 16 B1 8)$(hf 16 B2 8)$(hf 16 B3 8)" = "exit 0exit 0exit 0" ]'
hold "events.tsv says what was registered when the lock was got" 'grep -q "	locked	.*registered 2 s (KE_E2E_EXPECT)" "$tmp/n16/events.tsv" && grep -q "	locked	.*nothing registered" "$tmp/n16/events.tsv"'
hold "runs.tsv has its nine columns as before" '[ "$(awk -F"\t" "{ print NF }" "$tmp/n16/runs.tsv" | sort -u)" = 9 ]'

echo "== 17. over its time: OV registered 1 s and has the lock 6 s (the two minutes are 2 s here); W1 and W2 wait"
hshown 17
hold "OV was told once, W1, who was next, once, and W2, behind W1, not at all" '[ "$(told 17 OV)/$(next 17 W1)/$(next 17 W2)" = 1/1/0 ] && [ "$(told 17 W1)$(told 17 W2)$(next 17 OV)" = 000 ]'
hold "events.tsv has one line overdue, of OV, and one overdue-next, of W1" '[ "$(cut -f2 "$tmp/n17/events.tsv" | grep -c "^overdue$")" = 1 ] && [ "$(cut -f2 "$tmp/n17/events.tsv" | grep -c "^overdue-next$")" = 1 ] && happened "$tmp/n17" OV overdue && happened "$tmp/n17" W1 overdue-next'
hold "it was said when OV had had the lock for more than 2 s, and before it gave it up" '[ "$(( $(secs "$(hf 17 OV 7)") - $(secs "$(hf 17 OV 2)") ))" -ge 3 ] && [ "$(hf 17 OV 7)" \< "$(hf 17 OV 3)" ]'
hold "nothing was said after OV gave the lock up: W1 and W2 ran after it, were told nothing of themselves, and the marks are gone" 'order 17 OV overdue , W1 overdue-next , OV released , W1 locked , W1 released , W2 locked , W2 released && [ "$(hf 17 W1 7)$(hf 17 W2 7)" = "--" ] && ! grep -q "^overdue" "$tmp/n17.ls" && ! grep -q "^holder" "$tmp/n17.ls"'
hold "all three ran to their end with 0: nothing was stopped, and the order is the order they came in" '[ "$(hf 17 OV 8)$(hf 17 W1 8)$(hf 17 W2 8)" = "exit 0exit 0exit 0" ] && [ "$(hf 17 OV 6)" -ge 6 ]'
echo "== 17b. not over: U1 registered 1 s and has the lock 4 s, short of the two minutes; U2 registered 3 s and has it 4 s, past 2 s but not twice; U3 registered nothing and has it 3 s, short of the thirty minutes"
for n in 17b 17c 17d; do hshown "$n"; done
hold "none of the three was told, and holds.tsv has - for when" '[ "$(told 17b U1)$(told 17c U2)$(told 17d U3)" = 000 ] && [ "$(hf 17b U1 7)$(hf 17c U2 7)$(hf 17d U3 7)" = "---" ] && [ "$(hf 17d U3 4)" = - ] && ! grep -q "	overdue" "$tmp"/n17[bcd]/events.tsv'
echo "== 17f. registered nothing (web#639): NO has the lock 5 s (the thirty minutes are 2 s here); NW and NV wait"
hshown 17f
hold "NO, who registered nothing, was told once, NW, who was next, once, and NV, behind NW, not at all" '[ "$(hf 17f NO 4)/$(hf 17f NO 5)" = -/- ] && [ "$(told 17f NO)/$(next 17f NW)/$(next 17f NV)" = 1/1/0 ] && [ "$(told 17f NW)$(told 17f NV)$(next 17f NO)" = 000 ]'
hold "it was said when NO had had the lock for more than 2 s and before it gave it up, in the words of a turn without a number" '[ "$(( $(secs "$(hf 17f NO 7)") - $(secs "$(hf 17f NO 2)") ))" -ge 3 ] && [ "$(hf 17f NO 7)" \< "$(hf 17f NO 3)" ] && grep -q "registered nothing for it" "$tmp/n17f.NO.out" && grep -q "it registered nothing and has had the lock" "$tmp/n17f.NW.out"'
hold "events.tsv has one line overdue, of NO, and one overdue-next, of NW; after the lock was given up nothing was said and the marks are gone" '[ "$(cut -f2 "$tmp/n17f/events.tsv" | grep -c "^overdue$")" = 1 ] && [ "$(cut -f2 "$tmp/n17f/events.tsv" | grep -c "^overdue-next$")" = 1 ] && order 17f NO overdue , NW overdue-next , NO released , NW locked , NW released , NV locked , NV released && [ "$(hf 17f NW 7)$(hf 17f NV 7)" = "--" ] && ! grep -q "^overdue\|^holder" "$tmp/n17f.ls" && [ "$(hf 17f NO 8)$(hf 17f NW 8)$(hf 17f NV 8)" = "exit 0exit 0exit 0" ]'
echo "== 17e. in parts: PP registered 1 s a part; part 1 has the lock 4 s, part 2 none"
hshown 17e
hold "PP was told once, of part 1; part 2 has - for when" '[ "$(told 17e PP)" = 1 ] && [ "$(hf 17e PP 7 1/2)" != - ] && [ "$(hf 17e PP 7 2/2)" = - ] && happened "$tmp/n17e" PP overdue 1/2 && ! happened "$tmp/n17e" PP overdue 2/2'

echo "== 18. a holder killed outright: KD, then --status; KE, then NY takes the lock"
hshown 18; echo "-- --status after KD was killed"; cat "$tmp/n18.status"
hold "--status found the lock free, and KD has a line in holds.tsv: no moment of giving up, not-released, the 1 s it registered" 'grep -q "^free$" "$tmp/n18.status" && [ "$(hf 18 KD 3)/$(hf 18 KD 4)/$(hf 18 KD 5)" = -/1/KE_E2E_EXPECT ] && case $(hf 18 KD 8) in not-released:*) true ;; *) false ;; esac && happened "$tmp/n18" KD not-released'
hold "KD wrote no line of its own, and the watch it left behind said nothing in the 4 s after" '[ -z "$(runs=$tmp/n18/runs.tsv; field KD 1)" ] && [ "$(told 18 KD)" = 0 ] && [ "$(hf 18 KD 7)" = - ] && ! grep -q "	overdue" "$tmp/n18/events.tsv"'
hold "NX, after it, got the lock at once and ended with 0; one line for KD, not two; holder and the marks are gone" '[ "$(hf 18 NX 8)" = "exit 0" ] && [ "$(awk -F"\t" "index(\$9, \"KD @\") == 1" "$tmp/n18/holds.tsv" | wc -l)" = 1 ] && ! grep -q "^holder\|^overdue" "$tmp/n18.ls"'
hshown 18b
hold "NY took the lock that KE left, without waiting, and wrote KE's line (not-released) above its own" '[ "$(hf 18b NY 8)" = "exit 0" ] && [ "$(runs=$tmp/n18b/runs.tsv; field NY 4)" -le 2 ] && [ "$(tail -n +2 "$tmp/n18b/holds.tsv" | cut -f9 | cut -d" " -f1 | tr "\n" " ")" = "KE NY " ] && case $(hf 18b KE 8) in not-released:*) true ;; *) false ;; esac'
hold "what the drill looked for among the runs of 16. to 18. was there every time" '! grep -h "^RED   the drill looked for" "$tmp"/n1[678]*.out'

# qnote <n> <who>: the note of the first line queued of <who> in the events of <n>.
qnote() { awk -F'\t' -v who="$2 @" '$2 == "queued" && index($4, who) == 1 { print $6; exit }' "$tmp/n$1/events.tsv"; }
# copy_of <n> <who>: where the copy of the script of <who> was, as that note says it.
copy_of() { qnote "$1" "$2" | sed -n 's/.* is run from a copy taken when the run came: \(.*\) (cksum [0-9]* [0-9]*)$/\1/p'; }
# out <n> <who> <line>: what that run printed has this line, the whole of it.
out() { grep -q -x -F -e "$3" "$tmp/n$1.$2.out"; }
s=$tmp/s19

echo "== 19. a script is run as it was when its run came into the queue (web#722): FZ waits with job.sh behind FA, job.sh is written anew, and again while FZ runs it; FQ leaves the queue, FK is killed in it; FY runs job.sh after"
hshown 19
for f in copy ls.left ls.killed ls.running ls.end; do echo "-- n19.$f"; cat "$tmp/n19.$f"; done
hold "while FZ waited, its copy of job.sh was under frozen/: the bytes job.sh had when FZ came, job.sh's permissions less those to write (640: 440), in directories that are the user's alone" '[ "$(cat "$tmp/n19.copy")" = "the copy is job.sh as it was
permissions 440
permissions 700
permissions 700" ]'
# No line of another version of job.sh: every line a version prints begins with its name and a space, and is looked
# for by that beginning. What the run printed has the lock's own words too, with paths in the drill's temporary
# directory, whose name is ten letters and digits of chance: "v2" somewhere in it is no line of v2 (web#759).
hold "FZ ran job.sh as it was when it came, to its end, with its words and its code (3), though job.sh was written anew while FZ waited and again while it ran" 'out 19 FZ "v1 begins with 2 words: one two words" && out 19 FZ "v1 ends" && ! grep -q "^v[23] " "$tmp/n19.FZ.out" && out 19 FZ "FZ: exit 3"'
hold "FY, the next run of job.sh, ran what job.sh had become" 'out 19 FY "v3 runs with 1 words: three" && out 19 FY "FY: exit 0" && ! grep -q "^v[12] " "$tmp/n19.FY.out"'
hold "FQ left the queue with 75 and its copy went with it, while FZ's stayed" 'out 19 FQ "FQ: exit 75" && ! grep -q "quit.sh ran" "$tmp/n19.FQ.out" && [ -n "$(copy_of 19 FQ)" ] && ! grep -q "quit.sh" "$tmp/n19.ls.left" && grep -q "job.sh" "$tmp/n19.ls.left"'
hold "the copy of FK, killed outright in the queue, stayed until the next had the lock (FZ), who took it away; in the end frozen/ is empty" '[ -n "$(copy_of 19 FK)" ] && grep -q "dead.sh" "$tmp/n19.ls.killed" && ! grep -q "dead.sh" "$tmp/n19.ls.running" && grep -q "job.sh" "$tmp/n19.ls.running" && ! grep -q "dead.sh ran" "$tmp/n19.FK.out" && [ -e "$tmp/n19.ls.end" ] && [ ! -s "$tmp/n19.ls.end" ]'
hold "the records have the command as it was given, and the line queued says of the copy, with its cksum; FA, whose command is no script, has its line as it was" '[ "$(runs=$tmp/n19/runs.tsv; field FZ 9)" = "bash $s/job.sh one two words" ] && [ "$(hf 19 FZ 12)" = "bash $s/job.sh one two words" ] && [ "$(qnote 19 FZ)" = "0 in the queue before it; the script $s/job.sh is run from a copy taken when the run came: $(copy_of 19 FZ) (cksum $(cksum < "$s/job.v1"))" ] && case $(copy_of 19 FZ) in "$tmp"/n19/frozen/[0-9]*/job.sh) true ;; *) false ;; esac && [ "$(qnote 19 FA)" = "0 in the queue before it" ]'
echo "== 19b. in parts and started as a file: FP; \$0 in the text: FS; KE_E2E_FREEZE=0: FN; named by a link: FL; a directory of its pid left behind: FO; a file that reads otherwise before and after: FT once, FU twice"
hshown 19b
echo "-- n19b.ls.end"; cat "$tmp/n19b.ls.end"; echo "-- part.sh now"; cat "$s/part.sh"
hold "FP, started as a file that can be executed, in two parts: both parts are of the copy taken when it came, though part 1 wrote part.sh anew" 'out 19b FP "part 1 is of v1" && out 19b FP "part 2 is of v1" && ! grep -q "of v2" "$tmp/n19b.FP.out" && out 19b FP "FP: exit 0" && grep -q "of v2" "$s/part.sh" && [ "$(grep -c "is run from a copy taken now, as this run comes into the queue" "$tmp/n19b.FP.out")" = 1 ]'
hold "FS, whose script has \$0 in it, had no copy: it ran where it is and was told so; FN, with KE_E2E_FREEZE=0, had none either; queued says which" 'out 19b FS "self.sh is $s/self.sh" && grep -q "^e2e-lock: the script $s/self.sh is not run from a copy (its text has" "$tmp/n19b.FS.out" && case $(qnote 19b FS) in *"; the script $s/self.sh is not run from a copy (its text has "*"): it is run where it is") true ;; *) false ;; esac && out 19b FN "plain.sh ran" && ! grep -q "copy" "$tmp/n19b.FN.out" && [ "$(qnote 19b FN)" = "0 in the queue before it; the script $s/plain.sh is not run from a copy (KE_E2E_FREEZE=0): it is run where it is" ]'
hold "FL, whose script was named by a link to a file with 640: its copy was a file of its own, with that file's permissions less those to write (440), not the link's" 'out 19b FL "mode.sh ran: its copy is a file of its own with permissions 440" && [ -n "$(copy_of 19b FL)" ] && out 19b FL "FL: exit 0"'
hold "FO found a directory of its own pid that was nobody's: it was replaced, and FO ran from its copy" 'out 19b FO "plain.sh ran" && [ -n "$(copy_of 19b FO)" ] && out 19b FO "FO: exit 0"'
hold "FT's script read otherwise before and after it was copied, once: copied again, and run from the copy; FU's twice: no copy, run where it is, told so" 'out 19b FT "plain.sh ran" && [ -n "$(copy_of 19b FT)" ] && [ "$(cat "$tmp/n19b.FT.n")" = 6 ] && out 19b FU "plain.sh ran" && [ -z "$(copy_of 19b FU)" ] && [ "$(cat "$tmp/n19b.FU.n")" = 6 ] && grep -q "^e2e-lock: the script $s/plain.sh is not run from a copy (it could not be copied whole, twice running" "$tmp/n19b.FU.out" && case $(qnote 19b FU) in *"is not run from a copy (it could not be copied whole, twice running"*) true ;; *) false ;; esac'
hold "in the end frozen/ of 19b is empty: each run took its copy with it, and FO what it had found" '[ -e "$tmp/n19b.ls.end" ] && [ ! -s "$tmp/n19b.ls.end" ]'
echo "== 19c. FH finds a directory of its own pid that someone holds"
hshown 19c
echo "-- n19c.ls.end"; cat "$tmp/n19c.ls.end"
hold "FH left it as it was, had no copy, ran where it is and was told so" 'out 19c FH "plain.sh ran" && out 19c FH "FH: exit 0" && grep -q "^e2e-lock: the script $s/plain.sh is not run from a copy (.*is there and is someone.s" "$tmp/n19c.FH.out" && grep -q "theirs.sh" "$tmp/n19c.ls.end" && [ -z "$(copy_of 19c FH)" ]'
hold "a command that is no script: no frozen/, and its line queued as it was (the three runs of 16.)" '[ ! -e "$tmp/n16/frozen" ] && [ "$(awk -F"\t" "\$2 == \"queued\" { print \$6 }" "$tmp/n16/events.tsv" | sort | uniq -c | tr -s " ")" = " 3 0 in the queue before it" ]'
hold "what the drill looked for among the runs of 19. was there every time" '! grep -h "^RED   the drill looked for" "$tmp"/g19*.out'

# recs <n>: what the four records of <n> say, less what the clock and the machine put in them: no moments, no
# seconds, no pids, and not the number of runs in front in the line "queued" of a part after the first (it is one
# fewer when the run that the lock went to has taken it already). The lines sorted: what stands above what in
# events.tsv is held by order, apart.
recs() {
  awk -F'\t' -v OFS='\t' 'FNR == 1 { f++ }
    { gsub(/[0-9]+ s/, "N s") }
    f == 1 { print "runs", $6, $7, $9 }
    f == 2 { if ($2 == "queued" && $5 ~ /^[2-9]/) sub(/^[0-9]+ in/, "N in", $6); print "events", $2, $4, $5, $6, $7 }
    f == 3 { print "holds", $4, $5, $7, $8, $9, $11, $12 }
    f == 4 { print "suites", $4, $5, $6, $9, $10, $11, $13 }' "$tmp/n$1/runs.tsv" "$tmp/n$1/events.tsv" "$tmp/n$1/holds.tsv" "$tmp/n$1/suites.tsv" 2>&1 | sort
}

echo "== 20. the lock script itself is written anew where it is (web#722): GB's when its shell has begun it and GB is not in the queue yet; GP, in three parts, waits behind GA and its lock script is written, again while its part 1 runs, again while it waits behind GS for part 2; GS's is written while it waits"
runs=$tmp/n20/runs.tsv
hshown 20; echo "-- runs.tsv"; cat "$runs"; echo "-- suites.tsv"; cat "$tmp/n20/suites.tsv"
echo "-- n20.files: the three lock scripts before and after (inodes), and what each says when it is started now"; cat "$tmp/n20.files"
echo "-- n20.asked, n20t.asked: what the drill's git did when GB's lock asked it"; cat "$tmp/n20.asked" "$tmp/n20t.asked"
echo "-- 20t., the same runs with their lock scripts left alone"
hshown 20t
echo "-- what the records of 20. say otherwise than those of 20t. (nothing, when all is well)"
diff <(recs 20t) <(recs 20)
hold "the three lock scripts were written where they are: each is the file it was, and has other words in the end (started now, GP's says that it is of the third writing and ends with 97, GS's of the first, GB's of the one before it was in the queue)" '[ "$(sed -n "1,3p" "$tmp/n20.files")" = "$(sed -n "4,6p" "$tmp/n20.files")" ] && [ "$(sed -n "7,\$p" "$tmp/n20.files")" = "reread-of-the-lock-script-written-anew-3
exit 97
reread-of-the-lock-script-written-anew-1
exit 97
reread-of-the-lock-script-written-anew-0
exit 97" ]'
hold "GB, whose lock script was written anew when its shell had begun it and before the run was in the queue (the lock had no record yet): it ran, nothing of what the file had become was read, and it ended with its code (5)" '[ "$(cat "$tmp/n20.asked")" = "asked where the checkout is: the lock script was written anew, the lock had no record yet" ] && out 20 GB "GB ran" && ! grep -q "^reread-of-the-lock-script" "$tmp/n20.GB.out" && out 20 GB "GB: exit 5"'
hold "GP, whose lock script was written anew while it waited for its first turn, while its part 1 ran and while it waited for part 2: all three parts ran to their end, nothing of what the file had become was read, and GP ended with the code of its first part (1)" '[ "$(grep -c "^GP part [123] of 3 begins$" "$tmp/n20.GP.out")/$(grep -c "^GP part [123] ends$" "$tmp/n20.GP.out")" = 3/3 ] && out 20 GP "GP part 3 ends" && ! grep -q "^reread-of-the-lock-script" "$tmp/n20.GP.out" && out 20 GP "GP: exit 1"'
hold "GS, without parts, whose lock script was written anew while it waited: it ran to its end, nothing of what the file had become was read, and it ended with its code (4)" 'out 20 GS "GS begins" && out 20 GS "GS ends" && ! grep -q "^reread-of-the-lock-script" "$tmp/n20.GS.out" && out 20 GS "GS: exit 4"'
hold "events.tsv: GB had the lock and gave it up before GA came; GP had the lock after GA, gave it up after part 1 to GS, who waited, had it back after GS, and kept it from part 2 to part 3; one line queued for each turn GP waited for" 'order 20 GB queued , GB locked , GB released , GA queued , GA locked , GP queued 1/3 , GS queued , GA released , GP locked 1/3 , GP part-ended 1/3 , GP released 1/3 , GS locked , GS released , GP locked 2/3 , GP part-ended 2/3 , GP kept 2/3 , GP locked 3/3 , GP part-ended 3/3 , GP released 3/3 , GP run-ended && order 20 GP released 1/3 , GP queued 2/3 , GS released && [ "$(awk -F"\t" "\$2 == \"queued\" && index(\$4, \"GP @\") == 1" "$tmp/n20/events.tsv" | wc -l)" = 2 ]'
hold "runs.tsv, holds.tsv and suites.tsv: a line for each turn in the order they ended, with its code (GB 5, GA 0, GP part 1 1, GS 4, GP parts 2 and 3 0), and GP in three parts of three, the lock given up once and kept once, ended with 1" '[ "$(tail -n +2 "$runs" | awk -F"\t" "{ split(\$7, w, \" \"); split(\$9, c, \" \"); printf \"%s%s:%s \", w[1], (c[1] == \"[part\" ? c[2] : \"\"), \$6 }")" = "GB:5 GA:0 GP1/3]:1 GS:4 GP2/3]:0 GP3/3]:0 " ] && [ "$(tail -n +2 "$tmp/n20/holds.tsv" | awk -F"\t" "{ split(\$9, w, \" \"); printf \"%s %s %s, \", w[1], \$11, \$8 }")" = "GB - exit 5, GA - exit 0, GP 1/3 exit 1, GS - exit 4, GP 2/3 exit 0, GP 3/3 exit 0, " ] && [ "$(suite GP 4)/$(suite GP 5)" = 3/3 ] && [ "$(suite GP 6)" = 1 ] && [ "$(suite GP 9)" = night:0,nobody-waited:1 ] && [ "$(suite GP 10)" = 1 ]'
hold "the four records say of these runs what they say of the same runs with their lock scripts left alone (20t.), moments, seconds and pids apart" '[ "$(recs 20 | wc -l)" = 38 ] && [ "$(recs 20)" = "$(recs 20t)" ]'
hold "what the drill looked for among the runs of 20. was there every time" '! grep -h "^RED   the drill looked for" "$tmp"/g20*.out'

[ "$red" = 0 ] && echo "the drill passed" || echo "the drill is RED"
exit "$red"
