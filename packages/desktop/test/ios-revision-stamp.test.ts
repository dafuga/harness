import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../ios/App/App.xcodeproj/project.pbxproj', import.meta.url));
const plistBuddy = '/usr/libexec/PlistBuddy';
const needsMac = process.platform !== 'darwin' || !existsSync('/usr/bin/plutil');
const macReason = 'needs a Mac: requires /usr/bin/plutil';
let directory: string;
let source: string;
let plist: string;

/** The Release-only revision stamp, read from the Xcode project so the test runs that exact script. */
function stampScript(): string {
	const converted = spawnSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', project], {
		encoding: 'utf8'
	});
	expect(converted.status, converted.stderr).toBe(0);
	const { objects } = JSON.parse(converted.stdout);
	const phase = Object.values(objects).find(
		(entry) => (entry as { name?: string }).name === 'Stamp Harness build revision'
	) as { shellScript: string };
	return phase.shellScript;
}

const git = (...args: string[]) =>
	execFileSync('git', args, { cwd: source, encoding: 'utf8' }).trim();

function stamp(configuration: string) {
	return spawnSync('/bin/sh', ['-c', stampScript()], {
		encoding: 'utf8',
		env: {
			PATH: process.env.PATH ?? '',
			CONFIGURATION: configuration,
			SRCROOT: source,
			TARGET_BUILD_DIR: directory,
			INFOPLIST_PATH: 'Info.plist'
		}
	});
}

/** The stamped revision, or null when the bundle has none. */
function revisionOf(): string | null {
	const printed = spawnSync(plistBuddy, ['-c', 'Print :HarnessBuildRevision', plist], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore']
	});
	return printed.status === 0 ? printed.stdout.trim() : null;
}

beforeEach(() => {
	directory = mkdtempSync(join(tmpdir(), 'harness-ios-stamp-'));
	source = mkdtempSync(join(tmpdir(), 'harness-ios-source-'));
	plist = join(directory, 'Info.plist');
	writeFileSync(
		plist,
		'<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>CFBundleName</key><string>Harness</string></dict></plist>\n'
	);
	execFileSync('git', ['init', '--quiet'], { cwd: source });
	git('config', 'user.email', 'stamp@example.invalid');
	git('config', 'user.name', 'Stamp Test');
	writeFileSync(join(source, 'tracked.txt'), 'one\n');
	git('add', 'tracked.txt');
	git('commit', '--quiet', '-m', 'initial');
});

afterEach(() => {
	rmSync(directory, { recursive: true, force: true });
	rmSync(source, { recursive: true, force: true });
});

test('a Debug build does not stamp the bundle (needs a Mac)', (ctx) => {
	if (needsMac) ctx.skip(macReason);
	expect(stamp('Debug').status).toBe(0);
	expect(revisionOf()).toBeNull();
});

test('a Release build stamps the exact commit (needs a Mac)', (ctx) => {
	if (needsMac) ctx.skip(macReason);
	const result = stamp('Release');
	expect(result.stderr).toBe('');
	expect(result.status).toBe(0);
	expect(revisionOf()).toBe(git('rev-parse', 'HEAD'));
});

test('a Release build refuses a modified tracked file (needs a Mac)', (ctx) => {
	if (needsMac) ctx.skip(macReason);
	writeFileSync(join(source, 'tracked.txt'), 'two\n');
	const result = stamp('Release');
	expect(result.status).not.toBe(0);
	expect(result.stderr).toContain('clean tracked worktree');
	expect(revisionOf()).toBeNull();
});

test('every Xcode object has one identity and build phases reference build files (needs a Mac)', (ctx) => {
	if (needsMac) ctx.skip(macReason);
	const raw = readFileSync(project, 'utf8');
	// plutil silently drops collisions. Check the raw keys before decoding.
	const keys = [...raw.matchAll(/^\t\t([\dA-F]{24}) (?:\/\*.*?\*\/ )?= \{/gim)].map(
		(match) => match[1]
	);
	expect(keys.length).toBeGreaterThan(0);
	expect(keys.filter((key, i) => keys.indexOf(key) !== i)).toEqual([]);
	const { objects } = JSON.parse(
		execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', project], { encoding: 'utf8' })
	) as { objects: Record<string, { isa: string; files?: string[] }> };
	expect(keys.length).toBe(Object.keys(objects).length);
	for (const phase of Object.values(objects)) {
		if (!phase.isa.endsWith('BuildPhase')) continue;
		for (const id of phase.files ?? []) expect(objects[id]?.isa, id).toBe('PBXBuildFile');
	}
});
