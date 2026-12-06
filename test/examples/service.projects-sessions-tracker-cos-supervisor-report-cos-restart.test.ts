import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { cosHostCommand } from '../../src/adapters/projects-sessions/tracker-cos-supervisor/cosHostCommand';
import { reportCosRestart } from '../../src/services/projects-sessions/tracker-cos-supervisor/reportCosRestart';
import type {
	CosSupervisorOptions,
	CosTickReport
} from '../../src/services/projects-sessions/TrackerCosSupervisorService.types';

vi.mock('../../src/adapters/projects-sessions/tracker-cos-supervisor/cosHostCommand', () => ({
	cosHostCommand: vi.fn()
}));

vi.mock('node:os', () => ({ hostname: () => 'host1' }));

const UNIT = 'service.projects-sessions-tracker-cos-supervisor-report-cos-restart';
const OK = { code: 0, stdout: '', stderr: '' };
const options = {
	item: 'it1',
	tracker: '/t',
	name: 'Chief',
	session: 'cos',
	home: '/h'
} as unknown as CosSupervisorOptions;

function report(status: CosTickReport['status'], mode: CosTickReport['mode'], sessionId: string) {
	return { status, mode, sessionId } as CosTickReport;
}

function signal() {
	return new AbortController().signal;
}

function recordState(state: string, cases: Array<{ name: string; input: unknown }>) {
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: 'reportCosRestart',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases.map((testCase) => ({ ...testCase, output: null }))
	);
}

function calledArgs(): unknown[][] {
	return vi.mocked(cosHostCommand).mock.calls.map((call) => call[1] as unknown[]);
}

beforeEach(() => {
	vi.mocked(cosHostCommand).mockReset();
	vi.mocked(cosHostCommand).mockResolvedValue(OK);
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
	vi.restoreAllMocks();
});

test('Records nothing without an item', async () => {
	const restart = report('restarted', 'fresh', 'n');
	await reportCosRestart({ ...options, item: '' }, { outcome: restart, alert: true }, signal());
	expect(cosHostCommand).not.toHaveBeenCalled();
	recordState('no-item', [
		{ name: 'empty item records nothing', input: { item: '', outcome: restart, alert: true } }
	]);
});

test('Notes a resumed conversation', async () => {
	const restart = report('restarted', 'resume', 's1');
	await reportCosRestart(options, { outcome: restart, alert: false }, signal());
	expect(cosHostCommand).toHaveBeenCalledTimes(1);
	expect(cosHostCommand).toHaveBeenCalledWith(
		options,
		[
			'/t',
			'note',
			'it1',
			'Tracker restarted Chief (tmux cos on host1) after it ended: resumed conversation s1.'
		],
		expect.any(AbortSignal)
	);
	expect(console.error).not.toHaveBeenCalled();
	recordState('resumed', [
		{ name: 'resumed conversation is noted', input: { outcome: restart, alert: false } }
	]);
});

test('Notes a fresh session and any lost conversation', async () => {
	const restart = report('restarted', 'fresh', 'n');
	await reportCosRestart(options, { outcome: restart, previous: 'old', alert: false }, signal());
	expect(calledArgs()).toEqual([
		[
			'/t',
			'note',
			'it1',
			'Tracker restarted Chief (tmux cos on host1) after it ended: fresh session n from HANDOFF.md. Conversation old could not be resumed.'
		]
	]);
	expect(console.error).not.toHaveBeenCalled();
	recordState('fresh', [
		{
			name: 'fresh session notes the lost conversation',
			input: { outcome: restart, previous: 'old', alert: false }
		}
	]);
});

test('A failed restart is noted and alerted', async () => {
	const restart = report('failed', 'fresh', 'n');
	await reportCosRestart(options, { outcome: restart, alert: true }, signal());
	expect(calledArgs()).toEqual([
		[
			'/t',
			'note',
			'it1',
			'Tracker tried to restart Chief (tmux cos on host1) after it ended, but the new session did not stay running. It will try again.'
		],
		[
			'/t',
			'alert',
			'it1',
			'Chief of Staff keeps ending on host1: 3 automatic restarts in a row each ended within 10 minutes. Tracker keeps retrying with a longer wait; check tmux cos and the supervisor log.'
		]
	]);
	recordState('failed-alert', [
		{ name: 'failed restart notes then alerts', input: { outcome: restart, alert: true } }
	]);
});

test('Delivery failures are logged, never thrown', async () => {
	vi.mocked(cosHostCommand)
		.mockRejectedValueOnce(new Error('spawn failed'))
		.mockResolvedValueOnce({ code: 1, stdout: '', stderr: '' });
	const restart = report('restarted', 'fresh', 'n');
	await expect(
		reportCosRestart(options, { outcome: restart, alert: true }, signal())
	).resolves.toBeUndefined();
	expect(console.error).toHaveBeenNthCalledWith(
		1,
		'cos-supervisor: tracker note was not delivered'
	);
	expect(console.error).toHaveBeenNthCalledWith(
		2,
		'cos-supervisor: tracker alert was not delivered'
	);
	recordState('undelivered', [
		{ name: 'note rejects and alert exits non-zero', input: { outcome: restart, alert: true } }
	]);
});
