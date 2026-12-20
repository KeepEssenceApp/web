#!/usr/bin/env bash
# The drill of dev/imac-input.sh (web#517). No browser, no display, and no key or click is sent anywhere: the
# tools are stand-ins of the drill's own, in a temporary directory put first on PATH, that only write down that
# they were called (as which tool, with which DISPLAY, with which arguments). The drill looks at two things, the
# exit code and whether a stand-in was called. `check` of ci.yml runs it. Under a second.
#
#   bash dev/imac-input-drill.sh
#
# Before anything it makes sure that `xdotool`, `xte`, `ydotool` and `wtype` on PATH are its stand-ins, and stops
# if one is not: a drill of a broken script must not reach a real tool on a machine with a desk. And the
# arguments it gives are ones that read and send nothing (`getmouselocation`), for the same reason.
#
# It holds:
#   1. DISPLAY=:0: left with 77, no stand-in called (the case of web#517);
#   2. DISPLAY not set, empty, and every other writing that is not `:98` or `:98.0` (`:0.0`, `:1`, `:99`, `:980`,
#      `:098`, `:98.1`, `:98.`, `:98.00`, `localhost:98`, `imac:98`, `unix:98`, `:98` with a space or a line
#      break before or after): 77, no stand-in called; and the same for `xte`;
#   3. DISPLAY=:98 and :98.0: the stand-in is called once, with that DISPLAY and the arguments as given (one with
#      a space in it stays one), and its exit code comes back (0, and 7);
#   4. no command, a tool that is not xdotool or xte (`ydotool`, `wtype`), and the ways around the name (a path
#      to the tool, `env xdotool`, `bash -c`): 64, no stand-in called, with DISPLAY=:98;
#   5. `xte -x :0` and `xte -x:0` with DISPLAY=:98: 64, no stand-in called;
#   6. `--host-rules` prints the one argument, letter for letter (the names of the real site to ~NOTFOUND, and
#      no 127.0.0.1 in it: web#517's follow-up), with no DISPLAY and with DISPLAY=:0, and calls nothing; with
#      something after it, 64.
set -u

here=$(cd "$(dirname "$0")" && pwd)
script="$here/imac-input.sh"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
stand_ins="$work/bin"
calls="$work/calls"
mkdir "$stand_ins"
for tool in xdotool xte ydotool wtype; do
  cat > "$stand_ins/$tool" <<'STAND_IN'
#!/usr/bin/env bash
{ printf '%s\t%s\t' "$(basename "$0")" "${DISPLAY-<not set>}"; printf '%q ' "$@"; printf '\n'; } >> "$KE_INPUT_DRILL_CALLS"
exit "${KE_INPUT_DRILL_EXIT:-0}"
STAND_IN
  chmod +x "$stand_ins/$tool"
done
export KE_INPUT_DRILL_CALLS="$calls"
PATH="$stand_ins:$PATH"
export PATH
for tool in xdotool xte ydotool wtype; do
  if [ "$(command -v "$tool")" != "$stand_ins/$tool" ]; then
    echo "STOPPED: $tool on PATH is $(command -v "$tool"), not the drill's stand-in. Nothing was run." >&2
    exit 2
  fi
done

red=0
held=0
say_red() { red=$((red + 1)); echo "RED: $*"; }

# run <what> <code expected> <calls expected> <DISPLAY, or `-` for not set> <arguments of the script...>
# Runs the script once, with a fresh record of calls; holds the exit code and the number of calls.
run() {
  local what=$1 code_expected=$2 calls_expected=$3 display=$4 code called
  shift 4
  : > "$calls"
  if [ "$display" = "-" ]; then
    (unset DISPLAY; bash "$script" "$@") > "$work/out" 2> "$work/err"
  else
    DISPLAY="$display" bash "$script" "$@" > "$work/out" 2> "$work/err"
  fi
  code=$?
  called=$(wc -l < "$calls")
  if [ "$code" -eq "$code_expected" ] && [ "$called" -eq "$calls_expected" ]; then
    held=$((held + 1))
    echo "ok: $what: exit $code, stand-ins called $called"
  else
    say_red "$what: exit $code (expected $code_expected), stand-ins called $called (expected $calls_expected)"
    sed 's/^/    called: /' "$calls"
    sed 's/^/    stderr: /' "$work/err"
  fi
}

# also <what> <command...>: one more thing held about the run just made.
also() {
  local what=$1
  shift
  if "$@"; then held=$((held + 1)); echo "ok: $what"; else say_red "$what"; fi
}

not() { ! "$@"; }

echo "1. DISPLAY=:0"
run "DISPLAY=:0, xdotool" 77 0 ":0" xdotool getmouselocation
also "it says that nothing was sent" grep -q "Nothing was sent" "$work/err"

echo "2. every other DISPLAY that is not :98 or :98.0"
run "DISPLAY not set, xdotool" 77 0 "-" xdotool getmouselocation
also "it says that DISPLAY is not set" grep -q "DISPLAY is not set" "$work/err"
for display in "" ":0.0" ":1" ":99" ":980" ":098" ":98.1" ":98." ":98.00" "localhost:98" "imac:98" "unix:98" " :98" ":98 " $':98\n' $'\n:98' ":98.0 "; do
  run "DISPLAY='$display', xdotool" 77 0 "$display" xdotool getmouselocation
done
run "DISPLAY=:0, xte" 77 0 ":0" xte "mousermove 0 0"
run "DISPLAY not set, xte" 77 0 "-" xte "mousermove 0 0"
run "DISPLAY=:0, no command" 77 0 ":0"

echo "3. DISPLAY=:98 and :98.0"
for display in ":98" ":98.0"; do
  run "DISPLAY=$display, xdotool" 0 1 "$display" xdotool getmouselocation --shell "one argument"
  also "the stand-in had DISPLAY=$display and the arguments as given" \
    grep -qxF "xdotool	$display	getmouselocation --shell one\\ argument " "$calls"
  run "DISPLAY=$display, xte" 0 1 "$display" xte "mousermove 0 0"
  also "the stand-in had DISPLAY=$display and the one argument" grep -qxF "xte	$display	mousermove\\ 0\\ 0 " "$calls"
done
export KE_INPUT_DRILL_EXIT=7
run "DISPLAY=:98, the tool leaves with 7" 7 1 ":98" xdotool getmouselocation
unset KE_INPUT_DRILL_EXIT

echo "4. not xdotool or xte, with DISPLAY=:98"
run "no command" 64 0 ":98"
run "ydotool" 64 0 ":98" ydotool mousemove 0 0
run "wtype" 64 0 ":98" wtype ""
run "a path to the tool" 64 0 ":98" "$stand_ins/xdotool" getmouselocation
run "env xdotool" 64 0 ":98" env xdotool getmouselocation
run "bash -c" 64 0 ":98" bash -c "xdotool getmouselocation"

echo "5. xte with a display of its own"
run "xte -x :0" 64 0 ":98" xte -x ":0" "mousermove 0 0"
run "xte -x:0" 64 0 ":98" xte "-x:0" "mousermove 0 0"

echo "6. --host-rules"
rules='--host-resolver-rules=MAP keepessence.app ~NOTFOUND, MAP *.keepessence.app ~NOTFOUND'
run "--host-rules, DISPLAY not set" 0 0 "-" --host-rules
also "it printed the one argument" test "$(cat "$work/out")" = "$rules"
run "--host-rules, DISPLAY=:0" 0 0 ":0" --host-rules
also "it printed the one argument" test "$(cat "$work/out")" = "$rules"
also "nothing in it is mapped to 127.0.0.1" not grep -q "127\.0\.0\.1" "$work/out"
also "it is one line" test "$(wc -l < "$work/out")" -eq 1
run "--host-rules with something after it" 64 0 ":98" --host-rules xdotool getmouselocation

echo
if [ "$red" -gt 0 ]; then
  echo "RED: $red not held ($held held)"
  exit 1
fi
echo "GREEN: $held held, no key and no click sent anywhere"
