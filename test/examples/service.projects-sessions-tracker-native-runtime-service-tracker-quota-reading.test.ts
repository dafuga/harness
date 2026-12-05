import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerQuotaRemaining } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerQuotaReading';
import { chmodSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTempDirectorySync } from '../support/temporary';

const now = 1000000;
const file = 'claude.json';

type Case = { name: string; input: unknown } & (
	| { output: unknown; error?: never }
	| { error: unknown; output?: never }
);

/** Runs one reading in a fresh private directory and removes it afterwards. */
function readWith(content: string, mode = 0o600, padTo?: number): number | null {
	const directory = createTempDirectorySync('tracker-quota-');
	try {
		const body = padTo ? content.padEnd(padTo, ' ') : content;
		const path = join(directory, file);
		writeFileSync(path, body);
		chmodSync(path, mode);
		return trackerQuotaRemaining('claude', now, directory);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
}

/** Runs a reading against a path prepared by the given setup function. */
function readPrepared(setup: (directory: string) => void): number | null {
	const directory = createTempDirectorySync('tracker-quota-');
	try {
		setup(directory);
		return trackerQuotaRemaining('claude', now, directory);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
}

function record(state: string, cases: Case[]): void {
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-native-runtime-service-tracker-quota-reading',
			symbol: 'trackerQuotaRemaining',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('a fresh private reading returns its percent', () => {
	const exact = readWith('[1000000,42.5]');
	const edge = readWith('[400001,0]');
	expect(exact).toBe(42.5);
	expect(edge).toBe(0);
	record('fresh', [
		{ name: 'fresh reading returns its percent', input: '[1000000,42.5]', output: exact },
		{ name: 'reading aged 599999 ms returns its percent', input: '[400001,0]', output: edge }
	]);
});

test('stale or future readings are ignored', () => {
	const stale = readWith('[400000,50]');
	const future = readWith('[1000001,50]');
	expect(stale).toBeNull();
	expect(future).toBeNull();
	record('stale-or-future', [
		{ name: 'reading aged 600000 ms is stale', input: '[400000,50]', output: stale },
		{ name: 'reading stamped in the future is ignored', input: '[1000001,50]', output: future }
	]);
});

test('a group or other readable file is ignored', () => {
	const group = readWith('[1000000,50]', 0o640);
	const world = readWith('[1000000,50]', 0o644);
	expect(group).toBeNull();
	expect(world).toBeNull();
	record('not-private', [
		{ name: 'file readable by group (0640) is ignored', input: '[1000000,50]', output: group },
		{ name: 'file readable by others (0644) is ignored', input: '[1000000,50]', output: world }
	]);
});

test('symlinks, directories and missing files return null', () => {
	const symlink = readPrepared((directory) => {
		const target = join(directory, 'target.json');
		writeFileSync(target, '[1000000,50]');
		chmodSync(target, 0o600);
		symlinkSync(target, join(directory, file));
	});
	const directory = readPrepared((dir) => {
		const path = join(dir, file);
		mkdirSync(path, { mode: 0o700 });
	});
	const missing = readPrepared(() => {});
	expect(symlink).toBeNull();
	expect(directory).toBeNull();
	expect(missing).toBeNull();
	record('symlink-and-nonfile', [
		{ name: 'claude.json symlinked to a valid private file', input: 'symlink', output: symlink },
		{ name: 'claude.json is a directory', input: 'directory 0700', output: directory },
		{ name: 'directory is empty so file is missing', input: 'empty dir', output: missing }
	]);
});

test('oversize or malformed content returns null', () => {
	const bad = ['[1000000,101]', '[1000000,-1]', '[1000000.5,5]', '[1000000,5,1]', 'nope'];
	const badOutputs = bad.map((content) => readWith(content));
	const padded = readWith('[1000000,50]', 0o600, 161);
	const exact = readWith('[1000000,50]', 0o600, 160);
	badOutputs.forEach((output) => expect(output).toBeNull());
	expect(padded).toBeNull();
	expect(exact).toBe(50);
	record('bad-content', [
		...bad.map((content, index) => ({
			name: `malformed content ${index + 1} is ignored`,
			input: content,
			output: badOutputs[index] ?? null
		})),
		{
			name: 'content padded to 161 bytes is oversize',
			input: '[1000000,50] padded 161',
			output: padded
		},
		{
			name: 'content padded to 160 bytes returns its percent',
			input: '[1000000,50] padded 160',
			output: exact
		}
	]);
});
