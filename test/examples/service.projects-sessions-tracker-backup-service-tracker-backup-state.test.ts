import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	readTrackerBackupState,
	writeTrackerBackupState
} from '../../src/services/projects-sessions/tracker-backup-service/trackerBackupState';
import { trackerBackupFileError } from '../../src/services/projects-sessions/tracker-backup-service/trackerBackupFileError';
import type { TrackerBackupState } from '../../src/services/projects-sessions/tracker-backup-service/trackerBackupState.types';

const unitId = 'service.projects-sessions-tracker-backup-service-tracker-backup-state';
const backupName = 'tracker-2026-01-02.db.gz';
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
const recorded = { ...emptyState, last_ok_file: backupName, last_ok_size: 3 };

/** Every state is recorded under the unit's declared symbol; the file is named after the state. */
function meta(state: string) {
	return {
		unitId,
		symbol: 'readTrackerBackupState',
		state,
		evidence: 'examples-cases',
		file: `${state}.json`
	};
}

function withDir(run: (dir: string) => void): void {
	const dir = mkdtempSync(join(tmpdir(), 'tracker-backup-state-'));
	try {
		run(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

function errorSummary(run: () => unknown): { name: string; code?: string } {
	try {
		run();
	} catch (error) {
		const { name, code } = error as { name: string; code?: string };
		return code === undefined ? { name } : { name, code };
	}
	throw new Error('expected the call to throw');
}

test('Reads a missing or damaged backup state as all null', () => {
	withDir((dir) => {
		const damaged = join(dir, 'damaged.json');
		writeFileSync(damaged, '{not json');
		const fromMissing = readTrackerBackupState(join(dir, 'none.json'));
		const fromDamaged = readTrackerBackupState(damaged);
		expect(fromMissing).toEqual(emptyState);
		expect(fromDamaged).toEqual(emptyState);
		recordExampleCases(meta('missing-or-damaged'), [
			{
				name: 'a missing state file reads as all null',
				input: { file: 'none.json' },
				output: fromMissing
			},
			{
				name: 'a non-JSON state file reads as all null',
				input: { file: 'damaged.json', contents: '{not json' },
				output: fromDamaged
			}
		]);
	});
});

test('Rethrows wrong shapes and other read errors', () => {
	withDir((dir) => {
		const wrongShape = join(dir, 'wrong.json');
		writeFileSync(wrongShape, '{"last_ok":5}');
		const shapeError = errorSummary(() => readTrackerBackupState(wrongShape));
		const dirError = errorSummary(() => readTrackerBackupState(dir));
		expect(shapeError.name).toBe('ZodError');
		expect(dirError.code).toBe('EISDIR');
		recordExampleCases(meta('other-errors'), [
			{
				name: 'a wrong-shape state file throws a ZodError',
				input: { file: 'wrong.json', contents: '{"last_ok":5}' },
				error: shapeError
			},
			{
				name: 'passing the temp directory throws EISDIR',
				input: { file: '<temp directory>' },
				error: dirError
			}
		]);
	});
});

test('Merges writes, persists them owner-only, and returns the state', () => {
	withDir((dir) => {
		const path = join(dir, 's.json');
		writeTrackerBackupState(path, { first_seen: '2026-01-01' });
		const returned = writeTrackerBackupState(path, { last_ok_size: 10 });
		expect(returned).toEqual({ ...emptyState, first_seen: '2026-01-01', last_ok_size: 10 });
		expect(readFileSync(path, 'utf8')).toBe(JSON.stringify(returned, null, 2));
		expect(statSync(path).mode & 0o777).toBe(0o600);
		expect(existsSync(`${path}.tmp`)).toBe(false);
		recordExampleCases(meta('write-merge'), [
			{
				name: 'second write merges into the first and returns the full state',
				input: { first: { first_seen: '2026-01-01' }, second: { last_ok_size: 10 } },
				output: returned
			}
		]);
	});
});

test('Treats a missing recorded file or a matching file as no error', () => {
	withDir((dir) => {
		writeFileSync(join(dir, backupName), 'abc');
		const noRecord = trackerBackupFileError(dir, emptyState);
		const matching = trackerBackupFileError(dir, recorded);
		expect(noRecord).toBeNull();
		expect(matching).toBeNull();
		recordExampleCases(meta('file-error-none'), [
			{
				name: 'no recorded backup file reports no error',
				input: { last_ok_file: null, last_ok_size: null },
				output: noRecord
			},
			{
				name: 'a matching backup file reports no error',
				input: { last_ok_file: backupName, last_ok_size: 3 },
				output: matching
			}
		]);
	});
});

test('Reports a recorded backup file missing from the folder', () => {
	withDir((dir) => {
		const message = `${backupName} is missing from the backup folder`;
		const emptyFolder = trackerBackupFileError(dir, recorded);
		const absentFolder = trackerBackupFileError(join(dir, 'absent'), recorded);
		expect(emptyFolder).toBe(message);
		expect(absentFolder).toBe(message);
		recordExampleCases(meta('file-error-missing'), [
			{
				name: 'empty backup folder reports the file as missing',
				input: { folder: 'empty', last_ok_file: backupName, last_ok_size: 3 },
				output: emptyFolder
			},
			{
				name: 'nonexistent backup folder reports the file as missing',
				input: { folder: 'absent', last_ok_file: backupName, last_ok_size: 3 },
				output: absentFolder
			}
		]);
	});
});

test('Reports a backup file whose size differs from the recorded size', () => {
	withDir((dir) => {
		mkdirSync(join(dir, 'sized'));
		writeFileSync(join(dir, 'sized', backupName), 'ab');
		const message = `${backupName} is 2 bytes on disk, but the last good backup wrote 3 bytes`;
		const mismatch = trackerBackupFileError(join(dir, 'sized'), recorded);
		expect(mismatch).toBe(message);
		recordExampleCases(meta('file-error-size'), [
			{
				name: 'a 2-byte file against a recorded 3-byte size reports a mismatch',
				input: { file: backupName, contents: 'ab', last_ok_size: 3 },
				output: mismatch
			}
		]);
	});
});
