import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { FactoryRunLog } from '../../../packages/factory-runtime/src';
import { runFactoryBuild } from '../../../src/commands/development-tooling/factory-command/factoryBuildRunner';
import {
	createFakePrRunner,
	openFactoryPr
} from '../../../src/services/development-tooling/factory-pr-service/openFactoryPr';
import type {
	FactoryPrCall,
	FactoryPrRunner
} from '../../../src/services/development-tooling/factory-pr-service/openFactoryPr.types';
import { readFactoryOptimizeStatus } from '../../../src/commands/development-tooling/optimize-command/readFactoryOptimizeStatus';
import { approvedPlanRepo, liveBuild } from '../../support/factories/factoryBuildRepo';
import { factoryRepos, git } from '../../support/factories/factoryDesignRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());
const approved = (prefix: string) => approvedPlanRepo(repos.make(prefix));

it('runs harness build factory DoorLock --mock end-to-end offline and prints the PR it would open', async () => {
	const root = await approved('build-factory-e2e-');
	const receipt = await runFactoryBuild('DoorLock', { root, mock: true });
	expect([receipt.mode, receipt.status, receipt.costUsd, receipt.paidCalls]).toEqual([
		'MOCK',
		'complete',
		0,
		0
	]);
	expect(receipt.waves.length).toBeGreaterThanOrEqual(3);
	expect(receipt.steps).toHaveLength(5);
	for (const step of receipt.steps) {
		expect(step.status).toBe('passed');
		expect(existsSync(step.modulePath)).toBe(true);
		expect(existsSync(step.judgeRowsPath)).toBe(true);
	}
	expect(receipt.pr?.opened).toBe(false);
	expect(receipt.pr?.branch).toBe('factory/DoorLock');
	expect(receipt.pr?.files).toHaveLength(15);
	expect(receipt.pr?.files.filter((f) => f.endsWith('samples.json'))).toHaveLength(5);
	expect(git(root, 'branch', '--list', 'factory/DoorLock')).toBe('');
}, 30_000);

it('records one runs.jsonl line per run with cost, time and status per step that optimize status reads', async () => {
	const root = await approved('build-factory-runs-');
	await runFactoryBuild('DoorLock', { root, mock: true });
	const failing = liveBuild(root, (req) =>
		req.unitId.endsWith('verify-pin') ? 'export function (' : undefined
	);
	await failing.run;
	const runs = await new FactoryRunLog(root, 'DoorLock').read();
	expect(runs.map((run) => [run.mode, run.status])).toEqual([
		['mock', 'passed'],
		['live', 'failed']
	]);
	const steps = Object.fromEntries(runs[1].steps.map((step) => [step.stepId, step]));
	expect(steps['verify-pin'].status).toBe('failed');
	expect(steps['verify-pin'].attempts).toBe(2);
	expect(steps['verify-pin'].costUsd).toBeCloseTo(0.02);
	expect(steps['actuate-lock'].status).toBe('skipped');
	expect(steps['read-sensor'].durationMs).toBeGreaterThanOrEqual(0);
	const status = await readFactoryOptimizeStatus(root, 'DoorLock');
	expect(status.runs).toBe(2);
}, 30_000);

it('refuses with write-failed when the run log cannot be written', async () => {
	const root = await approved('build-factory-log-');
	writeFileSync(join(root, 'designs/factories/DoorLock/optimize'), 'not a folder');
	await expect(runFactoryBuild('DoorLock', { root, mock: true })).rejects.toThrow(/write-failed/);
}, 30_000);

it('opens a PR on factory/DoorLock with only the factory code and tests', async () => {
	const root = await approved('build-factory-pr-');
	writeFileSync(join(root, 'unrelated.txt'), 'keep out of the PR\n');
	const { run, pr } = liveBuild(root);
	const receipt = await run;
	expect(receipt.pr?.opened).toBe(true);
	expect(receipt.pr?.url).toBe('https://github.com/example/harness/pull/1');
	const changed = git(root, 'diff', '--name-only', 'HEAD', 'factory/DoorLock').split('\n');
	expect(changed.sort()).toEqual([...receipt.pr!.files].sort());
	expect(changed.every((file) => file.startsWith('output/built-factories/DoorLock/steps/'))).toBe(
		true
	);
	expect(pr.calls.map((call) => [call.command, call.args[0], call.args[1]])).toEqual([
		['git', 'ls-remote', '--heads'],
		['git', 'check-ref-format', 'refs/heads/factory/DoorLock'],
		['git', 'show-ref', '--verify'],
		['git', 'remote', 'get-url'],
		['git', 'remote', 'get-url'],
		['git', 'push', '--porcelain'],
		['git', 'ls-remote', '--refs'],
		['gh', 'pr', 'list'],
		['gh', 'pr', 'create']
	]);
	expect(git(root, 'status', '--porcelain')).toContain('unrelated.txt');
}, 30_000);

it('openFactoryPr reports push-failed and PR-failed from its runner', async () => {
	const root = repos.make('build-factory-pr-fail-');
	mkdirSync(join(root, 'out'), { recursive: true });
	writeFileSync(join(root, 'out/a.ts'), 'export const a = 1;\n');
	const input = { root, files: ['out/a.ts'], branch: 'factory/A', title: 'feat: A', body: 'A' };
	const push = createFakePrRunner('', { fail: 'git' });
	await expect(openFactoryPr({ ...input, runner: push })).rejects.toThrow(/push-failed/);
	const gh = createFakePrRunner('', { fail: 'gh' });
	await expect(openFactoryPr({ ...input, runner: gh })).rejects.toThrow(/PR-failed/);
	const mock = createFakePrRunner('');
	const printed = await openFactoryPr({ ...input, runner: mock, mock: true });
	expect([printed.opened, mock.calls.length]).toEqual([false, 0]);
});

/** Real git against a local bare remote; `gh pr list` answers `openUrl` once a PR is open. */
function remoteRunner(openUrl: () => string): FactoryPrRunner {
	const calls: FactoryPrCall[] = [];
	return {
		kind: 'fake',
		calls,
		async run(root, call) {
			calls.push(call);
			if (call.command === 'git') return git(root, ...call.args);
			if (call.args[1] === 'list') return openUrl();
			return 'https://github.com/example/harness/pull/1';
		}
	};
}

it('openFactoryPr rebuilds onto the open factory branch with a fast-forward push and edits its PR', async () => {
	const root = repos.make('build-factory-rebuild-');
	git(root, 'init', '--quiet', '--bare', 'remote.git');
	git(root, 'remote', 'add', 'origin', join(root, 'remote.git'));
	mkdirSync(join(root, 'out'), { recursive: true });
	writeFileSync(join(root, 'out/a.ts'), 'export const a = 1;\n');
	const input = { root, files: ['out/a.ts'], branch: 'factory/A', title: 'feat: A', body: 'A' };
	let open = '';
	const first = await openFactoryPr({ ...input, runner: remoteRunner(() => open) });
	open = first.url!;
	git(root, 'commit', '--quiet', '--allow-empty', '-m', 'chore: main moved');
	writeFileSync(join(root, 'out/a.ts'), 'export const a = 2;\n');
	const runner = remoteRunner(() => open);
	const second = await openFactoryPr({ ...input, body: 'A again', runner });
	expect([second.opened, second.url]).toEqual([true, open]);
	expect(git(root, 'rev-parse', 'refs/heads/factory/A')).toBe(second.commit);
	expect(git(join(root, 'remote.git'), 'rev-parse', 'factory/A')).toBe(second.commit);
	expect(git(root, 'rev-list', '--parents', '-n1', second.commit!).split(' ')).toEqual([
		second.commit,
		git(root, 'rev-parse', 'HEAD'),
		first.commit
	]);
	expect(git(root, 'show', `${second.commit}:out/a.ts`)).toBe('export const a = 2;');
	const edit = runner.calls.find((call) => call.command === 'gh' && call.args[1] === 'edit');
	expect(edit?.args).toEqual(['pr', 'edit', open, '--title', 'feat: A', '--body', 'A again']);
	expect(runner.calls.some((call) => call.args[1] === 'create')).toBe(false);
}, 30_000);
