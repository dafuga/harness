import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { mkdtempSync, rmSync, statSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	readTrackerBackupState,
	writeTrackerBackupState
} from '../../src/services/projects-sessions/tracker-backup-service/trackerBackupState';
import { trackerBackupFileError } from '../../src/services/projects-sessions/tracker-backup-service/trackerBackupFileError';
import type { TrackerBackupState } from '../../src/services/projects-sessions/tracker-backup-service/trackerBackupState.types';

const unitId = 'service.projects-sessions-tracker-backup-service-tracker-backup-state';
const symbol = 'readTrackerBackupState';
const emptyState: TrackerBackupState = {
	first_seen: null,
	last_ok: null,
	last_ok_file: null,
	last_ok_size: null,
	last_error: null,
	last_error_at: null,
	last_scheduled_day: null,
	stale_flagged_for: null,
	alert_item: null
};
const backupName = 'tracker-2026-01-02.db.gz';

function withTempDir(run: (dir: string) => void) {
	const dir = mkdtempSync(join(tmpdir(), 'tracker-backup-state-'));
	try {
		run(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

function captureError(run: () => unknown): unknown {
	try {
		run();
	} catch (caught) {
		return caught;
	}
	return undefined;
}

test('missing or damaged state reads as all null', () => {
	withTempDir((dir) => {
		const missing = readTrackerBackupState(join(dir, 'none.json'));
		const damagedPath = join(dir, 'damaged.json');
		writeFileSync(damagedPath, '{not json');
		const damaged = readTrackerBackupState(damagedPath);
		expect(missing).toEqual(emptyState);
		expect(damaged).toEqual(emptyState);
		recordExampleCases(
			{
				unitId,
				symbol,
				state: 'missing-or-damaged',
				evidence: 'examples-cases',
				file: 'missing-or-damaged.json'
			},
			[
				{ name: 'missing file reads as null state', input: 'none.json', output: missing },
				{ name: 'non-JSON file reads as null state', input: '{not json', output: damaged }
			]
		);
	});
});

test('wrong shapes and other read errors are rethrown', () => {
	withTempDir((dir) => {
		const wrongPath = join(dir, 'wrong.json');
		writeFileSync(wrongPath, '{"last_ok":5}');
		const shapeError = captureError(() => readTrackerBackupState(wrongPath)) as Error;
		const dirError = captureError(() => readTrackerBackupState(dir)) as { code?: string };
		expect(shapeError.name).toBe('ZodError');
		expect(dirError.code).toBe('EISDIR');
		recordExampleCases(
			{
				unitId,
				symbol,
				state: 'other-errors',
				evidence: 'examples-cases',
				file: 'other-errors.json'
			},
			[
				{
					name: 'wrong field type throws ZodError',
					input: '{"last_ok":5}',
					error: shapeError.name
				},
				{ name: 'directory path throws EISDIR', input: 'directory', error: dirError.code }
			]
		);
	});
});

test('write merges changes, persists privately and returns the state', () => {
	withTempDir((dir) => {
		const path = join(dir, 's.json');
		writeTrackerBackupState(path, { first_seen: '2026-01-01' });
		const returned = writeTrackerBackupState(path, { last_ok_size: 10 });
		const text = readFileSync(path, 'utf8');
		expect(returned.first_seen).toBe('2026-01-01');
		expect(returned.last_ok_size).toBe(10);
		expect(returned.last_ok).toBeNull();
		expect(text).toBe(JSON.stringify(returned, null, 2));
		expect(statSync(path).mode & 0o777).toBe(0o600);
		expect(existsSync(`${path}.tmp`)).toBe(false);
		recordExampleCases(
			{
				unitId,
				symbol: 'writeTrackerBackupState',
				state: 'write-merge',
				evidence: 'examples-cases',
				file: 'write-merge.json'
			},
			[
				{
					name: 'second write merges into first_seen',
					input: { last_ok_size: 10 },
					output: returned
				}
			]
		);
	});
});

test('no recorded file or a matching file is no error', () => {
	withTempDir((dir) => {
		const none = trackerBackupFileError(dir, {
			...emptyState,
			last_ok_file: null,
			last_ok_size: null
		});
		writeFileSync(join(dir, backupName), 'abc');
		const matching = trackerBackupFileError(dir, {
			...emptyState,
			last_ok_file: backupName,
			last_ok_size: 3
		});
		expect(none).toBeNull();
		expect(matching).toBeNull();
		recordExampleCases(
			{
				unitId,
				symbol: 'trackerBackupFileError',
				state: 'file-error-none',
				evidence: 'examples-cases',
				file: 'file-error-none.json'
			},
			[
				{ name: 'no recorded file is no error', input: { last_ok_file: null }, output: none },
				{ name: 'matching file is no error', input: { last_ok_size: 3 }, output: matching }
			]
		);
	});
});

test('reports a missing backup file', () => {
	withTempDir((dir) => {
		const state = { ...emptyState, last_ok_file: backupName, last_ok_size: 3 };
		const message = `${backupName} is missing from the backup folder`;
		const empty = trackerBackupFileError(dir, state);
		const absent = trackerBackupFileError(join(dir, 'nonexistent'), state);
		expect(empty).toBe(message);
		expect(absent).toBe(message);
		recordExampleCases(
			{
				unitId,
				symbol: 'trackerBackupFileError',
				state: 'file-error-missing',
				evidence: 'examples-cases',
				file: 'file-error-missing.json'
			},
			[
				{ name: 'empty folder reports missing file', input: state, output: empty },
				{ name: 'nonexistent folder reports missing file', input: state, output: absent }
			]
		);
	});
});

test('reports a size mismatch', () => {
	withTempDir((dir) => {
		writeFileSync(join(dir, backupName), 'ab');
		const state = { ...emptyState, last_ok_file: backupName, last_ok_size: 3 };
		const message = `${backupName} is 2 bytes on disk, but the last good backup wrote 3 bytes`;
		const result = trackerBackupFileError(dir, state);
		expect(result).toBe(message);
		recordExampleCases(
			{
				unitId,
				symbol: 'trackerBackupFileError',
				state: 'file-error-size',
				evidence: 'examples-cases',
				file: 'file-error-size.json'
			},
			[{ name: 'two-byte file against three recorded bytes', input: state, output: result }]
		);
	});
});
