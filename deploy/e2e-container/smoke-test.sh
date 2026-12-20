#!/usr/bin/env bash
set -euo pipefail

# Smoke-test a built harness-e2e container image:
# verifies non-root UID 10001, bun/node/ffmpeg/ffprobe, Chromium/WebKit/Firefox,
# e2e-gate binary, and e2e-budget-gate binary.
IMAGE="${1:-ghcr.io/dafuga/harness-tester:local}"

engine=(docker)
if [[ "$(hostname -s)" = dcnuc3 ]]; then
 test "$(id -un)" = harness
 engine=(podman --remote=false)
fi
"${engine[@]}" run --rm \
	--entrypoint /bin/sh \
	--cap-drop=ALL \
	--security-opt=no-new-privileges \
	--read-only \
	--tmpfs /tmp:rw,noexec,nosuid,size=512m \
	--shm-size=1g \
	--network=none \
	"${IMAGE}" -eu -c '
		test "$(id -u)" = "10001"
		bun --version
		node --version
		ffmpeg -version | head -n 1
		ffprobe -version | head -n 1
		test -x /usr/local/bin/e2e-gate
		test -x /usr/local/bin/e2e-budget-gate
		test -x /usr/local/bin/harness-tester
		NODE_PATH=/opt/playwright/node_modules node -e "
			const pw = require(\"playwright\");
			(async () => {
				for (const name of [\"chromium\", \"webkit\", \"firefox\"]) {
					const browser = await pw[name].launch({ headless: true });
					const page = await browser.newPage();
					await page.setContent(\"<h1>\" + name + \"-ok</h1>\");
					const text = await page.textContent(\"h1\");
					if (text !== name + \"-ok\") throw new Error(\"Unexpected \" + text);
					await browser.close();
				}
				console.log(\"ALL_BROWSERS_OK\");
			})();
		"
	'
