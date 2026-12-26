#!/bin/bash
# inlock.sh: both sets of pictures in one turn of imac's browser lock (web#427, the dark fill read from the token).
# Each checkout is built before the turn. Here each one's own fake core serves its dist on a port of mine; the
# checkout of main is served a second time ("before-again") so that two pictures of the very same build can be laid
# over each other: what differs between those two is the machine, not the change.
R=/home/cheney/code/keepessence-v2
S=$R/web-dark-fill-427/.scratch; O=$S/out
PIDS=()
for pair in "before:$R/web-dark-fill-427-before:8941" "after:$R/web-dark-fill-427:8942" "before-again:$R/web-dark-fill-427-before:8943"; do
  IFS=: read -r label dir port <<<"$pair"
  [ "$(ss -ltnH "sport = :$port" | wc -l)" = 0 ] || { echo "port $port busy"; kill "${PIDS[@]}" 2>/dev/null; exit 3; }
  echo "$(date +%T) $label: $(git -C "$dir" rev-parse HEAD) on $port"
  PORT=$port node "$dir/dev/fake-core.mjs" > "$O-$label-fake.log" 2>&1 & PIDS+=($!)
  for i in $(seq 1 40); do curl -s -o /dev/null "http://127.0.0.1:$port/v1/meta" && break; sleep 0.25; done
done
(cd "$R/web-dark-fill-427" && timeout 540 node "$S/shots-fill.mjs" "$O" before=8941 after=8942 before-again=8943); rc=$?
kill "${PIDS[@]}" 2>/dev/null; wait 2>/dev/null
echo "$(date +%T) end rc=$rc"
exit $rc
