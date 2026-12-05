import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { restartTrackerService } from '../../src/services/projects-sessions/tracker-health-service/restartTrackerService';

const unitId = 'service.projects-sessions-tracker-health-service-restart-tracker';
const symbol = 'restartTrackerService';

function fakeRun(resolved: { code: number; stdout: string; stderr: string } | Error) {
	return vi.fn(() =>
		resolved instanceof Error ? Promise.reject(resolved) : Promise.resolve(resolved)
	);
}

test('macOS kickstarts the launchd service', async () => {
	const run = fakeRun({ code: 0, stdout: '', stderr: '' });
	const result = await restartTrackerService('darwin', 501, run);

	expect(result).toBe(true);
	expect(run).toHaveBeenCalledWith(
		'/bin/launchctl',
		['kickstart', '-k', 'gui/501/local.harness.tracker'],
		expect.any(AbortSignal)
	);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'darwin',
			evidence: 'examples-cases',
			file: 'darwin.json'
		},
		[
			{
				name: 'darwin uid 501 kickstarts the launchd agent',
				input: { platform: 'darwin', uid: 501 },
				output: result
			}
		]
	);
});

test('Other platforms restart the user systemd unit', async () => {
	const run = fakeRun({ code: 0, stdout: '', stderr: '' });
	const result = await restartTrackerService('linux', 1001, run);

	expect(result).toBe(true);
	expect(run).toHaveBeenCalledWith(
		'/usr/bin/systemctl',
		['--user', 'restart', 'harness-tracker.service'],
		expect.any(AbortSignal),
		{ environment: { XDG_RUNTIME_DIR: '/run/user/1001' } }
	);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'linux',
			evidence: 'examples-cases',
			file: 'linux.json'
		},
		[
			{
				name: 'linux uid 1001 restarts the user systemd unit',
				input: { platform: 'linux', uid: 1001 },
				output: result
			}
		]
	);
});

test('A non-zero exit or a rejection gives false', async () => {
	const failedExit = await restartTrackerService(
		'darwin',
		501,
		fakeRun({ code: 1, stdout: '', stderr: '' })
	);
	const rejected = await restartTrackerService('linux', 1001, fakeRun(new Error('timed out')));

	expect(failedExit).toBe(false);
	expect(rejected).toBe(false);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'failure',
			evidence: 'examples-cases',
			file: 'failure.json'
		},
		[
			{
				name: 'a non-zero exit code gives false',
				input: { platform: 'darwin', uid: 501, code: 1 },
				output: failedExit
			},
			{
				name: 'a rejected run gives false',
				input: { platform: 'linux', uid: 1001, error: 'timed out' },
				output: rejected
			}
		]
	);
});
