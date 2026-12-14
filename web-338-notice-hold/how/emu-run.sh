#!/bin/sh
# Usage: emu-run.sh <serial> <label>=<port>...   (cwd: the fix's checkout; main's copy is /tmp/ke-338-main)
E=$1; shift
W=$(cd "$(dirname "$0")" && pwd)
adb -s $E reverse tcp:8837 tcp:8837 >/dev/null
adb -s $E reverse tcp:8838 tcp:8838 >/dev/null
adb -s $E forward tcp:9338 localabstract:chrome_devtools_remote >/dev/null
(cd /tmp/ke-338-main && PORT=8837 exec node dev/fake-core.mjs) > "$W/emu/fake-main.log" 2>&1 &
A=$!
PORT=8838 node dev/fake-core.mjs > "$W/emu/fake-fix.log" 2>&1 &
B=$!
trap 'kill $A $B 2>/dev/null' EXIT
sleep 2
adb -s $E shell input keyevent KEYCODE_WAKEUP
adb -s $E shell am start -n com.android.chrome/com.google.android.apps.chrome.Main >/dev/null 2>&1
sleep 2
for run in "$@"; do
  node "$W/emu-app.mjs" $E "${run#*=}" "${run%%=*}" ${HOLD:-9900} 2>&1 | tail -45
done
