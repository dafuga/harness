import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerCosSupervisorService } from '../../src/services/projects-sessions/TrackerCosSupervisorService';
import type {
	CosObservation,
	CosSupervisorOptions
} from '../../src/services/projects-sessions/TrackerCosSupervisorService.types';
import type { Case } from './service.projects-sessions-tracker-cos-supervisor.test.types';
import { createTempDirectorySync } from '../support/temporary';

const mocks = vi.hoisted(() => ({
	observe: vi.fn(),
	saved: vi.fn(),
	host: vi.fn(),
	report: vi.fn(),
	delay: vi.fn()
}));

vi.mock('../../src/adapters/projects-sessions/tracker-cos-supervisor/observeCosSession', () => ({
	observeCosSession: mocks.observe,
	cosConversationSaved: mocks.saved,
	cosTmux: (_options: unknown, ...args: string[]) => ['tmux', ...args]
}));
vi.mock('../../src/adapters/projects-sessions/tracker-cos-supervisor/cosHostCommand', () => ({
	cosHostCommand: mocks.host
}));
vi.mock('node:timers/promises', () => ({ setTimeout: mocks.delay }));
vi.mock('../../src/services/projects-sessions/tracker-cos-supervisor/reportCosRestart', () => ({
	reportCosRestart: mocks.report
}));

const NOW = 10_000_000;
const unitId = 'service.projects-sessions-tracker-cos-supervisor';
const symbol = 'TrackerCosSupervisorService';
const signal = new AbortController().signal;
const stateDirectory = createTempDirectorySync('cos-supervisor-');
const stateFile = join(stateDirectory, 'cos.json');

beforeEach(() => {
	vi.resetAllMocks();
	mocks.delay.mockResolvedValue(undefined);
	mocks.host.mockResolvedValue({ code: 0, stdout: '', stderr: '' });
	rmSync(stateFile, { force: true });
});
afterAll(() => rmSync(stateDirectory, { recursive: true, force: true }));
function service(extra: Partial<CosSupervisorOptions> = {}) {
	return new TrackerCosSupervisorService({
		session: 'cos',
		directory: '/fake/dir',
		name: 'Chief',
		model: 'm',
		effort: 'high',
		prompts: { fresh: 'F', resume: 'R' },
		claude: 'claude',
		tmux: 'tmux',
		home: '/fake/home',
		stateDirectory,
		tracker: 'tracker',
		now: () => NOW,
		...extra
	});
}

/** Each observation answers one call in order; the last one answers any call after them. */
function observations(...seen: CosObservation[]) {
	for (const observation of seen) mocks.observe.mockResolvedValueOnce(observation);
	mocks.observe.mockResolvedValue(seen.at(-1));
}

const alive = (sessionId?: string): CosObservation => ({ alive: true, sessionId, elsewhere: [] });
const gone = (elsewhere: number[] = []): CosObservation => ({ alive: false, elsewhere });
const writeState = (state: unknown) => writeFileSync(stateFile, JSON.stringify(state));
const readState = () => JSON.parse(readFileSync(stateFile, 'utf8'));
const hostCommand = (index: number) => mocks.host.mock.calls[index][1] as string[];

function record(state: string, cases: Case[]) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('pause stops ticks and inspect reports state', async () => {
	const svc = service();
	observations(gone());
	svc.pause();
	const tick = await svc.tick(signal);
	expect(tick).toEqual({ status: 'paused' });
	expect(mocks.observe).not.toHaveBeenCalled();
	const idle = { alive: false, elsewhere: [], paused: true, state: { failures: 0, retryAt: 0 } };
	expect(await svc.inspect(signal)).toEqual(idle);
	svc.pause(false);
	const resumed = await svc.inspect(signal);
	expect(resumed.paused).toBe(false);
	record('pause-inspect', [
		{ name: 'paused tick reports paused', input: 'tick', output: tick },
		{ name: 'inspect reports paused state', input: 'inspect', output: idle },
		{ name: 'resumed inspect reports running', input: 'inspect', output: resumed }
	]);
});

test('a healthy live session records its conversation and resets failures', async () => {
	writeState({ sessionId: 'old', startedAt: NOW - 600_000, failures: 3, retryAt: 5 });
	observations(alive('new'));
	const tick = await service().tick(signal);
	expect(tick).toEqual({ status: 'alive', sessionId: 'new' });
	const saved = { sessionId: 'new', startedAt: NOW - 600_000, failures: 0, retryAt: 0 };
	expect(readState()).toEqual(saved);
	expect(mocks.delay).not.toHaveBeenCalled();
	record('alive-healthy', [
		{ name: 'live session is recorded and failures reset', input: 'tick', output: tick },
		{ name: 'state file after tick', input: 'cos.json', output: saved }
	]);
});

test('a recently started session keeps its failure count', async () => {
	const original = JSON.stringify({
		sessionId: 'old',
		startedAt: NOW - 599_999,
		failures: 3,
		retryAt: 5
	});
	writeFileSync(stateFile, original);
	observations(alive());
	const tick = await service().tick(signal);
	expect(tick).toEqual({ status: 'alive', sessionId: 'old' });
	expect(readFileSync(stateFile, 'utf8')).toBe(original);
	record('alive-young', [
		{ name: 'young live session keeps failures', input: 'tick', output: tick },
		{ name: 'state file is unchanged', input: 'cos.json', output: JSON.parse(original) }
	]);
});

test('waits to settle, then accepts a reappearance or reports a copy elsewhere', async () => {
	observations(gone(), alive('s'));
	const reappeared = await service().tick(signal);
	expect(reappeared).toEqual({ status: 'alive', sessionId: 's' });
	expect(mocks.delay).toHaveBeenCalledWith(10_000, undefined, { signal });
	mocks.observe.mockReset();
	observations(gone([42]), gone([42]));
	const elsewhere = await service({ settleMs: 7 }).tick(signal);
	expect(elsewhere).toEqual({ status: 'elsewhere', pids: [42] });
	expect(mocks.delay).toHaveBeenCalledWith(7, undefined, { signal });
	expect(mocks.host).not.toHaveBeenCalled();
	expect(mocks.report).not.toHaveBeenCalled();
	record('settle-and-elsewhere', [
		{ name: 'session reappears after settle', input: 'tick', output: reappeared },
		{ name: 'copy elsewhere is reported', input: { settleMs: 7 }, output: elsewhere }
	]);
});

test('does nothing before the retry time', async () => {
	writeState({ failures: 2, retryAt: NOW + 1 });
	observations(gone());
	const tick = await service().tick(signal);
	expect(tick).toEqual({ status: 'waiting' });
	expect(mocks.host).not.toHaveBeenCalled();
	expect(mocks.report).not.toHaveBeenCalled();
	record('waiting', [{ name: 'tick before retryAt waits', input: 'tick', output: tick }]);
});

test('restarts by resuming the saved conversation', async () => {
	writeState({ sessionId: 'prev', failures: 0, retryAt: 0 });
	mocks.saved.mockReturnValue(true);
	observations(gone(), gone(), alive());
	const outcome = await service().tick(signal);
	expect(outcome).toEqual({ status: 'restarted', mode: 'resume', sessionId: 'prev' });
	expect(hostCommand(0)).toEqual(['tmux', 'kill-session', '-t', '=cos']);
	const launch = hostCommand(1);
	const create = ['new-session', '-d', '-s', 'cos', '-c', '/fake/dir', '-e', 'HOME=/fake/home'];
	const shell = ['/bin/sh', '-c']; // the login shell may be fish
	expect(launch.slice(0, -1)).toEqual(['tmux', '-u', ...create, '-x', '220', '-y', '50', ...shell]);
	expect(launch.at(-1)).toContain("'--resume' 'prev' 'R'");
	expect(mocks.delay).toHaveBeenCalledWith(45_000, undefined, { signal });
	const saved = { sessionId: 'prev', startedAt: NOW, mode: 'resume', failures: 1, retryAt: NOW };
	expect(readState()).toEqual(saved);
	const report = { outcome, previous: 'prev', alert: false };
	expect(mocks.report.mock.calls[0][1]).toEqual(report);
	record('restart-resume', [
		{ name: 'resume restarts the saved conversation', input: 'tick', output: outcome },
		{ name: 'state after restart', input: 'cos.json', output: saved }
	]);
});

test('a resume that dies is followed by a fresh start', async () => {
	writeState({ sessionId: 'prev', failures: 0, retryAt: 0 });
	mocks.saved.mockReturnValue(true);
	observations(gone(), gone(), gone(), alive());
	const outcome = await service().tick(signal);
	expect(outcome).toMatchObject({ status: 'restarted', mode: 'fresh' });
	const freshId = outcome.sessionId ?? '';
	expect(freshId).not.toBe('prev');
	expect(hostCommand(3).at(-1)).toContain(`'--session-id' '${freshId}' 'F'`);
	expect(mocks.host).toHaveBeenCalledTimes(4);
	expect(readState().sessionId).toBe(freshId);
	record('resume-falls-back', [
		{ name: 'failed resume falls back to fresh', input: 'tick', output: outcome },
		{ name: 'fresh conversation is recorded', input: 'cos.json', output: readState() }
	]);
});

test('a session that never runs keeps the old conversation', async () => {
	writeState({ sessionId: 'prev', failures: 0, retryAt: 0 });
	observations(gone());
	const outcome = await service().tick(signal);
	expect(outcome).toMatchObject({ status: 'failed', mode: 'fresh' });
	expect(outcome.sessionId).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
	expect(mocks.host).toHaveBeenCalledTimes(2);
	const saved = { sessionId: 'prev', startedAt: NOW, mode: 'fresh', failures: 1, retryAt: NOW };
	expect(readState()).toEqual(saved);
	expect(mocks.report.mock.calls[0][1]).toEqual({ outcome, previous: 'prev', alert: false });
	record('failed', [
		{ name: 'unsaved resume ends failed with fresh mode', input: 'tick', output: outcome },
		{ name: 'previous conversation kept', input: 'cos.json', output: saved }
	]);
});
