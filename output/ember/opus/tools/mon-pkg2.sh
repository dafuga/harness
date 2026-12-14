#!/bin/bash
last=""
while true; do
  r=$(ssh -o BatchMode=yes -o ConnectTimeout=8 harbor-mbp-2 'D=/tmp/preview-artifacts/v13-live1-candidate; [ -d $D ] && echo "PACKAGE FOLDER EXISTS"; [ -d $D/cloudflare ] && echo "CLOUDFLARE BUILD EXISTS"; [ -f $D/DEPLOY.md ] && echo "DEPLOY.md WRITTEN"; ps -Ao command | grep -E "^(/[^ ]*/)?bun (run )?output/ember/opus/[b]uild-v7-preview" >/dev/null && echo "RUNNING package"; ps -Ao command | grep -E "^(/[^ ]*/)?node .*[p]laywright.* test .*first-real-page" >/dev/null && echo "RUNNING browser test"; true' 2>/dev/null) || r="$last"
  comm -13 <(echo "$last" | sort) <(echo "$r" | sort) | grep -v '^$'
  comm -23 <(echo "$last" | sort) <(echo "$r" | sort) | grep '^RUNNING' | sed 's/^RUNNING/ENDED/'
  last="$r"; sleep 25
done
