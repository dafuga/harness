import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerHealthBackupChecks } from '../../src/services/projects-sessions/tracker-health-service/trackerHealthBackupChecks';

const unitId = 'service.projects-sessions-tracker-health-service-tracker-health-backup-checks';
const symbol = 'trackerHealthBackupChecks';

test('disabled or absent backups are informational', () => {
	const absent = trackerHealthBackupChecks({});
	const disabled = trackerHealthBackupChecks({ backup: { enabled: false, stale: true } });
	const expected = [
		{
			name: 'backup',
			ok: false,
			severity: 'info',
			detail: 'native backups are not enabled, so they are not checked'
		}
	];

	expect(absent).toEqual(expected);
	expect(disabled).toEqual(expected);
	recordExampleCases(
		{ unitId, symbol, state: 'disabled', evidence: 'examples-cases', file: 'disabled.json' },
		[
			{ name: 'an absent backup block is informational', input: {}, output: absent },
			{
				name: 'a disabled backup is informational even when stale',
				input: { backup: { enabled: false, stale: true } },
				output: disabled
			}
		]
	);
});

test('fresh error-free backups pass', () => {
	const result = trackerHealthBackupChecks({
		backup: { enabled: true, stale: false, last_error: null }
	});

	expect(result).toEqual([{ name: 'backup', ok: true, severity: 'fail', detail: 'ok' }]);
	recordExampleCases({ unitId, symbol, state: 'ok', evidence: 'examples-cases', file: 'ok.json' }, [
		{
			name: 'an enabled fresh backup with no error passes',
			input: { backup: { enabled: true, stale: false, last_error: null } },
			output: result
		}
	]);
});

test('stale backups fail, preferring the file error', () => {
	const plain = trackerHealthBackupChecks({ backup: { enabled: true, stale: true } });
	const withFileError = trackerHealthBackupChecks({
		backup: { enabled: true, stale: true, file_error: 'gone', last_error: 'old' }
	});

	expect(plain).toEqual([{ name: 'backup', ok: false, severity: 'fail', detail: 'backup stale' }]);
	expect(withFileError).toEqual([
		{ name: 'backup', ok: false, severity: 'fail', detail: 'backup stale: gone' }
	]);
	recordExampleCases(
		{ unitId, symbol, state: 'stale', evidence: 'examples-cases', file: 'stale.json' },
		[
			{
				name: 'a stale backup without an error reports stale',
				input: { backup: { enabled: true, stale: true } },
				output: plain
			},
			{
				name: 'a file error takes precedence over the last error',
				input: { backup: { enabled: true, stale: true, file_error: 'gone', last_error: 'old' } },
				output: withFileError
			}
		]
	);
});

test('a last error fails and is cut to 120 characters', () => {
	const longError = 'x'.repeat(200);
	const result = trackerHealthBackupChecks({
		backup: { enabled: true, stale: false, last_error: longError }
	});

	expect(result).toEqual([
		{ name: 'backup', ok: false, severity: 'fail', detail: `backup failing: ${'x'.repeat(120)}` }
	]);
	recordExampleCases(
		{ unitId, symbol, state: 'failing', evidence: 'examples-cases', file: 'failing.json' },
		[
			{
				name: 'a 200 character last error is cut to 120 characters',
				input: { backup: { enabled: true, stale: false, last_error: longError } },
				output: result
			}
		]
	);
});
