import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { composeTrackerBackups } from '../../src/services/projects-sessions/tracker-backup-service/composeTrackerBackups';
import type { TrackerBackupRuntime } from '../../src/services/projects-sessions/tracker-backup-service/composeTrackerBackups.types';
import type { TrackerNativeRuntimeOptions } from '../../src/services/projects-sessions/TrackerNativeRuntimeService.types';
import { TrackerBackupService } from '../../src/services/projects-sessions/TrackerBackupService';

const unitId = 'service.projects-sessions-tracker-backup-service-compose-tracker-backups';
const record = (state: string, cases: Parameters<typeof recordExampleCases>[1]) =>
	recordExampleCases(
		{
			unitId,
			symbol: 'composeTrackerBackups',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);

const runtime = {
	store: { database: {} },
	items: {},
	now: () => 0
} as unknown as TrackerBackupRuntime;

test('Returns only the listing folder when no backup settings exist', () => {
	const options = { role: 'hub', backupDirectory: '/b' } as TrackerNativeRuntimeOptions;
	const result = composeTrackerBackups(runtime, options);

	expect(result).toEqual({ directory: '/b' });
	record('no-backup-settings-returns-listing-directory', [
		{
			name: 'hub without backup settings',
			input: { role: 'hub', backupDirectory: '/b' },
			output: result
		}
	]);
});

test('Takes no backups on a spoke even with backup settings', () => {
	const options = {
		role: 'spoke',
		backupDirectory: '/b',
		backup: { directory: '/d', stateFile: '/s' }
	} as TrackerNativeRuntimeOptions;
	const result = composeTrackerBackups(runtime, options);

	expect(result).toEqual({ directory: '/b' });
	expect(result).not.toHaveProperty('service');
	record('spoke-with-backup-settings-takes-no-backups', [
		{
			name: 'spoke with backup settings',
			input: options,
			output: { ...result, hasService: 'service' in result }
		}
	]);
});

test('Builds a backup service on a hub with backup settings', () => {
	const options = {
		role: 'hub',
		backupDirectory: '/b',
		backup: { directory: '/d', externalDirectory: '/e', stateFile: '/s' }
	} as TrackerNativeRuntimeOptions;
	const result = composeTrackerBackups(runtime, options);

	expect(result).toMatchObject({ directory: '/d', externalDirectory: '/e', stateFile: '/s' });
	expect(result.service).toBeInstanceOf(TrackerBackupService);
	const { service, ...plain } = result;
	record('hub-with-backup-settings-builds-service', [
		{
			name: 'hub with backup settings',
			input: options,
			output: { ...plain, hasService: service instanceof TrackerBackupService }
		}
	]);
});
