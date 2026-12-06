import { beforeEach, expect as vitestExpect, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerCosSupervisorCommand } from '../../src/commands/projects-sessions/TrackerCosSupervisorCommand';

const h = vi.hoisted(() => ({
	pause: vi.fn(),
	inspect: vi.fn(),
	tick: vi.fn(),
	ctor: vi.fn(),
	install: vi.fn()
}));

vi.mock('../../src/services/projects-sessions/TrackerCosSupervisorService', () => ({
	TrackerCosSupervisorService: class {
		pause = h.pause;
		inspect = h.inspect;
		tick = h.tick;
		constructor(options: unknown) {
			h.ctor(options);
		}
	}
}));

vi.mock(
	'../../src/services/projects-sessions/tracker-cos-supervisor/installCosLaunchAgent',
	() => ({
		installCosLaunchAgent: h.install
	})
);

vi.mock('../../src/commands/projects-sessions/tracker-command/harnessSelfCommand', () => ({
	harnessSelfCommand: () => ['/fake/harness']
}));

const symbol = 'TrackerCosSupervisorCommand';
const unitId = 'command.projects-sessions-tracker-cos-supervisor';

function setup() {
	for (const fake of [h.pause, h.inspect, h.tick, h.ctor, h.install]) fake.mockReset();
	return {
		log: vi.spyOn(console, 'log').mockImplementation(() => undefined),
		error: vi.spyOn(console, 'error').mockImplementation(() => undefined)
	};
}

function record(state: string, file: string, cases: Parameters<typeof recordExampleCases>[1]) {
	return recordExampleCases({ unitId, symbol, state, evidence: 'examples-cases', file }, cases);
}

beforeEach(() => {
	vi.restoreAllMocks();
});

test('help prints usage with 0; unknown options or positionals print it to stderr with 2', async () => {
	const { log, error } = setup();
	const command = new TrackerCosSupervisorCommand();
	const helped = await command.run(['--help']);
	const bogus = await command.run(['--bogus']);
	const extra = await command.run(['extra']);
	expect(helped).toBe(0);
	expect(bogus).toBe(2);
	expect(extra).toBe(2);
	const usage = String(log.mock.calls[0]?.[0]);
	expect(usage.startsWith('Usage: harness tracker cos-supervise [--status | --pause')).toBe(true);
	expect(error.mock.calls.map((call) => String(call[0]))).toEqual([usage, usage]);
	expect(h.ctor).not.toHaveBeenCalled();
	record('usage', 'usage.json', [
		{ name: '--help returns 0 and logs usage', input: ['--help'], output: 0 },
		{ name: '--bogus returns 2 and logs usage to stderr', input: ['--bogus'], output: 2 },
		{ name: 'extra positional returns 2', input: ['extra'], output: 2 }
	]);
});

test('pause and unpause toggle the supervisor without ticking', async () => {
	const { log } = setup();
	const command = new TrackerCosSupervisorCommand();
	const paused = await command.run(['--pause']);
	const resumed = await command.run(['--unpause']);
	expect(paused).toBe(0);
	expect(resumed).toBe(0);
	expect(h.pause).toHaveBeenNthCalledWith(1, true);
	expect(h.pause).toHaveBeenNthCalledWith(2, false);
	expect(log).toHaveBeenNthCalledWith(1, 'cos-supervisor paused');
	expect(log).toHaveBeenNthCalledWith(2, 'cos-supervisor resumed');
	expect(h.tick).not.toHaveBeenCalled();
	expect(h.inspect).not.toHaveBeenCalled();
	record('pause-unpause', 'pause-unpause.json', [
		{ name: '--pause sets paused true', input: ['--pause'], output: 0 },
		{ name: '--unpause sets paused false', input: ['--unpause'], output: 0 }
	]);
});

test('status prints the inspection as JSON', async () => {
	const { log } = setup();
	h.inspect.mockResolvedValue({ a: 1 });
	const code = await new TrackerCosSupervisorCommand().run(['--status']);
	expect(code).toBe(0);
	expect(log).toHaveBeenCalledWith('{"a":1}');
	const signal = h.inspect.mock.calls[0]?.[0];
	expect(signal).toBeInstanceOf(AbortSignal);
	expect(h.tick).not.toHaveBeenCalled();
	record('status', 'status.json', [
		{ name: '--status logs the inspection JSON', input: ['--status'], output: 0 }
	]);
});

test('a healthy tick is silent; other reports are logged and failed exits 1', async () => {
	const { log } = setup();
	const command = new TrackerCosSupervisorCommand();
	h.tick.mockResolvedValueOnce({ status: 'alive' });
	expect(await command.run([])).toBe(0);
	expect(log).not.toHaveBeenCalled();
	h.tick.mockResolvedValueOnce({ status: 'restarted' });
	expect(await command.run([])).toBe(0);
	h.tick.mockResolvedValueOnce({ status: 'failed' });
	expect(await command.run([])).toBe(1);
	expect(log).toHaveBeenCalledTimes(2);
	vitestExpect(String(log.mock.calls[0]?.[0])).toMatch(
		/^cos-supervisor \S+: \{"status":"restarted"\}$/
	);
	vitestExpect(String(log.mock.calls[1]?.[0])).toMatch(
		/^cos-supervisor \S+: \{"status":"failed"\}$/
	);
	record('tick-logging', 'tick-logging.json', [
		{ name: 'alive tick writes nothing and returns 0', input: [], output: 0 },
		{ name: 'restarted tick is logged and returns 0', input: [], output: 0 },
		{ name: 'failed tick is logged and returns 1', input: [], output: 1 }
	]);
});

test('install and uninstall delegate to the LaunchAgent installer with the given settings', async () => {
	const { log } = setup();
	h.install.mockResolvedValue('done');
	const command = new TrackerCosSupervisorCommand();
	expect(await command.run(['--install', '--session', 'drill'])).toBe(0);
	expect(log).toHaveBeenCalledWith('done');
	expect(h.install).toHaveBeenCalledWith(
		expect.objectContaining({ session: 'drill' }),
		{
			program: ['/fake/harness', 'tracker', 'cos-supervise'],
			args: ['--session', 'drill']
		},
		false
	);
	expect(await command.run(['--uninstall'])).toBe(0);
	expect(h.install).toHaveBeenLastCalledWith(
		expect.anything(),
		expect.objectContaining({ args: [] }),
		true
	);
	expect(h.ctor).not.toHaveBeenCalled();
	record('install', 'install.json', [
		{
			name: '--install --session drill delegates to installer',
			input: ['--install', '--session', 'drill'],
			output: 0
		},
		{ name: '--uninstall delegates with uninstall flag', input: ['--uninstall'], output: 0 }
	]);
});

test('a thrown error is logged with a timestamp and returns 1', async () => {
	const { error } = setup();
	h.tick.mockRejectedValueOnce(new Error('boom'));
	const code = await new TrackerCosSupervisorCommand().run([]);
	expect(code).toBe(1);
	expect(error).toHaveBeenCalledTimes(1);
	vitestExpect(String(error.mock.calls[0]?.[0])).toMatch(
		/^cos-supervisor \d{4}-\d\d-\d\dT\S+Z: boom$/
	);
	record('error', 'error.json', [
		{ name: 'rejected tick is logged and returns 1', input: [], error: 'boom' }
	]);
});
