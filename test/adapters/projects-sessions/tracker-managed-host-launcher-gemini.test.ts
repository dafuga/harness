import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { trackerManagedHostLauncher } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher';
import type {
	TrackerHostLaunchPort,
	TrackerHostStartRequest
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import { managedFixtureBindings } from '../../support/trackerManagedProcessFixture';
import { withTempRepo } from '../../support/temporary';

test('runs the mock Antigravity executable in a managed tmux attempt and seals its receipt', () =>
	withTempHome(async (root) => {
		const { config } = managedFixtureBindings(root);
		const agy = join(root, 'agy');
		const proof = join(root, 'gemini-proof.json');
		writeFileSync(agy, `#!${process.execPath}\n${mockProgram(proof)}`, { mode: 0o700 });
		const node = 'daniel-primary-mbp';
		const client = { node, role: 'hub' as const, apiPort: 49281 };
		const launcher = trackerManagedHostLauncher(
			{ ...config, native: { ...config.native, agy } },
			{ client, platform: 'darwin' }
		);
		const itemId = 'gemini0001';
		const key = JSON.stringify([itemId, 'mock-gemini', 1]);
		const signal = new AbortController().signal;
		const input = {
			node,
			itemId,
			key,
			runId: 1,
			repo: root,
			platform: 'macos',
			backend: 'native',
			brief: 'MOCK Gemini fixture. Do not use the network.',
			queuedAt: Date.now(),
			selection: { provider: 'gemini', model: 'gemini-4-hydrogen', intelligence: 'low' }
		} as const;
		const started = await launcher.start(input, signal);
		expect(started).toMatchObject({
			status: 'started',
			session: { key, itemId, tmux: 'auto-gemini-r1' }
		});
		await expect(launcher.inspect({ node, keys: [key] }, signal)).resolves.toMatchObject([
			{ key, itemId, state: 'exited', exitCode: 0 }
		]);
		const result = JSON.parse(readFileSync(proof, 'utf8'));
		expect(result).toMatchObject({ itemId, runId: '1', inheritedSecret: false });
		expect(result.cwd).toMatch(/\/effects\/[a-f\d]{64}\/worktree$/);
		expect(result.trustedWorkspaces).toContain(result.cwd);
		expect(result.args.slice(0, 6)).toEqual([
			'--dangerously-skip-permissions',
			'--model',
			'gemini-4-hydrogen-low',
			'--settings',
			'{"useG1Credits":false,"modelProvider":""}',
			'--prompt-interactive'
		]);
		expect(result.args[6]).toContain('Your tracker item is gemini0001.');
		await expectPartnerModelStarted(launcher, input, proof, signal);
		await expectUnavailableModelRejected(launcher, input, signal);
	}));

async function expectPartnerModelStarted(
	launcher: TrackerHostLaunchPort,
	input: TrackerHostStartRequest,
	proof: string,
	signal: AbortSignal
) {
	const key = JSON.stringify([input.itemId, 'mock-gemini', 2]);
	const partner = {
		...input,
		runId: 2,
		key,
		selection: {
			provider: 'gemini',
			model: 'antigravity-claude-sonnet-5-5',
			intelligence: 'low'
		} as const
	};
	await expect(launcher.start(partner, signal)).resolves.toMatchObject({ status: 'started' });
	await expect(launcher.inspect({ node: input.node, keys: [key] }, signal)).resolves.toMatchObject([
		{ key, state: 'exited', exitCode: 0 }
	]);
	const result = JSON.parse(readFileSync(proof, 'utf8'));
	expect(result.args.slice(1, 5)).toEqual([
		'--model',
		'claude-sonnet-5-5-low',
		'--settings',
		'{"useG1Credits":false,"modelProvider":""}'
	]);
}

test('pre-trusts git worktrees and ops-workdir in Antigravity settings before launching agy', () =>
	withTempHome(async (root, fakeHome) => {
		const settingsDir = join(fakeHome, '.gemini', 'antigravity-cli');
		mkdirSync(settingsDir, { recursive: true });
		const settingsPath = join(settingsDir, 'settings.json');
		writeFileSync(
			settingsPath,
			JSON.stringify({ theme: 'dark', trustedWorkspaces: ['/tmp/existing'] })
		);
		const { config } = managedFixtureBindings(root);
		const agy = join(root, 'agy');
		const proof = join(root, 'gemini-pretrust-proof.json');
		writeFileSync(agy, `#!${process.execPath}\n${mockProgram(proof)}`, { mode: 0o700 });
		const opsWorkdir = join(root, 'ops-workdir');
		mkdirSync(opsWorkdir);
		const node = 'daniel-primary-mbp';
		const client = { node, role: 'hub' as const, apiPort: 49281 };
		const launcher = trackerManagedHostLauncher(
			{ ...config, opsWorkdir, native: { ...config.native, agy } },
			{ client, platform: 'darwin' }
		);
		const signal = new AbortController().signal;
		const opsInput = {
			node,
			itemId: 'ha986a',
			key: JSON.stringify(['ha986a', 'mock-ops', 1]),
			runId: 628,
			workdir: opsWorkdir,
			platform: 'macos',
			backend: 'native',
			brief: 'MOCK Fluora ops-workdir fixture. Do not use the network.',
			queuedAt: Date.now(),
			selection: { provider: 'gemini', model: 'gemini-4-hydrogen', intelligence: 'low' }
		} as const;
		expect(await launcher.start(opsInput, signal)).toMatchObject({ status: 'started' });
		await expect(launcher.inspect({ node, keys: [opsInput.key] }, signal)).resolves.toMatchObject([
			{ key: opsInput.key, itemId: 'ha986a', state: 'exited', exitCode: 0 }
		]);
		const opsResult = JSON.parse(readFileSync(proof, 'utf8'));
		expect(opsResult.cwd).toBe(realpathSync(opsWorkdir));
		expect(opsResult.trustedWorkspaces).toContain('/tmp/existing');
		expect(opsResult.trustedWorkspaces).toContain(realpathSync(opsWorkdir));
		expect(JSON.parse(readFileSync(settingsPath, 'utf8')).theme).toBe('dark');
	}));

async function expectUnavailableModelRejected(
	launcher: TrackerHostLaunchPort,
	input: TrackerHostStartRequest,
	signal: AbortSignal
) {
	const unavailable = {
		...input,
		runId: 3,
		key: JSON.stringify([input.itemId, 'mock-gemini', 3]),
		selection: { provider: 'gemini', model: 'gemini-4-carbon', intelligence: 'high' } as const
	};
	await expect(launcher.start(unavailable, signal)).resolves.toMatchObject({
		status: 'rejected',
		detail: expect.stringContaining('requested model is unavailable')
	});
	await expect(
		launcher.inspect({ node: input.node, keys: [unavailable.key] }, signal)
	).resolves.toEqual([]);
}

function withTempHome(run: (root: string, fakeHome: string) => Promise<void>) {
	return withTempRepo(async ({ root, git }) => {
		git('commit', '--allow-empty', '-m', 'Gemini fixture source');
		const fakeHome = join(root, 'home');
		mkdirSync(fakeHome, { recursive: true });
		const previousHome = process.env.HOME;
		process.env.HOME = fakeHome;
		try {
			await run(root, fakeHome);
		} finally {
			if (previousHome === undefined) delete process.env.HOME;
			else process.env.HOME = previousHome;
		}
	});
}

function mockProgram(proof: string) {
	return `const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
if (process.argv[2] === 'models') { process.stdout.write('gemini-4-hydrogen-low Gemini 4 Hydrogen (Low)\\nclaude-sonnet-5-5-low Claude Sonnet 5.5 (Low)\\n'); process.exit(0); }
let trustedWorkspaces = [];
try {
  const s = JSON.parse(readFileSync(join(process.env.HOME, '.gemini', 'antigravity-cli', 'settings.json'), 'utf8'));
  if (Array.isArray(s.trustedWorkspaces)) trustedWorkspaces = s.trustedWorkspaces;
} catch {}
writeFileSync(${JSON.stringify(proof)}, JSON.stringify({
  itemId: process.env.TRACKER_ITEM_ID, runId: process.env.TRACKER_RUN_ID, cwd: process.cwd(),
  args: process.argv.slice(2), inheritedSecret: Boolean(process.env.FIXTURE_SECRET),
  trustedWorkspaces
}));`;
}
