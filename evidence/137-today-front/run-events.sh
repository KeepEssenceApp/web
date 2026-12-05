#!/bin/zsh
# web#137, simulator check, part A alone: which events iOS Safari reports when it goes behind another app and comes back.
set -u
UDID=$1
SIM=~/.codync/bots/b8ef8eb2-1e92-4b1a-a094-b9f4b26f1a93/workspace/ke-web-137-b9/sim
: > $SIM/events.log
cd $SIM/web || exit 2
PORT=8839 node dev/fake-core.mjs > $SIM/fake-8839.log 2>&1 &
FAKE_PID=$!
node $SIM/log-server.mjs $SIM/events.log &
LOGGER_PID=$!
trap 'kill $FAKE_PID $LOGGER_PID 2>/dev/null' EXIT
for i in {1..20}; do curl -sf http://127.0.0.1:8839/v1/meta >/dev/null && break; sleep 0.5; done
mark() { echo "$(date -u +%Y-%m-%dT%H:%M:%S.000Z)  ---- $*" >> $SIM/events.log; }
xcrun simctl openurl $UDID http://127.0.0.1:8839/sim-events.html
sleep 8; mark "Settings is brought to the front"
xcrun simctl launch $UDID com.apple.Preferences >/dev/null
sleep 6; mark "Safari is brought to the front again"
xcrun simctl launch $UDID com.apple.mobilesafari >/dev/null
sleep 6; mark "Settings is brought to the front, second time"
xcrun simctl launch $UDID com.apple.Preferences >/dev/null
sleep 6; mark "Safari is brought to the front again, second time"
xcrun simctl launch $UDID com.apple.mobilesafari >/dev/null
sleep 6
xcrun simctl io $UDID screenshot --type=png $SIM/shots/a3-events-after.png >/dev/null 2>&1
