import {
	mkdirSync,
	readFileSync,
	renameSync,
	symlinkSync,
	unlinkSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { trackerManagedHostLauncher } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher';
import { trackerManagedToken } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedLaunchReceipt';
import type { TrackerHostStartRequest } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import { managedFixtureBindings } from '../../support/trackerManagedProcessFixture';
import { withTempRepo } from '../../support/temporary';
import { seedManagedFixtureOrigin } from '../../support/trackerManagedGitFixture';

const node = 'daniel-primary-mbp';
const client = { node, role: 'hub' as const, apiPort: 49281, syncPort: 49282 };

test(
	'a managed provider is refreshed on launch and reconciled after its pane dies or disappears',
	{ timeout: 30_000 },
	() =>
		withTempRepo(async (repo) => {
			const { root } = repo;
			seedManagedFixtureOrigin(repo);
			const paths = managedFixtureBindings(root);
			const log = join(root, 'versions');
			const codex = join(root, 'codex-link');
			const [previous, next] = ['1.0.0', '1.0.1'].map((v) => installVersion(root, v, log));
			pointLink(codex, previous);
			const config = { ...paths.config, native: { ...paths.config.native, codex } };
			const launcher = trackerManagedHostLauncher(config, { client, platform: 'darwin' });
			const signal = new AbortController().signal;
			await launcher.start(launchInput(root, 1, 'abc123def4'), signal);
			pointLink(codex, next);
			const latest = launchInput(root, 2, 'def123abc4');
			await launcher.start(latest, signal);
			expect(readFileSync(log, 'utf8')).toBe('1.0.0\n1.0.1\n');
			await verifyLostProvider(launcher, latest, paths.config.stateDirectory, signal);
		})
);

async function verifyLostProvider(
	launcher: ReturnType<typeof trackerManagedHostLauncher>,
	{ repo, key }: { repo: string; key: string },
	attempts: string,
	signal: AbortSignal
) {
	const token = trackerManagedToken(node, key);
	// A killed worker may leave its start receipt and tmux ownership marker but no exit receipt.
	unlinkSync(join(attempts, token, 'exit'));
	const probe = join(repo, 'tmux-presence');
	const panes = join(repo, 'tmux-pane-status');
	writeFileSync(probe, `HARNESS_TRACKER_ATTEMPT=${token}\n`);
	const inspect = () => launcher.inspect({ node, keys: [key] }, signal);
	writeFileSync(panes, '1\n0\n');
	expect(await inspect()).toMatchObject([{ state: 'live' }]);
	writeFileSync(panes, '1\n');
	expect(await inspect()).toMatchObject([{ state: 'lost' }]);
	writeFileSync(panes, 'unreadable\n');
	expect(await inspect()).toEqual([]);
	unlinkSync(probe);
	expect(await inspect()).toMatchObject([{ state: 'lost' }]);
}

function installVersion(root: string, version: string, log: string): string {
	const directory = join(root, version);
	mkdirSync(directory, { mode: 0o700 });
	const executable = join(directory, 'codex');
	const record = `require('node:fs').appendFileSync(${JSON.stringify(log)}, '${version}\\n');`;
	writeFileSync(executable, `#!${process.execPath}\n${record}`, { mode: 0o700 });
	return executable;
}

/** Repoints a link the way an updater does: one atomic rename. */
function pointLink(link: string, target: string) {
	symlinkSync(target, `${link}.next`);
	renameSync(`${link}.next`, link);
}

function launchInput(
	repo: string,
	runId: number,
	itemId: string
): TrackerHostStartRequest & { repo: string } {
	return {
		node,
		runId,
		itemId,
		backend: 'native',
		repo,
		brief: '# Fixture\n\n## Completion and worktree cleanup\nFirst run tracker done.',
		key: JSON.stringify([itemId, 'reserved-fixture', 1]),
		platform: 'macos',
		queuedAt: Date.now() - 1000,
		selection: { provider: 'codex', model: 'gpt-6.2-sol', intelligence: 'high' }
	};
}

test(
	'a headless Muse worker receives the native brief, Tracker client and key stdin, then exits',
	{ timeout: 30_000 },
	() =>
		withTempRepo(async (repo) => {
			const { root } = repo;
			seedManagedFixtureOrigin(repo);
			const paths = managedFixtureBindings(root);
			setupMockMuse(root);
			vi.stubEnv('HOME', root);
			vi.stubEnv('META_API_KEY', 'synthetic-blocked-api-key');
			try {
				await verifyMuseBudgetAndBilling(root, paths);
			} finally {
				vi.unstubAllEnvs();
			}
		})
);

async function verifyMuseBudgetAndBilling(
	root: string,
	paths: ReturnType<typeof managedFixtureBindings>
) {
	const launch = trackerManagedHostLauncher(paths.config, { client, platform: 'darwin' });
	const selection = { provider: 'muse', model: 'muse-ember-1.1', intelligence: 'max' } as const;
	const input = { ...launchInput(root, 1, 'abc123def4'), selection };
	const signal = new AbortController().signal;
	const ok = { status: 'started', session: { state: 'exited', exitCode: 0 } };
	// Missing or stale budget reading is treated as unknown and does not block Ember.
	expect(
		await launch.start({ ...launchInput(root, 10, 'stale10001'), selection }, signal)
	).toMatchObject(ok);
	writeMockBudget(root, 0, Date.now() - 20 * 60_000);
	expect(
		await launch.start({ ...launchInput(root, 11, 'stale10002'), selection }, signal)
	).toMatchObject(ok);
	writeMockBudget(root, 0);
	expect(await launch.start(input, signal)).toEqual({
		status: 'rejected',
		detail: 'Muse monthly budget exhausted'
	});
	writeMockBudget(root, 1);
	expect(await launch.start(input, signal)).toMatchObject(ok);
	expectMockMuseProof(root);
	writeFileSync(join(root, 'muse-billing'), '');
	const billing = { ...launchInput(root, 2, 'def123abc4'), selection };
	expect(await launch.start(billing, signal)).toMatchObject({
		status: 'started',
		session: { state: 'exited', exitCode: 1, diagnostic: 'Error: Muse HTTP 402 billing_error' }
	});
}

function setupMockMuse(root: string) {
	for (const dir of ['.local/bin', '.config/muse', 'chief-of-staff/state']) {
		mkdirSync(join(root, dir), { mode: 0o700, recursive: true });
	}
	writeFileSync(join(root, '.config/muse/auth.json'), '{"account":"synthetic"}\n', {
		mode: 0o600
	});
	writeFileSync(join(root, '.config/muse/meta-api-key'), 'synthetic-blocked-api-key', {
		mode: 0o600
	});
	const script = `
		const fs = require('node:fs');
		const argv = process.argv.slice(2);
		const stdin = fs.readFileSync(0, 'utf8');
		if (fs.existsSync(${JSON.stringify(join(root, 'muse-billing'))})) {
			process.stderr.write('HTTP 402 billing_error synthetic-blocked-api-key\\n');
			process.exit(1);
		}
		fs.writeFileSync(${JSON.stringify(join(root, 'muse-proof.json'))}, JSON.stringify({
			argv,
			home: process.env.HOME,
			stdinEmpty: stdin.length === 0,
			hasMetaApiKey: 'META_API_KEY' in process.env,
			keyInEnv: Object.values(process.env).includes('synthetic-blocked-api-key'),
			item: process.env.TRACKER_ITEM_ID,
			run: process.env.TRACKER_RUN_ID,
			brief: fs.readFileSync(argv[argv.indexOf('--prompt-file') + 1], 'utf8'),
			client: JSON.parse(fs.readFileSync(process.env.HARNESS_TRACKER_CONFIG, 'utf8'))
		}));
	`;
	writeFileSync(join(root, '.local/bin/muse'), `#!${process.execPath}\n${script}`, { mode: 0o700 });
}

function writeMockBudget(root: string, remainingUsd: number, sampledAt = Date.now()) {
	const at = new Date(sampledAt).toISOString();
	const body = {
		fetchedAt: at,
		asOf: at,
		capUsd: 10,
		spentMonthUsd: 10 - remainingUsd,
		remainingUsd
	};
	writeFileSync(join(root, 'chief-of-staff/state/muse-usage-cache.json'), JSON.stringify(body));
}

function expectMockMuseProof(root: string) {
	const proof = JSON.parse(readFileSync(join(root, 'muse-proof.json'), 'utf8'));
	const expectedArgv = [
		'exec',
		'--provider',
		'meta',
		'--model',
		'muse-ember-1.1',
		'--reasoning-effort',
		'max',
		'--prompt-file',
		expect.stringMatching(/brief\.md$/),
		'--disable-approval',
		'--sandbox-network',
		'enabled',
		'--no-foreign-personal-context',
		'--disable-reminders',
		'--disable-request-user-input'
	];
	expect(proof).toMatchObject({
		argv: expectedArgv,
		home: root,
		stdinEmpty: true,
		hasMetaApiKey: false,
		keyInEnv: false,
		item: 'abc123def4',
		run: '1',
		brief: expect.stringContaining('First run tracker done.'),
		client: { apiPort: client.apiPort }
	});
	expect(proof.argv).not.toContain('--api-key-stdin');
	expect(JSON.stringify(proof)).not.toContain('synthetic-blocked-api-key');
}
