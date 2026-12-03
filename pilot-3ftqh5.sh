#!/usr/bin/env bash
# Phase 0 pilot (tracker 3ftqh5): build HubRemindersPage on this computer.
# usage: bash pilot-3ftqh5.sh <computer-name> <parts-in-flight>
set -euo pipefail
NAME=${1:?computer name}
PARTS=${2:?parts in flight}
BUDGET=${PILOT_BUDGET_USD:-5}
ROOT=$(git rev-parse --show-toplevel)
cd "$ROOT"
OUT="$ROOT/.cache/pilot-3ftqh5"
mkdir -p "$OUT/bin"
git config user.name >/dev/null || git config user.name "Harness Pilot"
git config user.email >/dev/null || git config user.email "harness-pilot@users.noreply.github.com"
git fetch -q origin design/ex5yh1-hub-drawn-pages
bun install --frozen-lockfile >"$OUT/install.log" 2>&1
REAL=$(command -v tracker)
printf '#!/usr/bin/env bash\ncase "${1:-}" in note|claim) exit 0;; esac\nexec "%s" "$@"\n' "$REAL" >"$OUT/bin/tracker"
chmod +x "$OUT/bin/tracker"
cat >"$OUT/fingerprint.mjs" <<'JS'
import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(
	'<span id="s" style="font:16px Inter,sans-serif">The quick brown fox 0123456789</span>' +
		'<br><span id="f" style="font:16px sans-serif">The quick brown fox 0123456789</span>'
);
const seen = await page.evaluate(() => {
	const width = (id) => document.getElementById(id).getBoundingClientRect().width;
	return { inter: width('s') !== width('f'), width: width('s'), fallbackWidth: width('f') };
});
console.log(JSON.stringify({ chromium: browser.version(), ...seen }));
await browser.close();
JS
cp "$OUT/fingerprint.mjs" "$ROOT/.pilot-fingerprint.mjs"
FINGERPRINT=$(bun "$ROOT/.pilot-fingerprint.mjs" 2>&1 | tail -1 || true)
rm -f "$ROOT/.pilot-fingerprint.mjs"
THREADS=$(getconf _NPROCESSORS_ONLN)
LOAD=$(uptime | sed 's/.*load average[s]*: *//')
START=$(date +%s)
set +e
PATH="$OUT/bin:$PATH" HARNESS_ANALYTICS_DISABLED=1 bun run src/cli/index.ts build page HubRemindersPage \
	--target 'packages/hub/src/routes/reminders/+page.svelte' \
	--from 3ftqh5bz1w --budget-usd "$BUDGET" --model claude-haiku-5-5 --intelligence medium \
	--concurrency "$PARTS" >"$OUT/build.log" 2>&1
CODE=$?
set -e
END=$(date +%s)
git push -q -f origin "HEAD:refs/heads/pilot/3ftqh5-built-$NAME" || true
git push -q -f origin "build/3ftqh5bz1w:refs/heads/pilot/3ftqh5-receipt-$NAME" || true
STATUS=$(grep -o '"status": *"[^"]*"' "$OUT/build.log" | tail -1 | tr -d ' "' || true)
echo "PILOT RESULT computer=$NAME $STATUS parts=$PARTS threads=$THREADS load_before=\"$LOAD\" seconds=$((END - START)) exit=$CODE fingerprint=$FINGERPRINT"
tail -5 "$OUT/build.log"
