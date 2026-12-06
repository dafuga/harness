import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { iosAppBuildCommand, iosAppStandIns } from '../scripts/check-ios-app-build';
import { iosListingOnly, iosProject } from '../scripts/shared-checks/checkIosProject';
import { createTempDirectorySync } from './support/temporary';

const folders: string[] = [];

afterEach(() => {
	for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

describe('which project changes only list Swift files', () => {
	const real = readFileSync(iosProject, 'utf8');
	const lines = real.split('\n').filter((line) => line.includes('RemoteCache.swift'));

	test('every line that lists a real file qualifies', () => {
		expect(lines.length).toBeGreaterThanOrEqual(4);
		const without = real
			.split('\n')
			.filter((line) => !lines.includes(line))
			.join('\n');
		expect(iosListingOnly({ before: without, after: real })).toBe(true);
		expect(iosListingOnly({ before: real, after: without })).toBe(true);
	});

	test.each([
		'\t\t\t\tCODE_SIGN_ENTITLEMENTS = App/Other.entitlements;',
		'\t\tAA /* A.swift in Sources */ = {isa = PBXBuildFile; fileRef = BB /* A.swift */; settings = {COMPILER_FLAGS = "-w"; }; };',
		'\t\t\t\tAA /* PrivacyInfo.xcprivacy in Resources */,'
	])('%s does not qualify', (line) => {
		expect(iosListingOnly({ before: real, after: `${real}\n${line}` })).toBe(false);
	});

	test('settings that change places beside a listing change do not qualify', () => {
		const settings = ['CODE_SIGN_STYLE = Manual;', 'CODE_SIGN_STYLE = Automatic;'];
		const file = 'AA11 /* New.swift */,';
		const before = settings.join('\n');
		const after = [file, ...[...settings].reverse()].join('\n');
		expect(iosListingOnly({ before, after })).toBe(false);
		expect(iosListingOnly({ before, after: [file, ...settings].join('\n') })).toBe(true);
	});

	test('an unchanged, new or removed project does not qualify', () => {
		expect(iosListingOnly({ before: real, after: real })).toBe(false);
		expect(iosListingOnly({ before: '', after: real })).toBe(false);
		expect(iosListingOnly({ before: real, after: '' })).toBe(false);
	});
});

describe('the unsigned app build', () => {
	test('names no identity, team or device', () => {
		const command = iosAppBuildCommand('Release');
		expect(command).toContain('CODE_SIGNING_ALLOWED=NO');
		expect(command).toContain('iphonesimulator');
		expect(command.join(' ')).not.toMatch(/DEVELOPMENT_TEAM|CODE_SIGN_IDENTITY|Provisioning/);
	});

	test('stands in only for missing generated files, and removes only what the build made', () => {
		const project = createTempDirectorySync('harness-ios-app-build-');
		folders.push(project);
		const folder = join(project, 'App');
		mkdirSync(folder);
		writeFileSync(join(folder, 'config.xml'), 'the real one\n');
		const remove = iosAppStandIns(folder);
		expect(readdirSync(folder).sort()).toEqual(['capacitor.config.json', 'config.xml', 'public']);
		expect(readFileSync(join(folder, 'config.xml'), 'utf8')).toBe('the real one\n');
		mkdirSync(join(project, 'swift-generated-sources'));
		writeFileSync(join(project, 'swift-generated-sources/macro.swift'), '// generated\n');
		remove();
		expect(readdirSync(project)).toEqual(['App']);
		expect(readdirSync(folder)).toEqual(['config.xml']);
		expect(existsSync(join(folder, 'config.xml'))).toBe(true);
	});
});
