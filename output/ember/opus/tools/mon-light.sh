#!/bin/bash
# light: one git call a minute, idle check of three helpers every 4 minutes
cd /Users/danielfugere/projects/harness-hub-ember || exit 1
h=$(git rev-parse HEAD); n=0
idle=" "
while true; do
  c=$(git rev-parse HEAD 2>/dev/null) || c=$h
  [ "$c" != "$h" ] && { git log --format='COMMIT %h %s' "$h..$c" | cut -c1-140; h=$c; }
  n=$((n+1))
  if [ $((n % 4)) = 0 ]; then for s in auto-yghv0t-r4127 hub-neon-builder hub-neon-code hub-neon-backend; do
    if ! tmux has-session -t "=$s" 2>/dev/null; then case "$idle" in *" gone-$s "*) ;; *) echo "GONE $s"; idle="$idle""gone-$s ";; esac; continue; fi
    if tmux capture-pane -p -t "$s" | grep -q 'esc to cancel'; then idle="${idle/ $s / }"; else case "$idle" in *" $s "*) ;; *) echo "IDLE $s"; idle="$idle$s ";; esac; fi
  done; fi
  sleep 60
done
