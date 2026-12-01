import { test, afterEach } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	rotateTrackerLog,
	trackerLogLimit
} from '../../src/services/projects-sessions/tracker-health-service/rotateTrackerLog';

const unitId = 'service.projects-sessions-tracker-health-service-rotate-tracker-log';
const directories: string[] = [];

afterEach(() => {
	for (const directory of directories.splice(0))
		rmSync(directory, { recursive: true, force: true });
});

function freshLogPath(): string {
	const directory = mkdtempSync(join(tmpdir(), 'tracker-log-'));
	directories.push(directory);
	return join(directory, 'tracker.log');
}

test('Returns false for a missing log', () => {
	const path = freshLogPath();
	const result = rotateTrackerLog(path, 10);

	expect(result).toBe(false);
	expect(trackerLogLimit).toBe(5 * 1024 * 1024);
	recordExampleCases(
		{
			unitId,
			symbol: 'rotateTrackerLog',
			state: 'missing-log-is-not-rotated',
			evidence: 'examples-cases',
			file: 'missing-log-is-not-rotated.json'
		},
		[
			{
				name: 'a log path that does not exist is not rotated',
				input: { log: 'tracker.log', limit: 10, present: false },
				output: result
			},
			{
				name: 'the default limit export is 5 MiB',
				input: { export: 'trackerLogLimit' },
				output: trackerLogLimit
			}
		]
	);
});

test('Keeps a log that is not over the limit', () => {
	const path = freshLogPath();
	writeFileSync(path, 'x'.repeat(10));
	const result = rotateTrackerLog(path, 10);

	expect(result).toBe(false);
	expect(readFileSync(path, 'utf8')).toBe('x'.repeat(10));
	expect(existsSync(path + '.1')).toBe(false);
	recordExampleCases(
		{
			unitId,
			symbol: 'rotateTrackerLog',
			state: 'log-at-or-under-limit-is-kept',
			evidence: 'examples-cases',
			file: 'log-at-or-under-limit-is-kept.json'
		},
		[
			{
				name: 'a 10-byte log with a 10-byte limit is left alone',
				input: { log: 'tracker.log', bytes: 10, limit: 10 },
				output: result
			}
		]
	);
});

test('Copies an oversized log to .1 and truncates it', () => {
	const path = freshLogPath();
	writeFileSync(path, 'x'.repeat(20));
	const result = rotateTrackerLog(path, 10);

	expect(result).toBe(true);
	expect(readFileSync(path + '.1', 'utf8')).toBe('x'.repeat(20));
	expect(statSync(path + '.1').mode & 0o777).toBe(0o600);
	expect(statSync(path).size).toBe(0);
	recordExampleCases(
		{
			unitId,
			symbol: 'rotateTrackerLog',
			state: 'oversized-log-copied-then-truncated',
			evidence: 'examples-cases',
			file: 'oversized-log-copied-then-truncated.json'
		},
		[
			{
				name: 'a 20-byte log with a 10-byte limit is rotated',
				input: { log: 'tracker.log', bytes: 20, limit: 10 },
				output: result
			}
		]
	);
});
