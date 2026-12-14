#!/bin/zsh
# send.sh session file ; confirms that the text shows up in the pane (line breaks ignored), never resends by itself
b="mm$1"; k=$(head -1 "$2" | tr -d ' \n' | cut -c1-70)
tmux load-buffer -b "$b" "$2" && tmux paste-buffer -p -d -b "$b" -t "$1" && sleep 1.5 && tmux send-keys -t "$1" Enter && sleep 1 && tmux send-keys -t "$1" M-m || { echo "NOT SENT $1"; exit 1; }
for i in 1 2 3 4 5 6 7 8; do tmux capture-pane -p -J -S -400 -t "$1" | tr -d ' \n' | grep -qF -- "$k" && exit 0; sleep 1; done
echo "UNCONFIRMED $1: $2"; exit 2
