#!/bin/sh
# Usage: run.sh <serial> <package/activity> <log> <holdMs> <query>...   Holds a finger at the middle of the screen on each variant of the probe page.
E=$1; APP=$2; LOG=$3; HOLD=$4; shift 4
HERE=$(cd "$(dirname "$0")" && pwd)
rm -f "$LOG"
python3 -I "$HERE/serve.py" "$HERE/probe" 8338 "$LOG" &
PID=$!
sleep 1
for q in "$@"; do
  adb -s $E shell "am start -n '$APP' -a android.intent.action.VIEW -d 'http://localhost:8338/index.html?$q'" >/dev/null 2>&1
  sleep 4
  (adb -s $E shell input swipe 540 1200 540 1200 $HOLD &)
  sleep 2
  adb -s $E exec-out screencap -p > "$HERE/shot-$(echo "$q" | tr '&=' '__')-during.png"
  sleep $(( HOLD / 1000 + 1 ))
  adb -s $E shell input keyevent KEYCODE_BACK
  sleep 1
done
kill $PID; wait $PID 2>/dev/null
python3 -I -c "
import json,sys
for l in open(sys.argv[1]):
    d=json.loads(l)
    print(d['v'].ljust(14), str(d['ms']).rjust(6), str(d['sinceDown']).rjust(6), d['event'].ljust(16), d['type'], 'cancelable' if d['cancelable'] else '', 'prevented' if d['prevented'] else '', d['target'], 'sel=%d'%d['sel'], d.get('selType'))
" "$LOG"
