import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { restartTrackerService } from '../../src/services/projects-sessions/tracker-health-service/restartTrackerService';

const unitId = 'service.projects-sessions-tracker-health-service-restart-tracker';
const symbol = 'restartTrackerService';

function okRunner() {
	return vi.fn().mockResolvedValue({ code: 0, stdout: '', stderr: '' });
}

test('darwin kickstarts the launchd tracker service', async () => {
	const run = okRunner();
	const result = await restartTrackerService('darwin', 501, run as never);
	expect(result).toBe(true);
	expect(run).toHaveBeenCalledWith(
		'/bin/launchctl',
		['kickstart', '-k', 'gui/501/local.harness.tracker'],
		expect.any(AbortSignal)
	);
	recordExampleCases(
		{ unitId, symbol, state: 'darwin', evidence: 'examples-cases', file: 'darwin.json' },
		[
			{
				name: 'macOS kickstarts the launchd service',
				input: { platform: 'darwin', uid: 501 },
				output: true
			}
		]
	);
});

test('linux restarts the user systemd tracker unit', async () => {
	const run = okRunner();
	const result = await restartTrackerService('linux', 1001, run as never);
	expect(result).toBe(true);
	expect(run).toHaveBeenCalledWith(
		'/usr/bin/systemctl',
		['--user', 'restart', 'harness-tracker.service'],
		expect.any(AbortSignal),
		{ environment: { XDG_RUNTIME_DIR: '/run/user/1001' } }
	);
	recordExampleCases(
		{ unitId, symbol, state: 'linux', evidence: 'examples-cases', file: 'linux.json' },
		[
			{
				name: 'other platforms restart the user systemd unit',
				input: { platform: 'linux', uid: 1001 },
				output: true
			}
		]
	);
});

test('failed exits and rejections restart as false', async () => {
	const exited = vi.fn().mockResolvedValue({ code: 1, stdout: '', stderr: '' });
	const exitedResult = await restartTrackerService('darwin', 501, exited as never);
	const rejected = vi.fn().mockRejectedValue(new Error('timed out'));
	const rejectedResult = await restartTrackerService('linux', 1001, rejected as never);
	expect(exitedResult).toBe(false);
	expect(rejectedResult).toBe(false);
	recordExampleCases(
		{ unitId, symbol, state: 'failure', evidence: 'examples-cases', file: 'failure.json' },
		[
			{
				name: 'non-zero exit gives false',
				input: { platform: 'darwin', uid: 501, run: 'resolves code 1' },
				output: false
			},
			{
				name: 'rejection gives false',
				input: { platform: 'linux', uid: 1001, run: 'rejects Error timed out' },
				output: false
			}
		]
	);
});
