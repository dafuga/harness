import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { withTempRepo } from '../../../test/support/temporary';
import type { TemporaryRepo } from '../../../test/support/temporary.types';
import { hostOutsideAdapter } from '../../../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { runFactory } from '../../../src/commands/development-tooling/factory-command/factoryRunRunner';
import { executeValidateBuildRequest } from '../UIBuildFactory/steps/validate-build-request/validate-build-request';
import { executePublishAndPostReview } from './steps/publish-and-post-review/publish-and-post-review';
import inputs from './plan-ui-mock.inputs.json';

const folder = 'output/build-plans/synthetic/run-42';
const files = ['plan.txt', 'plan.md', 'plan.json', 'check.json', 'run.json'];
const paths = files.map((name) => folder + '/' + name);
const write = 'filesystem.write-plan:write-plan';

async function fixture(repo: TemporaryRepo, refusePlan = false) {
	const { root, git } = repo;
	writeFileSync(join(root, 'seed'), 'initial');
	git('add', 'seed');
	git('commit', '-qm', 'seed');
	const outDir = join(root, 'out');
	const host = hostOutsideAdapter(root, outDir);
	const bag: Record<string, unknown> = {};
	const receipt = await runFactory('UIPlanFactory', {
		mock: true,
		flow: 'plan-ui-mock',
		inputs: { ...inputs, runId: 42, item: 'UI-1042' },
		outDir,
		testActions: new Set([write]),
		sleep: async () => {},
		onStepOutput: (_, output) => Object.assign(bag, output),
		outsideAdapter: (family, action, request) => {
			if (family !== 'filesystem.write-plan') throw new Error('unexpected host action');
			if (refusePlan && request.path === paths[2]) return Promise.resolve({});
			return host(family, action, request);
		}
	});
	const commits: unknown[] = [];
	const refs: unknown[] = [];
	const publish = (patch: Record<string, unknown> = {}) =>
		executePublishAndPostReview(
			{ ...bag, ...patch },
			{
				'git.commit': (action, req) => {
					commits.push(req.paths);
					return host('git.commit', action, req);
				},
				'git.push-registry': async (_, req) => ({ ok: true, ref: req.ref }),
				'git.push-build-plans': async (_, req) => {
					refs.push(req.ref);
					return { ok: true, ref: req.ref };
				},
				'tracker.flag-review': async () => ({ ok: true, item: 'synthetic' })
			}
		);
	return { receipt, bag, publish, commits, refs };
}

test('publish requests exactly the five nested files written in this run and ignores mark paths', async () => {
	await withTempRepo(async (repo) => {
		const { receipt, publish, commits, refs, bag } = await fixture(repo);
		expect(receipt.status).toBe('passed');
		expect(receipt.paidCalls).toBe(0);
		const result = await publish({ 'shared component marks': ['unrelated/mark'] });
		expect(commits).toEqual([paths]);
		const commit = repo.git('rev-parse', 'HEAD');
		expect(result['local commit']).toBe(commit);
		expect(refs).toEqual(['refs/harness/build-plans/' + commit]);
		expect(repo.git('diff', '--name-only', 'HEAD^', 'HEAD').split('\n')).toEqual(
			paths.map((path) => 'out/files/' + path).sort()
		);
		for (const file of files) {
			expect(repo.git('show', commit + ':out/files/' + folder + '/' + file)).toBe(
				String(
					file === 'plan.json'
						? receipt.actions.find((a) => a.action === write && a.request.path === paths[2])
								?.request.content
						: bag[file]
				).trim()
			);
		}
	});
});

test('the committed plan carries section and shared identities directly into build validation', async () => {
	await withTempRepo(async (repo) => {
		const { receipt, publish, bag } = await fixture(repo);
		expect(
			receipt.actions.filter((a) => a.action === write).map((a) => a.request.path),
			'nested plan write'
		).toEqual(paths);
		expect(bag).not.toHaveProperty('plan.json');
		expect(bag).not.toHaveProperty('shared component marks');
		await publish();
		const plan = JSON.parse(repo.git('show', 'HEAD:out/files/' + paths[2]));
		const sections = bag['plan-sections output: page main sections'] as { id: string }[];
		const shared = bag['plan-shared output: shared components'] as { name: string }[];
		expect(plan).toMatchObject({
			schemaVersion: 1,
			item: 'UI-1042',
			name: 'synthetic',
			run: 'run-42',
			dir: folder,
			sections,
			changePlan: bag['change-plan'],
			dataNeeds: bag['infer-data output: non-visual data and behaviour needs'],
			parts: [...sections.map((s) => s.id), ...shared.map((part) => part.name)]
		});
		expect(plan.shared.map((s: { name: string }) => s.name)).toEqual(shared.map((s) => s.name));
		expect(plan.changeFit.length).toBeGreaterThan(0);
		expect(plan).not.toHaveProperty('approved');
		expect(JSON.parse(String(bag['run.json'])).outputs).toEqual(files);
		const validated = await executeValidateBuildRequest(
			{
				...plan,
				mock: true,
				concurrency: 1,
				mode: 'create',
				target: 'dev',
				from: 'main'
			},
			{ receipt: async () => ({ receipt: { status: 'initial' } }) }
		);
		expect(validated['validated-request']).toMatchObject({
			name: plan.name,
			parts: plan.parts,
			item: 'UI-1042'
		});
	});
});

test('an unacknowledged plan.json write stops before review or publish', async () => {
	await withTempRepo(async (repo) => {
		const { receipt } = await fixture(repo, true);
		expect(receipt).toMatchObject({ status: 'failed', stoppedAt: 'save-plan' });
		expect(receipt.steps.find((s) => s.stepId === 'save-plan')?.errorCode).toBe('SAVE_FAILED');
		expect(repo.git('rev-list', '--count', 'HEAD')).toBe('1');
	});
});

test('missing, escaped or mismatched run evidence never reaches git', async () => {
	await withTempRepo(async (repo) => {
		const { publish, commits, refs } = await fixture(repo);
		for (const patch of [
			{ 'run.json': undefined },
			{ 'run.json': '{}' },
			{ 'output/build-plans/<name>/run-*': undefined },
			{ 'output/build-plans/<name>/run-*': 'output/build-plans/../run-42' },
			{ 'output/build-plans/<name>/run-*': folder + '-other' }
		]) {
			await expect(
				publish({ 'shared component marks': ['bad/mark'], ...patch })
			).rejects.toMatchObject({ code: 'INVALID_INPUT' });
		}
		expect(commits).toEqual([]);
		expect(refs).toEqual([]);
	});
});

test('the run binds its tracker item and publishes with only actual shared output', async () => {
	await withTempRepo(async (repo) => {
		const { bag, publish } = await fixture(repo);
		expect(JSON.parse(String(bag['run.json']))).toMatchObject({ item: 'UI-1042', dir: folder });
		await expect(
			publish({
				'plan-shared output: shared components': undefined,
				'shared component marks': undefined
			})
		).rejects.toMatchObject({ code: 'INVALID_INPUT' });
		await expect(publish({ item: 'another' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
		await publish({ 'shared component marks': undefined });
		expect(JSON.parse(repo.git('show', 'HEAD:out/files/' + paths[2])).item).toBe('UI-1042');
	});
});
