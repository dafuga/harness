import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { executeLandWave } from '../output/built-factories/UIBuildFactory/steps/land-wave/land-wave';
import type { FactoryJsonRecord as Row } from '../src/commands/development-tooling/factory-command/factoryBuild.types';
import { EXTENDED_HANDLERS } from '../src/commands/development-tooling/factory-command/factoryRunAdapterRegistry';
import { withTempRepo } from './support/temporary';
import type { TemporaryRepo } from './support/temporary.types';

const item = 'UI-1042';
const branch = 'build/' + item;
const ref = 'refs/heads/' + branch;
const registry = 'component-registry.json';
const planPath = 'designs/Page/plan.json';
const paths = ['src/Page.svelte', 'packages/web/src/Header.svelte'];
const parts = ['title', 'body', 'nav'];
const approvedPlan = { schemaVersion: 1, name: 'Page', parts };
const planSha256 = hash(JSON.stringify(approvedPlan));
const files = [
	{ path: paths[1], content: '<nav data-part="nav">$(touch injected)</nav>\n' },
	{ path: paths[0], content: '<h1 data-part="title">É</h1>\n<main data-part="body"/>\n\n' }
];
function hash(value: string) {
	return createHash('sha256').update(value).digest('hex');
}

function prepare({ root, git }: TemporaryRepo, existing: boolean) {
	for (const path of ['src', 'packages/web/src', 'designs/Page']) mkdirSync(join(root, path), { recursive: true });
	writeFileSync(join(root, planPath), JSON.stringify(approvedPlan));
	for (const path of paths) writeFileSync(join(root, path), 'original');
	if (existing) writeFileSync(
		join(root, registry),
		JSON.stringify({ components: { Other: { keep: true } }, 'landed-parts': ['Other'] })
	);
	git('add', '--', ...paths, planPath, ...(existing ? [registry] : []));
	git('commit', '-qm', 'plan');
	const planCommit = git('rev-parse', 'HEAD');
	const receipt = {
		item, branch, requestedBranch: branch, name: 'Page', parts,
		mock: false, file: 'build.json', from: planCommit, planCommit, planPath, planSha256,
		status: 'initial', resumable: true
	};
	writeFileSync(join(root, 'build.json'), JSON.stringify(receipt));
	git('add', 'build.json');
	git('commit', '-qm', 'initial');
	const baseCommit = git('rev-parse', 'HEAD');
	git('branch', branch);
	git('init', '--bare', '-q', 'origin.git');
	git('remote', 'add', 'origin', join(root, 'origin.git'));
	git('push', '-q', 'origin', ref);
	writeFileSync(join(root, 'unrelated'), 'staged');
	git('add', 'unrelated');
	writeFileSync(join(root, paths[0]), 'dirty');
	return { ...receipt, commit: baseCommit };
}

function context(repo: TemporaryRepo, existing = true) {
	const initial = prepare(repo, existing);
	const code = JSON.stringify({ files }, null, 2);
	const rows = parts.map((part, i) => {
		const path = paths[i === 2 ? 1 : 0];
		return {
			part,
			path,
			target: path,
			planSha256,
			componentName: i === 2 ? 'Header' : 'Page',
			content: 'design instruction',
			sharedDependencies: []
		};
	});
	const results = rows.map(({ part, target }) => ({
		part, target, testerPassed: true, eyeReviewPassed: true
	}));
	const input = {
		item, planCommit: initial.from, planSha256, planPath, approvedPlan, buildName: 'Page',
		'initial-receipt': initial,
		'settled-plan': { remainingPartNames: parts },
		'prepared-targets': rows,
		'judge-rows': rows.map((row) => ({ ...row, status: 'pending-review' })),
		'ui-part-code': code,
		'module-test-result': { ok: true, passed: true, codeSha256: hash(code) },
		'part-review-result': { ok: true, passed: true, results }
	};
	return {
		input,
		base: initial.commit,
		remote: () => repo.git('--git-dir=origin.git', 'rev-parse', ref)
	};
}

// Mirror the host enrichment boundary; ordinary (non-wave) calls retain the existing handlers.
function actions(root: string, input: Row) {
	return {
		async registry(action: string, req: Row) {
			expect(action).toBe('update');
			if (!req.baseCommit) return EXTENDED_HANDLERS['registry:update'](root, req);
			const wave = await import('../src/commands/development-tooling/factory-command/factoryRunUiWave');
			return wave.updateUiRegistryAction(root, { ...input, ...req });
		},
		async git(action: string, req: Row) {
			expect(action).toBe('push-branch');
			if (!req.wave) return EXTENDED_HANDLERS['git:push-branch'](root, req);
			const wave = await import('../src/commands/development-tooling/factory-command/factoryRunUiWave');
			return wave.pushUiWaveAction(root, { ...input, ...req });
		}
	};
}

test.each([true, false])('lands only reviewed files and registry on both refs (existing registry %s)', existing =>
	withTempRepo(async (repo) => {
		const { root, git } = repo;
		const { input, remote, base } = context(repo, existing);
		const before = git('status', '--porcelain');
		const output = await executeLandWave(input, actions(root, input));
		const commit = remote();
		expect(commit, 'bare origin still points at the initial receipt').not.toBe(base);
		expect(output['landed-parts']).toMatchObject({
			branch, parts, paths, target: paths[0], updated: 3, commit
		});
		expect(git('rev-parse', ref)).toBe(commit);
		expect(git('rev-parse', commit + '^')).toBe(base);
		expect(git('diff', '--name-only', base, commit).split('\n')).toEqual([registry, ...paths].sort());
		const blob = (path: string) => git('--git-dir=origin.git', 'rev-parse', commit + ':' + path);
		expect(blob('build.json')).toBe(git('rev-parse', base + ':build.json'));
		for (const file of files) {
			writeFileSync(join(root, '.git/expected'), file.content);
			expect(blob(file.path)).toBe(git('hash-object', '.git/expected'));
		}
		const saved = JSON.parse(git('--git-dir=origin.git', 'show', commit + ':' + registry));
		if (existing) expect(saved.components.Other).toEqual({ keep: true });
		expect(saved['landed-parts']).toEqual(existing ? ['Other', ...parts] : parts);
		for (const row of input['prepared-targets'])
			expect(saved.components[row.part]).toMatchObject({
				path: row.path, planSha256, codeSha256: hash(input['ui-part-code'])
			});
		expect(git('rev-parse', 'HEAD')).toBe(base);
		expect(readFileSync(join(root, paths[0]), 'utf8')).toBe('dirty');
		expect(git('status', '--porcelain')).toBe(before);
	}));

test('rejects invalid proof, unsafe paths and stale or unverified publication', () =>
	withTempRepo(async (repo) => {
		const { root, git } = repo;
		const { input, remote, base } = context(repo);
		const deps = actions(root, input);
		const attempt = (patch: Row) => executeLandWave({ ...input, ...patch }, actions(root, { ...input, ...patch }));
		const failure = { code: 'BUILD_CANCELLED' };
		for (const patch of [
			{ 'ui-part-code': input['ui-part-code'] + ' ' },
			{ 'initial-receipt': { ...input['initial-receipt'], branch: 'main' } },
			{ 'part-review-result': { passed: true, results: input['part-review-result'].results.slice(1) } },
			{ 'judge-rows': [] },
			{ planSha256: '0'.repeat(64) }
		])
			await expect(attempt(patch)).rejects.toMatchObject(failure);
		for (const changed of [
			[files[0]],
			[...files, files[1]],
			[...files, { path: 'unrelated', content: 'extra' }],
			[{ ...files[0], path: 'src/../other.svelte' }, files[1]]
		]) {
			const code = JSON.stringify({ files: changed });
			const tests = { ok: true, passed: true, codeSha256: hash(code) };
			await expect(attempt({ 'ui-part-code': code, 'module-test-result': tests })).rejects.toMatchObject(failure);
		}
		const unverified = async () => ({ ok: true });
		await expect(executeLandWave(input, { ...deps, registry: unverified })).rejects.toMatchObject(failure);
		await expect(executeLandWave(input, { ...deps, git: unverified })).rejects.toMatchObject(failure);
		const req = { branch, parts, baseCommit: base, remote: 'origin', wave: true };
		const candidate = await deps.registry('update', req);
		expect(candidate).toMatchObject({ ok: true, updated: parts.length });
		expect(remote()).toBe(base);
		expect(git('rev-parse', ref)).toBe(base);
		const foreign = git('commit-tree', git('write-tree'), '-p', base, '-m', 'unrelated');
		const push = (commit: unknown) => deps.git('push-branch', { ...req, commit });
		await expect(push(foreign)).rejects.toThrow();
		git('remote', 'set-url', '--push', 'origin', join(root, 'other.git'));
		await expect(push(candidate.commit)).rejects.toThrow();
		git('config', '--unset', 'remote.origin.pushurl');
		git('--git-dir=origin.git', 'config', 'receive.hideRefs', ref);
		await expect(push(candidate.commit)).rejects.toThrow();
		git('--git-dir=origin.git', 'config', '--unset', 'receive.hideRefs');
		expect(git('rev-parse', ref)).toBe(base);
		git('update-ref', ref, foreign, base);
		await expect(push(candidate.commit)).rejects.toThrow();
		git('update-ref', ref, base, foreign);
		expect(remote()).toBe(base);
		git('push', '-q', 'origin', foreign + ':' + ref);
		await expect(push(candidate.commit)).rejects.toThrow();
		expect(remote()).toBe(foreign);
		expect(git('rev-parse', ref)).toBe(base);
	}));

test('refuses symlink targets even when both refs agree', () =>
	withTempRepo(async (repo) => {
		const { root, git } = repo;
		const { input, base, remote } = context(repo);
		unlinkSync(join(root, paths[1]));
		symlinkSync('../../../unrelated', join(root, paths[1]));
		git('add', paths[1]);
		const tip = git('commit-tree', git('write-tree'), '-p', base, '-m', 'link');
		git('update-ref', ref, tip, base);
		git('push', '-q', 'origin', ref);
		input['initial-receipt'].commit = tip;
		await expect(executeLandWave(input, actions(root, input))).rejects.toMatchObject({
			code: 'BUILD_CANCELLED'
		});
		expect(remote()).toBe(tip);
	}));
