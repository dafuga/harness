// @harness-uid u_7wvkbs7w5o
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { dictationBinary } from '../../src/lib/development-tooling/speech-dictation/dictationChannels';

const info = join(import.meta.dirname, 'macSpeechInfo.plist');
export const macDictationEntitlements = join(import.meta.dirname, 'macSpeechEntitlements.plist');

export function macDictationBundleId(): string {
	return plistValue('CFBundleIdentifier');
}

/** Give both the responsible app and its dedicated executable the same permission explanations. */
export function stageMacDictation(app: string): void {
	const plist = join(app, 'Contents/Info.plist');
	for (const key of ['NSMicrophoneUsageDescription', 'NSSpeechRecognitionUsageDescription'])
		execFileSync('/usr/libexec/PlistBuddy', [
			'-c',
			`Add :${key} string "${plistValue(key)}"`,
			plist
		]);

	execFileSync('/usr/bin/xcrun', [
		'swiftc',
		'-O',
		'-swift-version',
		'5',
		'-target',
		`${process.arch === 'arm64' ? 'arm64' : 'x86_64'}-apple-macos13.0`,
		join(import.meta.dirname, 'main.swift'),
		join(import.meta.dirname, '../../ios/App/App/Dictation/AppleDictation.swift'),
		'-Xlinker',
		'-sectcreate',
		'-Xlinker',
		'__TEXT',
		'-Xlinker',
		'__info_plist',
		'-Xlinker',
		info,
		'-o',
		join(app, dictationBinary)
	]);
}

function plistValue(key: string): string {
	return execFileSync('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, info], {
		encoding: 'utf8'
	}).trim();
}
