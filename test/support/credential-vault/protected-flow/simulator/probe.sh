#!/bin/bash
set -euo pipefail
sdk=$(xcrun --sdk iphonesimulator --show-sdk-path)
mkdir Probe.app
xcrun swiftc -parse-as-library -target "$(uname -m)-apple-ios17.0-simulator" -sdk "$sdk" "$1/Biometry.swift" -o Probe.app/Probe
plutil -create xml1 Probe.app/Info.plist
field() { plutil -insert "$1" -string "$2" Probe.app/Info.plist; }
field CFBundleIdentifier com.harness.SimBiometry
field CFBundleExecutable Probe
field CFBundlePackageType APPL
field CFBundleName Probe
field CFBundleVersion 1
field CFBundleShortVersionString 1.0
field NSFaceIDUsageDescription "Check simulated Face ID without a Harness session"
codesign -s - --force Probe.app
xcrun simctl install "$2" Probe.app
