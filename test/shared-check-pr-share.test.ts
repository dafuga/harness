import { execFileSync } from 'node:child_process';
import { expect, test } from 'vitest';
import { planCheck } from '../scripts/run-checks';
import { planReleaseShards } from '../scripts/shared-checks/checkReleasePlan';
import { shareRelease } from '../scripts/shared-checks/checkReleaseShare';
import {
	focusedPartNames,
	parseSharedCheckArgs,
	partialSharedPlan,
	planFocusedShards
} from '../scripts/shared-checks/checkSharedPlan';
import type { ReleaseShard } from '../scripts/shared-checks/checkRelease.types';
import type {
	CheckPlan,
	CheckResult,
	SharedCheck
} from '../scripts/shared-checks/sharedCheck.types';
import { withTempDir } from './support/temporary';

const share = '22222222-3333-4444-8555-666666666666';
const signal = new AbortController().signal;

function shardResult(shards: readonly ReleaseShard[], partList: readonly string[]): CheckResult {
	const mine = shards.filter(({ name }) => partList.includes(name));
	const ids = [
		...new Set(mine.flatMap(({ steps }) => steps.filter((s) => s.reported).map((s) => s.check.id)))
	];
	return {
		status: 'passed',
		batch: [],
		elapsedMs: 5,
		checks: ids.map((id) => ({
			id,
			source: 'executed',
			shard: mine
				.filter(({ steps }) => steps.some((s) => s.reported && s.check.id === id))
				.map(({ name }) => name)
				.join(' ')
		}))
	};
}

test('shareRelease recovers missing parts on the surviving host when the peer drops', async () => {
	await withTempDir('share-recover-', async (root) => {
		const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
		git('init', '-q');
		git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'init');
		const commit = git('rev-parse', 'HEAD').trim();
		const shards = planReleaseShards(
			planCheck([]).steps.map((id) => ({ id, command: ['bun', id] }))
		);
		const recovered: string[][] = [];
		const out = await shareRelease({
			peer: { node: 'dcnuc3', command: ['true'] },
			request: {
				id: 'req-1',
				repo: root,
				commit,
				base: commit,
				priority: 'urgent',
				release: true,
				exact: true
			},
			signal,
			localAllowsBrowser: true,
			local: async () =>
				shardResult(
					shards,
					shards.slice(0, 6).map(({ name }) => name)
				),
			runPeer: async () => ({
				host: 'dcnuc3',
				result: { status: 'blocked', batch: [], checks: [], elapsedMs: 1, detail: 'ssh dropped' }
			}),
			recover: async (parts) => {
				recovered.push(parts);
				return shardResult(shards, parts);
			}
		});
		expect(recovered).toEqual([shards.slice(6).map(({ name }) => name)]);
		expect(out.status).toBe('passed');
		expect(out.schemaVersion).toBe(1);
		expect(out.mode).toBe('release');
	});
});

test('focused PR plans shard static, vitest, browser and factory checks cleanly across hosts', () => {
	const unitChecks: SharedCheck[] = Array.from({ length: 20 }, (_, i) => ({
		id: `test/u${i}.test.ts`,
		cwd: '.',
		command: ['/bin/sh', '-c', `bun x vitest run test/u${i}.test.ts`]
	}));
	const browserChecks: SharedCheck[] = Array.from({ length: 12 }, (_, i) => ({
		id: `packages/hub/tests/e2e/p${i}.spec.ts`,
		cwd: 'packages/hub',
		browser: true,
		command: ['/bin/sh', '-c', `bun x playwright test tests/e2e/p${i}.spec.ts`]
	}));
	const plan: CheckPlan = {
		mode: 'focused',
		checks: [
			{ id: 'static:lint:.', cwd: '.', command: ['bun', 'x', 'eslint', 'src/a.ts'] },
			{ id: 'static:types:.', cwd: '.', command: ['tsc-files', 'src/a.ts'] },
			{ id: 'test-factory:Tasks:mock', command: ['bun', 'src/index.ts', 'test', 'gate'] },
			...unitChecks,
			...browserChecks
		]
	};
	expect(planFocusedShards(plan.checks).map(({ name }) => name)).toEqual([
		'static',
		'factory-1',
		'unit-1',
		'unit-2',
		'e2e-1',
		'e2e-2'
	]);
	expect(partialSharedPlan(plan, { share }, false).parts).toEqual([
		'static',
		'factory-1',
		'unit-1',
		'unit-2'
	]);
	expect(partialSharedPlan(plan, { share }, true).parts).toEqual([
		'static',
		'factory-1',
		'unit-1',
		'unit-2',
		'e2e-1',
		'e2e-2'
	]);
	expect(focusedPartNames('e2e-2,static,e2e-2')).toEqual(['e2e-2', 'static']);
	expect(() => focusedPartNames('bad-part')).toThrow('Unknown focused check part');
	expect(parseSharedCheckArgs(['--share', 'all', '--exact']).share).toBe('all');
	expect(() => parseSharedCheckArgs(['--share', 'all'])).toThrow('--share needs --exact');
});
