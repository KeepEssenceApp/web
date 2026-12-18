#!/usr/bin/env bash
# One run in a browser at a time on imac (web#433; docs/e2e-lock.md).
#
#   bash dev/e2e-lock.sh <command> [arguments]     the command takes its turn, then runs
#   bash dev/e2e-lock.sh --status                  who has the lock, who waits, the last runs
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
#   holder     one line about the run that has the lock (pid, when it got it, when it came, who, the command).
#   runs.tsv   one line per run, written when it ends: when it came, when it got the lock, when it ended, the
#              seconds it waited, the seconds it ran, its exit code, who (the checkout), pid, the command.
#              A run that left the queue without the lock has a line too ("left-queue"). A run that was killed
#              outright (SIGKILL) writes none.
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
# KE_E2E_LOCK_NOW=<seconds since 1970>: for the drill only. The clock of this run starts there instead of at the
# machine's time, and goes on from there at the usual pace.
set -u

dir=${KE_E2E_LOCK_DIR:-$HOME/.local/state/keepessence/e2e-lock}
lock=$dir/lock
holder=$dir/holder
runs=$dir/runs.tsv
queue=$dir/queue

stamp() { date -d "@$1" +%FT%T%z 2>/dev/null || date -r "$1" +%FT%T%z; }

# The clock: the machine's, or the drill's (KE_E2E_LOCK_NOW), which starts where it says and goes on from there.
skew=0
case ${KE_E2E_LOCK_NOW:-} in
  "") ;;
  *[!0-9]*) echo "e2e-lock: KE_E2E_LOCK_NOW is seconds since 1970, not \"$KE_E2E_LOCK_NOW\"" >&2; exit 64 ;;
  *) skew=$(( KE_E2E_LOCK_NOW - $(date +%s) )) ;;
esac
now() { echo $(( $(date +%s) + skew )); }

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

# "pid 123, for 85 s (since …), <who>: <command>" of the run that has the lock. The line may not be there while the
# lock is held: the run that had it takes its line away just before it ends, the next writes its own just after it
# has the lock, and a run that took the lock without this script (docs/e2e-lock.md, the last way) writes none.
# That is no fault and nothing to tell as one: who has the lock is known by the lock itself, the line only names
# it. So what the shell says when the file cannot be opened is dropped, and the words say that no name is there.
# (The braces: `read … < file 2>/dev/null` opens the file before stderr is turned away, so the shell's "No such
# file or directory" came out all the same, web#476.)
held_by() {
  local pid got came who cmd
  { IFS=$'\t' read -r pid got came who cmd < "$holder"; } 2>/dev/null \
    || { printf 'a run that has no line in %s (the lock is changing hands, or it was taken without this script)' "$holder"; return 0; }
  printf 'pid %s, for %s s (since %s), %s: %s' "$pid" "$(( $(now) - got ))" "$(stamp "$got")" "$who" "$cmd"
}

status() {
  [ -d "$queue" ] || { echo "no run has taken a turn on this machine yet ($dir is not there)"; return 0; }
  echo "lock: $lock"
  if flock -n "$lock" true; then echo "free"; else echo "held by $(held_by)"; fi
  if in_night "$(now)"; then echo "the night: it is $(sydney "$(now)") in $night_zone; until 03:40 there only a run with KE_E2E_NIGHTLY=1 gets the lock, the others are held in the queue"; fi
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
}

case ${1:-} in
  --status) status; exit 0 ;;
  "" | -h | --help) sed -n '2,5p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
  --) shift ;;
esac

on=${KE_E2E_LOCK:-}
if [ -z "$on" ]; then
  host=$(uname -n)
  if [ -z "${CI:-}" ] && [ "${host%%.*}" = imac ]; then on=1; else on=0; fi
fi
[ "$on" = 1 ] || exec "$@"

command -v flock > /dev/null || { echo "e2e-lock: flock(1) is not on this machine; KE_E2E_LOCK=0 runs without the lock" >&2; exit 69; }
mkdir -p "$queue" || exit 69

# Already under the lock: the run that has it started this one.
if [ -n "${KE_E2E_LOCK_HELD:-}" ] && [ "$(cut -f1 "$holder" 2>/dev/null)" = "$KE_E2E_LOCK_HELD" ] && kill -0 "$KE_E2E_LOCK_HELD" 2>/dev/null; then
  exec "$@"
fi

top=$(git rev-parse --show-toplevel 2>/dev/null) || top=$PWD
who=${KE_E2E_WHO:+$KE_E2E_WHO @ }$top
cmd=$(printf '%s ' "$@" | tr '\t\n' '  ')
cmd=${cmd% }
came=$(now)
got=
ticket=
nightly=0
[ "${KE_E2E_NIGHTLY:-}" = 1 ] && nightly=1
# Held for the night: from when, and for how many seconds so far (part of the seconds waited, not on top of them).
held_from=
held_over=
held_s=0

# The line of this run, written however it ends (not when it is killed outright).
finish() {
  local code=$? end
  trap - EXIT
  end=$(now)
  # The first to write puts the columns' names on top (set -C: only when the file is not there yet).
  (set -C; printf 'queued_from\tlock_at\tended_at\tqueued_s\tran_s\texit\twho\tpid\tcommand\n' > "$runs") 2>/dev/null
  if [ -n "$got" ]; then
    printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$(stamp "$came")" "$(stamp "$got")" "$(stamp "$end")" "$((got - came))" "$((end - got))" "$code" "$who" "$$" "$cmd" >> "$runs"
    [ "$(cut -f1 "$holder" 2>/dev/null)" = "$$" ] && rm -f "$holder"
    echo "e2e-lock: waited $((got - came)) s${held_from:+ ($held_s s of them held for the night)}, ran $((end - got)) s, exit $code ($runs)" >&2
  else
    printf '%s\t-\t%s\t%s\t-\tleft-queue\t%s\t%s\t%s\n' "$(stamp "$came")" "$(stamp "$end")" "$((end - came))" "$who" "$$" "$cmd" >> "$runs"
    [ -n "$ticket" ] && rm -f "$ticket"
    echo "e2e-lock: left the queue after $((end - came)) s without the lock${held_from:+ ($held_s s of them held for the night)} ($runs)" >&2
  fi
  exit "$code"
}
trap finish EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

# Into the queue: the file is locked before it has its name there, so no other waiter takes it for a dead one's.
ms=$(date +%s%N)
case $ms in *N) ms=${came}000 ;; *) ms=${ms:0:13} ;; esac
new=$queue/.new-$$
printf '%s\t%s\t%s\t%s\n' "$$" "$came" "$who" "$cmd" > "$new" || exit 69
exec 8< "$new"
flock -n 8 || exit 69
ticket=$queue/$ms-$$
[ "$nightly" = 1 ] && ticket=$ticket-n
mv "$new" "$ticket"
exec 9>> "$lock"

# First in the queue and the lock free: go. Else say who is in front, once and then every minute, and look again
# in half a second. In the night's stretch a run without the mark does not go even so: it is held, and says until
# when; a run with the mark looks only at the marked ones in front of it (the names that end in -n).
said=0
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
  if [ -n "${KE_E2E_LOCK_WAIT:-}" ] && [ $((now - came)) -ge "$KE_E2E_LOCK_WAIT" ]; then
    echo "e2e-lock: no turn within $KE_E2E_LOCK_WAIT s" >&2
    exit 75
  fi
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

got=$(now)
printf '%s\t%s\t%s\t%s\t%s\n' "$$" "$got" "$came" "$who" "$cmd" > "$holder.$$" && mv "$holder.$$" "$holder"
rm -f "$ticket"
exec 8<&-
[ "$got" = "$came" ] || echo "e2e-lock: the turn has come after $((got - came)) s" >&2

KE_E2E_LOCK_HELD=$$ "$@" 9>&-
exit $?
