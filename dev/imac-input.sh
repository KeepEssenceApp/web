#!/usr/bin/env bash
# The one way to send keys or the mouse on imac (web#517). imac is also a desk somebody works at: a key sent
# without a display, or to :0, lands in the window that person is typing in (it happened once, internal-qa#227:
# an `xdotool key Escape` with no display). The runs that need a real key or a real click do it on a virtual
# display, and that display is :98, always. This script is in front of every such command and looks before it
# lets anything go:
#
#   DISPLAY=:98 bash dev/imac-input.sh xdotool key Escape
#   DISPLAY=:98 bash dev/imac-input.sh xte 'mousemove 10 10' 'mouseclick 1'
#
#   - DISPLAY has to be `:98` or `:98.0`, letter for letter. Not set, empty, `:0`, `:98.1`, `localhost:98`,
#     `unix:98`, `:098`, a space before or after: it leaves with 77 and starts nothing. It does not set DISPLAY
#     for the caller: a caller that forgot it is told so, here, and not helped past it.
#   - The command has to be `xdotool` or `xte`, by that bare name (found on PATH). These two send to the display
#     DISPLAY names. Anything else leaves with 64 and starts nothing: `ydotool` and `wtype` do not look at DISPLAY
#     at all (they send to the machine's own input, the real desk), and a path, `env`, `sh -c` are ways around
#     the name.
#   - `xte -x <display>` names a display of its own, over DISPLAY: left with 64, nothing started.
#   - Past that, the command is run as it was given, and its exit code is this script's.
#
# And the other half of a run on this machine (web#517): the browser is not to reach the real site. The argument
# that keeps it from it is printed by
#
#   bash dev/imac-input.sh --host-rules
#
# as one line, one argument for Chromium: put it as "$(bash dev/imac-input.sh --host-rules)" among the browser's
# arguments, so that no script carries a copy of it that somebody has to remember. This needs no DISPLAY.
# The names of the real site are made not to resolve at all (~NOTFOUND). They are not mapped to 127.0.0.1: on
# imac something that is not KeepEssence listens on 0.0.0.0:80, and http://keepessence.app would reach that.
#
# It starts no display and no browser. Its drill, with stand-ins for the tools: dev/imac-input-drill.sh.
# docs/e2e-lock.md, "在 imac 上发键鼠", says the rule and how a script outside this repository takes it.
set -u

me=imac-input

if [ "${1-}" = "--host-rules" ]; then
  [ "$#" -eq 1 ] || { echo "$me: --host-rules takes nothing after it" >&2; exit 64; }
  printf '%s\n' '--host-resolver-rules=MAP keepessence.app ~NOTFOUND, MAP *.keepessence.app ~NOTFOUND'
  exit 0
fi

# The display first: before the command is even looked at.
case "${DISPLAY-}" in
  :98 | :98.0) ;;
  *)
    if [ -z "${DISPLAY+set}" ]; then seen="not set"; else seen="'$DISPLAY'"; fi
    echo "$me: DISPLAY is $seen. Keys and the mouse go to the virtual display :98 only (DISPLAY=:98 or :98.0). Nothing was sent." >&2
    exit 77
    ;;
esac

if [ "$#" -eq 0 ]; then
  echo "$me: no command. DISPLAY=:98 bash dev/imac-input.sh xdotool|xte <its arguments>" >&2
  exit 64
fi

case "$1" in
  xdotool) ;;
  xte)
    for argument in "${@:2}"; do
      case "$argument" in
        -x | -x*)
          echo "$me: xte -x names a display of its own, over DISPLAY. Leave it out. Nothing was sent." >&2
          exit 64
          ;;
      esac
    done
    ;;
  *)
    echo "$me: '$1' is not xdotool or xte (by that bare name). Nothing was sent." >&2
    exit 64
    ;;
esac

exec "$@"
