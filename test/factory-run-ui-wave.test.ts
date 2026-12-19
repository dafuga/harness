import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { withTempRepo } from './support/temporary';
import type { TemporaryRepo } from './support/temporary.types';
import type { FactoryRunContext } from '../src/commands/development-tooling/factory-command/factoryRunRunner.types';
import { ensureInitialLiveBuildReceipt } from '../src/commands/development-tooling/factory-command/uiInitialBuildReceipt';
import { prepareUiTargets } from '../src/commands/development-tooling/factory-command/factoryRunUiTargets';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { uiBuildAdapter } from '../src/commands/development-tooling/factory-command/factoryRunUiBuildPush';

const branch = 'build/ui42';
const path = 'src/Card.svelte';
const content = '<section data-part="card">Example</section>';
const hash = (s: string) => createHash('sha256').update(s).digest('hex');

async function inputs({ root, git }: TemporaryRepo, source: string) {
	const parts = ['card'];
	const plan = { item: 'ui42', name: 'Card', target: 'component', branch, parts, mode: 'create' };
	const approvedPlan = {
		schemaVersion: 1,
		name: plan.name,
		parts,
		shared: [],
		sections: [{ id: 'card', path, content: 'Card' }]
	};
	const bytes = JSON.stringify(approvedPlan);
	mkdirSync(join(root, 'plan'));
	writeFileSync(join(root, 'plan/plan.json'), bytes);
	git('add', 'plan');
	git('commit', '-qm', 'plan');
	const from = git('rev-parse', 'HEAD');
	const pin = {
		...plan,
		from,
		approvedPlan,
		planPath: 'plan/plan.json',
		planCommit: from,
		planSha256: hash(bytes)
	};
	await ensureInitialLiveBuildReceipt(root, plan.name, pin);
	const { prepared } = prepareUiTargets(root, {
		...pin,
		plan: pin,
		buildName: plan.name,
		targets: [plan.target]
	});
	const code = JSON.stringify({ files: [{ path, content: source }] });
	const proof = { ok: true, passed: true, codeSha256: hash(code), planSha256: pin.planSha256 };
	const tests = {
		...proof,
		parts,
		paths: [path],
		status: 'passed',
		factory: 'ModuleUnitTestFactory',
		costUsd: 0,
		paidCalls: 0
	};
	const bag = {
		...pin,
		'prepared-targets': prepared,
		'module-test-result': tests,
		'ui-part-code': code
	};
	return { bag, from, proof };
}

async function setup(repo: TemporaryRepo, source = content, local = false) {
	const { root, git } = repo;
	const { bag, from, proof } = await inputs(repo, source);
	const ctx = {
		bag: { ...bag, 'no-publish': local },
		receipts: []
	} as unknown as FactoryRunContext;
	const host = hostOutsideAdapter(root, join(root, 'out'));
	const remote = join(root, 'origin.git');
	git('init', '-q', '--bare', remote);
	git('remote', 'add', 'origin', remote);
	writeFileSync(join(root, 'unrelated'), 'staged');
	git('add', 'unrelated');
	const invoke = (step: string) =>
		uiBuildAdapter(root, ctx, step, async (family, action, req) => {
			if (family === 'part-tester') return { ...proof, part: 'card', target: path };
			if (family === 'test-factory') return proof;
			return host(family, action, req);
		});
	const push = (step: string) => invoke(step)('git', 'push-branch', { branch });
	const pass = (stepId: string) =>
		ctx.receipts.push({ stepId, status: 'passed', attempts: 1, costUsd: 0, outputs: [] });
	await push('write-initial-receipt');
	pass('run-module-unit-tests');
	await invoke('test-part-and-eye-review')('part-tester', 'run', { part: 'card', target: path });
	pass('test-part-and-eye-review');
	return { push, invoke, pass, ctx, remote, from, proof };
}

test('pins three pushes across steps and leaves the working tree and index alone', () =>
	withTempRepo(async (repo) => {
		const { push, pass, invoke, remote, from, ctx, proof } = await setup(repo);
		const { git } = repo;
		await push('land-wave');
		const wave = git('rev-parse', branch);
		expect(git('show', wave + ':' + path)).toBe(content);
		expect(git('diff', '--name-only', wave + '^', wave)).toBe(path);
		pass('land-wave');
		ctx.bag['test-factory-result'] = proof;
		await expect(push('finish-build')).rejects.toThrow();
		await invoke('run-test-factory')('test-factory', 'invoke', {});
		pass('run-test-factory');
		await push('finish-build');
		expect(git('--git-dir=' + remote, 'rev-parse', branch)).toBe(git('rev-parse', branch));
		expect(git('rev-parse', branch + '^')).toBe(wave);
		expect(JSON.parse(git('show', branch + ':build.json'))).toMatchObject({
			status: 'completed',
			waveCommit: wave,
			testFactoryPassed: true
		});
		expect(git('rev-parse', 'HEAD')).toBe(from);
		expect(git('status', '--short', '--untracked-files=no')).toBe('A  unrelated');
	}));

test('rejects moved branches, stale test data and private content before publishing', async () => {
	for (const scenario of ['moved', 'changed', 'private', 'missing'])
		await withTempRepo(async (repo) => {
			const { push, ctx, remote } = await setup(
				repo,
				scenario === 'private' ? '<p>' + join('/', 'home', 'example', 'work') + '</p>' : content
			);
			const { git } = repo;
			const initial = git('rev-parse', branch);
			if (scenario === 'moved') git('update-ref', 'refs/heads/' + branch, git('rev-parse', 'HEAD'));
			if (scenario === 'changed') ctx.bag['ui-part-code'] = '{}';
			if (scenario === 'missing') ctx.receipts.pop();
			await expect(push('land-wave')).rejects.toThrow();
			expect(git('--git-dir=' + remote, 'rev-parse', branch)).toBe(initial);
		});
});

test('local builds still commit the verified files without sending a ref', () =>
	withTempRepo(async (repo) => {
		const { push, remote } = await setup(repo, content, true);
		expect(await push('land-wave')).toMatchObject({ ok: true, pushed: false });
		expect(repo.git('show', branch + ':' + path)).toBe(content);
		expect(repo.git('--git-dir=' + remote, 'for-each-ref')).toBe('');
	}));
