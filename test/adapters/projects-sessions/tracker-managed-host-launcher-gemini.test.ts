import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { trackerManagedHostLauncher } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher';
import type {
	TrackerHostLaunchPort,
	TrackerHostStartRequest
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import { managedFixtureBindings } from '../../support/trackerManagedProcessFixture';
import { withTempRepo } from '../../support/temporary';
import { seedManagedFixtureOrigin } from '../../support/trackerManagedGitFixture';

test('runs the mock Antigravity executable in a managed tmux attempt and seals its receipt', () =>
	withTempRepo(async (repo) => {
		const { root } = repo;
		seedManagedFixtureOrigin(repo);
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

function mockProgram(proof: string) {
	return `const { writeFileSync } = require('node:fs');
if (process.argv[2] === 'models') { process.stdout.write('gemini-4-hydrogen-low Gemini 4 Hydrogen (Low)\\nclaude-sonnet-5-5-low Claude Sonnet 5.5 (Low)\\n'); process.exit(0); }
writeFileSync(${JSON.stringify(proof)}, JSON.stringify({
  itemId: process.env.TRACKER_ITEM_ID, runId: process.env.TRACKER_RUN_ID, cwd: process.cwd(),
  args: process.argv.slice(2), inheritedSecret: Boolean(process.env.FIXTURE_SECRET)
}));`;
}
