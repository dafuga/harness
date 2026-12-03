import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { cosHostCommand } from '../../src/adapters/projects-sessions/tracker-cos-supervisor/cosHostCommand';
import { installCosLaunchAgent } from '../../src/services/projects-sessions/tracker-cos-supervisor/installCosLaunchAgent';
import type { CosSupervisorOptions } from '../../src/services/projects-sessions/TrackerCosSupervisorService.types';
import { createTempDirectorySync } from '../support/temporary';

vi.mock('../../src/adapters/projects-sessions/tracker-cos-supervisor/cosHostCommand', () => ({
	cosHostCommand: vi.fn()
}));

const unitId = 'service.projects-sessions-tracker-cos-supervisor-install-cos-launch-agent';
const symbol = 'installCosLaunchAgent';
const label = 'local.harness.cos-supervisor';
const domain = `gui/${process.getuid?.()}`;
const host = vi.mocked(cosHostCommand);
const ok = { code: 0, stdout: '', stderr: '' };
const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
const program = ['/usr/bin/node', '/app/cli.js', 'tracker', 'cos-supervisor'];
const args = ['--session', 'cos'];

let home = '';
let agent = '';
let options: CosSupervisorOptions;

function setPlatform(value: string): void {
	Object.defineProperty(process, 'platform', { value });
}

function commands(): unknown[] {
	return host.mock.calls.map(([, command]) => command);
}

async function failureOf(promise: Promise<unknown>): Promise<Error> {
	try {
		await promise;
	} catch (error) {
		return error as Error;
	}
	throw new Error('expected the call to reject');
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

beforeEach(() => {
	home = createTempDirectorySync('cos-launch-agent-');
	agent = join(home, 'Library', 'LaunchAgents', `${label}.plist`);
	const directory = join(home, 'work');
	mkdirSync(directory, { recursive: true });
	options = {
		home,
		directory,
		stateDirectory: join(home, 'state'),
		session: 'cos'
	} as unknown as CosSupervisorOptions;
	host.mockReset();
	host.mockResolvedValue(ok);
	setPlatform('darwin');
});

afterEach(() => {
	rmSync(home, { recursive: true, force: true });
	if (originalPlatform) Object.defineProperty(process, 'platform', originalPlatform);
});

test('Refuses to run off macOS', async () => {
	setPlatform('linux');
	const error = await failureOf(
		installCosLaunchAgent(options, { program: ['p'], args: [] }, false)
	);

	expect(error.name).toBe('NotSupportedError');
	expect(error.message).toBe('The LaunchAgent is only for macOS');
	expect(host).not.toHaveBeenCalled();
	record('non-mac', [
		{
			name: 'linux install is refused before launchctl runs',
			input: { platform: 'linux', program: ['p'], args: [], remove: false },
			error: 'NotSupportedError: The LaunchAgent is only for macOS'
		}
	]);
});

test('Removal boots out and deletes the plist', async () => {
	mkdirSync(join(home, 'Library', 'LaunchAgents'), { recursive: true });
	writeFileSync(agent, 'stale');
	host.mockResolvedValueOnce({ code: 1, stdout: '', stderr: 'not loaded' });

	const result = await installCosLaunchAgent(options, { program: ['p'], args: [] }, true);

	expect(result).toBe(`Removed ${label}`);
	expect(existsSync(agent)).toBe(false);
	expect(host).toHaveBeenCalledTimes(1);
	expect(host.mock.calls[0][0]).toBe(options);
	expect(commands()).toEqual([['/bin/launchctl', 'bootout', `${domain}/${label}`]]);
	expect(host.mock.calls[0][2]).toBeInstanceOf(AbortSignal);
	record('remove', [
		{
			name: 'remove boots out the agent and deletes the plist',
			input: { program: ['p'], args: [], remove: true, bootoutCode: 1 },
			output: `Removed ${label}`
		}
	]);
});

test('Installs and bootstraps the plist', async () => {
	const log = join(home, 'state', 'cos.log');

	const result = await installCosLaunchAgent(options, { program, args }, false);

	expect(result).toBe(`Installed ${label}, checking tmux cos every 60 s; log ${log}`);
	expect(statSync(agent).mode & 0o777).toBe(0o600);
	const plist = readFileSync(agent, 'utf8');
	for (const word of ['/usr/bin/node', '/app/cli.js', '--session', log])
		expect(plist).toContain(`<string>${word}</string>`);
	expect(commands()).toEqual([
		['/bin/launchctl', 'bootout', `${domain}/${label}`],
		['/bin/launchctl', 'bootstrap', domain, agent]
	]);
	record('install', [
		{
			name: 'install writes the plist and bootstraps it',
			input: { program, args, remove: false },
			output: result
		}
	]);
});

test('Uses the released executable link when present', async () => {
	const link = join(home, '.local', 'libexec', 'harness', 'harness');
	mkdirSync(join(home, '.local', 'libexec', 'harness'), { recursive: true });
	writeFileSync(link, '');

	await installCosLaunchAgent(options, { program, args }, false);

	const plist = readFileSync(agent, 'utf8');
	for (const word of [link, 'tracker', 'cos-supervisor', '--session', 'cos'])
		expect(plist).toContain(`<string>${word}</string>`);
	expect(plist).not.toContain('<string>/usr/bin/node</string>');
	expect(plist).not.toContain('<string>/app/cli.js</string>');
	record('released-link', [
		{
			name: 'released link replaces node and cli.js in the program arguments',
			input: { link, program, args },
			output: [link, 'tracker', 'cos-supervisor', ...args]
		}
	]);
});

test('Rejects a working directory that is not a directory', async () => {
	options.directory = join(home, 'missing');

	const error = await failureOf(installCosLaunchAgent(options, { program, args }, false));

	expect(error.name).toBe('TypeError');
	expect(error.message).toBe(`${options.directory} is not a directory`);
	expect(existsSync(agent)).toBe(false);
	expect(commands()).toEqual([['/bin/launchctl', 'bootout', `${domain}/${label}`]]);
	record('bad-directory', [
		{
			name: 'missing directory is rejected after bootout and before bootstrap',
			input: { directory: options.directory, remove: false },
			error: `TypeError: ${options.directory} is not a directory`
		}
	]);
});

test('Reports a failed bootstrap', async () => {
	host.mockResolvedValueOnce(ok).mockResolvedValueOnce({ code: 5, stdout: '', stderr: ' boom\n' });

	const error = await failureOf(installCosLaunchAgent(options, { program, args }, false));

	expect(error.name).toBe('OperationError');
	expect(error.message).toBe('launchctl bootstrap failed: boom');
	expect(existsSync(agent)).toBe(true);
	record('bootstrap-failed', [
		{
			name: 'failed bootstrap rejects and leaves the plist in place',
			input: { bootstrapCode: 5, stderr: ' boom\n' },
			error: 'OperationError: launchctl bootstrap failed: boom'
		}
	]);
});
