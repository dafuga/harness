import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { workerScript } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedWorkerProcess';
import {
	trackerManagedEvidence,
	trackerManagedToken
} from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedLaunchReceipt';
import { trackerManagedHostLauncher } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher';
import type {
	TrackerHostLaunchPort,
	TrackerHostStartRequest
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import { managedFixtureBindings } from '../../support/trackerManagedProcessFixture';
import { withTempRepo } from '../../support/temporary';
import { seedManagedFixtureOrigin } from '../../support/trackerManagedGitFixture';

test(
	'runs the mock Antigravity executable in a managed tmux attempt and seals its receipt',
	{ timeout: 30_000 },
	() =>
		withTempRepo(async (repo) => {
			const { root } = repo;
			seedManagedFixtureOrigin(repo);
			const { config } = managedFixtureBindings(root);
			const agy = join(root, 'agy');
			const proof = join(root, 'gemini-proof.json');
			writeFileSync(agy, `#!${process.execPath}\n${mockProgram(proof)}`, { mode: 0o700 });
			const node = 'daniel-primary-mbp';
			const itemId = 'gemini0001';
			const key = JSON.stringify([itemId, 'mock-gemini', 1]);
			const launcher = trackerManagedHostLauncher(
				{ ...config, native: { ...config.native, agy } },
				{ client: { node, role: 'hub' as const, apiPort: 49281 }, platform: 'darwin' }
			);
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
			expect(await launcher.start(input, signal)).toMatchObject({
				status: 'started',
				session: { key, itemId, tmux: 'auto-gemini-r1' }
			});
			await expect(launcher.inspect({ node, keys: [key] }, signal)).resolves.toMatchObject([
				{ key, itemId, state: 'exited', exitCode: 0 }
			]);
			const result = JSON.parse(readFileSync(proof, 'utf8'));
			expect(result).toMatchObject({ itemId, runId: '1', inheritedSecret: false });
			expect(result.cwd).toMatch(/\/effects\/[a-f\d]{64}\/worktree$/);
			expect(result.args.slice(0, 4)).toEqual([
				'--dangerously-skip-permissions',
				'--model',
				'gemini-4-hydrogen-low',
				'--settings'
			]);
			expect(JSON.parse(result.args[4])).toEqual({
				useG1Credits: false,
				modelProvider: '',
				trustedWorkspaces: [result.cwd]
			});
			expect(result.args[5]).toBe('--prompt-interactive');
			expect(result.args[6]).toContain('Your tracker item is gemini0001.');
			await expectPartnerModelStarted(launcher, input, proof, signal);
			await expectUnavailableModelRejected(launcher, input, signal);
		})
);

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
	expect(result.args.slice(1, 4)).toEqual(['--model', 'claude-sonnet-5-5-low', '--settings']);
	expect(JSON.parse(result.args[4])).toEqual({
		useG1Credits: false,
		modelProvider: '',
		trustedWorkspaces: [result.cwd]
	});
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

test(
	're-checks Antigravity models after a transient error and captures lost pane tail diagnostics',
	() =>
		withTempRepo(async (repo) => {
			const { root } = repo;
			seedManagedFixtureOrigin(repo);
			const { config } = managedFixtureBindings(root);
			const agy = join(root, 'agy');
			const state = join(root, 'agy-calls');
			const recheckScript = `#!${process.execPath}\nconst fs = require('node:fs'); if (process.argv[2] === 'models') { const n = (fs.existsSync(${JSON.stringify(state)}) ? Number(fs.readFileSync(${JSON.stringify(state)}, 'utf8')) : 0) + 1; fs.writeFileSync(${JSON.stringify(state)}, String(n)); if (n === 1) process.exit(1); process.stdout.write('gemini-4-hydrogen-low Gemini 4 Hydrogen (Low)\\n'); }`;
			writeFileSync(agy, recheckScript, { mode: 0o700 });
			const node = 'daniel-primary-mbp';
			const launcher = trackerManagedHostLauncher(
				{ ...config, native: { ...config.native, agy } },
				{ client: { node, role: 'hub', apiPort: 49281 }, platform: 'darwin' }
			);
			const reply = await launcher.start(
				{
					node,
					itemId: 'gemretry01',
					key: JSON.stringify(['gemretry01', 'mock-retry', 1]),
					runId: 1,
					repo: root,
					platform: 'macos',
					backend: 'native',
					brief: 'MOCK Gemini transient recheck.',
					queuedAt: Date.now(),
					selection: { provider: 'gemini', model: 'gemini-4-hydrogen', intelligence: 'low' }
				},
				new AbortController().signal
			);
			expect(reply).toMatchObject({ status: 'started' });
			expect(readFileSync(state, 'utf8')).toBe('2');
			verifyLostPaneTail(root);
		}),
	30_000
);

function verifyLostPaneTail(root: string) {
	const key = JSON.stringify(['lostpane01', 'tok', 1]);
	const token = trackerManagedToken('daniel-primary-mbp', key);
	const receipt = {
		node: 'daniel-primary-mbp',
		runId: 1,
		itemId: 'lostpane01',
		key,
		token,
		tmux: 'auto-lostpa-r1',
		issuedAt: Date.now()
	};
	const attempt = join(root, 'attempt');
	mkdirSync(attempt, { mode: 0o700 });
	writeFileSync(join(attempt, 'started'), token + '\n', { mode: 0o600 });
	const tail = 'Bearer sk-secret-token-value\nfatal OOM killed pane\n';
	writeFileSync(join(attempt, 'pane-tail'), tail, { mode: 0o600 });
	const lost = trackerManagedEvidence(attempt, receipt, 'absent');
	expect(lost).toMatchObject({
		state: 'lost',
		diagnostic: expect.stringContaining('fatal OOM killed pane')
	});
	expect(lost?.diagnostic).not.toContain('sk-secret-token-value');
	const fakeTmux = join(root, 'fake-tmux');
	writeFileSync(fakeTmux, `#!${process.execPath}\nconsole.log('fatal worker SIGTERM');`, {
		mode: 0o700
	});
	writeFileSync(join(attempt, 'launch.sh'), workerScript, { mode: 0o700 });
	const env = {
		...process.env,
		HARNESS_EXECUTABLE: '/usr/bin/true',
		HARNESS_TRACKER_MAX_RUN_MINUTES: '15',
		HARNESS_TRACKER_TMUX: fakeTmux,
		HARNESS_TRACKER_SOCKET: 'default',
		HARNESS_TRACKER_PANE: receipt.tmux
	};
	const args = [join(attempt, 'launch.sh'), attempt, token, '/bin/sh', '-c', 'kill -TERM $$'];
	try {
		execFileSync('/bin/sh', args, { env });
	} catch {
		/* expected */
	}
	expect(trackerManagedEvidence(attempt, receipt, 'absent')).toMatchObject({
		state: 'exited',
		exitCode: 143,
		diagnostic: expect.stringContaining('fatal worker SIGTERM')
	});
}
