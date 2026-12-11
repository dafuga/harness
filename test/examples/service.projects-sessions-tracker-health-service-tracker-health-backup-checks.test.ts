import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerHealthBackupChecks } from '../../src/services/projects-sessions/tracker-health-service/trackerHealthBackupChecks';
import type { TrackerHealthStatus } from '../../src/services/projects-sessions/TrackerHealthService.types';

const unitId = 'service.projects-sessions-tracker-health-service-tracker-health-backup-checks';
const symbol = 'trackerHealthBackupChecks';
const evidence = 'examples-cases';

test('Reports an info check when native backups are not enabled', () => {
	const empty: TrackerHealthStatus = {};
	const disabled: TrackerHealthStatus = { backup: { enabled: false } };
	const expected = [
		{
			name: 'backup',
			ok: false,
			severity: 'info',
			detail: 'native backups are not enabled, so they are not checked'
		}
	];

	const fromEmpty = trackerHealthBackupChecks(empty);
	const fromDisabled = trackerHealthBackupChecks(disabled);

	expect(fromEmpty).toEqual(expected);
	expect(fromDisabled).toEqual(expected);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'disabled-backups-report-info-check',
			evidence,
			file: 'disabled-backups-report-info-check.json'
		},
		[
			{ name: 'no backup section means backups are not enabled', input: empty, output: fromEmpty },
			{
				name: 'enabled false reports the same info check',
				input: disabled,
				output: fromDisabled
			}
		]
	);
});

test('Reports ok when backups are enabled, fresh and error free', () => {
	const status: TrackerHealthStatus = {
		backup: { enabled: true, stale: false, last_error: null }
	};
	const result = trackerHealthBackupChecks(status);

	expect(result).toEqual([{ name: 'backup', ok: true, severity: 'fail', detail: 'ok' }]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'healthy-backups-report-ok',
			evidence,
			file: 'healthy-backups-report-ok.json'
		},
		[
			{
				name: 'enabled fresh backup with no error is ok',
				input: status,
				output: result
			}
		]
	);
});

test('Names the file error of a stale backup', () => {
	const status: TrackerHealthStatus = {
		backup: { enabled: true, stale: true, file_error: 'disk full', last_error: 'older' }
	};
	const result = trackerHealthBackupChecks(status);

	expect(result).toEqual([
		{ name: 'backup', ok: false, severity: 'fail', detail: 'backup stale: disk full' }
	]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'stale-backup-names-file-error',
			evidence,
			file: 'stale-backup-names-file-error.json'
		},
		[
			{
				name: 'stale backup prefers the file error over the last error',
				input: status,
				output: result
			}
		]
	);
});

test("Clips a failing backup's last error to 120 characters", () => {
	const status: TrackerHealthStatus = {
		backup: { enabled: true, stale: false, last_error: 'x'.repeat(200) }
	};
	const result = trackerHealthBackupChecks(status);

	expect(result[0].ok).toBe(false);
	expect(result[0].detail).toEqual('backup failing: ' + 'x'.repeat(120));
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'failing-backup-clips-error-to-120-chars',
			evidence,
			file: 'failing-backup-clips-error-to-120-chars.json'
		},
		[
			{
				name: 'failing backup detail keeps only the first 120 characters of the error',
				input: status,
				output: result
			}
		]
	);
});
