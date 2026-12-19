#!/bin/bash
# Production addresses only. No policy changes, temporary Workers or owner key export.
set -euo pipefail
umask 077
support=$(cd "$(dirname "$0")" && pwd)
work=$1
device=''
matcher=''
finish() {
    if [ -n "$matcher" ]; then kill "$matcher" 2>/dev/null || true; fi
    if [ -n "$device" ]; then
        xcrun simctl shutdown "$device" >/dev/null 2>&1 || true
        xcrun simctl delete "$device"
        echo "Closed disposable Simulator"
    fi
 }
trap finish EXIT
trap 'exit 130' INT TERM
pin=$HARNESS_PRIMARY_BROWSER_PUBLIC_KEY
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
sed "s/PROFILE_ID/$PROFILE_RUN/g" "$support/Flow.swift" >"$work/Flow.swift"
cd "$work"
ruby "$support/project.rb"
device=$(xcrun simctl create "Harness protected live $$" com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro com.apple.CoreSimulator.SimRuntime.iOS-26-5)
xcrun simctl boot "$device"
xcrun simctl bootstatus "$device" >/dev/null
xcrun simctl install "$device" "$app"
echo "$(xcrun simctl get_app_container "$device" com.dafuga.harness data)/Documents" >docs
bash "$support/probe.sh" "$support" "$device"
notify() { xcrun simctl spawn "$device" notifyutil "$@"; }
event=com.apple.BiometricKit.enrollmentChanged
notify -s "$event" 1 -p "$event"
(
    until grep -q "PHONE_STEP face-id-enrolled" ui.log 2>/dev/null; do sleep 1; done
    while sleep 1; do notify -p com.apple.BiometricKit_Sim.pearl.match || break; done
) &
matcher=$!
rc=0
xcodebuild test -project Proof.xcodeproj -scheme Proof -destination "platform=iOS Simulator,id=$device" \
    -derivedDataPath "$work/tests" -collect-test-diagnostics never -parallel-testing-enabled NO -jobs 1 -test-timeouts-enabled YES \
    -maximum-test-execution-time-allowance 210 >ui.log 2>&1 || rc=$?
if [ -f "$(cat docs)/profile-stage" ]; then grep -E "^[a-z0-9-]{1,24}$" "$(cat docs)/profile-stage" || true; echo; fi
if [ -f "$(cat docs)/cloud-stage" ]; then grep -E "^cloud-[0-9]{3}-rows--?[0-9]+$" "$(cat docs)/cloud-stage" || true; echo; fi
if [ -f "$(cat docs)/cloud-poll" ]; then grep -E "^[a-zA-Z0-9-]{1,35}$" "$(cat docs)/cloud-poll" || true; echo; fi
grep -oE 'PHONE_STEP [a-z-]+|TEST (SUCCEEDED|FAILED)' ui.log || true
if [ "$rc" -ne 0 ]; then echo 'Live approval gate failed. Hold the card.'; exit 1; fi
grep -q 'PHONE_STEP face-id-matched' ui.log
grep -q 'PHONE_STEP locked' ui.log
grep -q 'PHONE_STEP cloud-approved' ui.log
