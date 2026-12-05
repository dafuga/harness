import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { cosHostCommand } from '../../src/adapters/projects-sessions/tracker-cos-supervisor/cosHostCommand';
import { reportCosRestart } from '../../src/services/projects-sessions/tracker-cos-supervisor/reportCosRestart';
import type { CosSupervisorOptions } from '../../src/services/projects-sessions/TrackerCosSupervisorService.types';

vi.mock('../../src/adapters/projects-sessions/tracker-cos-supervisor/cosHostCommand', () => ({
	cosHostCommand: vi.fn()
}));
vi.mock('node:os', () => ({ hostname: () => 'host1' }));

const unitId = 'service.projects-sessions-tracker-cos-supervisor-report-cos-restart';
const symbol = 'reportCosRestart';
const evidence = 'examples-cases';
const ok = { code: 0, stdout: '', stderr: '' };

function makeOptions(item = 'it1') {
	return {
		item,
		tracker: '/t',
		name: 'Chief',
		session: 'cos',
		home: '/h'
	} as CosSupervisorOptions;
}

function trackerCommands() {
	return vi.mocked(cosHostCommand).mock.calls.map(([, command]) => command);
}

function loggedLines() {
	return vi.mocked(console.error).mock.calls.map(([line]) => line);
}

beforeEach(() => {
	vi.mocked(cosHostCommand).mockReset();
	vi.mocked(cosHostCommand).mockResolvedValue(ok);
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
	vi.restoreAllMocks();
});

test('Records nothing without an item', async () => {
	const signal = new AbortController().signal;
	const options = makeOptions('');
	const outcome = { status: 'restarted' as const, mode: 'fresh' as const, sessionId: 'n' };
	await expect(
		reportCosRestart(options, { outcome, alert: true }, signal)
	).resolves.toBeUndefined();
	expect(cosHostCommand).not.toHaveBeenCalled();
	expect(console.error).not.toHaveBeenCalled();
	recordExampleCases({ unitId, symbol, state: 'no-item', evidence, file: 'no-item.json' }, [
		{
			name: 'empty item resolves without calling the tracker',
			input: { item: '', outcome, alert: true },
			output: { trackerCommands: [], loggedLines: [] }
		}
	]);
});

test('Notes a resumed conversation', async () => {
	const signal = new AbortController().signal;
	const options = makeOptions();
	const outcome = { status: 'restarted' as const, mode: 'resume' as const, sessionId: 's1' };
	await reportCosRestart(options, { outcome, alert: false }, signal);
	const note =
		'Tracker restarted Chief (tmux cos on host1) after it ended: resumed conversation s1.';
	expect(cosHostCommand).toHaveBeenCalledTimes(1);
	expect(cosHostCommand).toHaveBeenCalledWith(options, ['/t', 'note', 'it1', note], signal);
	expect(console.error).not.toHaveBeenCalled();
	recordExampleCases({ unitId, symbol, state: 'resumed', evidence, file: 'resumed.json' }, [
		{
			name: 'resumed restart sends one note and no alert',
			input: { outcome, alert: false },
			output: { trackerCommands: [['/t', 'note', 'it1', note]], loggedLines: [] }
		}
	]);
});

test('Notes a fresh session and any lost conversation', async () => {
	const signal = new AbortController().signal;
	const options = makeOptions();
	const outcome = { status: 'restarted' as const, mode: 'fresh' as const, sessionId: 'n' };
	const lost =
		'Tracker restarted Chief (tmux cos on host1) after it ended: fresh session n from HANDOFF.md. Conversation old could not be resumed.';
	const plain =
		'Tracker restarted Chief (tmux cos on host1) after it ended: fresh session n from HANDOFF.md.';
	await reportCosRestart(options, { outcome, previous: 'old', alert: false }, signal);
	const lostCommands = trackerCommands();
	vi.mocked(cosHostCommand).mockClear();
	await reportCosRestart(options, { outcome, alert: false }, signal);
	const plainCommands = trackerCommands();
	expect(lostCommands).toEqual([['/t', 'note', 'it1', lost]]);
	expect(plainCommands).toEqual([['/t', 'note', 'it1', plain]]);
	expect(console.error).not.toHaveBeenCalled();
	recordExampleCases({ unitId, symbol, state: 'fresh', evidence, file: 'fresh.json' }, [
		{
			name: 'lost conversation names the previous session',
			input: { outcome, previous: 'old', alert: false },
			output: { trackerCommands: lostCommands, loggedLines: [] }
		},
		{
			name: 'fresh session without a previous conversation ends at HANDOFF.md',
			input: { outcome, alert: false },
			output: { trackerCommands: plainCommands, loggedLines: [] }
		}
	]);
});

test('Notes a failed restart and alerts', async () => {
	const signal = new AbortController().signal;
	const options = makeOptions();
	const outcome = { status: 'failed' as const, mode: 'fresh' as const, sessionId: 'n' };
	await reportCosRestart(options, { outcome, alert: true }, signal);
	const note =
		'Tracker tried to restart Chief (tmux cos on host1) after it ended, but the new session did not stay running. It will try again.';
	const alert =
		'Chief of Staff keeps ending on host1: 3 automatic restarts in a row each ended within 10 minutes. Tracker keeps retrying with a longer wait; check tmux cos and the supervisor log.';
	expect(trackerCommands()).toEqual([
		['/t', 'note', 'it1', note],
		['/t', 'alert', 'it1', alert]
	]);
	expect(console.error).not.toHaveBeenCalled();
	recordExampleCases(
		{ unitId, symbol, state: 'failed-alert', evidence, file: 'failed-alert.json' },
		[
			{
				name: 'failed restart sends a note followed by an alert',
				input: { outcome, alert: true },
				output: { trackerCommands: trackerCommands(), loggedLines: [] }
			}
		]
	);
});

test('Logs undelivered notes and alerts without throwing', async () => {
	const signal = new AbortController().signal;
	const options = makeOptions();
	const outcome = { status: 'restarted' as const, mode: 'fresh' as const, sessionId: 'n' };
	vi.mocked(cosHostCommand)
		.mockRejectedValueOnce(new Error('tmux unavailable'))
		.mockResolvedValueOnce({ code: 1, stdout: '', stderr: '' });
	await expect(
		reportCosRestart(options, { outcome, alert: true }, signal)
	).resolves.toBeUndefined();
	const lines = loggedLines();
	expect(lines).toEqual([
		'cos-supervisor: tracker note was not delivered',
		'cos-supervisor: tracker alert was not delivered'
	]);
	recordExampleCases({ unitId, symbol, state: 'undelivered', evidence, file: 'undelivered.json' }, [
		{
			name: 'rejected note and non-zero alert are logged and the call resolves',
			input: { outcome, alert: true },
			output: { trackerCommands: trackerCommands(), loggedLines: lines }
		}
	]);
});
