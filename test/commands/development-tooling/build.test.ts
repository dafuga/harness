import { existsSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { withTempDir } from '../../support/temporary';
import { measureWorkload } from '../../support/measureWorkload';
import {
	startBuild,
	manageBuild
} from '../../../src/commands/development-tooling/build-command/mockBuild';
import {
	assertOfflineEnvironment,
	stagePlan
} from '../../../src/commands/development-tooling/build-command/buildStages';
import { mockStageAdapter } from '../../../src/commands/development-tooling/build-command/mockStageAdapter';
import type { BuildKind } from '../../../src/commands/development-tooling/build-command/buildStages.types';

afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

async function inWorkspace(run: () => Promise<void> | void) {
	await withTempDir('build-offline-', async (root) => {
		const before = process.cwd();
		process.chdir(root);
		try {
			await run();
		} finally {
			process.chdir(before);
		}
	});
}

test.each(['component', 'page', 'feature'] as BuildKind[])(
	'MOCK %s waits for review and runs entirely offline',
	(kind) =>
		inWorkspace(async () => {
			const network = vi.fn(() => {
				throw new Error('unexpected network call');
			});
			vi.stubGlobal('fetch', network);
			vi.stubEnv('PATH', '');
			vi.stubEnv('HARNESS_BUILD_MOCK', '1');
			const receipt = await measureWorkload(
				'command.development-tooling-build',
				'offline-' + kind,
				() => {
					const start = startBuild(kind, 'Demo', { goal: 'Exercise the pipeline', from: 'sample' });
					expect(start).toMatchObject({ mode: 'MOCK', status: 'review' });
					expect(manageBuild('continue', 'sample')).toEqual(start);
					return manageBuild('continue', 'sample', true, 'sample');
				}
			);
			expect(receipt.status).toBe('complete');
			expect(receipt.observations.map((o) => o.stage)).toEqual(stagePlan(kind));
			expect(
				receipt.observations.every((o) => o.costUsd === 0 && o.actor.startsWith('MOCK '))
			).toBe(true);
			expect(manageBuild('continue', 'sample')).toEqual(receipt);
			expect(network).not.toHaveBeenCalled();
		})
);

test.each([
	'invalid-design',
	'review-rejected',
	'contract-timeout',
	'unproven-row',
	'undecided-row',
	'e2e-failure',
	'budget-stop',
	'missing-video-marker'
])('MOCK stops on %s', (scenario) =>
	inWorkspace(() => {
		vi.stubEnv('HARNESS_BUILD_MOCK_SCENARIO', scenario);
		startBuild('feature', 'Demo', { from: 'sample', mock: true });
		const receipt = manageBuild('continue', 'sample', true, 'sample');
		expect(receipt.status).toBe('blocked');
		expect(receipt.observations.at(-1)?.result).toBe('fail');
		expect(manageBuild('continue', 'sample', true)).toEqual(receipt);
	})
);

test('MOCK fallback identifies the alternate implementation fixture', () => {
	const adapter = mockStageAdapter('build-escalation');
	expect(
		adapter.run('code', { item: 'a', kind: 'page', name: 'A', goal: 'A', stages: [], budgetUsd: 5 })
			.actor
	).toMatch(/fallback/);
});

test('MOCK refuses live destinations and production before writing', () =>
	inWorkspace(() => {
		for (const key of [
			'HARNESS_HUB_ORIGIN',
			'PROJECT_REPORTS_R2_ENDPOINT',
			'PROJECT_REPORTS_R2_BUCKET',
			'HARNESS_TRACKER_URL',
			'TRACKER_URL'
		]) {
			expect(() => assertOfflineEnvironment({ [key]: 'live' })).toThrow(/isolated/);
		}
		vi.stubEnv('NODE_ENV', 'production');
		expect(() => startBuild('page', 'Demo', { goal: 'A', mock: true })).toThrow(/isolated/);
		expect(existsSync('.cache')).toBe(false);
	}));

test('dry-run, validation and cancellation preserve existing receipts', () =>
	inWorkspace(() => {
		const options = { goal: 'A', from: 'sample', mock: true };
		expect(
			startBuild('component', 'Demo', { ...options, dryRun: true, video: true }).stages
		).toContain('video');
		expect(() => startBuild('page', 'Demo', { ...options, budgetUsd: 'Infinity' })).toThrow(
			/Budget/
		);
		expect(() => startBuild('page', 'Demo', { ...options, from: '../invalid' })).toThrow(/item/);
		expect(existsSync('.cache')).toBe(false);
		startBuild('component', 'Demo', options);
		expect(() => startBuild('feature', 'Other', options)).toThrow(/already exists/);
		expect(manageBuild('cancel', 'sample', true).status).toBe('cancelled');
		expect(manageBuild('continue', 'sample', true, 'sample').status).toBe('cancelled');
	}));
