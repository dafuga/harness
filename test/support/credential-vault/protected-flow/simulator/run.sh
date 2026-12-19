#!/bin/bash
# Production addresses only. No policy changes, temporary Workers or owner key export.
set -euo pipefail
umask 077
support=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d /tmp/protected-live.XXXXXXXX)
device=''
matcher=''
finish() {
    if [ -n "$matcher" ]; then kill "$matcher" 2>/dev/null || true; fi
    if [ -n "$device" ]; then
        xcrun simctl shutdown "$device" >/dev/null 2>&1 || true
        xcrun simctl delete "$device"
        echo "Closed disposable Simulator"
    fi
    case "$work" in /tmp/protected-live.????????) rm -rf -- "$work";; esac
}
trap finish EXIT
trap 'exit 130' INT TERM
bun -e "import { ingress } from '$support/../deployed.ts'; await ingress()"
echo 'Production Hub, broker and Duet HTTPS JSON checks passed'
pin=$(cd / && colima ssh -p harness-protected -- sudo -n openssl pkey -in /var/lib/harness-browser/executor-key.pem -pubout -outform DER | python3 -c 'import sys,base64; b=sys.stdin.buffer.read();assert len(b)==91 and b[-65]==4;print(base64.urlsafe_b64encode(b[-65:]).decode().rstrip("="))')
desktop="$PWD/packages/desktop"
export HARNESS_HUB_ORIGIN=https://dafuga-harness.pages.dev
export HARNESS_CLOUD_GRANT_TEST_HOST=harness-tracker-hub-duet-test.danielfugere28.workers.dev
export HARNESS_PRIMARY_BROWSER_PUBLIC_KEY="$pin"
echo 'Building signed iPhone Simulator app'
(cd "$desktop" && bun run ios:build:simulator --release --sync) >"$work/build.log" 2>&1 || {
    grep -E 'error:|Error:|failed|Cannot find' "$work/build.log" | cut -c1-160 | tail -6
    exit 1
}
app="$desktop/.cache/ios/DerivedData/Build/Products/Release-iphonesimulator/App.app"
for key in HarnessHubOrigin HarnessCloudGrantTestHost HarnessPrimaryBrowserPublicKey; do
    case "$key" in
        HarnessHubOrigin) expected="$HARNESS_HUB_ORIGIN";;
        HarnessCloudGrantTestHost) expected="$HARNESS_CLOUD_GRANT_TEST_HOST";;
        HarnessPrimaryBrowserPublicKey) expected="$pin";;
    esac
    [ "$(/usr/libexec/PlistBuddy -c "Print $key" "$app/Info.plist")" = "$expected" ] || {
        echo "Wrong app binding $key"; exit 1;
    }
done
cp "$support/Flow.swift" "$work/"
cd "$work"
ruby "$support/project.rb"
device=$(xcrun simctl create "Harness protected live $$" com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro com.apple.CoreSimulator.SimRuntime.iOS-26-5)
xcrun simctl boot "$device"
xcrun simctl bootstatus "$device" >/dev/null
xcrun simctl install "$device" "$app"
bash "$support/probe.sh" "$support" "$device"
notify() { xcrun simctl spawn "$device" notifyutil "$@"; }
event=com.apple.BiometricKit.enrollmentChanged
notify -s "$event" 1 -p "$event"
(
    for step in face-id-enrolled approve-profile; do
        until grep -q "PHONE_STEP $step" ui.log 2>/dev/null; do sleep 1; done
        for i in 1 2 3 4; do
            sleep 1
            notify -p com.apple.BiometricKit_Sim.pearl.match
        done
    done
) &
matcher=$!
rc=0
xcodebuild test -project Proof.xcodeproj -scheme Proof -destination "platform=iOS Simulator,id=$device" \
    -derivedDataPath "$work/tests" -parallel-testing-enabled NO -jobs 1 -test-timeouts-enabled YES \
    -maximum-test-execution-time-allowance 120 >ui.log 2>&1 || rc=$?
grep -oE 'PHONE_STEP [a-z-]+|TEST (SUCCEEDED|FAILED)' ui.log || true
if [ "$rc" -ne 0 ]; then echo 'Live approval gate failed. Hold the card.'; exit 1; fi
grep -q 'PHONE_STEP face-id-matched' ui.log
grep -q 'PHONE_STEP locked' ui.log
