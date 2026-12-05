import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerBackupService } from '../../src/services/projects-sessions/TrackerBackupService';
import { composeTrackerBackups } from '../../src/services/projects-sessions/tracker-backup-service/composeTrackerBackups';

vi.mock('../../src/services/projects-sessions/TrackerBackupService', () => ({
	TrackerBackupService: vi.fn(function () {})
}));

const unitId = 'service.projects-sessions-tracker-backup-service-compose-tracker-backups';
const symbol = 'composeTrackerBackups';
const backup = { directory: '/b', externalDirectory: '/e', stateFile: '/s' };

function runtimeFixture() {
	return {
		store: { database: { id: 'db' } },
		items: { id: 'items' },
		now: () => 1
	};
}

function record(state: string, cases: Array<{ name: string; input: unknown; output: unknown }>) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('A hub with backup settings gets a backup service', () => {
	vi.clearAllMocks();
	const runtime = runtimeFixture();
	const options = { role: 'hub', backup, backupDirectory: '/list' };
	const result = composeTrackerBackups(runtime as never, options as never);
	expect(result).toMatchObject({ directory: '/b', externalDirectory: '/e', stateFile: '/s' });
	expect(result.service).toBeInstanceOf(TrackerBackupService);
	expect(vi.mocked(TrackerBackupService)).toHaveBeenCalledWith(runtime.store.database, {
		...backup,
		items: runtime.items,
		now: runtime.now,
		timeZone: 'Europe/Lisbon'
	});
	record('hub-with-backup', [
		{
			name: 'hub with backup settings',
			input: options,
			output: { directory: '/b', externalDirectory: '/e', stateFile: '/s', service: true }
		}
	]);
});

test('A configured time zone is passed through', () => {
	vi.clearAllMocks();
	const runtime = runtimeFixture();
	const options = { role: 'hub', backup, backupDirectory: '/list', timeZone: 'UTC' };
	composeTrackerBackups(runtime as never, options as never);
	expect(vi.mocked(TrackerBackupService)).toHaveBeenCalledWith(
		runtime.store.database,
		expect.objectContaining({ timeZone: 'UTC' })
	);
	record('time-zone', [
		{
			name: 'hub with UTC time zone',
			input: options,
			output: { timeZone: 'UTC' }
		}
	]);
});

test('A spoke only lists the backup directory', () => {
	vi.clearAllMocks();
	const options = {
		role: 'spoke',
		backup: { directory: '/b', stateFile: '/s' },
		backupDirectory: '/list'
	};
	const result = composeTrackerBackups(runtimeFixture() as never, options as never);
	expect(result).toStrictEqual({ directory: '/list' });
	expect(TrackerBackupService).not.toHaveBeenCalled();
	record('spoke', [{ name: 'spoke lists only', input: options, output: { directory: '/list' } }]);
});

test('A hub without backup settings only lists', () => {
	vi.clearAllMocks();
	const options = { role: 'hub' };
	const result = composeTrackerBackups(runtimeFixture() as never, options as never);
	expect(result).toEqual({ directory: undefined });
	expect(TrackerBackupService).not.toHaveBeenCalled();
	record('hub-without-backup', [
		{ name: 'hub without backup settings', input: options, output: { directory: null } }
	]);
});
