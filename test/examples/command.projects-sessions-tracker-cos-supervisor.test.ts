import { beforeEach, afterEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerCosSupervisorCommand } from '../../src/commands/projects-sessions/TrackerCosSupervisorCommand';

const h = vi.hoisted(() => ({
	ctor: vi.fn(),
	pause: vi.fn(),
	inspect: vi.fn(),
	tick: vi.fn(),
	install: vi.fn()
}));

vi.mock('../../src/services/projects-sessions/TrackerCosSupervisorService', () => ({
	TrackerCosSupervisorService: class {
		pause = h.pause;
		inspect = h.inspect;
		tick = h.tick;
		constructor(o: unknown) {
			h.ctor(o);
		}
	}
}));
vi.mock(
	'../../src/services/projects-sessions/tracker-cos-supervisor/installCosLaunchAgent',
	() => ({ installCosLaunchAgent: h.install })
);
vi.mock('../../src/commands/projects-sessions/tracker-command/harnessSelfCommand', () => ({
	harnessSelfCommand: () => ['/fake/harness']
}));

const usagePrefix = 'Usage: harness tracker cos-supervise [--status | --pause';

// Fixed clock so the timestamped log lines are identical on every run.
beforeEach(() => {
	vi.clearAllMocks();
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-01-02T03:04:05.000Z'));
});

afterEach(() => {
	vi.useRealTimers();
});

// Runs the command with console.log and console.error captured, then returns what was observed.
async function invoke(args: string[]) {
	const log = vi.spyOn(console, 'log').mockImplementation(() => {});
	const error = vi.spyOn(console, 'error').mockImplementation(() => {});
	try {
		const code = await new TrackerCosSupervisorCommand().run(args);
		return {
			code,
			log: log.mock.calls.map(([text]) => String(text)),
			error: error.mock.calls.map(([text]) => String(text))
		};
	} finally {
		log.mockRestore();
		error.mockRestore();
	}
}

// Records one state's observed cases under the unit's standard example file.
function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	return recordExampleCases(
		{
			unitId: 'command.projects-sessions-tracker-cos-supervisor',
			symbol: 'TrackerCosSupervisorCommand',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('usage prints help with 0 and rejects unknown or extra arguments with 2', async () => {
	const help = await invoke(['--help']);
	const bogus = await invoke(['--bogus']);
	const extra = await invoke(['extra']);
	expect(help.code).toBe(0);
	expect(help.log).toHaveLength(1);
	expect(help.log[0].startsWith(usagePrefix)).toBe(true);
	expect(bogus.code).toBe(2);
	expect(bogus.error).toHaveLength(1);
	expect(bogus.error[0].startsWith(usagePrefix)).toBe(true);
	expect(extra.code).toBe(2);
	expect(extra.error[0]).toBe(bogus.error[0]);
	expect(h.ctor).not.toHaveBeenCalled();
	record('usage', [
		{ name: 'help prints usage to stdout and exits 0', input: ['--help'], output: help },
		{
			name: 'unknown option prints usage to stderr and exits 2',
			input: ['--bogus'],
			output: bogus
		},
		{
			name: 'positional argument prints usage to stderr and exits 2',
			input: ['extra'],
			output: extra
		}
	]);
});

test('pause and unpause toggle the supervisor without ticking', async () => {
	const paused = await invoke(['--pause']);
	const resumed = await invoke(['--unpause']);
	expect(paused).toEqual({ code: 0, log: ['cos-supervisor paused'], error: [] });
	expect(resumed).toEqual({ code: 0, log: ['cos-supervisor resumed'], error: [] });
	expect(h.pause).toHaveBeenNthCalledWith(1, true);
	expect(h.pause).toHaveBeenNthCalledWith(2, false);
	expect(h.tick).not.toHaveBeenCalled();
	expect(h.inspect).not.toHaveBeenCalled();
	record('pause-unpause', [
		{ name: 'pause flag pauses the supervisor', input: ['--pause'], output: paused },
		{ name: 'unpause flag resumes the supervisor', input: ['--unpause'], output: resumed }
	]);
});

test('status prints the inspection as JSON', async () => {
	h.inspect.mockResolvedValue({ a: 1 });
	const status = await invoke(['--status']);
	expect(status).toEqual({ code: 0, log: ['{"a":1}'], error: [] });
	expect(h.inspect).toHaveBeenCalledWith(expect.any(AbortSignal));
	expect(h.tick).not.toHaveBeenCalled();
	record('status', [
		{ name: 'status logs the inspection JSON and exits 0', input: ['--status'], output: status }
	]);
});

test('tick is silent when alive and logs other reports, exiting 1 on failure', async () => {
	h.tick
		.mockResolvedValueOnce({ status: 'alive' })
		.mockResolvedValueOnce({ status: 'restarted' })
		.mockResolvedValueOnce({ status: 'failed' });
	const alive = await invoke([]);
	const restarted = await invoke([]);
	const failed = await invoke([]);
	expect(alive).toEqual({ code: 0, log: [], error: [] });
	expect(restarted.code).toBe(0);
	expect(restarted.log).toEqual([
		'cos-supervisor 2026-01-02T03:04:05.000Z: {"status":"restarted"}'
	]);
	expect(failed.code).toBe(1);
	expect(failed.log).toEqual(['cos-supervisor 2026-01-02T03:04:05.000Z: {"status":"failed"}']);
	record('tick-logging', [
		{ name: 'alive tick writes nothing and exits 0', input: [], output: alive },
		{ name: 'restarted tick is logged and exits 0', input: [], output: restarted },
		{ name: 'failed tick is logged and exits 1', input: [], output: failed }
	]);
});

test('install and uninstall delegate to the LaunchAgent installer', async () => {
	h.install.mockResolvedValue('done');
	const install = await invoke(['--install', '--session', 'drill']);
	const uninstall = await invoke(['--uninstall']);
	expect(install).toEqual({ code: 0, log: ['done'], error: [] });
	expect(uninstall).toEqual({ code: 0, log: ['done'], error: [] });
	expect(h.install).toHaveBeenNthCalledWith(
		1,
		expect.objectContaining({ session: 'drill' }),
		{ program: ['/fake/harness', 'tracker', 'cos-supervise'], args: ['--session', 'drill'] },
		false
	);
	expect(h.install).toHaveBeenNthCalledWith(
		2,
		expect.any(Object),
		{ program: ['/fake/harness', 'tracker', 'cos-supervise'], args: [] },
		true
	);
	expect(h.ctor).not.toHaveBeenCalled();
	record('install', [
		{
			name: 'install passes the session and target arguments',
			input: ['--install', '--session', 'drill'],
			output: install
		},
		{ name: 'uninstall passes an empty argument list', input: ['--uninstall'], output: uninstall }
	]);
});

test('a thrown error is logged with a timestamp and returns 1', async () => {
	h.tick.mockRejectedValue(new Error('boom'));
	const thrown = await invoke([]);
	expect(thrown.code).toBe(1);
	expect(thrown.log).toEqual([]);
	expect(thrown.error).toHaveLength(1);
	expect(thrown.error[0]).toMatch(/^cos-supervisor \d{4}-\d\d-\d\dT\S+Z: boom$/);
	record('error', [
		{ name: 'rejected tick is logged with a timestamp and exits 1', input: [], output: thrown }
	]);
});
