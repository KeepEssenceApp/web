#!/bin/zsh
# web#137, simulator check (iOS Safari): does the browser report the page coming back from another app, and does Today
# then show what was saved meanwhile, without being loaded again. Everything is local: a fake core of its own on 8839
# with the fixed build, a simulator of its own. Usage: run-sim.sh <simulator udid>
set -u
UDID=$1
SIM=~/.codync/bots/b8ef8eb2-1e92-4b1a-a094-b9f4b26f1a93/workspace/ke-web-137-b9/sim
SHOTS=$SIM/shots
BASE=http://127.0.0.1:8839
: > $SIM/events.log
: > $SIM/steps.log
say() { echo "$(date -u +%H:%M:%SZ)  $*" | tee -a $SIM/steps.log; }
shot() { xcrun simctl io $UDID screenshot --type=png "$SHOTS/$1.png" >/dev/null 2>&1 && say "shot $1"; }
# The requests for Today's list the fake core has had so far (limit=100 ones: the app's).
lists() { curl -s $BASE/__test/state | python3 -c 'import json,sys; print(len([r for r in json.load(sys.stdin)["item_list_requests"] if r["limit"]=="100"]))'; }

cd $SIM/web || exit 2
PORT=8839 node dev/fake-core.mjs > $SIM/fake-8839.log 2>&1 &
FAKE_PID=$!
node $SIM/log-server.mjs $SIM/events.log &
LOGGER_PID=$!
trap 'kill $FAKE_PID $LOGGER_PID 2>/dev/null' EXIT
for i in {1..20}; do curl -sf $BASE/v1/meta >/dev/null && break; sleep 0.5; done

# ---- A. which events Safari reports when it goes behind another app and comes back
say "A: events page"
xcrun simctl openurl $UDID $BASE/sim-events.html
sleep 8; shot a1-events-open
xcrun simctl launch $UDID com.apple.Preferences >/dev/null; say "A: Settings in front"
sleep 5
xcrun simctl launch $UDID com.apple.mobilesafari >/dev/null; say "A: Safari in front again"
sleep 5; shot a2-events-back

# ---- B. the app: Today with nothing waiting, a save from elsewhere, coming back
say "B: list of 2 analyses, nothing waiting"
curl -s -X POST $BASE/__test/today-list -H 'content-type: application/json' -d '{"analysed":2,"waiting":0,"handled":false}' >/dev/null
xcrun simctl openurl $UDID $BASE/sim-signin.html
sleep 10; shot b1-today-open
say "B: list requests after opening: $(lists)"
sleep 20
say "B: list requests after 20 s in front: $(lists)"
xcrun simctl launch $UDID com.apple.Preferences >/dev/null; say "B: Settings in front"
sleep 4
# The "other app": a second device of the same account saves a link.
CRED=$(curl -s -X POST $BASE/v1/auth/sessions -H 'content-type: application/json' -d '{"email":"reader@example.com","code":"246810","device_name":"another app","client":"shortcut","timezone":"Asia/Shanghai"}' | python3 -c 'import json,sys; print(json.load(sys.stdin)["credential"])')
curl -s -X POST $BASE/v1/items -H "authorization: Bearer $CRED" -H 'content-type: application/json' -H "Idempotency-Key: sim-137-$(date +%s)" -d '{"kind":"link","url":"https://example.org/web-137-saved-from-another-app"}' | tee -a $SIM/steps.log; echo >> $SIM/steps.log
sleep 6
say "B: list requests while behind Settings, after the save: $(lists)"
xcrun simctl launch $UDID com.apple.mobilesafari >/dev/null; say "B: Safari in front again"
sleep 6; shot b2-today-back
say "B: list requests after coming back: $(lists)"

# ---- C. coming back when the core cannot be reached: the fake core is stopped while Safari is behind
# First make the list one in which nothing waits again (the item just saved is analysed), and let the page see it.
curl -s -X POST $BASE/__test/analyse -H 'content-type: application/json' -d '{}' >/dev/null
sleep 20; shot c1-nothing-waiting
say "C: list requests before going behind: $(lists)"
xcrun simctl launch $UDID com.apple.Preferences >/dev/null; say "C: Settings in front"
sleep 4
kill $FAKE_PID 2>/dev/null; sleep 1; say "C: fake core stopped (listeners left on 8839: $(lsof -nP -iTCP:8839 -sTCP:LISTEN | grep -c LISTEN))"
xcrun simctl launch $UDID com.apple.mobilesafari >/dev/null; say "C: Safari in front again, core unreachable"
sleep 3; shot c2-back-core-unreachable-3s
sleep 6; shot c3-back-core-unreachable-9s
say "done"
