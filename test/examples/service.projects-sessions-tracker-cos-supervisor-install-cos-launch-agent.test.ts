import { afterEach, beforeEach, test, vi } from 'vitest';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { cosHostCommand } from '../../src/adapters/projects-sessions/tracker-cos-supervisor/cosHostCommand';
import { installCosLaunchAgent } from '../../src/services/projects-sessions/tracker-cos-supervisor/installCosLaunchAgent';
import type { CosSupervisorOptions } from '../../src/services/projects-sessions/TrackerCosSupervisorService.types';

vi.mock('../../src/adapters/projects-sessions/tracker-cos-supervisor/cosHostCommand', () => ({
	cosHostCommand: vi.fn()
}));

const host = vi.mocked(cosHostCommand);
const unitId = 'service.projects-sessions-tracker-cos-supervisor-install-cos-launch-agent';
const label = 'local.harness.cos-supervisor';
const program = ['/usr/bin/node', '/app/cli.js', 'tracker', 'cos-supervisor'];
const args = ['--session', 'cos'];
const homes: string[] = [];

beforeEach(() => {
	host.mockReset();
	host.mockResolvedValue({ code: 0, stdout: '', stderr: '' });
});

afterEach(() => {
	for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function setup() {
	const home = mkdtempSync(join(tmpdir(), 'cos-launch-agent-'));
	homes.push(home);
	mkdirSync(join(home, 'work'));
	const options = {
		home,
		directory: join(home, 'work'),
		stateDirectory: join(home, 'state'),
		session: 'cos'
	} as CosSupervisorOptions;
	return { home, options, agent: join(home, 'Library', 'LaunchAgents', `${label}.plist`) };
}

/** Runs the body with process.platform stubbed, restoring the original descriptor afterwards. */
async function onPlatform<T>(platform: string, run: () => Promise<T>): Promise<T> {
	const original = Object.getOwnPropertyDescriptor(process, 'platform');
	Object.defineProperty(process, 'platform', { value: platform });
	try {
		return await run();
	} finally {
		if (original) Object.defineProperty(process, 'platform', original);
	}
}

function failureOf(run: Promise<unknown>): Promise<unknown> {
	return run.then(
		() => {
			throw new Error('Expected the LaunchAgent call to reject.');
		},
		(error: unknown) => error
	);
}

function describeError(error: unknown) {
	const { name, message } = error as Error;
	return { name, message };
}

function hostWords(): string[][] {
	return host.mock.calls.map(([, words]) => words);
}

function plistArguments(plist: string): string[] {
	const block = plist.slice(plist.indexOf('<key>ProgramArguments</key>'));
	const body = block.slice(0, block.indexOf('</array>'));
	return [...body.matchAll(/<string>(.*?)<\/string>/g)].map(([, value]) => value);
}

/** Replaces the per-run temp home so recorded inputs and outputs stay identical across runs. */
function portable(value: unknown, home: string): unknown {
	return JSON.parse(JSON.stringify(value).replaceAll(home, '<home>'));
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	recordExampleCases(
		{
			unitId,
			symbol: 'installCosLaunchAgent',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('installCosLaunchAgent refuses to run off macOS', async () => {
	const { home, options } = setup();
	const launch = { program: ['p'], args: [] };
	const error = await onPlatform('linux', () =>
		failureOf(installCosLaunchAgent(options, launch, false))
	);
	expect(error).toBeInstanceOf(DOMException);
	expect((error as DOMException).name).toBe('NotSupportedError');
	expect((error as DOMException).message).toBe('The LaunchAgent is only for macOS');
	expect(host).not.toHaveBeenCalled();
	record('non-mac', [
		{
			name: 'linux install is refused before launchctl runs',
			input: portable({ options, launch, remove: false }, home),
			error: describeError(error)
		}
	]);
});

test('installCosLaunchAgent remove boots out the agent and deletes its plist', async () => {
	const { home, options, agent } = setup();
	mkdirSync(dirname(agent), { recursive: true });
	writeFileSync(agent, 'previous plist');
	host.mockResolvedValue({ code: 1, stdout: '', stderr: '' });
	const launch = { program, args };
	const result = await onPlatform('darwin', () => installCosLaunchAgent(options, launch, true));
	expect(result).toBe(`Removed ${label}`);
	expect(existsSync(agent)).toBe(false);
	expect(host).toHaveBeenCalledTimes(1);
	const [target, words, signal] = host.mock.calls[0];
	expect(target).toBe(options);
	expect(words).toEqual(['/bin/launchctl', 'bootout', `gui/${process.getuid?.()}/${label}`]);
	expect(signal).toBeInstanceOf(AbortSignal);
	record('remove', [
		{
			name: 'remove deletes the plist and returns the removal message',
			input: portable({ options, launch, remove: true }, home),
			output: { result, hostCalls: hostWords() }
		}
	]);
});

test('installCosLaunchAgent install writes a private plist and bootstraps it', async () => {
	const { home, options, agent } = setup();
	const launch = { program, args };
	const result = await onPlatform('darwin', () => installCosLaunchAgent(options, launch, false));
	expect(result).toBe(
		`Installed ${label}, checking tmux cos every 60 s; log ${home}/state/cos.log`
	);
	expect(statSync(agent).mode & 0o777).toBe(0o600);
	const plist = readFileSync(agent, 'utf8');
	for (const word of [
		'<string>/usr/bin/node</string>',
		'<string>/app/cli.js</string>',
		'<string>--session</string>',
		`<string>${home}/state/cos.log</string>`
	])
		expect(plist).toContain(word);
	expect(hostWords()).toEqual([
		['/bin/launchctl', 'bootout', `gui/${process.getuid?.()}/${label}`],
		['/bin/launchctl', 'bootstrap', `gui/${process.getuid?.()}`, agent]
	]);
	record('install', [
		{
			name: 'install writes the plist and bootstraps it after bootout',
			input: portable({ options, launch, remove: false }, home),
			output: portable({ result, hostCalls: hostWords(), plist }, home)
		}
	]);
});

test('installCosLaunchAgent uses the released executable link when present', async () => {
	const { home, options, agent } = setup();
	const link = join(home, '.local', 'libexec', 'harness', 'harness');
	mkdirSync(dirname(link), { recursive: true });
	writeFileSync(link, '');
	const launch = { program, args };
	await onPlatform('darwin', () => installCosLaunchAgent(options, launch, false));
	const plist = readFileSync(agent, 'utf8');
	const programArguments = plistArguments(plist);
	expect(programArguments).toEqual([link, 'tracker', 'cos-supervisor', '--session', 'cos']);
	expect(plist).not.toContain('/usr/bin/node');
	expect(plist).not.toContain('/app/cli.js');
	record('released-link', [
		{
			name: 'released link replaces the node entry point',
			input: portable({ options, launch, remove: false }, home),
			output: portable({ programArguments }, home)
		}
	]);
});

test('installCosLaunchAgent rejects a working directory that is not a directory', async () => {
	const { home, options, agent } = setup();
	const directory = join(home, 'missing');
	const launch = { program, args };
	const error = await onPlatform('darwin', () =>
		failureOf(installCosLaunchAgent({ ...options, directory }, launch, false))
	);
	expect(error).toBeInstanceOf(TypeError);
	expect((error as TypeError).message).toBe(`${directory} is not a directory`);
	expect(existsSync(agent)).toBe(false);
	expect(hostWords()).toEqual([
		['/bin/launchctl', 'bootout', `gui/${process.getuid?.()}/${label}`]
	]);
	record('bad-directory', [
		{
			name: 'missing working directory is rejected before bootstrap',
			input: portable({ options: { ...options, directory }, launch, remove: false }, home),
			error: describeError(error)
		}
	]);
});

test('installCosLaunchAgent reports a failed bootstrap and keeps the plist', async () => {
	const { home, options, agent } = setup();
	host
		.mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' })
		.mockResolvedValueOnce({ code: 5, stdout: '', stderr: ' boom\n' });
	const launch = { program, args };
	const error = await onPlatform('darwin', () =>
		failureOf(installCosLaunchAgent(options, launch, false))
	);
	expect(error).toBeInstanceOf(DOMException);
	expect((error as DOMException).name).toBe('OperationError');
	expect((error as DOMException).message).toBe('launchctl bootstrap failed: boom');
	expect(existsSync(agent)).toBe(true);
	record('bootstrap-failed', [
		{
			name: 'failed bootstrap reports stderr and leaves the plist',
			input: portable({ options, launch, remove: false }, home),
			error: describeError(error)
		}
	]);
});
