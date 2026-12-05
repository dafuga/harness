import { beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerBackupService } from '../../src/services/projects-sessions/TrackerBackupService';
import { composeTrackerBackups } from '../../src/services/projects-sessions/tracker-backup-service/composeTrackerBackups';

vi.mock('../../src/services/projects-sessions/TrackerBackupService', () => ({
	TrackerBackupService: vi.fn(function TrackerBackupServiceStub() {})
}));

const UNIT_ID = 'service.projects-sessions-tracker-backup-service-compose-tracker-backups';

const runtime = {
	store: { database: { id: 'db' } },
	items: { id: 'items' },
	now: () => 1
} as never;

const hubBackup = { directory: '/b', externalDirectory: '/e', stateFile: '/s' };

function constructorArgs(index = 0): unknown {
	return vi.mocked(TrackerBackupService).mock.calls[index]?.[1];
}

beforeEach(() => {
	vi.mocked(TrackerBackupService).mockClear();
});

test('hub-with-backup creates a backup service from the backup settings', () => {
	const options = {
		role: 'hub',
		backup: hubBackup,
		backupDirectory: '/list'
	} as never;
	const result = composeTrackerBackups(runtime, options);
	expect(result.directory).toBe('/b');
	expect(result.externalDirectory).toBe('/e');
	expect(result).toMatchObject({ stateFile: '/s' });
	expect(result.service).toBeInstanceOf(TrackerBackupService);
	expect(TrackerBackupService).toHaveBeenCalledTimes(1);
	expect(vi.mocked(TrackerBackupService).mock.calls[0]?.[0]).toEqual({ id: 'db' });
	expect(constructorArgs()).toEqual({
		directory: '/b',
		externalDirectory: '/e',
		stateFile: '/s',
		items: { id: 'items' },
		now: expect.any(Function),
		timeZone: 'Europe/Lisbon'
	});
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'composeTrackerBackups',
			state: 'hub-with-backup',
			evidence: 'examples-cases',
			file: 'hub-with-backup.json'
		},
		[
			{
				name: 'hub with backup settings returns paths and a service',
				input: { role: 'hub', backup: hubBackup, backupDirectory: '/list' },
				output: {
					directory: '/b',
					externalDirectory: '/e',
					stateFile: '/s',
					serviceConstructed: true,
					constructorTimeZone: 'Europe/Lisbon'
				}
			}
		]
	);
});

test('time-zone passes the configured zone to the backup service', () => {
	const options = {
		role: 'hub',
		backup: hubBackup,
		backupDirectory: '/list',
		timeZone: 'UTC'
	} as never;
	const result = composeTrackerBackups(runtime, options);
	expect(result.service).toBeInstanceOf(TrackerBackupService);
	expect(constructorArgs()).toMatchObject({ timeZone: 'UTC' });
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'composeTrackerBackups',
			state: 'time-zone',
			evidence: 'examples-cases',
			file: 'time-zone.json'
		},
		[
			{
				name: 'configured UTC zone reaches the constructor',
				input: { role: 'hub', backup: hubBackup, backupDirectory: '/list', timeZone: 'UTC' },
				output: { serviceConstructed: true, constructorTimeZone: 'UTC' }
			}
		]
	);
});

test('spoke only lists the backup directory', () => {
	const options = {
		role: 'spoke',
		backup: { directory: '/b', stateFile: '/s' },
		backupDirectory: '/list'
	} as never;
	const result = composeTrackerBackups(runtime, options);
	expect(result).toStrictEqual({ directory: '/list' });
	expect(TrackerBackupService).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'composeTrackerBackups',
			state: 'spoke',
			evidence: 'examples-cases',
			file: 'spoke.json'
		},
		[
			{
				name: 'spoke with backup settings still only lists',
				input: {
					role: 'spoke',
					backup: { directory: '/b', stateFile: '/s' },
					backupDirectory: '/list'
				},
				output: { directory: '/list', serviceConstructed: false }
			}
		]
	);
});

test('hub without backup settings only lists', () => {
	const options = { role: 'hub' } as never;
	const result = composeTrackerBackups(runtime, options);
	expect(result).toEqual({ directory: undefined });
	expect(TrackerBackupService).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'composeTrackerBackups',
			state: 'hub-without-backup',
			evidence: 'examples-cases',
			file: 'hub-without-backup.json'
		},
		[
			{
				name: 'hub without backup settings has no listing directory',
				input: { role: 'hub' },
				output: { directory: result.directory ?? null, serviceConstructed: false }
			}
		]
	);
});
