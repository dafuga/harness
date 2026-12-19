import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { trackerManagedHostLauncher } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher';
import type { TrackerHostStartRequest } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import { managedFixtureBindings } from '../../support/trackerManagedProcessFixture';
import { withTempRepo } from '../../support/temporary';
import { seedManagedFixtureOrigin } from '../../support/trackerManagedGitFixture';

test(
	'caches successful Antigravity model listings across launches and re-probes unlisted models',
	{ timeout: 30_000 },
	() =>
		withTempRepo(async (repo) => {
			const { root } = repo;
			seedManagedFixtureOrigin(repo);
			const probeCount = join(root, 'probe-count');
			const launcher = geminiLauncher(root, countingMock(probeCount));
			const signal = new AbortController().signal;
			await expect(
				launcher.start(geminiRequest(root, 1, 'gemini-4-hydrogen', 'low'), signal)
			).resolves.toMatchObject({ status: 'started' });
			expect(readFileSync(probeCount, 'utf8')).toBe('1');
			await expect(
				launcher.start(geminiRequest(root, 2, 'antigravity-claude-sonnet-5-5', 'low'), signal)
			).resolves.toMatchObject({ status: 'started' });
			expect(readFileSync(probeCount, 'utf8')).toBe('1');
			await expect(
				launcher.start(geminiRequest(root, 3, 'gemini-4-carbon', 'high'), signal)
			).resolves.toMatchObject({
				status: 'rejected',
				detail: expect.stringContaining('requested model is unavailable')
			});
			expect(readFileSync(probeCount, 'utf8')).toBe('2');
		})
);

test(
	'leaves a Gemini launch pending when the Antigravity model probe times out',
	{ timeout: 30_000 },
	() =>
		withTempRepo(async (repo) => {
			const { root } = repo;
			seedManagedFixtureOrigin(repo);
			const calls = join(root, 'timeout-calls');
			const launcher = geminiLauncher(root, slowProbeMock(calls));
			const reply = await launcher.start(
				geminiRequest(root, 1, 'gemini-4-neon', 'medium'),
				new AbortController().signal
			);
			expect(reply).toEqual({ status: 'pending' });
			expect(readFileSync(calls, 'utf8')).toBe('1');
		})
);

function geminiLauncher(root: string, program: string) {
	const { config } = managedFixtureBindings(root);
	const agy = join(root, 'agy');
	writeFileSync(agy, `#!${process.execPath}\n${program}`, { mode: 0o700 });
	const node = 'daniel-primary-mbp';
	return trackerManagedHostLauncher(
		{ ...config, native: { ...config.native, agy } },
		{ client: { node, role: 'hub', apiPort: 49281 }, platform: 'darwin' }
	);
}

function geminiRequest(
	repo: string,
	runId: number,
	model: string,
	intelligence: 'low' | 'medium' | 'high'
): TrackerHostStartRequest {
	return {
		node: 'daniel-primary-mbp',
		itemId: 'gemprobe01',
		key: JSON.stringify(['gemprobe01', 'probe', runId]),
		runId,
		repo,
		platform: 'macos',
		backend: 'native',
		brief: 'MOCK Gemini probe fixture.',
		queuedAt: Date.now(),
		selection: { provider: 'gemini', model, intelligence }
	};
}

function countingMock(probeCount: string) {
	return `const fs = require('node:fs');
if (process.argv[2] === 'models') {
  const n = (fs.existsSync(${JSON.stringify(probeCount)}) ? Number(fs.readFileSync(${JSON.stringify(probeCount)}, 'utf8')) : 0) + 1;
  fs.writeFileSync(${JSON.stringify(probeCount)}, String(n));
  process.stdout.write('gemini-4-hydrogen-low Gemini 4 Hydrogen (Low)\\nclaude-sonnet-5-5-low Claude Sonnet 5.5 (Low)\\n');
}`;
}

function slowProbeMock(calls: string) {
	return `const fs = require('node:fs');
if (process.argv[2] === 'models') {
  const n = (fs.existsSync(${JSON.stringify(calls)}) ? Number(fs.readFileSync(${JSON.stringify(calls)}, 'utf8')) : 0) + 1;
  fs.writeFileSync(${JSON.stringify(calls)}, String(n));
  setTimeout(() => process.exit(0), 20_000);
}`;
}
