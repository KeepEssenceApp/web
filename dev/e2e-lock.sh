#!/usr/bin/env bash
# One run in a browser at a time on imac (web#433; docs/e2e-lock.md).
#
#   bash dev/e2e-lock.sh <command> [arguments]              the command takes its turn, then runs
#   bash dev/e2e-lock.sh --parts <n> <command> [arguments]  the command runs <n> times, a part each time, and between
#                                                           two parts the lock goes to those who wait (web#508)
#   bash dev/e2e-lock.sh --status                           who has the lock, who waits, the last runs
#
# Several lines of work start Playwright on imac (Ke 复核's whole suite and its mutations, long repeats, a coder's
# own runs, the night's whole suite). Side by side they slow each other and a case is red that says nothing about
# the page, so each looked for the others' processes and gave way by hand. Here they take turns instead: the
# first to come runs, the next waits for it to end, in the order they came.
#
# Where: a directory outside every checkout, the same for every checkout, session and script of this user:
# ~/.local/state/keepessence/e2e-lock/ (KE_E2E_LOCK_DIR names another; the drill does). In it:
#   lock       the lock itself: flock(2) on an open file, held by this script's process for as long as the command
#              runs. A process that dies, however it dies, has its files closed by the kernel, and with them the
#              lock is free: there is nothing to clear by hand. The command does not get the file (9>&-), so a
#              stand-in of the core that a killed run left listening does not hold the lock after it.
#   queue/     one file per waiting run, named by the millisecond it came; each waiter holds a flock on its own,
#              so a waiter that died is known (its file can be locked) and is taken out by the others.
#   holder     one line about the run that has the lock (pid, when it got it, when it came, who, the command, the
#              moment it is expected to give the lock up, which part of how many it is at).
#   runs.tsv   one line per run, written when it ends: when it came, when it got the lock, when it ended, the
#              seconds it waited, the seconds it ran, its exit code, who (the checkout), pid, the command.
#              A run that left the queue without the lock has a line too ("left-queue"). A run that was killed
#              outright (SIGKILL) writes none. A run in parts has a line for each part.
#   events.tsv one line each time something happens to the lock, as it happens: a run came into the queue, got the
#              lock (and when it is expected to give it up), gave it up, kept it between two parts, left the queue.
#              Read from top to bottom it is what happened, in order: a short run between two parts of a whole
#              suite stands between that suite's two parts.
#   suites.tsv one line per run in parts, when it ends: how many times it gave the lock up between its parts, how
#              long each time, how often it kept it and why.
#   holds.tsv  one line per turn, when it ends (web#610): the moment it came into the queue, the moment it got the
#              lock, the moment it gave it up, the seconds it registered for it and where that number is from, the
#              seconds it had it, the moment it was told that it is over its time (or -), and how it ended. A turn
#              whose run was killed outright has a line too, written by the next who finds the lock free and its
#              line still in holder: no moment of giving up, and "not-released" for how it ended.
#   overdue, overdue.next, holder.expect   marks of the turn that has the lock now (see "Over its time" below);
#              they go when the lock is given up.
#   frozen/    the copies of the scripts that the runs in the queue and under the lock were given (see "Frozen"
#              below): a directory a run, named by its pid, gone when the run ends.
#
# On or off: KE_E2E_LOCK=1 on, =0 off. Not set: on when this machine's name is imac and CI is not set, off
# everywhere else (GitHub's runners, a Mac, any other machine): there the command is run at once, as if this
# script were not in front of it, and nothing is written anywhere.
#
# KE_E2E_LOCK_WAIT=<seconds>: the longest it waits; past that it leaves the queue with code 75. Not set: it waits.
# KE_E2E_WHO=<name>: put in front of the checkout's path in "who" (a session's or a script's name).
# A command started under the lock that comes here again (KE_E2E_LOCK_HELD is the holder's pid) runs at once.
#
# The night (web#442): from 02:00 to 03:40 by the clock of Australia/Sydney (read from the zone, so summer time and
# winter time are both right) the machine is the night's whole suite's. A run whose turn would come in that stretch
# stays in the queue, held, and goes at 03:40, in the order it came; while it waits it says so, and when it goes.
# KE_E2E_NIGHTLY=1 marks the night's whole suite: it is not held, and in that stretch it takes its turn among the
# marked runs only, past the held ones in front of it. A run that had the lock before 02:00 is left alone: only
# getting the lock is held, never a command that runs. The held seconds are waited seconds like any others
# (queued_s). Outside the stretch the mark changes nothing.
# In parts (web#508). A whole suite is an hour and a half, and a short run that came behind it waited that long.
# With --parts <n> the command is run <n> times, one after the other, each time with KE_E2E_PART (1 to <n>) and
# KE_E2E_PARTS (<n>) set: what a part is, is the command's own business (dev/e2e-whole.mjs runs that part of the
# list of cases). When a part has ended and someone waits, the lock is given up: the run goes to the back of the
# queue, those who waited run in the order they came, and then the next part has its turn. Nobody waits: the next
# part starts at once, the lock is kept. A part that ends with 0 or 1 is followed by the next; any other code ends
# the run there. The run ends with the first code that was not 0. KE_E2E_LOCK_WAIT is for the first turn only: a
# run that has begun does not leave in the middle.
# In the night's stretch nothing changes hands between parts but to the night's suite: a run with KE_E2E_NIGHTLY=1
# keeps the lock from part to part until 03:40, whoever waits; a run without it keeps it too (those who wait are
# held anyway, and it had the lock before 02:00), unless a run with the mark waits: then it gives the lock up to
# that one, and its next part is held until 03:40 like any run without the mark.
# KE_E2E_EXPECT=<seconds>: how long this run expects to have the lock (in parts: one number a part, with commas).
# Not set: what the same command took the last time it ended with 0 or 1 (runs.tsv), or nothing known.
# That number is what the turn has registered (holds.tsv: expect_s, and expect_from says which of the two it is).
#
# Over its time (web#610). A turn that has had the lock for more than twice the seconds it registered, and for more
# than two minutes, is told so, once: a line on its own standard error (this script's, where its other lines are),
# a line "overdue" in events.tsv, and the file overdue beside the lock (pid, the moment it got the lock, the moment
# it was told, the seconds registered). The run that is next in the queue is told once too, on its own standard
# error, with a line "overdue-next" in events.tsv; overdue.next keeps anyone from being told a second time. Nobody
# waits at that moment: the first to come and be next while the same turn still has the lock is the one told.
# The line "overdue" is written, whole, before the file overdue is placed, and the next in the queue writes its line
# only when it has seen that file: in events.tsv "overdue" stands above "overdue-next" (web#722). The seconds in
# the two lines are each writer's own reading of the clock, and are not promised to be in that order.
# Nothing else is done: the command is not stopped, the order of the queue is as it was, nothing is sent anywhere.
# When the lock is given up the marks go, and nothing more is said of that turn. A turn in parts is a part: each
# part has its own number and can be told once. A turn that registered nothing (no KE_E2E_EXPECT, and the command
# never ran before; holds.tsv shows it with - for expect_s) has no number to be twice of: it is told, once and in
# the same way, when it has had the lock for more than thirty minutes (web#639). Not two minutes: a whole suite
# that registered nothing would be told every time it runs.
# KE_E2E_OVERDUE_MIN=<seconds>: for the drill only, in place of the two minutes.
# KE_E2E_OVERDUE_NONE=<seconds>: for the drill only, in place of the thirty minutes.
#
# Frozen (web#722). A shell reads its script as it goes. A script that was written anew, in place, while its run
# stood in the queue or ran, went on with other words than it began with (12-28: a round ended on a syntax error
# after its cases had passed, and wrote no closing record). So a command that is a shell's script is copied as its
# run comes into the queue, before the line "queued" is written, and what runs when the turn comes is the copy.
# A script is: `bash <file> …`, `sh <file> …` or `dash <file> …`, with nothing between the shell and the file or
# only short options that take no word (-e, -u, -x, -eu); or `<a path with a slash in it> …` of a file that can be
# executed and whose first line is #! and bash, sh or dash (`#!/usr/bin/env bash` too). Any other command (npx,
# node, python3, env …, bash -c …) is not looked at: it runs as it always did.
# The copy is frozen/<pid>/<the file's name>, in the lock's directory. It has the file's permissions less those to
# write, never more (of the file itself, when it was named by a link: the copy is a file, not a link); frozen/ and
# the directory in it are the user's alone (700). The run is the same shell with the
# same options and arguments in the same directory, with the copy's path where the file's was. A run in parts has
# one copy, taken when it first came, for all its parts. The records have the command as it was given, in every
# column; the line "queued" in events.tsv says at the end of its note that the script is run from a copy, which,
# and the copy's cksum (in the same words for each part: "taken when the run came"), and the run says it once on
# its standard error.
# Not copied, and run where it is, as before:
#   a script whose text has $0, ${0, ${@:0, BASH_SOURCE or BASH_ARGV0 anywhere in it (an awk program's $0 and a
#   comment count: it is the letters that are looked for). Run from a copy those are the copy's path, and a script
#   that looks for what lies beside it would look in the lock's directory;
#   a file that was being written while it was copied: it is read before and after and the copy is read, and when
#   the three are not the same it is copied once more; not the same again, and it is left;
#   a run whose frozen/<pid> is there already and is someone's (a run with the same pid somewhere the pids are
#   counted apart): it is not touched. One that is nobody's (a run of this pid that was killed) is replaced;
#   with KE_E2E_FREEZE=0;
#   where it cannot be done: frozen/ cannot be made or written in; a script that was started as a file, where a
#   file in the lock's directory cannot be executed (a mount with noexec); a bash older than 4.1.
# Each of these is said once on standard error (not KE_E2E_FREEZE=0: it was asked for), and the note of "queued"
# says which it was, so the runs that had no copy can be counted.
# What this cannot freeze: a script that calls the lock from inside itself (that script is not given to the lock,
# only the command in its line is), and the scripts that a frozen script goes on to start.
# The copy goes when its run ends, however it ends (its code, a signal, left the queue). A run killed outright
# cannot take its own away: the next who has the lock does (and --status, when the lock is free), where it writes
# down the turn that was not given up. Whether a run is still there is known as it is for the queue: for as long
# as it lives it holds a flock on its directory in frozen/, so no pid is asked about.
#
# This file itself (web#722) is read by its shell in the same way, and it is not copied. Instead the shell has all of
# it before it runs a line of it: everything from `set -u` to the file's last line is one group in braces, and a
# group is read to its end before it is begun. Every way out of the group is an `exit` (or the `exec` of the command,
# where the lock is off), so nothing is read from this file after that. And what a run in parts does is the function
# in_parts, which the group's last line calls and which has no way out but `exit`: a run that is in the queue has
# all it needs by that alone (a run without parts is one `if` that ends in `exit`).
# So this file written anew, in place, at any time from a run's first line on (before the run has come into the
# queue, while it waits for its turn, while it runs, while it waits between two of its parts) leaves that run as it
# was: every part runs, and its records and its code are what they would have been. The next run is of the file as
# it has become.
# Not kept from it: the moment before a run's first line, in which the shell starts and reads the file (a millisecond
# and a half from the start of the run, measured in a container: docs/e2e-lock.md has the readings). A file written
# anew in place in that moment is read as whatever the shell finds there.
# A copy of this script from before this was so is not kept from it either: its run in parts that waits for its
# FIRST turn while the copy is written anew goes on in the other words when it has the lock (no part runs, or the
# turn is taken twice). So a copy that is in use is not written into (`… > e2e-lock.sh`): the new one is written
# beside it and given its name (`… > e2e-lock.sh.new && mv e2e-lock.sh.new e2e-lock.sh`), and the runs on their way
# keep the file they have.
#
# KE_E2E_LOCK_NOW=<seconds since 1970>: for the drill only. The clock of this run starts there instead of at the
# machine's time, and goes on from there at the usual pace.

# From here to the file's last line: one group in braces ("This file itself" above). The shell reads a group to its
# end before it runs the first line of it.
{
set -u

dir=${KE_E2E_LOCK_DIR:-$HOME/.local/state/keepessence/e2e-lock}
lock=$dir/lock
holder=$dir/holder
runs=$dir/runs.tsv
events=$dir/events.tsv
suites=$dir/suites.tsv
holds=$dir/holds.tsv
over=$dir/overdue
queue=$dir/queue
frozen=$dir/frozen

stamp() { date -d "@$1" +%FT%T%z 2>/dev/null || date -r "$1" +%FT%T%z; }
clock() { date -d "@$1" +%T 2>/dev/null || date -r "$1" +%T; }

# The clock: the machine's, or the drill's (KE_E2E_LOCK_NOW), which starts where it says and goes on from there.
skew=0
case ${KE_E2E_LOCK_NOW:-} in
  "") ;;
  *[!0-9]*) echo "e2e-lock: KE_E2E_LOCK_NOW is seconds since 1970, not \"$KE_E2E_LOCK_NOW\"" >&2; exit 64 ;;
  *) skew=$(( KE_E2E_LOCK_NOW - $(date +%s) )) ;;
esac
now() { echo $(( $(date +%s) + skew )); }

# Over its time: more than twice the seconds registered and more than these seconds (two minutes; the drill's own).
over_min=${KE_E2E_OVERDUE_MIN:-120}
case $over_min in "" | *[!0-9]*) echo "e2e-lock: KE_E2E_OVERDUE_MIN is seconds, not \"$over_min\"" >&2; exit 64 ;; esac
# A turn that registered nothing: more than these seconds (thirty minutes; the drill's own). web#639.
over_none=${KE_E2E_OVERDUE_NONE:-1800}
case $over_none in "" | *[!0-9]*) echo "e2e-lock: KE_E2E_OVERDUE_NONE is seconds, not \"$over_none\"" >&2; exit 64 ;; esac

# Is the moment $1 in the night's stretch, 02:00 up to 03:40 in Sydney? By the hour and minute the zone gives, so
# no offset is written here.
night_zone=Australia/Sydney
in_night() {
  local hm
  hm=$(TZ=$night_zone date -d "@$1" +%H%M 2>/dev/null || TZ=$night_zone date -r "$1" +%H%M)
  [ "$((10#$hm))" -ge 200 ] && [ "$((10#$hm))" -lt 340 ]
}
sydney() { TZ=$night_zone date -d "@$1" +%T 2>/dev/null || TZ=$night_zone date -r "$1" +%T; }

# The waiting runs that are alive, in the order they came, one path a line. A file whose flock can be had is of a
# waiter that is gone, and is taken out; $1 (a waiter's own file) is not tried.
waiting() {
  local t
  for t in "$queue"/[0-9]*; do
    [ -e "$t" ] || continue
    if [ "$t" != "${1:-}" ] && flock -n "$t" true 2>/dev/null; then rm -f "$t"; continue; fi
    printf '%s\n' "$t"
  done
}

# "pid 123, for 85 s (since …), part 3 of 12, expected to be free at 14:02:10 (in 300 s), <who>: <command>" of the
# run that has the lock. The line may not be there while the lock is held: the run that had it takes its line away
# just before it ends, the next writes its own just after it has the lock, and a run that took the lock without
# this script (docs/e2e-lock.md, the last way) writes none. That is no fault and nothing to tell as one: who has the
# lock is known by the lock itself, the line only names it. So what the shell says when the file cannot be opened
# is dropped, and the words say that no name is there. (The braces: `read … < file 2>/dev/null` opens the file
# before stderr is turned away, so the shell's "No such file or directory" came out all the same, web#476.)
# The last two fields are not in a line written by a copy of this script from before web#508: nothing is said then.
held_by() {
  local pid got came who cmd free part t more=
  { IFS=$'\t' read -r pid got came who cmd free part < "$holder"; } 2>/dev/null \
    || { printf 'a run that has no line in %s (the lock is changing hands, or it was taken without this script)' "$holder"; return 0; }
  t=$(now)
  case ${part:-} in */*) more=", part ${part%/*} of ${part#*/} (it gives the lock up between its parts)" ;; esac
  case ${free:-} in
    "" | -) more="$more, no time known for it" ;;
    *) if [ "$free" -ge "$t" ]; then more="$more, expected to be free at $(clock "$free") (in $((free - t)) s)"; else more="$more, was expected to be free at $(clock "$free") ($((t - free)) s ago)"; fi ;;
  esac
  printf 'pid %s, for %s s (since %s)%s, %s: %s' "$pid" "$((t - got))" "$(stamp "$got")" "$more" "$who" "$cmd"
}

# One line in holds.tsv: came, got the lock, gave it up, seconds registered, from where, seconds it had the lock,
# when it was told that it is over its time, how it ended, who, pid, part, command.
hold_line() {
  (set -C; printf 'queued_at\tlocked_at\treleased_at\texpect_s\texpect_from\theld_s\treminded_at\tend\twho\tpid\tpart\tcommand\n' > "$holds") 2>/dev/null
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$@" >> "$holds"
}

# rem: the moment the turn of pid $1 that got the lock at $2 was told that it is over its time, or -.
rem=-
reminded() {
  local p g at rest
  rem=-
  { IFS=$'\t' read -r p g at rest < "$over"; } 2>/dev/null || return 0
  [ "$p" = "$1" ] && [ "$g" = "$2" ] && rem=$(stamp "$at")
  return 0
}

# Called with the lock in hand, so whatever holder and the marks say is of a turn that is over. A line still in
# holder: that run ended without giving the lock up (killed outright; one that ends in any other way takes its
# line away first). Its line in holds.tsv and in events.tsv is written here, with what is known of it, and the
# moment at which it was found. Then holder and the marks go.
reap() {
  local pid g c w cmd free p t a b x y e=- f=-
  if { IFS=$'\t' read -r pid g c w cmd free p < "$holder"; } 2>/dev/null; then
    case "$pid$g$c" in
      "" | *[!0-9]*) ;;
      *)
        t=$(now)
        if { IFS=$'\t' read -r a b x y < "$holder.expect"; } 2>/dev/null && [ "$a" = "$pid" ] && [ "$b" = "$g" ]; then
          e=$x; f=$y
        else
          # A line of a copy of this script from before web#610: the seconds are what its moments say, from where is not known.
          case ${free:-} in "" | - | *[!0-9]*) ;; *) e=$((free - g)); f="?" ;; esac
        fi
        reminded "$pid" "$g"
        hold_line "$(stamp "$c")" "$(stamp "$g")" - "$e" "$f" - "$rem" "not-released: the run was gone and the lock free when pid $$ looked, at $(stamp "$t")" "$w" "$pid" "${p:--}" "$cmd"
        (set -C; printf 'at\tevent\tpid\twho\tpart\tnote\tcommand\n' > "$events") 2>/dev/null
        printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$(stamp "$t")" not-released "$pid" "$w" "${p:--}" "had the lock since $(stamp "$g") and ended without giving it up (killed outright?): it wrote no line of its own; found by pid $$" "$cmd" >> "$events"
        ;;
    esac
  fi
  rm -f "$holder" "$holder.expect" "$over" "$over.next"
  # The copies of scripts whose runs are gone (web#722, "Frozen" above): a run takes its own away as it ends, one
  # that was killed outright could not. Gone: the flock on its directory can be had. It is taken away with that
  # flock in hand: a run of the same pid that comes at this moment cannot have put its own directory there between
  # the asking and the taking away.
  local d
  for d in "$frozen"/[0-9]*; do
    [ -d "$d" ] && flock -n "$d" rm -rf "$d" 2>/dev/null
  done
  # --status takes "the lock was free and what was left is written down" from this function's code.
  return 0
}

# ", over its time: …" when the turn that has the lock has been told so, else nothing.
over_words() {
  local p g at e hp hg rest np
  { IFS=$'\t' read -r p g at e < "$over"; } 2>/dev/null || return 0
  { IFS=$'\t' read -r hp hg rest < "$holder"; } 2>/dev/null || return 0
  [ "$p" = "$hp" ] && [ "$g" = "$hg" ] || return 0
  if { IFS=$'\t' read -r p g np rest < "$over.next"; } 2>/dev/null; then np="the next in the queue (pid $np) was told too"; else np="nobody in the queue has been told yet"; fi
  if [ "$e" = - ]; then e="nothing"; else e="$e s"; fi
  printf 'over its time: it registered %s and was told at %s, once; %s' "$e" "$(stamp "$at")" "$np"
}

status() {
  [ -d "$queue" ] || { echo "no run has taken a turn on this machine yet ($dir is not there)"; return 0; }
  echo "lock: $lock"
  # Free: with the lock in hand for that moment, a line that a killed run left in holder is written down (reap).
  if (flock -n 9 || exit 1; reap) 9>> "$lock"; then echo "free"; else echo "held by $(held_by)"; local ow; ow=$(over_words); [ -n "$ow" ] && echo "  $ow"; fi
  if in_night "$(now)"; then echo "the night: it is $(sydney "$(now)") in $night_zone; until 03:40 there only a run with KE_E2E_NIGHTLY=1 gets the lock, the others are held in the queue, and nothing changes hands between the parts of a run but to the night's suite"; fi
  local n=0 t pid came who cmd
  while read -r t; do
    # A waiter that got its turn (or left) since waiting() named it has taken its file away: it waits no more.
    { IFS=$'\t' read -r pid came who cmd < "$t"; } 2>/dev/null || continue
    n=$((n + 1))
    [ "$n" = 1 ] && echo "waiting, in the order they came:"
    case $t in *-n) who="$who (KE_E2E_NIGHTLY)" ;; esac
    echo "  $n. pid $pid, for $(( $(now) - came )) s, $who: $cmd"
  done < <(waiting)
  [ "$n" = 0 ] && echo "nobody waits"
  if [ -s "$runs" ]; then echo "the last runs ($runs):"; { head -n 1 "$runs"; tail -n +2 "$runs" | tail -n 5; } | sed 's/^/  /'; fi
  if [ -s "$holds" ]; then echo "the last turns ($holds):"; { head -n 1 "$holds"; tail -n +2 "$holds" | tail -n 5; } | sed 's/^/  /'; fi
  if [ -s "$suites" ]; then echo "the last runs in parts ($suites):"; { head -n 1 "$suites"; tail -n +2 "$suites" | tail -n 2; } | sed 's/^/  /'; fi
  if [ -s "$events" ]; then echo "what happened last ($events):"; { head -n 1 "$events"; tail -n +2 "$events" | tail -n 8; } | sed 's/^/  /'; fi
}

parts=0
case ${1:-} in
  --status) status; exit 0 ;;
  "" | -h | --help) sed -n '2,7p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
  --parts)
    parts=${2:-}
    case $parts in "" | 0 | *[!0-9]*) echo "e2e-lock: --parts takes how many parts there are (1 or more), not \"$parts\"" >&2; exit 64 ;; esac
    shift 2
    [ "${1:-}" = -- ] && shift
    [ $# -gt 0 ] || { echo "e2e-lock: --parts $parts, and no command" >&2; exit 64; }
    ;;
  --) shift ;;
esac

# The command, once (no parts) or once a part with KE_E2E_PART and KE_E2E_PARTS set, without the lock: for where
# the lock is off, and for a run that is already under the lock of the run that started it.
straight() {
  [ "$parts" = 0 ] && exec "$@"
  local i=1 code first=0
  while [ "$i" -le "$parts" ]; do
    KE_E2E_PART=$i KE_E2E_PARTS=$parts "$@"; code=$?
    [ "$first" = 0 ] && first=$code
    case $code in 0 | 1) ;; *) break ;; esac
    i=$((i + 1))
  done
  exit "$first"
}

on=${KE_E2E_LOCK:-}
if [ -z "$on" ]; then
  host=$(uname -n)
  if [ -z "${CI:-}" ] && [ "${host%%.*}" = imac ]; then on=1; else on=0; fi
fi
[ "$on" = 1 ] || straight "$@"

command -v flock > /dev/null || { echo "e2e-lock: flock(1) is not on this machine; KE_E2E_LOCK=0 runs without the lock" >&2; exit 69; }
mkdir -p "$queue" || exit 69

# Already under the lock: the run that has it started this one.
if [ -n "${KE_E2E_LOCK_HELD:-}" ] && [ "$(cut -f1 "$holder" 2>/dev/null)" = "$KE_E2E_LOCK_HELD" ] && kill -0 "$KE_E2E_LOCK_HELD" 2>/dev/null; then
  straight "$@"
fi

top=$(git rev-parse --show-toplevel 2>/dev/null) || top=$PWD
who=${KE_E2E_WHO:+$KE_E2E_WHO @ }$top
cmd=$(printf '%s ' "$@" | tr '\t\n' '  ')
cmd=${cmd% }
nightly=0
[ "${KE_E2E_NIGHTLY:-}" = 1 ] && nightly=1
# A turn: from `came` (into the queue) over `got` (the lock) to its end. A run without parts is one turn; a run in
# parts has one a part, and the turn of a part after the first comes when the part before it has ended.
came=$(now)
got=
ticket=
part=0
turn_cmd=$cmd
# Held for the night: from when, and for how many seconds so far (part of the seconds waited, not on top of them).
held_from=
held_over=
held_s=0
# The whole run in parts: when it came, how long each giving up of the lock took, how often the lock was kept.
run_came=$came
run_got=
gave=
gave_n=0
gave_s=0
kept_night=0
kept_free=0
parts_run=0
first_code=0
# The script of the command, when it is one (web#722, "Frozen" above): which word of the command it is (0: none),
# this run's directory in frozen/ and the copy in it (empty: the script is run where it is), the descriptor on
# which the run holds that directory, and what the line "queued" says of it.
script_i=0
frozen_dir=
frozen_copy=
frozen_fd=
frozen_note=

# One line in events.tsv: when, what, of which run and part, and what there is to say about it.
event() {
  local p=-
  [ "$part" != 0 ] && p=$part/$parts
  (set -C; printf 'at\tevent\tpid\twho\tpart\tnote\tcommand\n' > "$events") 2>/dev/null
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$(stamp "$1")" "$2" "$$" "$who" "$p" "$3" "$cmd" >> "$events"
}

# How many seconds this turn expects to have the lock: what it was told (KE_E2E_EXPECT, in parts the number of
# this part), else what the same command took the last time it ended with 0 or 1; nothing when neither is known.
# It is what the turn has registered: exp_s (- when nothing is known) and exp_from (KE_E2E_EXPECT, last-run, -).
exp_s=-
exp_from=-
expected() {
  local e=${KE_E2E_EXPECT:-}
  if [ "$part" != 0 ] && [ -n "$e" ]; then e=$(printf '%s' "$e" | cut -d, -f"$part"); fi
  exp_s=-
  exp_from=-
  case $e in
    "" | *[!0-9]*)
      e=
      [ -s "$runs" ] && e=$(C=$turn_cmd awk -F'\t' '$9 == ENVIRON["C"] && ($6 == 0 || $6 == 1) && $5 ~ /^[0-9]+$/ { s = $5 } END { if (s != "") print s }' "$runs")
      case $e in "" | *[!0-9]*) ;; *) exp_s=$((10#$e)); exp_from=last-run ;; esac
      ;;
    *) exp_s=$((10#$e)); exp_from=KE_E2E_EXPECT ;;
  esac
}

# The line in holder of the turn that has the lock now, and what is said of when it is expected to be free.
free_at=
hold() {
  local p=-
  expected
  free_at=-
  [ "$exp_s" != - ] && free_at=$((got + exp_s))
  [ "$part" != 0 ] && p=$part/$parts
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$$" "$got" "$came" "$who" "$cmd" "$free_at" "$p" > "$holder.$$" && mv "$holder.$$" "$holder"
  # Beside it, for the one who finds this line left behind (reap): what was registered, and from where. A file of
  # its own: holder's line is read by copies of this script from before web#610, and by others, as it is.
  printf '%s\t%s\t%s\t%s\n' "$$" "$got" "$exp_s" "$exp_from" > "$holder.expect.$$" && mv "$holder.expect.$$" "$holder.expect"
  watch_start
}
free_words() {
  if [ "$free_at" = - ]; then printf 'no time known for it'; else printf 'expected to be free at %s' "$(stamp "$free_at")"; fi
  case $exp_from in
    KE_E2E_EXPECT) printf '; registered %s s (KE_E2E_EXPECT)' "$exp_s" ;;
    last-run) printf '; registered %s s (what the same command took the last time; KE_E2E_EXPECT was not set)' "$exp_s" ;;
    *) printf '; nothing registered (KE_E2E_EXPECT was not set, and the command has no run before this one)' ;;
  esac
}

# The watch of a turn: a process beside the command that looks at the clock, and when the turn has had the lock for
# more than twice the number it registered and more than two minutes (it registered nothing: for more than thirty
# minutes, web#639), says so, once, and is gone. It
# has neither the lock's file nor the queue's (8, 9): a run killed outright leaves the lock free at once, as before,
# and the watch, left alone, sees that its run is gone at its next look (5 s at most) and goes without a word. It
# sleeps with nothing of the run's open, so one that reads what the run prints does not wait for a sleep to end.
watch=
watch_start() {
  watch=
  local limit=$over_none
  if [ "$exp_s" != - ]; then
    limit=$((exp_s * 2))
    [ "$limit" -lt "$over_min" ] && limit=$over_min
  fi
  (
    trap - EXIT HUP INT TERM
    # Nor the directory of the copy of the run's script: a run killed outright is known to be gone at once.
    [ -n "$frozen_fd" ] && exec {frozen_fd}<&-
    while :; do
      t=$(now)
      left=$((got + limit + 1 - t))
      [ "$left" -le 0 ] && break
      [ "$left" -gt 5 ] && left=5
      sleep "$left" > /dev/null 2>&1 < /dev/null
      kill -0 "$$" 2>/dev/null || exit 0
    done
    [ "$(cut -f1,2 "$holder" 2>/dev/null)" = "$$"$'\t'"$got" ] || exit 0
    # From here to the end in one piece: the turn that ends at this moment waits for these lines (watch_stop).
    trap '' TERM
    n=$(waiting | wc -l)
    case $exp_from in
      KE_E2E_EXPECT) from="registered $exp_s s for it (with KE_E2E_EXPECT). That is more than twice the number and more than $over_min s"; note="registered $exp_s s ($exp_from): more than twice that and more than $over_min s" ;;
      last-run) from="registered $exp_s s for it (by what the same command took the last time: KE_E2E_EXPECT was not set). That is more than twice the number and more than $over_min s"; note="registered $exp_s s ($exp_from): more than twice that and more than $over_min s" ;;
      *) from="registered nothing for it (KE_E2E_EXPECT was not set, and the command has no run before this one). That is more than the $over_none s a turn without a number has"; note="registered nothing: more than $over_none s" ;;
    esac
    rm -f "$over.next"
    # The line first, whole, and only then the mark (web#722). The next in the queue writes its line "overdue-next"
    # when it sees the mark, in another process: with the mark placed first, that line could come to stand above
    # this one in events.tsv. So "overdue" is above "overdue-next", always. Their seconds are another matter: each
    # is the clock of the one who wrote it, read before it wrote, and the next's may be the second before.
    event "$t" overdue "has had the lock for $((t - got)) s; $note; told on its standard error, once; $n in the queue"
    printf '%s\t%s\t%s\t%s\n' "$$" "$got" "$t" "$exp_s" > "$over.$$" && mv "$over.$$" "$over"
    echo "e2e-lock: over its time: this run has had the lock for $((t - got)) s and $from; $n in the queue wait for it. Said once for this turn; nothing is stopped. The next run: KE_E2E_EXPECT=<the seconds it really takes> (docs/e2e-lock.md)" >&2
  ) < /dev/null > /dev/null 8<&- 9>&- &
  watch=$!
}
watch_stop() {
  [ -n "$watch" ] && { kill "$watch"; wait "$watch"; } 2>/dev/null
  watch=
}

# The run that is next in the queue is told, once for a turn that is over its time (take calls it at each look, for
# as long as the mark is there and nobody has been told). $1: the moment.
tell_next() {
  local p g at e hp hg rest
  { IFS=$'\t' read -r p g at e < "$over"; } 2>/dev/null || return 0
  { IFS=$'\t' read -r hp hg rest < "$holder"; } 2>/dev/null || return 0
  [ "$p" = "$hp" ] && [ "$g" = "$hg" ] || return 0
  (set -C; printf '%s\t%s\t%s\t%s\n' "$p" "$g" "$$" "$1" > "$over.next") 2>/dev/null || return 0
  local why="registered $e s" than="more than twice that and more than $over_min s"
  [ "$e" = - ] && { why="registered nothing"; than="more than the $over_none s a turn without a number has"; }
  event "$1" overdue-next "next in the queue, told once: pid $p has had the lock for $(($1 - g)) s and $why"
  echo "e2e-lock: the run that has the lock is over its time: it $why and has had the lock for $(($1 - g)) s ($than). This run is next in the queue and is told once; it waits on. The lock is held by $(held_by)" >&2
}

# The turn's line and marks go: the lock is about to be given up, or the next part is about to write its own.
drop() {
  [ "$(cut -f1 "$holder" 2>/dev/null)" = "$$" ] && rm -f "$holder"
  [ "$(cut -f1 "$holder.expect" 2>/dev/null)" = "$$" ] && rm -f "$holder.expect"
  [ "$(cut -f1 "$over" 2>/dev/null)" = "$$" ] && rm -f "$over" "$over.next"
  return 0
}

# The line in runs.tsv of a turn that had the lock and ended with code $1 at the moment $2.
ran() {
  local p=-
  # The watch first: what it has to say of this turn it has said, or it never will.
  watch_stop
  # The first to write puts the columns' names on top (set -C: only when the file is not there yet).
  (set -C; printf 'queued_from\tlock_at\tended_at\tqueued_s\tran_s\texit\twho\tpid\tcommand\n' > "$runs") 2>/dev/null
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$(stamp "$came")" "$(stamp "$got")" "$(stamp "$2")" "$((got - came))" "$(($2 - got))" "$1" "$who" "$$" "$turn_cmd" >> "$runs"
  [ "$part" != 0 ] && p=$part/$parts
  reminded "$$" "$got"
  hold_line "$(stamp "$came")" "$(stamp "$got")" "$(stamp "$2")" "$exp_s" "$exp_from" "$(($2 - got))" "$rem" "exit $1" "$who" "$$" "$p" "$cmd"
  [ "$(cut -f1 "$over" 2>/dev/null)" = "$$" ] && rm -f "$over" "$over.next"
  return 0
}

# What a run in parts says of itself when it ends, and its line in suites.tsv.
suite_end() {
  local code=$1 end=$2 each=${gave:--} kept=-
  [ $((kept_night + kept_free)) -gt 0 ] && kept="night:$kept_night,nobody-waited:$kept_free"
  (set -C; printf 'came_at\tfirst_lock_at\tended_at\tparts_run\tparts\tgave_up\tgave_up_s\tgave_up_each_s\tkept\texit\twho\tpid\tcommand\n' > "$suites") 2>/dev/null
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$(stamp "$run_came")" "$(stamp "$run_got")" "$(stamp "$end")" "$parts_run" "$parts" "$gave_n" "$gave_s" "$each" "$kept" "$code" "$who" "$$" "$cmd" >> "$suites"
  local words="$parts_run of $parts parts ran; gave the lock up $gave_n times between parts"
  [ "$gave_n" -gt 0 ] && words="$words: ${gave//,/ s, } s ($gave_s s together)"
  words="$words; kept it $((kept_night + kept_free)) times ($kept_night for the night, $kept_free with nobody waiting)"
  event "$end" run-ended "$words; exit $code"
  echo "e2e-lock: $words; $((end - run_got)) s from the first lock to the end; exit $code ($suites)" >&2
}

# Which word of the command is a shell's script (web#722, "Frozen" above), or 0. `bash`, `sh` or `dash` and then
# the file, with only short options that take no word between them: with -c, -s, -i, -o, a long option or -- the
# next word is not known to be the script, and nothing is frozen. Or the first word itself, when it has a slash,
# can be executed and begins with #! and one of those shells.
script_word() {
  local i=2 w
  case ${1##*/} in
    bash | sh | dash)
      while [ "$i" -le $# ]; do
        w=${!i}
        case $w in
          - | -*[!abefhkmnptuvxBCEHPT]*) echo 0; return 0 ;;
          -*) i=$((i + 1)) ;;
          *) break ;;
        esac
      done
      [ "$i" -le $# ] && [ -f "${!i}" ] && [ -r "${!i}" ] && { echo "$i"; return 0; }
      echo 0
      return 0
      ;;
  esac
  case $1 in
    */*)
      [ -f "$1" ] && [ -r "$1" ] && [ -x "$1" ] \
        && head -c 200 "$1" | head -n 1 | LC_ALL=C grep -a -q -E '^#! ?((/usr)?/bin/env +)?(/[^ ]*/)?(bash|sh|dash)( .*)?$' \
        && { echo 1; return 0; }
      ;;
  esac
  echo 0
}

# The script $1 is copied to frozen/<pid>/<its name> (web#722, "Frozen" above): frozen_copy is the copy, or stays
# empty when the script is to be run where it is; frozen_note is what the line "queued" says. $2 is 1 when the
# script is the command's first word (the copy is executed, not read by a shell that was named).
# The directory is made under a name that is no run's (.new-<pid>) and held (flock) before it has its name: the
# one who clears frozen/ of the runs that are gone never finds it without its holder.
freeze_script() {
  local f=$1 direct=$2 base new copy a= b= c= mode try=0 why= shown
  shown=$(printf '%s' "$f" | tr '\t\n' '  ')
  base=${f##*/}
  new=$frozen/.new-$$
  if [ "${KE_E2E_FREEZE:-}" = 0 ]; then
    frozen_note="; the script $shown is not run from a copy (KE_E2E_FREEZE=0): it is run where it is"
    return 0
  fi
  # Once through; `break` leaves with why it is not copied.
  while :; do
    # The copy's directory is held on a descriptor the shell gives a number to: bash 4.1 and later.
    [ "$(( BASH_VERSINFO[0] * 100 + BASH_VERSINFO[1] ))" -ge 401 ] || { why="this bash is $BASH_VERSION, and holding a copy takes 4.1 or later"; break; }
    mkdir -p "$frozen" 2>/dev/null && chmod 700 "$frozen" 2>/dev/null || { why="$frozen cannot be made"; break; }
    if [ -e "$frozen/$$" ]; then
      flock -n "$frozen/$$" rm -rf "$frozen/$$" 2>/dev/null
      [ -e "$frozen/$$" ] && { why="$frozen/$$ is there and is someone's: a run with this pid where the pids are counted apart"; break; }
    fi
    rm -rf "$new"
    mkdir -m 700 "$new" 2>/dev/null || { why="$new cannot be made"; break; }
    copy=$new/$base
    # The file before, the copy, the file after: the three are the same, or the file was being written.
    while :; do
      try=$((try + 1))
      rm -f "$copy"
      { a=$(cksum < "$f") && cp -- "$f" "$copy" && b=$(cksum < "$copy") && c=$(cksum < "$f"); } 2>/dev/null \
        && [ -n "$a" ] && [ "$a" = "$b" ] && [ "$b" = "$c" ] && break
      [ "$try" -ge 2 ] && { why="it could not be copied whole, twice running: it was being written, or cannot be read"; break 2; }
    done
    # shellcheck disable=SC2016
    if LC_ALL=C grep -q -E '\$0|\$\{0|\$\{[@*]:0|BASH_SOURCE|BASH_ARGV0' "$copy"; then
      why='its text has $0 or BASH_SOURCE in it, which from a copy are the copy'"'"'s path'
      break
    fi
    # Of the file itself, when what was named is a link to it.
    mode=$(stat -L -c %a "$f" 2>/dev/null || stat -L -f %Lp "$f" 2>/dev/null)
    case $mode in "" | *[!0-7]*) mode=400 ;; esac
    # The file's permissions less those to write; the user can read it (and execute it, when it is executed).
    mode=$(( 8#$mode & 8#555 | 8#400 ))
    [ "$direct" = 1 ] && mode=$(( mode | 8#100 ))
    chmod "$(printf '%o' "$mode")" "$copy" 2>/dev/null || { why="the copy's permissions cannot be set"; break; }
    # A copy that is executed has to be where files can be (-x says no where the lock's directory is on a mount
    # that takes no programs: tried with noexec).
    [ "$direct" = 1 ] && [ ! -x "$copy" ] && { why="a file in $frozen cannot be executed"; break; }
    { exec {frozen_fd}< "$new"; } 2>/dev/null && flock -n "$frozen_fd" || { why="$new cannot be held"; break; }
    mv "$new" "$frozen/$$" 2>/dev/null || { why="$frozen/$$ cannot be made"; break; }
    frozen_dir=$frozen/$$
    frozen_copy=$frozen_dir/$base
    break
  done
  if [ -n "$frozen_copy" ]; then
    # Said of each part of a run in parts: so not "now".
    frozen_note="; the script $shown is run from a copy taken when the run came: $frozen_copy (cksum $b)"
    echo "e2e-lock: the script $shown is run from a copy taken now, as this run comes into the queue: $frozen_copy. A change to $shown from here on is not this run's (docs/e2e-lock.md)" >&2
  else
    rm -rf "$new"
    [ -n "$frozen_fd" ] && exec {frozen_fd}<&-
    frozen_fd=
    frozen_note="; the script $shown is not run from a copy ($why): it is run where it is"
    echo "e2e-lock: the script $shown is not run from a copy ($why): it is run where it is, as before, and a change to it while this run waits or runs is this run's too (docs/e2e-lock.md)" >&2
  fi
  frozen_note=$(printf '%s' "$frozen_note" | tr '\t\n' '  ')
}

# The command, with the lock's file closed to it (9) and, when its script is run from a copy, the descriptor that
# holds the copy's directory: a command that outlives a run killed outright holds neither.
under_lock() {
  if [ -n "$frozen_fd" ]; then "$@" 9>&- {frozen_fd}<&-; else "$@" 9>&-; fi
}

# The line of this run, written however it ends (not when it is killed outright).
finish() {
  local code=$? end
  trap - EXIT
  end=$(now)
  if [ -n "$got" ]; then
    # Killed while a part (or the one command) had the lock: its line, here.
    ran "$code" "$end"
    event "$end" released "ran $((end - got)) s, exit $code"
    drop
    [ "$parts" = 0 ] && echo "e2e-lock: waited $((got - came)) s${held_from:+ ($held_s s of them held for the night)}, ran $((end - got)) s, exit $code ($runs)" >&2
  elif [ -n "$ticket" ]; then
    (set -C; printf 'queued_from\tlock_at\tended_at\tqueued_s\tran_s\texit\twho\tpid\tcommand\n' > "$runs") 2>/dev/null
    printf '%s\t-\t%s\t%s\t-\tleft-queue\t%s\t%s\t%s\n' "$(stamp "$came")" "$(stamp "$end")" "$((end - came))" "$who" "$$" "$turn_cmd" >> "$runs"
    expected
    hold_line "$(stamp "$came")" - - "$exp_s" "$exp_from" - - "left-queue at $(stamp "$end"), after $((end - came)) s without the lock" "$who" "$$" "$([ "$part" != 0 ] && echo "$part/$parts" || echo -)" "$cmd"
    rm -f "$ticket"
    # A run in parts that gave the lock up and ends before it has it back: the seconds so far, with a + after them.
    [ "$part" -gt 1 ] && { gave_s=$((gave_s + end - came)); gave=${gave:+$gave,}$((end - came))+; }
    event "$end" left-queue "after $((end - came)) s without the lock${held_from:+ ($held_s s of them held for the night)}"
    echo "e2e-lock: left the queue after $((end - came)) s without the lock${held_from:+ ($held_s s of them held for the night)} ($runs)" >&2
  fi
  [ "$parts" != 0 ] && [ -n "$run_got" ] && suite_end "$code" "$end"
  # The copy of its script goes with the run (web#722), and what a copying that was cut short left.
  if [ "$script_i" != 0 ]; then
    rm -rf "$frozen/.new-$$"
    [ -n "$frozen_dir" ] && rm -rf "$frozen_dir"
  fi
  exit "$code"
}
trap finish EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

exec 9>> "$lock"

# The script of the command is copied here, as the run comes into the queue, and the copy is put in its place in
# the command (web#722, "Frozen" above). `cmd`, which the records have, is the command as it was given.
[ $# -gt 0 ] && script_i=$(script_word "$@")
if [ "$script_i" != 0 ]; then
  freeze_script "${!script_i}" "$([ "$script_i" = 1 ] && echo 1 || echo 0)"
  [ -n "$frozen_copy" ] && set -- "${@:1:$((script_i - 1))}" "$frozen_copy" "${@:$((script_i + 1))}"
fi

# A turn is taken: into the queue at `came`, and here until the lock is this run's (`got`).
take() {
  local ms new now night first held said=0 ahead
  held_from=
  held_over=
  held_s=0
  # Into the queue: the file is locked before it has its name there, so no other waiter takes it for a dead one's.
  ms=$(date +%s%N)
  case $ms in *N) ms=$(date +%s)000 ;; *) ms=${ms:0:13} ;; esac
  new=$queue/.new-$$
  printf '%s\t%s\t%s\t%s\n' "$$" "$came" "$who" "$turn_cmd" > "$new" || exit 69
  exec 8< "$new"
  flock -n 8 || exit 69
  ticket=$queue/$ms-$$
  [ "$nightly" = 1 ] && ticket=$ticket-n
  mv "$new" "$ticket"
  event "$came" queued "$(( $(waiting "$ticket" | grep -n -x -F "$ticket" | cut -d: -f1) - 1 )) in the queue before it$frozen_note"

  # First in the queue and the lock free: go. Else say who is in front, once and then every minute, and look again
  # in half a second. In the night's stretch a run without the mark does not go even so: it is held, and says until
  # when; a run with the mark looks only at the marked ones in front of it (the names that end in -n).
  while :; do
    now=$(now)
    night=0
    in_night "$now" && night=1
    if [ "$night" = 1 ] && [ "$nightly" = 1 ]; then
      first=$(waiting "$ticket" | grep -e '-n$' | head -n 1)
    else
      first=$(waiting "$ticket" | head -n 1)
    fi
    # Its own file taken away (someone emptied queue/): it does not wait for ever, it goes when the lock is free.
    [ -e "$ticket" ] || first=$ticket
    held=0
    [ "$night" = 1 ] && [ "$nightly" = 0 ] && held=1
    if [ "$held" = 1 ]; then
      [ -n "$held_from" ] || { held_from=$now; said=0; }
      held_s=$((now - held_from))
    else
      # No longer held (03:40 has come): the held seconds end here, whatever it still waits behind others.
      [ -n "$held_from" ] && [ -z "$held_over" ] && { held_s=$((now - held_from)); held_over=1; }
      if [ "$first" = "$ticket" ] && flock -n 9; then break; fi
    fi
    # The longest wait is for the first turn: a run in parts that has begun does not leave in the middle.
    if [ -n "${KE_E2E_LOCK_WAIT:-}" ] && [ "$part" -le 1 ] && [ $((now - came)) -ge "$KE_E2E_LOCK_WAIT" ]; then
      echo "e2e-lock: no turn within $KE_E2E_LOCK_WAIT s" >&2
      exit 75
    fi
    # Next in the queue behind a turn that is over its time: told once (the mark is there and nobody was told).
    [ "$held" = 0 ] && [ "$first" = "$ticket" ] && [ -e "$over" ] && [ ! -e "$over.next" ] && tell_next "$now"
    if [ $((now - said)) -ge 60 ]; then
      said=$now
      ahead=$(waiting "$ticket" | grep -n -x -F "$ticket" | cut -d: -f1)
      if [ "$held" = 1 ]; then
        echo "e2e-lock: held for the night: 02:00 to 03:40 in $night_zone is the night's whole suite's, and it is $(sydney "$now") there; this run stays in the queue and goes at 03:40 ($(( ${ahead:-1} - 1 )) in the queue before it; waiting for $((now - came)) s; KE_E2E_NIGHTLY=1 is for the night's whole suite only)" >&2
      else
        echo "e2e-lock: waiting for $((now - came)) s; $(( ${ahead:-1} - 1 )) in the queue before this run; the lock is held by $(held_by)" >&2
      fi
    fi
    sleep 0.5
  done

  # The lock is this run's. A line left in holder is of a run that was killed outright: written down, here.
  reap
  got=$(now)
  hold
  rm -f "$ticket"
  ticket=
  exec 8<&-
  event "$got" locked "waited $((got - came)) s${held_from:+ ($held_s s of them held for the night)}; $(free_words)"
}

if [ "$parts" = 0 ]; then
  take
  [ "$got" = "$came" ] || echo "e2e-lock: the turn has come after $((got - came)) s" >&2
  KE_E2E_LOCK_HELD=$$ under_lock "$@"
  exit $?
fi

# In parts. After a part: the lock is given up when someone waits who can have it, else it is kept.
# A function, and the call of it is the last line of the group ("This file itself" above): the shell has all of it
# before the run waits for its first turn, and reads nothing from the file after that line. Every way out of it is
# an `exit`, and nothing is to stand below the call.
in_parts() {
  part=1
  turn_cmd="[part 1/$parts] $cmd"
  take
  run_got=$got
  [ "$got" = "$came" ] || echo "e2e-lock: the turn has come after $((got - came)) s" >&2
  while :; do
    KE_E2E_LOCK_HELD=$$ KE_E2E_PART=$part KE_E2E_PARTS=$parts under_lock "$@"
    code=$?
    end=$(now)
    parts_run=$part
    [ "$first_code" = 0 ] && first_code=$code
    ran "$code" "$end"
    event "$end" part-ended "ran $((end - got)) s, exit $code"
    case $code in
      0 | 1) ;;
      *) echo "e2e-lock: part $part of $parts ended with $code: the parts after it are not run" >&2; got=; drop; flock -u 9; event "$end" released "part $part ended with $code: the parts after it are not run"; exit "$code" ;;
    esac
    [ "$part" = "$parts" ] && { got=; drop; flock -u 9; event "$end" released "the last part has ended"; exit "$first_code"; }
    give=0
    why=
    if in_night "$end"; then
      if [ "$nightly" = 1 ]; then
        why="the night: 02:00 to 03:40 in $night_zone is this run's, whoever waits ($(waiting | wc -l) in the queue)"
        kept_night=$((kept_night + 1))
      elif waiting | grep -q -e '-n$'; then
        give=1
      else
        why="the night: no run with KE_E2E_NIGHTLY=1 waits, and the others are held until 03:40 ($(waiting | wc -l) in the queue)"
        kept_night=$((kept_night + 1))
      fi
    elif [ -n "$(waiting | head -n 1)" ]; then
      give=1
    else
      why="nobody waits"
      kept_free=$((kept_free + 1))
    fi
    came=$end
    if [ "$give" = 0 ]; then
      event "$end" kept "between parts $part and $((part + 1)): $why"
      part=$((part + 1))
      turn_cmd="[part $part/$parts] $cmd"
      got=$end
      hold
      event "$got" locked "waited 0 s (the lock was kept); $(free_words)"
      continue
    fi
    # Given up: this run's line goes, the lock is free, and the run is in the queue again, behind those who wait.
    n=$(waiting | wc -l)
    got=
    drop
    event "$end" released "between parts $part and $((part + 1)), to the $n in the queue"
    part=$((part + 1))
    turn_cmd="[part $part/$parts] $cmd"
    gave_n=$((gave_n + 1))
    flock -u 9
    echo "e2e-lock: part $((part - 1)) of $parts has ended: the lock goes to the $n in the queue, and part $part has its turn after them" >&2
    take
    gave_s=$((gave_s + got - came))
    gave=${gave:+$gave,}$((got - came))
    echo "e2e-lock: the lock is back after $((got - came)) s${held_from:+ ($held_s s of them held for the night)}: part $part of $parts" >&2
  done
}
in_parts "$@"
# The end of the group that begins above `set -u`. Nothing is to stand below this line: the drill's 20. is red when
# the shell reads on in this file after a run has begun.
}
