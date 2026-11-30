import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerHealthBackupChecks } from '../../src/services/projects-sessions/tracker-health-service/trackerHealthBackupChecks';

const unitId = 'service.projects-sessions-tracker-health-service-tracker-health-backup-checks';
const symbol = 'trackerHealthBackupChecks';

test('Disabled or absent backups are informational', () => {
	const absent = {};
	const disabledStale = { backup: { enabled: false, stale: true } };
	const fromAbsent = trackerHealthBackupChecks(absent);
	const fromDisabled = trackerHealthBackupChecks(disabledStale);
	const expected = [
		{
			name: 'backup',
			ok: false,
			severity: 'info',
			detail: 'native backups are not enabled, so they are not checked'
		}
	];
	expect(fromAbsent).toEqual(expected);
	expect(fromDisabled).toEqual(expected);
	recordExampleCases(
		{ unitId, symbol, state: 'disabled', evidence: 'examples-cases', file: 'disabled.json' },
		[
			{ name: 'absent backup status is informational', input: absent, output: fromAbsent },
			{
				name: 'disabled stale backup is informational',
				input: disabledStale,
				output: fromDisabled
			}
		]
	);
});

test('Fresh error-free backups pass', () => {
	const status = { backup: { enabled: true, stale: false, last_error: null } };
	const result = trackerHealthBackupChecks(status);
	expect(result).toEqual([{ name: 'backup', ok: true, severity: 'fail', detail: 'ok' }]);
	recordExampleCases({ unitId, symbol, state: 'ok', evidence: 'examples-cases', file: 'ok.json' }, [
		{ name: 'fresh enabled backup without errors passes', input: status, output: result }
	]);
});

test('Stale backups fail, preferring the file error', () => {
	const plainStale = { backup: { enabled: true, stale: true } };
	const staleWithFileError = {
		backup: { enabled: true, stale: true, file_error: 'gone', last_error: 'old' }
	};
	const fromPlain = trackerHealthBackupChecks(plainStale);
	const fromFileError = trackerHealthBackupChecks(staleWithFileError);
	expect(fromPlain).toEqual([
		{ name: 'backup', ok: false, severity: 'fail', detail: 'backup stale' }
	]);
	expect(fromFileError).toEqual([
		{ name: 'backup', ok: false, severity: 'fail', detail: 'backup stale: gone' }
	]);
	recordExampleCases(
		{ unitId, symbol, state: 'stale', evidence: 'examples-cases', file: 'stale.json' },
		[
			{ name: 'stale backup without an error reports stale', input: plainStale, output: fromPlain },
			{
				name: 'stale backup prefers the file error over the last error',
				input: staleWithFileError,
				output: fromFileError
			}
		]
	);
});

test('A last error fails and is cut to 120 characters', () => {
	const status = { backup: { enabled: true, stale: false, last_error: 'x'.repeat(200) } };
	const result = trackerHealthBackupChecks(status);
	expect(result).toEqual([
		{ name: 'backup', ok: false, severity: 'fail', detail: 'backup failing: ' + 'x'.repeat(120) }
	]);
	recordExampleCases(
		{ unitId, symbol, state: 'failing', evidence: 'examples-cases', file: 'failing.json' },
		[
			{
				name: 'long last error fails and is truncated to 120 characters',
				input: status,
				output: result
			}
		]
	);
});
