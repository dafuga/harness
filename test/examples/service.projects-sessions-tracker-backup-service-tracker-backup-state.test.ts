import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { trackerBackupFileError } from '../../src/services/projects-sessions/tracker-backup-service/trackerBackupFileError';
import type { TrackerBackupState } from '../../src/services/projects-sessions/tracker-backup-service/trackerBackupState.types';
import { createTempDirectorySync } from '../support/temporary';

const unitId = 'service.projects-sessions-tracker-backup-service-tracker-backup-state';
const symbol = 'trackerBackupFileError';
const backupName = 'tracker-2026-01-02.db.gz';

function stateWith(changes: Partial<TrackerBackupState>): TrackerBackupState {
	return {
		first_seen: null,
		last_ok: null,
		last_ok_file: null,
		last_ok_size: null,
		last_error: null,
		last_error_at: null,
		last_scheduled_day: null,
		stale_flagged_for: null,
		alert_item: null,
		...changes
	};
}

function withBackupFolder(files: Record<string, string>, check: (dir: string) => void) {
	const dir = createTempDirectorySync('tracker-backup-state-');
	try {
		for (const [name, content] of Object.entries(files)) {
			writeFileSync(join(dir, name), content);
		}
		check(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

function record(state: string, name: string, input: unknown, output: unknown) {
	recordExampleCases({ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` }, [
		{ name, input, output }
	]);
}

test('Returns null when the last good backup is on disk at its recorded size', () => {
	const state = stateWith({ last_ok_file: backupName, last_ok_size: 5 });
	withBackupFolder({ [backupName]: 'abcde' }, (dir) => {
		const error = trackerBackupFileError(dir, state);

		expect(error).toBeNull();
		record(
			'returns-null-when-file-matches-recorded-size',
			'the recorded backup is on disk with the same 5 bytes it wrote',
			{ folder: { [backupName]: 'abcde' }, state },
			error
		);
	});
});

test('Returns null when no good backup was recorded', () => {
	const state = stateWith({});
	withBackupFolder({}, (dir) => {
		const error = trackerBackupFileError(dir, state);

		expect(error).toBeNull();
		record(
			'returns-null-when-no-backup-was-recorded',
			'an empty folder and a state with no recorded good backup give no error',
			{ folder: {}, state },
			error
		);
	});
});

test('Reports a recorded backup that is missing from the folder', () => {
	const state = stateWith({ last_ok_file: backupName, last_ok_size: 5 });
	withBackupFolder({}, (dir) => {
		const error = trackerBackupFileError(dir, state);

		expect(error).toBe(`${backupName} is missing from the backup folder`);
		record(
			'reports-missing-backup-file',
			'the recorded backup is absent from an empty folder',
			{ folder: {}, state },
			error
		);
	});
});

test('Reports a backup whose size changed on disk', () => {
	const state = stateWith({ last_ok_file: backupName, last_ok_size: 5 });
	withBackupFolder({ [backupName]: 'abc' }, (dir) => {
		const error = trackerBackupFileError(dir, state);

		expect(error).toBe(`${backupName} is 3 bytes on disk, but the last good backup wrote 5 bytes`);
		record(
			'reports-size-mismatch',
			'the recorded backup holds 3 bytes while the state recorded 5',
			{ folder: { [backupName]: 'abc' }, state },
			error
		);
	});
});
