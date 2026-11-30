import { test } from 'vitest';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerQuotaRemaining } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerQuotaReading';

const unitId = 'service.projects-sessions-tracker-native-runtime-service-tracker-quota-reading';
const symbol = 'trackerQuotaRemaining';
const now = 1000000;
const file = 'claude.json';

function withDirectory<T>(run: (dir: string) => T): T {
	const dir = mkdtempSync(join(tmpdir(), 'tracker-quota-example-'));
	try {
		return run(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

function writeReading(dir: string, content: string, mode: number, name = file) {
	const path = join(dir, name);
	writeFileSync(path, content);
	chmodSync(path, mode);
}

/** Writes a reading with the given content and mode, then reads the quota from its directory. */
function readReading(content: string, mode = 0o600) {
	return withDirectory((dir) => {
		writeReading(dir, content, mode);
		return trackerQuotaRemaining('claude', now, dir);
	});
}

function runCase(name: string, content: string, expected: number | null, mode = 0o600) {
	const output = readReading(content, mode);
	expect(output).toBe(expected);
	return { name, input: { now, mode, content }, output };
}

test('fresh private readings return their percent', () => {
	const cases = [
		runCase('reading at now returns its percent', '[1000000,42.5]', 42.5),
		runCase('reading aged 599999 ms is still fresh', '[400001,0]', 0)
	];
	recordExampleCases(
		{ unitId, symbol, state: 'fresh', evidence: 'examples-cases', file: 'fresh.json' },
		cases
	);
});

test('stale or future readings are ignored', () => {
	const cases = [
		runCase('reading aged exactly 600000 ms is stale', '[400000,50]', null),
		runCase('reading one millisecond in the future is ignored', '[1000001,50]', null)
	];
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'stale-or-future',
			evidence: 'examples-cases',
			file: 'stale-or-future.json'
		},
		cases
	);
});

test('group or other readable files are ignored', () => {
	const cases = [
		runCase('mode 0644 is not private', '[1000000,50]', null, 0o644),
		runCase('mode 0640 is not private', '[1000000,50]', null, 0o640)
	];
	recordExampleCases(
		{ unitId, symbol, state: 'not-private', evidence: 'examples-cases', file: 'not-private.json' },
		cases
	);
});

function readSymlink() {
	return withDirectory((dir) => {
		writeReading(dir, '[1000000,50]', 0o600, 'target.json');
		symlinkSync('target.json', join(dir, file));
		return trackerQuotaRemaining('claude', now, dir);
	});
}

function readDirectory() {
	return withDirectory((dir) => {
		mkdirSync(join(dir, file), { mode: 0o700 });
		return trackerQuotaRemaining('claude', now, dir);
	});
}

function readEmpty() {
	return withDirectory((dir) => trackerQuotaRemaining('claude', now, dir));
}

test('symlinks, directories and missing files return null', () => {
	const cases = [
		{
			name: 'symlink to a valid private file is refused',
			input: { now, mode: 0o600, target: 'target.json' },
			output: readSymlink()
		},
		{
			name: 'directory named claude.json is refused',
			input: { now, mode: 0o700 },
			output: readDirectory()
		},
		{ name: 'empty directory returns null', input: { now }, output: readEmpty() }
	];
	for (const { output } of cases) expect(output).toBeNull();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'symlink-and-nonfile',
			evidence: 'examples-cases',
			file: 'symlink-and-nonfile.json'
		},
		cases
	);
});

test('oversize or malformed readings return null', () => {
	const cases = [
		runCase('percent above 100 is rejected', '[1000000,101]', null),
		runCase('negative percent is rejected', '[1000000,-1]', null),
		runCase('fractional timestamp is rejected', '[1000000.5,5]', null),
		runCase('three-element tuple is rejected', '[1000000,5,1]', null),
		runCase('non-JSON content is rejected', 'nope', null),
		runCase('161-byte content is rejected', '[1000000,50]'.padEnd(161, ' '), null),
		runCase('160-byte content is accepted', '[1000000,50]'.padEnd(160, ' '), 50)
	];
	recordExampleCases(
		{ unitId, symbol, state: 'bad-content', evidence: 'examples-cases', file: 'bad-content.json' },
		cases
	);
});
